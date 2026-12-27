/**
 * 轻量触感震动、可选 Web Audio 提示音与安全的文本高亮工具。
 * 零外部依赖；音频默认关闭，需用户在设置中显式开启。
 */

let audioCtx = null;

function getAudioContext() {
  if (typeof window === 'undefined') return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  if (!audioCtx) {
    try {
      audioCtx = new Ctx();
    } catch {
      return null;
    }
  }
  if (audioCtx.state === 'suspended') {
    audioCtx.resume?.().catch(() => {});
  }
  return audioCtx;
}

/**
 * 移动端轻触感反馈；不支持或被浏览器拦截时静默忽略。
 */
export function haptic(kind = 'light') {
  try {
    if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
    switch (kind) {
      case 'ok':
        navigator.vibrate(14);
        break;
      case 'bad':
        navigator.vibrate([20, 32, 20]);
        break;
      case 'flip':
        navigator.vibrate(8);
        break;
      case 'complete':
        navigator.vibrate([14, 38, 18]);
        break;
      default:
        navigator.vibrate(10);
        break;
    }
  } catch {
    // 忽略震动权限或不支持异常
  }
}

function playTone(ctx, { freq, endFreq = null, type = 'sine', startOffset = 0, duration = 0.12, gain = 0.055 }) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== null) {
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
  }
  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gain, now + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
  osc.connect(amp);
  amp.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

/**
 * 播放克制的植物标本馆风格合成音效。
 */
export function playSound(kind, enabled = false) {
  if (!enabled) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    switch (kind) {
      case 'ok':
        playTone(ctx, { freq: 659.25, duration: 0.11, gain: 0.05 });
        playTone(ctx, { freq: 880, startOffset: 0.055, duration: 0.14, gain: 0.045 });
        break;
      case 'bad':
        playTone(ctx, { freq: 246.94, endFreq: 196, type: 'triangle', duration: 0.16, gain: 0.06 });
        break;
      case 'flip':
        playTone(ctx, { freq: 520, endFreq: 380, type: 'sine', duration: 0.045, gain: 0.03 });
        break;
      case 'undo':
        playTone(ctx, { freq: 440, endFreq: 330, type: 'sine', duration: 0.075, gain: 0.035 });
        break;
      case 'complete':
        playTone(ctx, { freq: 523.25, duration: 0.14, gain: 0.045 });
        playTone(ctx, { freq: 659.25, startOffset: 0.07, duration: 0.16, gain: 0.045 });
        playTone(ctx, { freq: 783.99, startOffset: 0.14, duration: 0.24, gain: 0.04 });
        break;
      default:
        playTone(ctx, { freq: 587.33, duration: 0.035, gain: 0.025 });
        break;
    }
  } catch {
    // 忽略音频播放异常
  }
}

/**
 * 构建包含安全 <mark class="search-mark"> 高亮的 DocumentFragment（大小写不敏感子串匹配）。
 */
export function buildHighlightedNodes(text, query) {
  const source = String(text ?? '');
  const needle = String(query ?? '').trim();
  const frag = document.createDocumentFragment();
  if (!needle) {
    frag.appendChild(document.createTextNode(source));
    return frag;
  }

  const lowerSrc = source.toLowerCase();
  const lowerNeedle = needle.toLowerCase();
  let cursor = 0;

  while (cursor < source.length) {
    const idx = lowerSrc.indexOf(lowerNeedle, cursor);
    if (idx === -1) {
      frag.appendChild(document.createTextNode(source.slice(cursor)));
      break;
    }
    if (idx > cursor) {
      frag.appendChild(document.createTextNode(source.slice(cursor, idx)));
    }
    const mark = document.createElement('mark');
    mark.className = 'search-mark';
    mark.textContent = source.slice(idx, idx + needle.length);
    frag.appendChild(mark);
    cursor = idx + needle.length;
  }

  return frag;
}
