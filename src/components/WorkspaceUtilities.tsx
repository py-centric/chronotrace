import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Copy,
  Download,
  FileDown,
  FileText,
  Keyboard,
  X,
} from 'lucide-react';

interface ExportReportMenuProps {
  onDownloadPdf: () => void;
  onDownloadJson: () => void;
  onDownloadCsv: () => void;
  onDownloadFolded: () => void;
  onDownloadPprofJson: () => void;
  onCopyMarkdown: () => void;
  lastExportedFormat: 'pdf' | 'json' | 'csv' | 'folded' | 'pprof' | 'markdown' | null;
}

export const ExportReportMenu: React.FC<ExportReportMenuProps> = ({
  onDownloadPdf,
  onDownloadJson,
  onDownloadCsv,
  onDownloadFolded,
  onDownloadPprofJson,
  onCopyMarkdown,
  lastExportedFormat,
}) => {
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handlePointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  const handleAction = (fn: () => void) => {
    fn();
    setOpen(false);
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Export Report"
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        {lastExportedFormat ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
        ) : (
          <Download className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
        )}
        <span>
          {lastExportedFormat
            ? `Exported ${lastExportedFormat.toUpperCase()}`
            : 'Export Report'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-slate-400 transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export report formats"
          className="absolute right-0 mt-1.5 w-60 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl py-1.5 z-40"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onDownloadPdf)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <FileText className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Download Report as PDF
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Printable formatted executive summary
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onDownloadJson)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Download Report (JSON)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Full telemetry, GC traces & AI notes
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onDownloadCsv)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Download Report (CSV)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Spreadsheet-ready function metrics
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onDownloadFolded)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Download Collapsed Stacks (.folded)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Brendan Gregg FlameGraph compatible
              </div>
            </div>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onDownloadPprofJson)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <FileDown className="w-4 h-4 text-purple-600 dark:text-purple-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Download pprof Profile (JSON)
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                pprof-compatible sample &amp; string table
              </div>
            </div>
          </button>

          <div className="my-1 border-t border-slate-200 dark:border-slate-800" />

          <button
            type="button"
            role="menuitem"
            onClick={() => handleAction(onCopyMarkdown)}
            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-slate-800 flex items-start gap-2.5 transition-colors cursor-pointer"
          >
            <Copy className="w-4 h-4 text-slate-500 dark:text-slate-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">
                Copy Markdown Summary
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                Paste directly into PRs or docs
              </div>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};

export interface ToastMessage {
  id: number;
  title: string;
  detail?: string;
  tone?: 'info' | 'success';
}

interface ToastNotificationProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
}

export const ToastNotification: React.FC<ToastNotificationProps> = ({
  toast,
  onDismiss,
}) => {
  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 max-w-sm rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl px-4 py-3 flex items-start gap-3 text-xs"
    >
      <Check
        className={`w-4 h-4 shrink-0 mt-0.5 ${
          toast.tone === 'success'
            ? 'text-emerald-600 dark:text-emerald-400'
            : 'text-blue-600 dark:text-blue-400'
        }`}
      />
      <div className="min-w-0 flex-1">
        <div className="font-semibold text-slate-900 dark:text-slate-100">
          {toast.title}
        </div>
        {toast.detail && (
          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5 font-mono">
            {toast.detail}
          </div>
        )}
      </div>
      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={onDismiss}
        className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};

interface KeyboardShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

export const KeyboardShortcutsModal: React.FC<KeyboardShortcutsModalProps> = ({
  open,
  onClose,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const shortcuts = [
    { keys: 'Cmd / Ctrl + Enter', action: 'Run / Re-run active benchmark' },
    { keys: '1 - 6', action: 'Switch between Trace Waterfall, Metrics, Flame Graph, Timeline, Compare, Debugger' },
    { keys: 'i', action: 'Open OpenTelemetry Trace & Profile Ingestion modal' },
    { keys: ',', action: 'Open Enterprise Workspace Settings' },
    { keys: 'Up / Down', action: 'Select previous or next traced function' },
    { keys: '[', action: 'Collapse or expand source code sidebar' },
    { keys: '?', action: 'Open or close keyboard shortcuts guide' },
    { keys: 'Esc', action: 'Close open popovers, menus, or dialogs' },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard shortcuts"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-3.5 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 divide-y divide-slate-200/70 dark:divide-slate-800/70">
          {shortcuts.map((item) => (
            <div
              key={item.keys}
              className="py-2.5 flex items-center justify-between gap-4 text-xs"
            >
              <span className="text-slate-700 dark:text-slate-300">
                {item.action}
              </span>
              <kbd className="px-2 py-0.5 font-mono text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded whitespace-nowrap shrink-0">
                {item.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
