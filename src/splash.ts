interface RuntimeInfo {
  backend_url?: string;
}

declare global {
  interface Window {
    __PC_LOCAL_API__?: string;
    __TAURI_INTERNALS__?: {
      invoke?: (cmd: string, args?: Record<string, unknown>) => Promise<unknown>;
    };
  }
}

async function resolveLocalBackend(): Promise<string | null> {
  try {
    const invoke = window.__TAURI_INTERNALS__?.invoke;
    if (typeof invoke !== 'function') {
      return null;
    }
    const info = (await invoke('app_runtime_info')) as RuntimeInfo | null;
    const url = info?.backend_url;
    if (!url) {
      return null;
    }
    for (let attempt = 0; attempt < 4; attempt += 1) {
      try {
        const res = await fetch(`${url}/api/health`, { cache: 'no-store' });
        if (res.ok) {
          window.__PC_LOCAL_API__ = url;
          return url;
        }
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 120));
      }
    }
    return url;
  } catch {
    return null;
  }
}

export function initSplashDismissal(): void {
  const splash = document.getElementById('pc-splash');
  const statusEl = document.getElementById('pc-splash-status');
  if (!splash) {
    return;
  }

  void resolveLocalBackend().finally(() => {
    if (statusEl) {
      statusEl.textContent = 'Ready';
    }
    window.setTimeout(() => {
      splash.classList.add('pc-splash-hidden');
      window.setTimeout(() => splash.remove(), 300);
    }, 150);
  });
}
