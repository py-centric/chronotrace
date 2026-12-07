export type DiffLineType = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  originalLineNumber: number | null;
  optimizedLineNumber: number | null;
}

export interface CodeDiffResult {
  lines: DiffLine[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

/**
 * Computes a line-by-line Longest Common Subsequence (LCS) diff between original and optimized code.
 */
export function computeLineDiff(
  originalCode: string,
  optimizedCode: string
): CodeDiffResult {
  const origLines = originalCode.split(/\r?\n/);
  const optLines = optimizedCode.split(/\r?\n/);

  const m = origLines.length;
  const n = optLines.length;

  // Build LCS dynamic programming table
  const dp: number[][] = Array.from({ length: m + 1 }, () =>
    new Array<number>(n + 1).fill(0)
  );

  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (origLines[i] === optLines[j]) {
        dp[i][j] = 1 + dp[i + 1][j + 1];
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const lines: DiffLine[] = [];
  let i = 0;
  let j = 0;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  while (i < m && j < n) {
    if (origLines[i] === optLines[j]) {
      lines.push({
        type: 'unchanged',
        content: origLines[i],
        originalLineNumber: i + 1,
        optimizedLineNumber: j + 1,
      });
      unchangedCount++;
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      lines.push({
        type: 'removed',
        content: origLines[i],
        originalLineNumber: i + 1,
        optimizedLineNumber: null,
      });
      removedCount++;
      i++;
    } else {
      lines.push({
        type: 'added',
        content: optLines[j],
        originalLineNumber: null,
        optimizedLineNumber: j + 1,
      });
      addedCount++;
      j++;
    }
  }

  while (i < m) {
    lines.push({
      type: 'removed',
      content: origLines[i],
      originalLineNumber: i + 1,
      optimizedLineNumber: null,
    });
    removedCount++;
    i++;
  }

  while (j < n) {
    lines.push({
      type: 'added',
      content: optLines[j],
      originalLineNumber: null,
      optimizedLineNumber: j + 1,
    });
    addedCount++;
    j++;
  }

  return {
    lines,
    addedCount,
    removedCount,
    unchangedCount,
  };
}
