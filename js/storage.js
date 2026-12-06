const STATE_KEY = 'biodrill.state';

function getLocalStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const WebStorage = {
  read() {
    try {
      return getLocalStorage()?.getItem(STATE_KEY) ?? null;
    } catch {
      return null;
    }
  },

  write(data) {
    try {
      getLocalStorage()?.setItem(STATE_KEY, data);
    } catch {
      // 隐私模式或配额超限忽略
    }
  },

  exportFileName(now = new Date()) {
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `biodrill-backup-${now.getFullYear()}${m}${d}.json`;
  },

  downloadFile(filename, text) {
    try {
      const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      return false;
    }
  },

  pickJsonFile() {
    return new Promise((resolve) => {
      try {
        const input = document.createElement('input');
        input.type = 'file';
        input.accept = '.json,application/json';
        input.style.display = 'none';
        let settled = false;
        const done = (val) => {
          if (settled) return;
          settled = true;
          if (input.parentNode) input.parentNode.removeChild(input);
          resolve(val);
        };
        input.addEventListener('change', async () => {
          const file = input.files && input.files[0];
          if (!file) {
            done(null);
            return;
          }
          try {
            done(await file.text());
          } catch {
            done(null);
          }
        });
        input.addEventListener('cancel', () => done(null));
        document.body.appendChild(input);
        input.click();
      } catch {
        resolve(null);
      }
    });
  },
};

export function openExternal(url) {
  try {
    const w = globalThis.open(url, '_blank', 'noopener,noreferrer');
    if (!w) {
      globalThis.location.href = url;
    }
  } catch {
    try {
      globalThis.location.href = url;
    } catch {
      // ignore
    }
  }
}
