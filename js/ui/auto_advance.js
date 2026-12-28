/**
 * 纯逻辑的「答对后自动下一题」计时控制器（无 DOM 依赖，便于单元测试）。
 * - 任意时刻最多只有一个活动计时器。
 * - 手动下一题、打开笔记、切换不确定标记、退出/切题、失焦/切后台均立即取消。
 * - 恢复焦点或可见后，仅当 canAdvance() 仍为 true 时才重新计时。
 * - 回调执行前再次核对令牌与 canAdvance()，防止连跳。
 */
export function createAutoAdvanceController({
  getDelayMs,
  canAdvance,
  onAdvance,
  getSnapshot = () => null,
  isFocused = () => true,
  setTimer = (fn, ms) => setTimeout(fn, ms),
  clearTimer = (id) => clearTimeout(id),
}) {
  let timerId = null;
  let token = 0;

  function cancel() {
    token += 1;
    if (timerId !== null) {
      clearTimer(timerId);
      timerId = null;
    }
  }

  function schedule() {
    cancel();
    const delayMs = Math.trunc(Number(getDelayMs?.() ?? 0));
    if (delayMs <= 0) return false;
    if (!isFocused()) return false;
    if (!canAdvance?.()) return false;

    const myToken = token;
    const expectedSnapshot = getSnapshot();
    timerId = setTimer(() => {
      if (myToken !== token) return;
      timerId = null;
      if (!isFocused()) return;
      if (!canAdvance?.()) return;
      if (getSnapshot() !== expectedSnapshot) return;
      onAdvance?.();
    }, delayMs);
    return true;
  }

  function syncFocus() {
    if (!isFocused()) {
      cancel();
    } else if (canAdvance?.()) {
      schedule();
    }
  }

  function attachWindowListeners(win = globalThis.window, doc = globalThis.document) {
    if (!win && !doc) return () => {};
    const onBlur = () => cancel();
    const onFocus = () => syncFocus();
    const onVisibility = () => syncFocus();
    win?.addEventListener?.('blur', onBlur);
    win?.addEventListener?.('focus', onFocus);
    doc?.addEventListener?.('visibilitychange', onVisibility);
    return () => {
      win?.removeEventListener?.('blur', onBlur);
      win?.removeEventListener?.('focus', onFocus);
      doc?.removeEventListener?.('visibilitychange', onVisibility);
    };
  }

  return {
    schedule,
    cancel,
    syncFocus,
    attachWindowListeners,
    get hasPending() {
      return timerId !== null;
    },
  };
}

export function isWindowActive(win = globalThis.window, doc = globalThis.document) {
  if (doc && doc.visibilityState === 'hidden') return false;
  if (doc && typeof doc.hasFocus === 'function') {
    return doc.hasFocus();
  }
  return Boolean(win);
}

/** Fisher-Yates 洗牌（返回新数组，不修改原数组）。 */
export function shuffleList(items, rng = Math.random) {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}
