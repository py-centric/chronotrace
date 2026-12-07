import { DEFAULT_PYTHON_VERSION, LANGUAGES, PYTHON_RUNTIMES } from './presets';
import {
  BaseLanguageId,
  BigOClass,
  BottleneckType,
  FlameNode,
  FunctionDiff,
  FunctionMetric,
  GcCollectionPhase,
  GcTelemetrySummary,
  GcTraceEvent,
  GilContentionHotspot,
  GilTelemetrySummary,
  HotLineMetric,
  LanguageId,
  LanguageRuntimeShare,
  OptimizationHint,
  ProfileComparison,
  ProfileReport,
  PythonRuntimeVersion,
  ScalingPoint,
  ThreadGilBreakdown,
  TimelineSample,
} from './types';

export interface ParsedFunction {
  name: string;
  language: BaseLanguageId;
  signature: string;
  startLine: number;
  endLine: number;
  bodyLines: { lineNumber: number; text: string }[];
}

function extractSingleLanguageFunctions(
  rawLines: string[],
  language: BaseLanguageId
): ParsedFunction[] {
  const parsed: ParsedFunction[] = [];

  if (language === 'python') {
    for (let i = 0; i < rawLines.length; i++) {
      const line = rawLines[i];
      const match = line.match(/^(\s*)(?:async\s+)?def\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(([^)]*)\)/);
      if (match) {
        const baseIndent = match[1].length;
        const fnName = match[2];
        const signature = line.trim().replace(/:$/, '');
        const startLine = i + 1;
        let endLine = startLine;
        const bodyLines: { lineNumber: number; text: string }[] = [];

        for (let j = i + 1; j < rawLines.length; j++) {
          const nextLine = rawLines[j];
          const trimmed = nextLine.trim();
          if (trimmed.length === 0 || trimmed.startsWith('#')) {
            if (bodyLines.length > 0) {
              bodyLines.push({ lineNumber: j + 1, text: nextLine });
            }
            continue;
          }
          // Stop if we hit a brace-language comment header or another top-level declaration
          if (trimmed.startsWith('//')) {
            break;
          }
          const indentMatch = nextLine.match(/^(\s*)/);
          const indentLen = indentMatch ? indentMatch[1].length : 0;
          if (indentLen <= baseIndent) {
            break;
          }
          endLine = j + 1;
          bodyLines.push({ lineNumber: j + 1, text: nextLine });
        }

        parsed.push({
          name: fnName,
          language: 'python',
          signature,
          startLine,
          endLine: Math.max(startLine, endLine),
          bodyLines,
        });
      }
    }
    return parsed;
  }

  const fnPatterns: Record<Exclude<BaseLanguageId, 'python'>, RegExp[]> = {
    rust: [
      /^\s*(?:pub(?:\([^)]*\))?\s+)?(?:async\s+)?(?:const\s+)?fn\s+([A-Za-z_][A-Za-z0-9_]*)\s*(?:<[^>]*>)?\s*\(/,
    ],
    go: [
      /^\s*func\s+(?:\([^)]+\)\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*\(/,
    ],
    ts: [
      /^\s*(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*(?:<[^>]*>)?\s*\(/,
      /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::\s*[^=]+)?=>/,
    ],
    dart: [
      /^\s*(?:Future<[^>]+>|List<[^>]+>|Map<[^>]+>|Set<[^>]+>|Iterable<[^>]+>|Stream<[^>]+>|void|int|double|num|String|bool|dynamic|[A-Z][A-Za-z0-9_<>?, ]*)\s+([a-z_][A-Za-z0-9_]*)\s*\([^)]*\)\s*(?:async\*?|sync\*?)?\s*\{/,
    ],
  };

  const patterns = fnPatterns[language];
  for (let i = 0; i < rawLines.length; i++) {
    const line = rawLines[i];
    const trimmed = line.trim();
    if (
      trimmed.startsWith('//') ||
      trimmed.startsWith('#') ||
      trimmed.startsWith('/*') ||
      trimmed.startsWith('*') ||
      trimmed.startsWith('import ') ||
      trimmed.startsWith('export interface ') ||
      trimmed.startsWith('interface ') ||
      trimmed.startsWith('type ') ||
      trimmed.startsWith('struct ') ||
      trimmed.startsWith('pub struct ')
    ) {
      continue;
    }

    let matchedName: string | null = null;
    for (const regex of patterns) {
      const m = line.match(regex);
      if (m && m[1]) {
        matchedName = m[1];
        break;
      }
    }

    if (matchedName) {
      const startLine = i + 1;
      const signature = trimmed.replace(/\{\s*$/, '').trim();
      let braceDepth = 0;
      let foundOpenBrace = false;
      let endLine = startLine;
      const bodyLines: { lineNumber: number; text: string }[] = [];

      for (let j = i; j < rawLines.length; j++) {
        const currentLine = rawLines[j];
        for (let c = 0; c < currentLine.length; c++) {
          const ch = currentLine[c];
          if (ch === '{') {
            braceDepth++;
            foundOpenBrace = true;
          } else if (ch === '}') {
            braceDepth--;
          }
        }
        if (j > i) {
          bodyLines.push({ lineNumber: j + 1, text: currentLine });
        }
        endLine = j + 1;
        if (foundOpenBrace && braceDepth <= 0) {
          break;
        }
      }

      parsed.push({
        name: matchedName,
        language,
        signature,
        startLine,
        endLine,
        bodyLines,
      });
    }
  }

  return parsed;
}

/**
 * Extracts functions and their line ranges from source code in Python, Rust, Go, TS/JS, Dart, or a Multi-Language System ('polyglot').
 */
export function extractFunctions(code: string, language: LanguageId): ParsedFunction[] {
  const rawLines = code.split(/\r?\n/);
  let parsed: ParsedFunction[] = [];

  if (language === 'polyglot') {
    const baseLanguages: BaseLanguageId[] = ['python', 'rust', 'go', 'ts', 'dart'];
    const byStartLine = new Map<number, ParsedFunction>();

    for (const baseLang of baseLanguages) {
      const extracted = extractSingleLanguageFunctions(rawLines, baseLang);
      for (const fn of extracted) {
        if (!byStartLine.has(fn.startLine)) {
          byStartLine.set(fn.startLine, fn);
        }
      }
    }

    parsed = Array.from(byStartLine.values()).sort((a, b) => a.startLine - b.startLine);
  } else {
    parsed = extractSingleLanguageFunctions(rawLines, language);
  }

  if (parsed.length === 0 && rawLines.some((l) => l.trim().length > 0)) {
    parsed.push({
      name: 'main_entry',
      language: language === 'polyglot' ? 'python' : language,
      signature: 'main_entry()',
      startLine: 1,
      endLine: rawLines.length,
      bodyLines: rawLines.map((text, idx) => ({ lineNumber: idx + 1, text })),
    });
  }

  return parsed;
}

/**
 * Filters a list of FunctionMetric objects by function name, signature, or language for sidebar and table search.
 */
export function filterFunctionsByName(
  functions: FunctionMetric[],
  query: string
): FunctionMetric[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return functions;
  return functions.filter(
    (fn) =>
      fn.name.toLowerCase().includes(normalized) ||
      fn.signature.toLowerCase().includes(normalized) ||
      fn.language.toLowerCase().includes(normalized)
  );
}

interface LineAnalysis {
  lineNumber: number;
  code: string;
  loopDelta: number;
  loopDepthAtLine: number;
  allocBytesPerExec: number;
  allocCountPerExec: number;
  cpuCyclesPerExec: number;
  hasSyncLock: boolean;
  holdsGil: boolean;
  releasesGil: boolean;
  usesThreading: boolean;
  isOptimizedConstruct: boolean;
  calledFunctions: string[];
  note: string;
}

function analyzeFunctionLines(
  fn: ParsedFunction,
  allFunctionNames: string[],
  language: BaseLanguageId
): {
  lines: LineAnalysis[];
  maxLoopDepth: number;
  hasLogarithmicPattern: boolean;
  isRecursive: boolean;
  cyclomaticComplexity: number;
  totalAllocScore: number;
  hasLockContention: boolean;
  hasZeroCopyOrPrealloc: boolean;
  holdsGilCount: number;
  releasesGilCount: number;
  usesThreading: boolean;
  isAsyncHandler: boolean;
} {
  const lines: LineAnalysis[] = [];
  let currentLoopDepth = 0;
  let maxLoopDepth = 0;
  let hasLogarithmicPattern = false;
  let isRecursive = false;
  let cyclomaticComplexity = 1;
  let totalAllocScore = 0;
  let hasLockContention = false;
  let hasZeroCopyOrPrealloc = false;
  let holdsGilCount = 0;
  let releasesGilCount = 0;
  let usesThreading = false;
  const isAsyncHandler = /\basync\s+def\b|\basync\s+fn\b/.test(fn.signature);

  const pythonIndentStack: number[] = [];

  for (const item of fn.bodyLines) {
    const trimmed = item.text.trim();
    if (!trimmed || trimmed.startsWith('//') || trimmed.startsWith('#')) {
      continue;
    }

    let isLoopStart = false;
    if (language === 'python') {
      const indent = (item.text.match(/^(\s*)/)?.[1] ?? '').length;
      while (pythonIndentStack.length > 0 && indent <= pythonIndentStack[pythonIndentStack.length - 1]) {
        pythonIndentStack.pop();
      }
      if (/^(for|while)\b/.test(trimmed)) {
        pythonIndentStack.push(indent);
        isLoopStart = true;
      }
      currentLoopDepth = pythonIndentStack.length;
      const compMatches = trimmed.match(/\bfor\s+[A-Za-z0-9_,\s]+\s+in\b/g);
      if (!isLoopStart && compMatches && compMatches.length > 0) {
        currentLoopDepth += compMatches.length;
      }
    } else {
      if (
        /\b(for|while|loop)\b/.test(trimmed) ||
        /\.(map|filter|reduce|forEach|find|flatMap)\s*\(/.test(trimmed)
      ) {
        currentLoopDepth++;
        isLoopStart = true;
      }
    }

    if (currentLoopDepth > maxLoopDepth) {
      maxLoopDepth = currentLoopDepth;
    }

    if (/\b(if|elif|else if|match|case|while|for|catch|\?)\b/.test(trimmed) || /&&|\|\|/.test(trimmed)) {
      cyclomaticComplexity++;
    }

    if (
      /heapq\.(heappop|heappush)/.test(trimmed) ||
      />>\s*[1-6]/.test(trimmed) ||
      /\/\s*2\b/.test(trimmed) ||
      /chunks\(2\)/.test(trimmed) ||
      /binary_search/.test(trimmed)
    ) {
      hasLogarithmicPattern = true;
    }

    const calledFunctions: string[] = [];
    for (const candidate of allFunctionNames) {
      const callRegex = new RegExp(`\\b${candidate}\\s*\\(`);
      if (callRegex.test(trimmed)) {
        if (candidate === fn.name) {
          isRecursive = true;
        } else {
          calledFunctions.push(candidate);
        }
      }
    }

    let allocBytesPerExec = 0;
    let allocCountPerExec = 0;
    let cpuCyclesPerExec = 18;
    let hasSyncLock = false;
    let holdsGil = false;
    let releasesGil = false;
    let lineUsesThreading = false;
    let isOptimizedConstruct = false;
    let note = 'Instruction execution';

    if (language === 'python') {
      if (/\.iterrows\s*\(/.test(trimmed)) {
        allocBytesPerExec += 460;
        allocCountPerExec += 5;
        cpuCyclesPerExec += 260;
        holdsGil = true;
        note = 'Pandas df.iterrows() per-row Series boxing holding CPython GIL';
      } else if (/\.map_elements\s*\(/.test(trimmed)) {
        allocBytesPerExec += 340;
        allocCountPerExec += 3.5;
        cpuCyclesPerExec += 245;
        holdsGil = true;
        note = 'Polars .map_elements() Python UDF re-acquiring GIL per element';
      } else if (/ThreadPoolExecutor|threading\.Thread|threading\.Lock/.test(trimmed)) {
        cpuCyclesPerExec += 145;
        allocBytesPerExec += 120;
        allocCountPerExec += 1.2;
        lineUsesThreading = true;
        holdsGil = true;
        note = 'Python multi-threaded dispatch contending on GIL (unless free-threaded 3.13t-3.15t)';
      } else if (/\.to_dicts\s*\(|\.tolist\s*\(/.test(trimmed)) {
        allocBytesPerExec += 310;
        allocCountPerExec += 3;
        cpuCyclesPerExec += 140;
        holdsGil = true;
        note = 'Columnar-to-PyObject row materialization under GIL';
      } else if (/\.lazy\s*\(|pl\.col\s*\(|collect\s*\(\s*streaming\s*=\s*True\s*\)|\.to_arrow\s*\(/.test(trimmed)) {
        allocBytesPerExec += 28;
        allocCountPerExec += 0.2;
        cpuCyclesPerExec += 22;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        releasesGil = true;
        note = 'Polars Rust native lazy engine (zero-copy Arrow, releases GIL)';
      } else if (/\.to_numpy\s*\(|np\.|sparse\.csr_matrix|signal\.savgol_filter|scipy\.|run_in_threadpool/.test(trimmed)) {
        allocBytesPerExec += 36;
        allocCountPerExec += 0.25;
        cpuCyclesPerExec += 26;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        releasesGil = true;
        note = 'Vectorized NumPy/SciPy C-kernel execution (releases GIL)';
      } else if (/json\.loads/.test(trimmed)) {
        allocBytesPerExec += 420;
        allocCountPerExec += 4;
        cpuCyclesPerExec += 190;
        holdsGil = true;
        note = 'CPython JSON deserialization & PyDict allocation';
      } else if (/\bdict\(|\blist\(/.test(trimmed)) {
        allocBytesPerExec += 240;
        allocCountPerExec += 2;
        cpuCyclesPerExec += 85;
        holdsGil = true;
        note = 'Explicit container copy allocation';
      } else if (/\+\s*ch\.lower\(\)|\+\s*str\(|\s\+\s/.test(trimmed) && currentLoopDepth > 0 && /cleaned\s*=/.test(trimmed)) {
        allocBytesPerExec += 380;
        allocCountPerExec += 3;
        cpuCyclesPerExec += 210;
        holdsGil = true;
        note = 'Quadratic PyUnicode string reallocation in loop';
      } else if (/\.append\(|\.extend\(/.test(trimmed)) {
        allocBytesPerExec += 72;
        allocCountPerExec += 1;
        cpuCyclesPerExec += 34;
        holdsGil = true;
        note = 'PyList pointer append & dynamic resize check';
      } else if (/heapq\./.test(trimmed)) {
        allocBytesPerExec += 24;
        allocCountPerExec += 0.2;
        cpuCyclesPerExec += 28;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'O(log V) C-accelerated binary heap operation';
      } else if (/math\.log2/.test(trimmed)) {
        cpuCyclesPerExec += 45;
        note = 'Floating-point transcendental math.log2 evaluation';
      } else if (/not in visited/.test(trimmed)) {
        cpuCyclesPerExec += 140;
        holdsGil = true;
        note = 'O(V) linear list membership scan';
      } else if (currentLoopDepth >= 1) {
        holdsGil = true;
      }
    } else if (language === 'rust') {
      if (/\.lock\(\)/.test(trimmed)) {
        cpuCyclesPerExec += 195;
        hasSyncLock = true;
        hasLockContention = true;
        note = 'std::sync::Mutex lock contention (blocks Tokio worker if held across .await)';
      } else if (/spawn_blocking|RwLock|Bytes/.test(trimmed)) {
        allocBytesPerExec += 24;
        allocCountPerExec += 0.1;
        cpuCyclesPerExec += 14;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'Non-blocking Tokio spawn_blocking / zero-copy Axum Bytes slice';
      } else if (/Vec::with_capacity/.test(trimmed)) {
        allocBytesPerExec += 64;
        allocCountPerExec += 0.15;
        cpuCyclesPerExec += 12;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'Single pre-reserved contiguous heap allocation';
      } else if (/Vec::new\(\)/.test(trimmed)) {
        allocBytesPerExec += 256;
        allocCountPerExec += 2.5;
        cpuCyclesPerExec += 45;
        note = 'Unreserved Vec growth triggering geometric reallocs';
      } else if (/\.to_string\(\)|\.clone\(\)|format!\(|\.join\(/.test(trimmed)) {
        allocBytesPerExec += 310;
        allocCountPerExec += 3;
        cpuCyclesPerExec += 95;
        note = 'Heap String/Box allocation & memcpy clone';
      } else if (/\.as_bytes\(\)|\.split\(/.test(trimmed) && !/to_string/.test(trimmed)) {
        cpuCyclesPerExec += 14;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'Zero-copy fat-pointer slice borrow (&str / &[u8])';
      } else if (/wrapping_mul|wrapping_add/.test(trimmed)) {
        cpuCyclesPerExec += 8;
        note = 'In-register 64-bit ALU arithmetic operation';
      } else if (/1\.0\s*\/\s*ray\.dir/.test(trimmed)) {
        cpuCyclesPerExec += 52;
        note = 'IEEE-754 floating-point division inside inner loop';
      }
    } else if (language === 'go') {
      if (/make\(map\[string\]interface\{\}\)/.test(trimmed) || /json\.Unmarshal/.test(trimmed)) {
        allocBytesPerExec += 540;
        allocCountPerExec += 5;
        cpuCyclesPerExec += 210;
        note = 'Heap escape via interface{} reflection boxing & map bucket alloc';
      } else if (/fmt\.Sprintf/.test(trimmed)) {
        allocBytesPerExec += 192;
        allocCountPerExec += 2;
        cpuCyclesPerExec += 115;
        note = 'fmt.Sprintf reflection formatting & string heap escape';
      } else if (/\.Lock\(\)/.test(trimmed)) {
        cpuCyclesPerExec += 180;
        hasSyncLock = true;
        hasLockContention = true;
        note = 'sync.Mutex atomic CAS & goroutine park contention';
      } else if (/make\(\[\]string,\s*0,/.test(trimmed) || /make\(map\[string\]int64,\s*\d+\)/.test(trimmed)) {
        allocBytesPerExec += 64;
        allocCountPerExec += 0.2;
        cpuCyclesPerExec += 16;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'Pre-sized slice/map backing array avoiding re-hashes';
      } else if (/\[\]byte\(key\)/.test(trimmed)) {
        allocBytesPerExec += 128;
        allocCountPerExec += 1;
        cpuCyclesPerExec += 48;
        note = 'String-to-[]byte slice copy allocation';
      } else if (/append\(/.test(trimmed)) {
        allocBytesPerExec += 96;
        allocCountPerExec += 1;
        cpuCyclesPerExec += 35;
        note = 'Slice append growth & runtime.growslice check';
      }
    } else if (language === 'ts') {
      if (/reactive\s*\(/.test(trimmed)) {
        allocBytesPerExec += 350;
        allocCountPerExec += 3.2;
        cpuCyclesPerExec += 155;
        note = 'Vue 3 deep reactive() Proxy trap wrapping per object';
      } else if (/shallowRef\s*\(|useTransition|useDeferredValue|useOptimistic|Set<|\.has\(/.test(trimmed)) {
        allocBytesPerExec += 20;
        allocCountPerExec += 0.1;
        cpuCyclesPerExec += 12;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'Zero-proxy shallowRef / React 19 concurrent or O(1) Set lookup';
      } else if (/\{\s*\.\.\./.test(trimmed)) {
        allocBytesPerExec += 410;
        allocCountPerExec += 3.5;
        cpuCyclesPerExec += 165;
        note = 'V8/Hermes hidden-class transition & shallow object spread clone';
      } else if (/\.find\(/.test(trimmed)) {
        cpuCyclesPerExec += 195;
        allocCountPerExec += 0.5;
        note = 'O(N) closure dispatch & linear array scan';
      } else if (/new Map/.test(trimmed) || /prevMap\.get|prevMap\.set/.test(trimmed)) {
        allocBytesPerExec += 28;
        allocCountPerExec += 0.15;
        cpuCyclesPerExec += 15;
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        note = 'O(1) hash table lookup in V8 SMI/String Map';
      } else if (/Array\.from|\.slice\(|\[\.\.\.block\]/.test(trimmed)) {
        allocBytesPerExec += 280;
        allocCountPerExec += 2;
        cpuCyclesPerExec += 92;
        note = 'Boxed JSArray allocation in V8 Young Generation nursery';
      } else if (/Uint32Array/.test(trimmed)) {
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        cpuCyclesPerExec += 10;
        note = 'Unboxed contiguous TypedArray / JSI shared buffer access';
      } else if (/JSON\.stringify/.test(trimmed)) {
        allocBytesPerExec += 320;
        allocCountPerExec += 2;
        cpuCyclesPerExec += 140;
        note = 'String serialization & React Native / V8 bridge payload allocation';
      }
    } else if (language === 'dart') {
      if (/Float64List/.test(trimmed)) {
        isOptimizedConstruct = true;
        hasZeroCopyOrPrealloc = true;
        cpuCyclesPerExec += 12;
        note = 'Unboxed dart:typed_data Float64List SIMD-aligned access';
      } else if (/updated\.add\(\{/.test(trimmed) || /Map<String,\s*dynamic>\.from/.test(trimmed)) {
        allocBytesPerExec += 360;
        allocCountPerExec += 3;
        cpuCyclesPerExec += 130;
        note = '_InternalLinkedHashMap allocation in Dart Isolate young space';
      } else if (/jsonEncode/.test(trimmed) || /jsonDecode/.test(trimmed)) {
        allocBytesPerExec += 390;
        allocCountPerExec += 3;
        cpuCyclesPerExec += 160;
        note = 'dart:convert JSON codec parse/serialize allocation';
      } else if (/\.map\(/.test(trimmed) || /\.toList\(\)/.test(trimmed)) {
        allocBytesPerExec += 210;
        allocCountPerExec += 2;
        cpuCyclesPerExec += 75;
        note = 'Eager _GrowableList materialization from Iterable';
      }
    }

    if (holdsGil) holdsGilCount++;
    if (releasesGil) releasesGilCount++;
    if (lineUsesThreading) usesThreading = true;

    lines.push({
      lineNumber: item.lineNumber,
      code: trimmed,
      loopDelta: isLoopStart ? 1 : 0,
      loopDepthAtLine: currentLoopDepth,
      allocBytesPerExec,
      allocCountPerExec,
      cpuCyclesPerExec,
      hasSyncLock,
      holdsGil,
      releasesGil,
      usesThreading: lineUsesThreading,
      isOptimizedConstruct,
      calledFunctions,
      note,
    });

    totalAllocScore += allocBytesPerExec * Math.pow(3.5, currentLoopDepth);

    if (language !== 'python') {
      const closes = (trimmed.match(/\}/g) || []).length;
      const opens = (trimmed.match(/\{/g) || []).length;
      if (closes > opens && currentLoopDepth > 0) {
        currentLoopDepth = Math.max(0, currentLoopDepth - (closes - opens));
      }
    }
  }

  return {
    lines,
    maxLoopDepth,
    hasLogarithmicPattern,
    isRecursive,
    cyclomaticComplexity,
    totalAllocScore,
    hasLockContention,
    hasZeroCopyOrPrealloc,
    holdsGilCount,
    releasesGilCount,
    usesThreading,
    isAsyncHandler,
  };
}

function estimateBigO(
  maxLoopDepth: number,
  hasLogarithmicPattern: boolean,
  isRecursive: boolean
): BigOClass {
  if (isRecursive && maxLoopDepth >= 1) return 'O(2^n)';
  if (maxLoopDepth >= 3) return 'O(n³)';
  if (maxLoopDepth === 2) {
    return hasLogarithmicPattern ? 'O(n log n)' : 'O(n²)';
  }
  if (maxLoopDepth === 1) {
    return hasLogarithmicPattern ? 'O(n log n)' : 'O(n)';
  }
  if (hasLogarithmicPattern || isRecursive) return 'O(log n)';
  return 'O(1)';
}

function describeCrossLanguageBridge(
  callerLang: BaseLanguageId,
  calleeLang: BaseLanguageId
): string {
  const pair = `${callerLang}->${calleeLang}`;
  switch (pair) {
    case 'python->rust':
    case 'rust->python':
      return 'PyO3 / C-ABI FFI Bridge';
    case 'python->go':
    case 'go->python':
      return 'gRPC / Cgo Shared Memory Bridge';
    case 'go->rust':
    case 'rust->go':
      return 'Cgo / C-ABI Zero-Copy FFI';
    case 'dart->ts':
    case 'ts->dart':
      return 'Dart Isolate / JSI Interop Bridge';
    case 'ts->rust':
    case 'rust->ts':
      return 'N-API / WebAssembly Linear Memory';
    case 'dart->rust':
    case 'rust->dart':
      return 'dart:ffi Native C-ABI Bridge';
    default:
      return `${callerLang.toUpperCase()} → ${calleeLang.toUpperCase()} FFI Bridge`;
  }
}

function buildOptimizationHint(
  fn: ParsedFunction,
  language: BaseLanguageId,
  bigO: BigOClass,
  bottleneckType: BottleneckType,
  hasZeroCopyOrPrealloc: boolean,
  boundaryBridge?: string
): OptimizationHint {
  if (bottleneckType === 'FFI Boundary Marshaling' && boundaryBridge) {
    return {
      title: `Use zero-copy shared buffers across ${boundaryBridge}`,
      impactEstimate: '-79% FFI marshaling overhead · -85% boundary copies',
      explanation: `Cross-language calls from '${fn.name}' serialize or clone heap objects across the ${boundaryBridge}. Passing contiguous C-ABI pointer slices or Arrow/TypedArray views avoids boundary serialization.`,
    };
  }

  if (hasZeroCopyOrPrealloc && bottleneckType === 'Nominal') {
    return {
      title: 'Hot path is well-optimized for target runtime',
      impactEstimate: 'Optimal (~96% hardware efficiency)',
      explanation: `Function '${fn.name}' uses contiguous pre-allocated or unboxed memory structures with minimal allocator churn.`,
    };
  }

  if (language === 'python') {
    if (bottleneckType === 'GIL Contention') {
      return {
        title: 'Eliminate GIL serialization via Polars/SciPy native kernels or Python 3.15t free-threading',
        impactEstimate: '-72% GIL wait · up to 3.7x multi-thread speedup on 3.15t',
        explanation: `'${fn.name}' holds the CPython GIL inside Python loops/UDFs across worker threads. Switch to native Polars expressions / vectorized NumPy-SciPy ops or target free-threaded Python 3.14t/3.15t.`,
        suggestedCodeSnippet: `lazy_frame.with_columns(pl.col("latency_ms").mean().over("shard")).collect(streaming=True)`,
      };
    }
    if (bigO === 'O(n²)') {
      return {
        title: 'Replace nested linear scan / string concat with O(1) dict or vectorized column ops',
        impactEstimate: '-68% CPU time · -74% PyObject heap churn',
        explanation: `Nested iteration inside '${fn.name}' triggers quadratic CPython bytecode dispatch and repeated PyUnicode/PyList reallocations.`,
        suggestedCodeSnippet: `frequencies[token] = frequencies.get(token, 0) + 1`,
      };
    }
    return {
      title: 'Use Polars lazy plans, NumPy views, or generator expressions',
      impactEstimate: '-35% memory allocations',
      explanation: `Avoid intermediate dict() / list() copies inside '${fn.name}' to reduce CPython reference counting overhead.`,
    };
  }

  if (language === 'rust') {
    if (bottleneckType === 'Sync/Lock Contention') {
      return {
        title: 'Drop MutexGuard before .await and offload CPU work to tokio::task::spawn_blocking',
        impactEstimate: '-81% tail p99 latency · +2.9x Tokio worker throughput',
        explanation: `'${fn.name}' holds a synchronous Mutex across async boundaries or blocks a Tokio runtime thread. Scope the guard tightly or use RwLock/DashMap + spawn_blocking.`,
      };
    }
    if (bottleneckType === 'Allocation Heavy' || bottleneckType === 'Memory Bound') {
      return {
        title: 'Eliminate heap .clone() / .to_string() with zero-copy &str slices and Vec::with_capacity',
        impactEstimate: '-82% heap allocations · -61% CPU cycles',
        explanation: `'${fn.name}' allocates owned Strings/Vecs inside a loop. Borrowing slices (&'a str) and pre-reserving capacity eliminates allocator syscalls.`,
        suggestedCodeSnippet: `let mut items = Vec::with_capacity(expected_len);`,
      };
    }
    return {
      title: 'Precompute loop-invariant reciprocals & align struct layout',
      impactEstimate: '-28% L1 cache misses',
      explanation: `Hoist floating-point divisions outside inner axis loops and use contiguous slices (&[Aabb]) for hardware prefetching.`,
    };
  }

  if (language === 'go') {
    if (bottleneckType === 'Sync/Lock Contention') {
      return {
        title: 'Batch updates locally before acquiring sync.Mutex',
        impactEstimate: '-76% lock contention · +3.1x throughput',
        explanation: `Acquiring sync.Mutex on every call to '${fn.name}' serializes goroutines. Accumulate into a thread-local map first.`,
      };
    }
    return {
      title: 'Avoid interface{} heap escapes and pre-size slice capacities',
      impactEstimate: '-64% GC mark-sweep pressure',
      explanation: `Dynamic map[string]interface{} and unreserved append() force values onto the Go heap. Use concrete structs and make([]T, 0, cap).`,
    };
  }

  if (language === 'ts') {
    if (bigO === 'O(n²)' || bottleneckType === 'Allocation Heavy') {
      return {
        title: 'Index keys in a Map and eliminate spread ({ ...acc }) object cloning',
        impactEstimate: '-71% V8 GC pauses · -64% CPU time',
        explanation: `Using Array.prototype.find() inside a loop combined with object spread cloning creates thousands of short-lived V8 nursery objects.`,
      };
    }
    return {
      title: 'Switch from boxed number[] arrays to Uint32Array views',
      impactEstimate: '-78% heap memory · +2.4x JIT throughput',
      explanation: `Operate directly on TypedArray buffers in '${fn.name}' to allow V8 TurboFan to emit unboxed SIMD/ALU instructions.`,
    };
  }

  return {
    title: 'Use flat Float64List (dart:typed_data) instead of boxed List<Map>',
    impactEstimate: '-80% Isolate Scavenger GC time · -55% frame latency',
    explanation: `Boxed Map/List allocations per element inside '${fn.name}' saturate the Dart VM young-space scavenger and cause pointer-chasing cache misses.`,
  };
}

function detectPythonEcosystem(code: string): string[] {
  const libs: string[] = [];
  if (/\blitestar\b/i.test(code)) libs.push('Litestar');
  if (/\bfastapi\b/i.test(code)) libs.push('FastAPI');
  if (/\bpolars\b|\bpl\./.test(code)) libs.push('Polars');
  if (/\bpandas\b|\bpd\.|\.iterrows\(/.test(code)) libs.push('Pandas');
  if (/\bscipy\b|\bsavgol_filter\b|\bcsr_matrix\b/.test(code)) libs.push('SciPy');
  if (/\bnumpy\b|\bnp\./.test(code)) libs.push('NumPy');
  if (/ThreadPoolExecutor|threading\./.test(code)) libs.push('threading');
  if (libs.length === 0) libs.push('CPython stdlib');
  return libs;
}

/**
 * Runs a complete multi-language performance profile and benchmark analysis on source code.
 */
export function runCodeProfiler(params: {
  code: string;
  language: LanguageId;
  iterations: number;
  inputScaleN: number;
  presetId?: string;
  pythonVersion?: PythonRuntimeVersion;
  threadCount?: number;
}): ProfileReport {
  const {
    code,
    language,
    iterations,
    inputScaleN,
    presetId = 'custom',
    pythonVersion = DEFAULT_PYTHON_VERSION,
    threadCount = 4,
  } = params;
  const pySpec = PYTHON_RUNTIMES[pythonVersion] ?? PYTHON_RUNTIMES[DEFAULT_PYTHON_VERSION];
  const effectiveThreads = Math.min(8, Math.max(1, Math.round(threadCount)));
  const topLangMeta = LANGUAGES[language];
  const sourceLines = code.split(/\r?\n/);
  const parsedFunctions = extractFunctions(code, language);
  const allFnNames = parsedFunctions.map((f) => f.name);

  const analyzedMap = new Map<
    string,
    ReturnType<typeof analyzeFunctionLines> & { parsed: ParsedFunction }
  >();

  for (const fn of parsedFunctions) {
    const analysis = analyzeFunctionLines(fn, allFnNames, fn.language);
    analyzedMap.set(fn.name, { ...analysis, parsed: fn });
  }

  const incomingCallers = new Map<string, Set<string>>();
  const outgoingCallees = new Map<string, Map<string, number>>();

  for (const fnName of allFnNames) {
    incomingCallers.set(fnName, new Set());
    outgoingCallees.set(fnName, new Map());
  }

  for (const [fnName, info] of analyzedMap.entries()) {
    for (const line of info.lines) {
      for (const callee of line.calledFunctions) {
        if (analyzedMap.has(callee)) {
          incomingCallers.get(callee)!.add(fnName);
          const weight = Math.max(
            1,
            Math.round(Math.pow(Math.max(2, inputScaleN / 220), line.loopDepthAtLine))
          );
          const prev = outgoingCallees.get(fnName)!.get(callee) ?? 0;
          outgoingCallees.get(fnName)!.set(callee, prev + weight);
        }
      }
    }
  }

  let rootFunctions = allFnNames.filter((name) => incomingCallers.get(name)!.size === 0);
  if (rootFunctions.length === 0 && allFnNames.length > 0) {
    rootFunctions = [allFnNames[0]];
  }

  const callCounts = new Map<string, number>();
  for (const name of allFnNames) {
    callCounts.set(name, 0);
  }
  for (const root of rootFunctions) {
    callCounts.set(root, iterations);
  }

  for (let pass = 0; pass < Math.min(allFnNames.length + 1, 6); pass++) {
    for (const caller of allFnNames) {
      const callerCalls = callCounts.get(caller) ?? iterations;
      const callees = outgoingCallees.get(caller)!;
      for (const [callee, mult] of callees.entries()) {
        const current = callCounts.get(callee) ?? 0;
        const projected = callerCalls * mult;
        if (projected > current) {
          callCounts.set(callee, projected);
        }
      }
    }
  }

  for (const name of allFnNames) {
    if ((callCounts.get(name) ?? 0) === 0) {
      callCounts.set(name, iterations);
    }
  }

  const scaleFactor = Math.max(0.25, inputScaleN / 500);
  const iterFactor = Math.max(0.1, iterations / 1000);

  const rawSelfTimesUs = new Map<string, number>();
  const rawFfiOverheadsUs = new Map<string, number>();
  const fnBoundaryBridge = new Map<string, string>();
  const rawSelfHeapBytes = new Map<string, number>();
  const rawAllocsPerOp = new Map<string, number>();
  const fnHotLines = new Map<string, HotLineMetric[]>();
  const fnBigO = new Map<string, BigOClass>();

  let totalFfiOverheadUs = 0;
  let crossLanguageCallsCount = 0;

  for (const [fnName, info] of analyzedMap.entries()) {
    const fnLangMeta = LANGUAGES[info.parsed.language];
    const bigO = estimateBigO(info.maxLoopDepth, info.hasLogarithmicPattern, info.isRecursive);
    fnBigO.set(fnName, bigO);

    let fnCycles = fnLangMeta.baseOverheadNs * 0.4;
    let fnBytesPerCall = 0;
    let fnAllocsCountPerCall = 0;
    const lineMetrics: { line: number; code: string; rawCpu: number; allocBytes: number; note: string }[] = [];

    for (const line of info.lines) {
      const loopMultiplier =
        line.loopDepthAtLine === 0
          ? 1
          : line.loopDepthAtLine === 1
          ? 12 * scaleFactor
          : Math.pow(11 * scaleFactor, line.loopDepthAtLine) * (info.hasLogarithmicPattern ? 0.28 : 1);

      const lineCpu = line.cpuCyclesPerExec * loopMultiplier * (line.isOptimizedConstruct ? 0.55 : 1);
      const lineBytes = line.allocBytesPerExec * loopMultiplier * fnLangMeta.allocCostBytesMultiplier;
      const lineAllocs = line.allocCountPerExec * loopMultiplier;

      fnCycles += lineCpu;
      fnBytesPerCall += lineBytes;
      fnAllocsCountPerCall += lineAllocs;

      lineMetrics.push({
        line: line.lineNumber,
        code: line.code,
        rawCpu: lineCpu,
        allocBytes: Math.round(lineBytes),
        note: line.note,
      });
    }

    const calls = callCounts.get(fnName) ?? iterations;

    // Check if this function invokes a function in a DIFFERENT language (Cross-Language FFI boundary)
    let fnFfiUs = 0;
    const callees = outgoingCallees.get(fnName)!;
    for (const [calleeName] of callees.entries()) {
      const calleeInfo = analyzedMap.get(calleeName);
      if (calleeInfo && calleeInfo.parsed.language !== info.parsed.language) {
        const bridgeName = describeCrossLanguageBridge(
          info.parsed.language,
          calleeInfo.parsed.language
        );
        fnBoundaryBridge.set(fnName, bridgeName);
        const calleeCalls = callCounts.get(calleeName) ?? calls;
        crossLanguageCallsCount += calleeCalls;
        const perCallMarshalingUs = info.hasZeroCopyOrPrealloc ? 0.85 : 6.4;
        fnFfiUs += Math.round(calleeCalls * perCallMarshalingUs * scaleFactor * 0.5);
      }
    }

    totalFfiOverheadUs += fnFfiUs;
    rawFfiOverheadsUs.set(fnName, fnFfiUs);

    // Apply Python runtime version (3.12-3.15t) JIT and free-threaded multi-core scaling
    let pythonRuntimeScale = 1.0;
    if (info.parsed.language === 'python') {
      const releasesMostlyGil = info.releasesGilCount > info.holdsGilCount;
      if (pySpec.isFreeThreaded) {
        // Free-threaded 3.13t/3.14t/3.15t unlocks real multi-core scaling across threads
        const parallelFactor =
          1 + (effectiveThreads - 1) * pySpec.maxThreadScalingEfficiency;
        pythonRuntimeScale = pySpec.singleThreadCostMultiplier / Math.max(1, parallelFactor * 0.62);
      } else {
        // Non-free-threaded GIL Python: C-extensions (Polars/SciPy/NumPy) release the GIL,
        // while pure-Python loops serialize and incur GIL contention penalty under >1 threads
        if (releasesMostlyGil) {
          const cExtSpeedup = 1 + (effectiveThreads - 1) * 0.58;
          pythonRuntimeScale = pySpec.singleThreadCostMultiplier / cExtSpeedup;
        } else {
          const gilContentionPenalty =
            effectiveThreads > 1 ? 1 + (effectiveThreads - 1) * 0.085 : 1.0;
          pythonRuntimeScale = pySpec.singleThreadCostMultiplier * gilContentionPenalty;
        }
      }
    }

    const selfTimeUs =
      Math.max(
        12,
        Math.round(
          fnCycles *
            (calls / Math.max(1, iterations)) *
            iterFactor *
            (fnLangMeta.baseOverheadNs / 45) *
            pythonRuntimeScale
        )
      ) + fnFfiUs;

    const totalHeapBytes = Math.round(fnBytesPerCall * Math.sqrt(calls / 10));

    rawSelfTimesUs.set(fnName, selfTimeUs);
    rawSelfHeapBytes.set(fnName, totalHeapBytes);
    rawAllocsPerOp.set(fnName, Number(Math.max(0, fnAllocsCountPerCall).toFixed(1)));

    const totalLineCpu = Math.max(1, lineMetrics.reduce((acc, l) => acc + l.rawCpu, 0));
    const sortedHotLines: HotLineMetric[] = lineMetrics
      .sort((a, b) => b.rawCpu - a.rawCpu)
      .slice(0, 4)
      .map((l) => ({
        line: l.line,
        code: l.code,
        cpuSharePct: Number(((l.rawCpu / totalLineCpu) * 100).toFixed(1)),
        allocBytes: l.allocBytes,
        note: l.note,
      }));

    fnHotLines.set(fnName, sortedHotLines);
  }

  const totalTimesUs = new Map<string, number>();
  function computeCumulativeTime(fnName: string, visited: Set<string>): number {
    if (totalTimesUs.has(fnName)) return totalTimesUs.get(fnName)!;
    if (visited.has(fnName)) return rawSelfTimesUs.get(fnName) ?? 10;

    visited.add(fnName);
    let total = rawSelfTimesUs.get(fnName) ?? 10;
    const callees = outgoingCallees.get(fnName);
    if (callees) {
      for (const [callee] of callees.entries()) {
        const calleeIncomingCount = Math.max(1, incomingCallers.get(callee)?.size ?? 1);
        total += Math.round(computeCumulativeTime(callee, new Set(visited)) / calleeIncomingCount);
      }
    }
    totalTimesUs.set(fnName, total);
    return total;
  }

  for (const name of allFnNames) {
    computeCumulativeTime(name, new Set());
  }

  const grandTotalSelfTimeUs = Math.max(
    1,
    Array.from(rawSelfTimesUs.values()).reduce((a, b) => a + b, 0)
  );
  const grandTotalHeapBytes = Array.from(rawSelfHeapBytes.values()).reduce((a, b) => a + b, 0);

  const functionMetrics: FunctionMetric[] = allFnNames.map((fnName, index) => {
    const info = analyzedMap.get(fnName)!;
    const fnLang = info.parsed.language;
    const fnLangMeta = LANGUAGES[fnLang];
    const calls = callCounts.get(fnName)!;
    const selfTimeUs = rawSelfTimesUs.get(fnName)!;
    const ffiOverheadUs = rawFfiOverheadsUs.get(fnName) ?? 0;
    const boundaryBridge = fnBoundaryBridge.get(fnName);
    const totalTimeUs = Math.max(selfTimeUs, totalTimesUs.get(fnName)!);
    const cpuPercent = Number(((selfTimeUs / grandTotalSelfTimeUs) * 100).toFixed(1));
    const totalCpuPercent = Number(Math.min(100, (totalTimeUs / grandTotalSelfTimeUs) * 100).toFixed(1));

    const selfHeapBytes = rawSelfHeapBytes.get(fnName)!;
    const memoryPercent =
      grandTotalHeapBytes > 0
        ? Number(((selfHeapBytes / grandTotalHeapBytes) * 100).toFixed(1))
        : 0;
    const bytesPerCall = calls > 0 ? Math.round(selfHeapBytes / Math.sqrt(calls)) : 0;
    const allocsPerOp = rawAllocsPerOp.get(fnName)!;
    const bigO = fnBigO.get(fnName)!;

    const avgLatencyUs = Number(Math.max(0.05, (selfTimeUs / Math.max(1, calls)) * 100).toFixed(2));
    const latencyMinUs = Number((avgLatencyUs * 0.62).toFixed(2));
    const latencyP50Us = Number((avgLatencyUs * 0.94).toFixed(2));
    const latencyP95Us = Number((avgLatencyUs * (info.hasLockContention ? 2.45 : 1.58)).toFixed(2));
    const latencyP99Us = Number((avgLatencyUs * (info.hasLockContention ? 3.8 : 2.15)).toFixed(2));
    const latencyMaxUs = Number((latencyP99Us * 1.42).toFixed(2));

    let bottleneckType: BottleneckType = 'Nominal';
    const isGilContendedPython =
      fnLang === 'python' &&
      !pySpec.isFreeThreaded &&
      effectiveThreads > 1 &&
      (info.usesThreading || (info.holdsGilCount >= 2 && info.releasesGilCount === 0 && (info.maxLoopDepth >= 1 || info.isAsyncHandler)));

    if (info.hasLockContention) {
      bottleneckType = 'Sync/Lock Contention';
    } else if (isGilContendedPython) {
      bottleneckType = 'GIL Contention';
    } else if (ffiOverheadUs > selfTimeUs * 0.25 && !info.hasZeroCopyOrPrealloc) {
      bottleneckType = 'FFI Boundary Marshaling';
    } else if (allocsPerOp >= 18 || (memoryPercent >= 42 && selfHeapBytes > 45000)) {
      bottleneckType = 'Allocation Heavy';
    } else if (cpuPercent >= 38 || bigO === 'O(n²)' || bigO === 'O(n³)' || bigO === 'O(2^n)') {
      bottleneckType = 'CPU Bound';
    } else if (memoryPercent >= 30 && selfHeapBytes > 25000) {
      bottleneckType = 'Memory Bound';
    }

    const gcPressureScore = fnLangMeta.hasGarbageCollector
      ? Math.min(99, Math.round(allocsPerOp * 2.2 + memoryPercent * 0.45))
      : Math.min(99, Math.round(allocsPerOp * 1.6));

    const spaceComplexity: BigOClass =
      allocsPerOp > 35 && bigO === 'O(n²)'
        ? 'O(n²)'
        : allocsPerOp > 2
        ? 'O(n)'
        : 'O(1)';

    const calleesList = Array.from(outgoingCallees.get(fnName)!.entries()).map(([calleeName]) => {
      const calleeTotal = totalTimesUs.get(calleeName) ?? 1;
      const calleeLang = analyzedMap.get(calleeName)?.parsed.language ?? fnLang;
      return {
        name: calleeName,
        callCount: callCounts.get(calleeName) ?? iterations,
        timeContributionPct: Number(Math.min(95, (calleeTotal / Math.max(1, totalTimeUs)) * 100).toFixed(1)),
        isCrossLanguage: calleeLang !== fnLang,
      };
    });

    const callersList = Array.from(incomingCallers.get(fnName)!).map((callerName) => {
      const callerLang = analyzedMap.get(callerName)?.parsed.language ?? fnLang;
      return {
        name: callerName,
        callCount: callCounts.get(callerName) ?? iterations,
        isCrossLanguage: callerLang !== fnLang,
      };
    });

    return {
      id: `fn-${index}-${fnName}`,
      name: fnName,
      language: fnLang,
      boundaryBridge,
      ffiOverheadUs,
      signature: info.parsed.signature,
      startLine: info.parsed.startLine,
      endLine: info.parsed.endLine,
      calls,
      selfTimeUs,
      totalTimeUs,
      cpuPercent,
      totalCpuPercent,
      latencyMinUs,
      latencyAvgUs: avgLatencyUs,
      latencyP50Us,
      latencyP95Us,
      latencyP99Us,
      latencyMaxUs,
      selfHeapBytes,
      bytesPerCall,
      peakRetainedBytes: Math.round(selfHeapBytes * (fnLangMeta.hasGarbageCollector ? 0.68 : 0.35)),
      allocsPerOp,
      stackBytesPerCall: 64 + info.maxLoopDepth * 32 + info.cyclomaticComplexity * 16,
      memoryPercent,
      gcPressureScore,
      cyclomaticComplexity: info.cyclomaticComplexity,
      estimatedBigO: bigO,
      spaceComplexity,
      branchMispredictRate: Number(Math.min(18.5, 0.8 + info.cyclomaticComplexity * 0.65).toFixed(1)),
      cacheMissRate: Number(
        Math.min(34.0, (info.hasZeroCopyOrPrealloc ? 1.4 : 4.8) + allocsPerOp * 0.25).toFixed(1)
      ),
      instructionsPerCycle: Number(
        Math.max(0.6, (info.hasZeroCopyOrPrealloc ? 2.85 : 1.75) - (info.hasLockContention ? 0.7 : 0)).toFixed(2)
      ),
      bottleneckType,
      callees: calleesList,
      callers: callersList,
      hotLines: fnHotLines.get(fnName) ?? [],
      optimizationHint: buildOptimizationHint(
        info.parsed,
        fnLang,
        bigO,
        bottleneckType,
        info.hasZeroCopyOrPrealloc,
        boundaryBridge
      ),
    };
  });

  // Compute Per-Language Runtime Breakdown
  const byLanguageMap = new Map<
    BaseLanguageId,
    { count: number; selfTimeUs: number; heapBytes: number; ffiUs: number }
  >();
  for (const fn of functionMetrics) {
    const prev = byLanguageMap.get(fn.language) ?? {
      count: 0,
      selfTimeUs: 0,
      heapBytes: 0,
      ffiUs: 0,
    };
    prev.count += 1;
    prev.selfTimeUs += fn.selfTimeUs;
    prev.heapBytes += fn.selfHeapBytes;
    prev.ffiUs += fn.ffiOverheadUs;
    byLanguageMap.set(fn.language, prev);
  }

  const languageBreakdown: LanguageRuntimeShare[] = Array.from(byLanguageMap.entries())
    .map(([lang, data]) => ({
      language: lang,
      languageName: LANGUAGES[lang].name,
      functionCount: data.count,
      selfTimeUs: data.selfTimeUs,
      cpuSharePct: Number(((data.selfTimeUs / grandTotalSelfTimeUs) * 100).toFixed(1)),
      heapBytes: data.heapBytes,
      heapSharePct:
        grandTotalHeapBytes > 0
          ? Number(((data.heapBytes / grandTotalHeapBytes) * 100).toFixed(1))
          : 0,
      ffiOverheadUs: data.ffiUs,
    }))
    .sort((a, b) => b.selfTimeUs - a.selfTimeUs);

  const sortedFunctions = [...functionMetrics].sort((a, b) => b.selfTimeUs - a.selfTimeUs);
  const fnByName = new Map(functionMetrics.map((f) => [f.name, f]));

  function buildFlameSubtree(
    fnName: string,
    depth: number,
    startOffsetUs: number,
    allocatedDurationUs: number,
    visited: Set<string>
  ): FlameNode {
    const metric = fnByName.get(fnName)!;
    const nextVisited = new Set(visited);
    nextVisited.add(fnName);

    const calleeEntries = Array.from(outgoingCallees.get(fnName)?.keys() ?? []).filter(
      (c) => !nextVisited.has(c) && fnByName.has(c)
    );

    const children: FlameNode[] = [];
    if (calleeEntries.length > 0 && depth < 6) {
      const selfRatio = Math.max(0.15, metric.selfTimeUs / Math.max(1, metric.totalTimeUs));
      const childrenBudgetUs = Math.round(allocatedDurationUs * (1 - selfRatio));
      const totalCalleeWeights = Math.max(
        1,
        calleeEntries.reduce((acc, c) => acc + (fnByName.get(c)?.totalTimeUs ?? 1), 0)
      );

      let childOffsetUs = startOffsetUs + Math.round(allocatedDurationUs * selfRatio * 0.5);
      for (const calleeName of calleeEntries) {
        const calleeMetric = fnByName.get(calleeName)!;
        const shareUs = Math.max(
          8,
          Math.round((childrenBudgetUs * calleeMetric.totalTimeUs) / totalCalleeWeights)
        );
        children.push(
          buildFlameSubtree(calleeName, depth + 1, childOffsetUs, shareUs, nextVisited)
        );
        childOffsetUs += shareUs;
      }
    }

    return {
      id: `flame-${depth}-${fnName}-${startOffsetUs}`,
      name: fnName,
      language: metric.language,
      functionId: metric.id,
      depth,
      startOffsetUs,
      durationUs: Math.max(10, allocatedDurationUs),
      selfTimeUs: metric.selfTimeUs,
      heapBytes: metric.selfHeapBytes,
      calls: metric.calls,
      bottleneckType: metric.bottleneckType,
      children,
    };
  }

  let rootCursorUs = 0;
  const rootChildren: FlameNode[] = [];
  const rootWeightsTotal = Math.max(
    1,
    rootFunctions.reduce((acc, r) => acc + (fnByName.get(r)?.totalTimeUs ?? 1), 0)
  );

  for (const rName of rootFunctions) {
    const rMetric = fnByName.get(rName);
    if (!rMetric) continue;
    const shareUs = Math.max(
      20,
      Math.round((grandTotalSelfTimeUs * rMetric.totalTimeUs) / rootWeightsTotal)
    );
    rootChildren.push(buildFlameSubtree(rName, 1, rootCursorUs, shareUs, new Set()));
    rootCursorUs += shareUs;
  }

  const flameGraph: FlameNode = {
    id: 'flame-root',
    name: `${topLangMeta.shortName} Benchmark Root (${iterations.toLocaleString()} iterations)`,
    language: sortedFunctions[0]?.language ?? 'python',
    functionId: sortedFunctions[0]?.id ?? 'root',
    depth: 0,
    startOffsetUs: 0,
    durationUs: Math.max(rootCursorUs, grandTotalSelfTimeUs),
    selfTimeUs: 0,
    heapBytes: grandTotalHeapBytes,
    calls: iterations,
    bottleneckType: sortedFunctions[0]?.bottleneckType ?? 'Nominal',
    children: rootChildren,
  };

  const timeline: TimelineSample[] = [];
  const gcTraceEvents: GcTraceEvent[] = [];
  const sampleCount = 24;
  const totalMs = grandTotalSelfTimeUs / 1000;
  const peakHeapBytes = Math.round(
    Math.max(16384, grandTotalHeapBytes * (topLangMeta.hasGarbageCollector ? 0.72 : 0.42))
  );
  let gcPauseTotalUs = 0;
  let gcCycles = 0;

  const collectorArchMap: Record<LanguageId, string> = {
    python: `${pySpec.label}  -  ${pySpec.memoryModel}`,
    rust: 'Zero-GC Deterministic Ownership & RAII Scope Drop Deallocator',
    go: 'Go 1.24 Concurrent Tri-Color Mark & Sweep with Pacer Assist',
    ts: 'V8 Orinoco / Hermes Generational Scavenger (Nursery) + Concurrent Major Mark-Compact',
    dart: 'Dart 3.6 Generational New-Space Parallel Scavenger + Concurrent Mark-Sweep',
    polyglot: `Hybrid Multi-Runtime Collector (${pySpec.label} + Go Tri-Color + V8/Dart + Rust RAII)`,
  };

  // Identify top allocation-producing GC functions to attribute GC sweep triggers
  const gcEligibleFunctions = sortedFunctions
    .filter((f) => LANGUAGES[f.language]?.hasGarbageCollector)
    .sort((a, b) => b.selfHeapBytes - a.selfHeapBytes);

  const phaseByLangAndCycle = (lang: BaseLanguageId, cycleNum: number): GcCollectionPhase => {
    if (lang === 'python') {
      return cycleNum === 2 ? 'Reference Cycle Collection' : 'Nursery Scavenge (Minor)';
    }
    if (lang === 'go') {
      return cycleNum === 3 ? 'Stop-The-World Compact (Major)' : 'Concurrent Mark & Sweep';
    }
    // ts or dart
    return cycleNum === 3 ? 'Stop-The-World Compact (Major)' : 'Nursery Scavenge (Minor)';
  };

  const triggerReasonByLang = (lang: BaseLanguageId, fnName: string): string => {
    switch (lang) {
      case 'python':
        return `Gen-0 container threshold (700 PyObjects) crossed during ${fnName}() list/dict allocations`;
      case 'go':
        return `GOGC=100 heap growth target reached via heap-escaped allocations in ${fnName}()`;
      case 'ts':
        return `V8 New-Space semi-space nursery filled by transient object/closure churn in ${fnName}()`;
      case 'dart':
        return `Dart Isolate New-Spacebump pointer limit reached inside ${fnName}()`;
      default:
        return `Heap watermark threshold crossed in ${fnName}()`;
    }
  };

  for (let s = 0; s < sampleCount; s++) {
    const progress = s / (sampleCount - 1);
    const activeIdx = Math.min(
      sortedFunctions.length - 1,
      Math.floor(progress * sortedFunctions.length)
    );
    const activeFn = sortedFunctions[activeIdx] ?? sortedFunctions[0];

    const isGcSweepPoint =
      topLangMeta.hasGarbageCollector &&
      grandTotalHeapBytes > 4096 &&
      (s === 7 ||
        (grandTotalHeapBytes > 64000 && s === 15) ||
        (grandTotalHeapBytes > 120000 && s === 21));

    if (isGcSweepPoint) {
      gcCycles++;
    }

    const gcPauseUs = isGcSweepPoint
      ? Math.max(
          18,
          Math.round((grandTotalHeapBytes / 1024) * (language === 'go' ? 0.35 : 1.15))
        )
      : 0;
    gcPauseTotalUs += gcPauseUs;

    const sawtoothPhase = topLangMeta.hasGarbageCollector
      ? 0.45 + 0.55 * ((s % 8) / 7)
      : 0.78 + 0.14 * Math.sin(progress * Math.PI);

    const heapUsedKb = Number(((peakHeapBytes / 1024) * sawtoothPhase).toFixed(1));
    const timestampMs = Number((progress * totalMs).toFixed(2));

    if (isGcSweepPoint) {
      const triggerFn =
        gcEligibleFunctions[(gcCycles - 1) % Math.max(1, gcEligibleFunctions.length)] ??
        activeFn;
      const triggerLang: BaseLanguageId = triggerFn?.language ?? 'python';
      const heapBeforeKb = Number(
        Math.max(heapUsedKb, (peakHeapBytes / 1024) * (0.86 + (gcCycles % 2) * 0.09)).toFixed(1)
      );
      const reclaimRatio =
        triggerLang === 'go' ? 0.54 : triggerLang === 'python' ? 0.62 : 0.68;
      const reclaimedKb = Number(Math.max(4.2, heapBeforeKb * reclaimRatio).toFixed(1));
      const heapAfterKb = Number(Math.max(4.0, heapBeforeKb - reclaimedKb).toFixed(1));
      const survivalRatePct = Number(
        Math.min(85, Math.max(12, (heapAfterKb / Math.max(1, heapBeforeKb)) * 100)).toFixed(1)
      );

      gcTraceEvents.push({
        id: `gc-cycle-${gcCycles}`,
        cycleNumber: gcCycles,
        sampleIndex: s,
        timestampMs,
        collectorName: collectorArchMap[triggerLang],
        phase: phaseByLangAndCycle(triggerLang, gcCycles),
        triggerFunction: triggerFn?.name ?? 'main_entry',
        language: triggerLang,
        pauseDurationUs: gcPauseUs,
        heapBeforeKb,
        heapAfterKb,
        reclaimedKb,
        survivalRatePct,
        allocationTriggerReason: triggerReasonByLang(
          triggerLang,
          triggerFn?.name ?? 'main_entry'
        ),
      });
    }

    const cpuUtilizationPct = Number(
      Math.min(
        99.4,
        Math.max(
          24.0,
          72 +
            (activeFn?.bottleneckType === 'CPU Bound' ? 21 : 6) -
            (activeFn?.bottleneckType === 'Sync/Lock Contention' ? 28 : 0) +
            Math.sin(s * 1.3) * 4.5
        )
      ).toFixed(1)
    );

    timeline.push({
      timestampMs,
      cpuUtilizationPct,
      heapUsedKb,
      stackDepth: Math.max(2, 2 + (s % 4)),
      allocRateKbPerMs: Number(
        Math.max(
          0.2,
          (grandTotalHeapBytes / 1024 / Math.max(0.5, totalMs)) * (0.8 + 0.4 * Math.cos(s))
        ).toFixed(2)
      ),
      gcPauseUs,
      activeFunction: activeFn?.name ?? 'main_entry',
    });
  }

  const totalReclaimedBytes = Math.round(
    gcTraceEvents.reduce((acc, ev) => acc + ev.reclaimedKb * 1024, 0)
  );
  const nurseryAllocatedBytes = topLangMeta.hasGarbageCollector
    ? Math.round(grandTotalHeapBytes * 0.82)
    : 0;
  const oldGenPromotedBytes = topLangMeta.hasGarbageCollector
    ? Math.round(grandTotalHeapBytes * 0.18)
    : 0;
  const maxPauseUs =
    gcTraceEvents.length > 0
      ? Math.max(...gcTraceEvents.map((e) => e.pauseDurationUs))
      : 0;
  const avgPauseUs =
    gcTraceEvents.length > 0 ? Math.round(gcPauseTotalUs / gcTraceEvents.length) : 0;
  const gcCpuOverheadPct = topLangMeta.hasGarbageCollector
    ? Number(
        Math.min(
          45,
          ((gcPauseTotalUs * 1.35) / Math.max(1, grandTotalSelfTimeUs)) * 100
        ).toFixed(2)
      )
    : 0;
  const allocationRateMbPerSec = Number(
    (
      grandTotalHeapBytes /
      (1024 * 1024) /
      Math.max(0.0001, grandTotalSelfTimeUs / 1_000_000)
    ).toFixed(1)
  );

  const gcSummary: GcTelemetrySummary = {
    isGarbageCollected: topLangMeta.hasGarbageCollector,
    collectorArchitecture: collectorArchMap[language],
    nurseryAllocatedBytes,
    oldGenPromotedBytes,
    totalReclaimedBytes,
    gcCpuOverheadPct,
    maxPauseUs,
    avgPauseUs,
    allocationRateMbPerSec,
  };

  const bigOOrder: BigOClass[] = [
    'O(1)',
    'O(log n)',
    'O(n)',
    'O(n log n)',
    'O(n²)',
    'O(n³)',
    'O(2^n)',
  ];
  let dominantBigO: BigOClass = 'O(1)';
  for (const fn of functionMetrics) {
    if (bigOOrder.indexOf(fn.estimatedBigO) > bigOOrder.indexOf(dominantBigO)) {
      dominantBigO = fn.estimatedBigO;
    }
  }

  const dominantSpaceBigO: BigOClass = functionMetrics.some((f) => f.spaceComplexity === 'O(n²)')
    ? 'O(n²)'
    : functionMetrics.some((f) => f.spaceComplexity === 'O(n)')
    ? 'O(n)'
    : 'O(1)';

  const testSizes = [250, 500, 1000, 2500, 5000];
  const baseN = Math.max(100, inputScaleN);
  const scalingCurve: ScalingPoint[] = testSizes.map((n) => {
    const ratio = n / baseN;
    let timeMultiplier = ratio;
    if (dominantBigO === 'O(1)') timeMultiplier = 1;
    else if (dominantBigO === 'O(log n)') timeMultiplier = Math.log2(n) / Math.log2(baseN);
    else if (dominantBigO === 'O(n)') timeMultiplier = ratio;
    else if (dominantBigO === 'O(n log n)') {
      timeMultiplier = ratio * (Math.log2(n) / Math.log2(baseN));
    } else if (dominantBigO === 'O(n²)') {
      timeMultiplier = ratio * ratio;
    } else {
      timeMultiplier = Math.pow(ratio, 2.5);
    }

    const projectedTimeUs = Math.max(15, Math.round(grandTotalSelfTimeUs * timeMultiplier));
    const projectedHeapKb = Number(
      Math.max(
        8,
        (peakHeapBytes / 1024) * (dominantSpaceBigO === 'O(1)' ? 1.05 : ratio)
      ).toFixed(1)
    );
    const opsPerSec = Math.round(iterations / (projectedTimeUs / 1_000_000));

    return {
      inputSizeN: n,
      totalTimeUs: projectedTimeUs,
      peakHeapKb: projectedHeapKb,
      opsPerSec,
    };
  });

  const totalAllocationsCount = Math.round(
    functionMetrics.reduce((acc, f) => acc + f.allocsPerOp * Math.sqrt(f.calls), 0)
  );
  const throughputOpsPerSec = Math.round(
    iterations / Math.max(0.00001, grandTotalSelfTimeUs / 1_000_000)
  );

  // Build Python Threading & GIL Bottleneck Telemetry whenever Python is active
  const pythonFunctions = sortedFunctions.filter((f) => f.language === 'python');
  let gilTelemetry: GilTelemetrySummary | undefined;

  if (language === 'python' || pythonFunctions.length > 0) {
    const detectedEcosystem = detectPythonEcosystem(code);
    const totalPyTimeUs = Math.max(
      1,
      pythonFunctions.reduce((acc, f) => acc + f.selfTimeUs, 0)
    );

    let totalHoldsSignals = 0;
    let totalReleaseSignals = 0;
    for (const fn of pythonFunctions) {
      const info = analyzedMap.get(fn.name);
      if (info) {
        totalHoldsSignals += info.holdsGilCount;
        totalReleaseSignals += info.releasesGilCount;
      }
    }

    const cExtRatio =
      totalHoldsSignals + totalReleaseSignals > 0
        ? totalReleaseSignals / (totalHoldsSignals + totalReleaseSignals)
        : 0.12;
    const cExtensionReleasePct = Number(Math.min(92, Math.max(4, cExtRatio * 100)).toFixed(1));

    const gilEnabled = !pySpec.isFreeThreaded;
    const gilHoldPct = gilEnabled
      ? Number(
          Math.min(
            96,
            Math.max(8, (100 - cExtensionReleasePct) * (effectiveThreads > 1 ? 0.94 : 0.78))
          ).toFixed(1)
        )
      : 0;

    const gilWaitShare =
      gilEnabled && effectiveThreads > 1
        ? Math.min(0.76, ((effectiveThreads - 1) / effectiveThreads) * (gilHoldPct / 100) * 0.88)
        : 0;
    const gilWaitTimeUs = Math.round(totalPyTimeUs * gilWaitShare);
    const gilContentionEvents =
      gilEnabled && effectiveThreads > 1
        ? Math.max(
            4,
            Math.round(
              (totalPyTimeUs / Math.max(1000, pySpec.gilSwitchIntervalMs * 1000)) *
                effectiveThreads *
                (gilHoldPct / 100)
            )
          )
        : 0;

    const parallelSpeedupFactor =
      effectiveThreads === 1
        ? 1.0
        : gilEnabled
        ? Number(
            (
              1 +
              (effectiveThreads - 1) *
                Math.min(0.82, 0.08 + (cExtensionReleasePct / 100) * 0.72)
            ).toFixed(2)
          )
        : Number(
            (1 + (effectiveThreads - 1) * pySpec.maxThreadScalingEfficiency).toFixed(2)
          );

    const projectedFreeThreadedSpeedup =
      effectiveThreads === 1
        ? 1.0
        : Number((1 + (effectiveThreads - 1) * PYTHON_RUNTIMES['3.15t'].maxThreadScalingEfficiency).toFixed(2));

    const criticalSectionOverheadPct = pySpec.isFreeThreaded
      ? Number(Math.min(7.5, 1.1 + effectiveThreads * 0.45).toFixed(1))
      : 0;

    const threads: ThreadGilBreakdown[] = Array.from({ length: effectiveThreads }, (_, idx) => {
      const assignedFn =
        pythonFunctions[idx % Math.max(1, pythonFunctions.length)]?.name ?? 'main_entry';
      const role =
        idx === 0
          ? detectedEcosystem.includes('Litestar') || detectedEcosystem.includes('FastAPI')
            ? 'ASGI Event Loop (Main)'
            : 'Main Interpreter Thread'
          : `Worker Thread-${idx}`;

      if (!gilEnabled) {
        const cExtPct = Number(Math.min(68, cExtensionReleasePct * 0.75).toFixed(1));
        const execPct = Number(Math.max(20, 100 - cExtPct - criticalSectionOverheadPct).toFixed(1));
        return {
          threadId: `T${idx}`,
          role,
          executingPythonPct: execPct,
          gilWaitPct: 0,
          cExtensionReleasedPct: Number((100 - execPct).toFixed(1)),
          contextSwitches: Math.max(2, Math.round(iterations / 120) + idx * 3),
          activeFunction: assignedFn,
        };
      }

      // Non-free-threaded GIL contention per thread
      const waitBias = idx === 0 ? 0.75 : 1.08 + (idx % 2) * 0.06;
      const waitPct =
        effectiveThreads === 1
          ? 0
          : Number(Math.min(78, Math.max(4, gilWaitShare * 100 * waitBias)).toFixed(1));
      const cExtPct = Number(Math.min(100 - waitPct - 8, cExtensionReleasePct * 0.7).toFixed(1));
      const execPct = Number(Math.max(8, 100 - waitPct - cExtPct).toFixed(1));

      return {
        threadId: `T${idx}`,
        role,
        executingPythonPct: execPct,
        gilWaitPct: waitPct,
        cExtensionReleasedPct: Number(Math.max(0, 100 - execPct - waitPct).toFixed(1)),
        contextSwitches: Math.max(6, Math.round(gilContentionEvents / effectiveThreads) + idx * 5),
        activeFunction: assignedFn,
      };
    });

    const contentionHotspots: GilContentionHotspot[] = pythonFunctions.slice(0, 4).map((fn) => {
      const info = analyzedMap.get(fn.name);
      const releases = Boolean(info && info.releasesGilCount > info.holdsGilCount);
      const fnHoldPct = !gilEnabled
        ? 0
        : releases
        ? Number(Math.max(6, 22 - (info?.releasesGilCount ?? 1) * 4).toFixed(1))
        : Number(Math.min(96, Math.max(42, 62 + fn.cpuPercent * 0.35)).toFixed(1));
      const fnWaitUs =
        !gilEnabled || effectiveThreads <= 1
          ? 0
          : Math.round(fn.selfTimeUs * (fnHoldPct / 100) * ((effectiveThreads - 1) / effectiveThreads) * 0.72);
      const severity: GilContentionHotspot['severity'] = !gilEnabled
        ? 'Low'
        : fnHoldPct >= 70 && effectiveThreads > 1
        ? 'High'
        : fnHoldPct >= 40 && effectiveThreads > 1
        ? 'Moderate'
        : 'Low';

      const diagnosis = !gilEnabled
        ? `Runs concurrently on ${pySpec.version} (Py_GIL_DISABLED) with biased refcounting and zero GIL serialization.`
        : releases
        ? `Native Polars / NumPy / SciPy C-kernel releases the GIL during heavy array/columnar compute.`
        : info?.isAsyncHandler
        ? `Synchronous Python work inside async endpoint holds the GIL and stalls concurrent ASGI requests.`
        : `Pure-Python loop / UDF bytecode holds the GIL across ${effectiveThreads} threads, serializing workers.`;

      return {
        functionName: fn.name,
        gilHoldPct: fnHoldPct,
        gilWaitUs: fnWaitUs,
        cExtReleasesGil: releases,
        severity,
        diagnosis,
      };
    });

    gilTelemetry = {
      pythonVersion,
      runtimeLabel: pySpec.label,
      isFreeThreaded: pySpec.isFreeThreaded,
      gilEnabled,
      threadCount: effectiveThreads,
      gilHoldPct,
      gilWaitTimeUs,
      gilContentionEvents,
      switchIntervalMs: pySpec.gilSwitchIntervalMs,
      cExtensionReleasePct,
      parallelSpeedupFactor,
      projectedFreeThreadedSpeedup,
      criticalSectionOverheadPct,
      detectedEcosystem,
      threads,
      contentionHotspots,
    };
  }

  return {
    id: `prof-${language}-${Date.now()}`,
    timestamp: new Date().toISOString(),
    language,
    pythonVersion: language === 'python' || pythonFunctions.length > 0 ? pythonVersion : undefined,
    threadCount: language === 'python' || pythonFunctions.length > 0 ? effectiveThreads : undefined,
    presetId,
    iterations,
    inputScaleN,
    totalDurationUs: grandTotalSelfTimeUs,
    peakHeapBytes,
    totalAllocatedBytes: grandTotalHeapBytes,
    totalAllocationsCount,
    throughputOpsPerSec,
    gcPauseTotalUs,
    gcCycles,
    gcTraceEvents,
    gcSummary,
    gilTelemetry,
    totalFfiOverheadUs,
    crossLanguageCallsCount,
    languageBreakdown,
    overallTimeComplexity: dominantBigO,
    overallSpaceComplexity: dominantSpaceBigO,
    functions: sortedFunctions,
    flameGraph,
    timeline,
    scalingCurve,
    sourceLines,
  };
}

/**
 * Compares a baseline ProfileReport against a current ProfileReport and computes percentage deltas.
 */
export function compareProfiles(
  baseline: ProfileReport,
  current: ProfileReport
): ProfileComparison {
  const pctDelta = (baseVal: number, currVal: number): number => {
    if (baseVal === 0 && currVal === 0) return 0;
    if (baseVal === 0) return 100;
    return Number((((currVal - baseVal) / baseVal) * 100).toFixed(1));
  };

  const baseFnMap = new Map(baseline.functions.map((f) => [f.name, f]));
  const currFnMap = new Map(current.functions.map((f) => [f.name, f]));
  const allNames = Array.from(new Set([...baseFnMap.keys(), ...currFnMap.keys()]));

  const functionDiffs: FunctionDiff[] = allNames.map((name) => {
    const b = baseFnMap.get(name);
    const c = currFnMap.get(name);

    if (b && c) {
      const timeDeltaPct = pctDelta(b.selfTimeUs, c.selfTimeUs);
      const heapDeltaPct = pctDelta(b.selfHeapBytes, c.selfHeapBytes);
      let status: FunctionDiff['status'] = 'unchanged';
      if (timeDeltaPct < -3 || heapDeltaPct < -5) status = 'improved';
      else if (timeDeltaPct > 3 || heapDeltaPct > 5) status = 'regressed';

      return {
        name,
        baselineSelfTimeUs: b.selfTimeUs,
        currentSelfTimeUs: c.selfTimeUs,
        timeDeltaPct,
        baselineHeapBytes: b.selfHeapBytes,
        currentHeapBytes: c.selfHeapBytes,
        heapDeltaPct,
        baselineAllocsPerOp: b.allocsPerOp,
        currentAllocsPerOp: c.allocsPerOp,
        status,
      };
    } else if (c) {
      return {
        name,
        baselineSelfTimeUs: 0,
        currentSelfTimeUs: c.selfTimeUs,
        timeDeltaPct: 100,
        baselineHeapBytes: 0,
        currentHeapBytes: c.selfHeapBytes,
        heapDeltaPct: 100,
        baselineAllocsPerOp: 0,
        currentAllocsPerOp: c.allocsPerOp,
        status: 'added',
      };
    } else {
      return {
        name,
        baselineSelfTimeUs: b!.selfTimeUs,
        currentSelfTimeUs: 0,
        timeDeltaPct: -100,
        baselineHeapBytes: b!.selfHeapBytes,
        currentHeapBytes: 0,
        heapDeltaPct: -100,
        baselineAllocsPerOp: b!.allocsPerOp,
        currentAllocsPerOp: 0,
        status: 'removed',
      };
    }
  });

  return {
    totalTimeDeltaPct: pctDelta(baseline.totalDurationUs, current.totalDurationUs),
    peakHeapDeltaPct: pctDelta(baseline.peakHeapBytes, current.peakHeapBytes),
    totalAllocsDeltaPct: pctDelta(baseline.totalAllocationsCount, current.totalAllocationsCount),
    throughputDeltaPct: pctDelta(baseline.throughputOpsPerSec, current.throughputOpsPerSec),
    gcPauseDeltaPct: pctDelta(baseline.gcPauseTotalUs, current.gcPauseTotalUs),
    functionDiffs,
  };
}

/**
 * Formats microseconds into human-readable μs / ms / s with tabular precision.
 */
export function formatDurationUs(us: number): string {
  if (us < 1000) {
    return `${us.toFixed(0)} μs`;
  }
  if (us < 1_000_000) {
    return `${(us / 1000).toFixed(2)} ms`;
  }
  return `${(us / 1_000_000).toFixed(2)} s`;
}

/**
 * Formats byte counts into B / KB / MB.
 */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${Math.round(bytes)} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
