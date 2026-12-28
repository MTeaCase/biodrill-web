import { Mastery } from '../models.js';
import { haptic, playSound } from './feedback.js';

let _soundEnabledRef = false;
export function setComponentSoundEnabled(enabled) {
  _soundEnabledRef = Boolean(enabled);
}

let _lastPopKey = '';
let _lastPopAt = 0;

/**
 * 轻量 DOM 构建工具与 Design System v2 通用组件（滑块分段控件、进度条、圆章、标本签、弹窗、抽屉）。
 */

export function el(tag, props = null, ...children) {
  const node = document.createElement(tag);
  if (props) {
    for (const [k, v] of Object.entries(props)) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'className') {
        node.className = v;
      } else if (k === 'style' && typeof v === 'object') {
        Object.assign(node.style, v);
      } else if (k.startsWith('on') && typeof v === 'function') {
        node.addEventListener(k.slice(2).toLowerCase(), v);
      } else if (k === 'dataset' && typeof v === 'object') {
        Object.assign(node.dataset, v);
      } else if (k in node && k !== 'list' && k !== 'type') {
        node[k] = v;
      } else {
        node.setAttribute(k, v === true ? '' : String(v));
      }
    }
  }
  appendChildren(node, children);
  return node;
}

function appendChildren(parent, children) {
  for (const child of children) {
    if (child === undefined || child === null || child === false) continue;
    if (Array.isArray(child)) {
      appendChildren(parent, child);
    } else if (child instanceof Node) {
      parent.appendChild(child);
    } else {
      parent.appendChild(document.createTextNode(String(child)));
    }
  }
}

const ICONS = {
  settings:
    '<path d="M12 15.5A3.5 3.5 0 0 1 8.5 12 3.5 3.5 0 0 1 12 8.5a3.5 3.5 0 0 1 3.5 3.5 3.5 3.5 0 0 1-3.5 3.5m7.43-2.53c.04-.32.07-.64.07-.97s-.03-.66-.07-1l2.11-1.63c.19-.15.24-.42.12-.64l-2-3.46c-.12-.22-.39-.3-.61-.22l-2.49 1c-.52-.4-1.06-.73-1.69-.98l-.37-2.65A.506.506 0 0 0 14 2h-4c-.25 0-.46.18-.5.42l-.37 2.65c-.63.25-1.17.59-1.69.98l-2.49-1c-.22-.09-.49 0-.61.22l-2 3.46c-.13.22-.07.49.12.64L4.57 11c-.04.34-.07.67-.07 1s.03.65.07.97l-2.11 1.66c-.19.15-.25.42-.12.64l2 3.46c.12.22.39.3.61.22l2.49-1.01c.52.4 1.06.74 1.69.99l.37 2.65c.04.24.25.42.5.42h4c.25 0 .46-.18.5-.42l.37-2.65c.63-.26 1.17-.59 1.69-.99l2.49 1.01c.22.08.49 0 .61-.22l2-3.46c.12-.22.07-.49-.12-.64z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>',
  chevronDown:
    '<path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  chevronRight:
    '<path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  arrowBack:
    '<path d="M19 12H5M12 19l-7-7 7-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  arrowForward:
    '<path d="M5 12h14M12 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  close:
    '<path d="M18 6L6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  check:
    '<path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  checkCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 12.5l2.3 2.3 4.7-4.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  cancelCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15 9l-6 6M9 9l6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  circleOutline:
    '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 3-6.7L3 8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3v5h5M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  bookmark:
    '<path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  bookmarkFilled:
    '<path d="M6 4h12a1 1 0 0 1 1 1v15l-7-4-7 4V5a1 1 0 0 1 1-1z" fill="currentColor" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>',
  search:
    '<circle cx="11" cy="11" r="7" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M20 20l-4.2-4.2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  undo:
    '<path d="M9 7L4 12l5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 12h10a6 6 0 1 1 0 12h-1" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" transform="translate(0 -3)"/>',
  cancel:
    '<circle cx="12" cy="12" r="9" fill="currentColor" opacity="0.16"/><path d="M15 9l-6 6M9 9l6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  volumeOn:
    '<path d="M11 5L6 9H3v6h3l5 4V5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  volumeOff:
    '<path d="M11 5L6 9H3v6h3l5 4V5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M22 9l-6 6M16 9l6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  filter:
    '<path d="M4 6h16M7 12h10M10 18h4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  lightbulb:
    '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.7.5 1.2 1.3 1.3 2.1h4.4c.1-.8.6-1.6 1.3-2.1A6 6 0 0 0 12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  android:
    '<path d="M5 10v7a1 1 0 0 0 1 1h1v3h2v-3h6v3h2v-3h1a1 1 0 0 0 1-1v-7H5zm-2 0v5m18-5v5M7 9a5 5 0 0 1 10 0H7zm2-4L7.5 3M15 5l1.5-2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  download:
    '<path d="M12 4v11m0 0l-4-4m4 4l4-4M4 19h16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  upload:
    '<path d="M12 15V4m0 0L8 8m4-4l4 4M4 19h16" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  trash:
    '<path d="M4 7h16M9 7V4h6v3m-8 0v13h10V7" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  sparkle:
    '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  key:
    '<circle cx="8" cy="15" r="4" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.8 12.2L19 4m-3 3l2 2m-4-1l2 2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  shield:
    '<path d="M12 3l7 3v5c0 4.5-3 8.4-7 10-4-1.6-7-5.5-7-10V6l7-3z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  info:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M12 11v5m0-8h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  book:
    '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21V5.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M8 7h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  editNote:
    '<path d="M4 6h12M4 10h12M4 14h7M15 17l4-4 1.5 1.5-4 4H15V17z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  copy:
    '<rect x="9" y="9" width="11" height="11" rx="2" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  helpCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M9.5 9.3a2.6 2.6 0 0 1 5 .8c0 1.7-2.5 2.1-2.5 3.6M12 17h.01" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  touch:
    '<path d="M12 11V5a2 2 0 1 1 4 0v6m0-2a2 2 0 1 1 4 0v5a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7l-2.5-3.8a1.5 1.5 0 0 1 2.3-1.9L10 13V5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  replay:
    '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  minus:
    '<path d="M6 12h12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  plus:
    '<path d="M6 12h12M12 6v12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  play:
    '<path d="M7 5.5l11 6.5-11 6.5V5.5z" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>',
  bolt:
    '<path d="M13 2L4.5 13.5h6L9.5 22l9-11.5h-6L13 2z" fill="currentColor"/>',
  eco:
    '<path d="M17 8C8 10 5.9 16.17 3.82 21.34l1.89.66l.95-2.3c.48.17.98.3 1.34.3C19 20 22 3 22 3c-1 2-8 2.25-13 3.25S2 11.5 2 13.5s1.75 3.75 1.75 3.75" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  swap:
    '<path d="M7 16V4m0 0L3 8m4-4l4 4M17 8v12m0 0l4-4m-4 4l-4-4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" transform="rotate(90 12 12)"/>',
  flag:
    '<path d="M5 4v17M5 5h11l-1.8 4L16 13H5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  home:
    '<path d="M3 10.5L12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1v-9.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/>',
  palette:
    '<path d="M12 3a9 9 0 0 0 0 18c1.1 0 1.8-.8 1.8-1.7 0-.5-.2-.9-.5-1.2-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7h2c2.4 0 4.4-2 4.4-4.4C21 6.7 17 3 12 3z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7.5" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>',
  inventory:
    '<path d="M4 7h16v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7zm-1-3h18v3H3V4zm7 8h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  timeline:
    '<path d="M4 17l5-5 4 4 7-8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  taskAlt:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8.5 12.5l2.5 2.5 5-5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  repeat:
    '<path d="M17 2l4 4-4 4M3 11V9a4 4 0 0 1 4-4h14M7 22l-4-4 4-4M21 13v2a4 4 0 0 1-4 4H3" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  listNum:
    '<path d="M10 6h10M10 12h10M10 18h10M4 6h1v3M4 13h2l-2 2h2M4 18h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  shuffle:
    '<path d="M16 4h4v4M4 18l6-6m10-8l-6 6m-10-4l6 6 4 4h6m-4 4l4-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  list:
    '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  eye:
    '<path d="M2 12s3.8-6 10-6 10 6 10 6-3.8 6-10 6-10-6-10-6z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.8" fill="none" stroke="currentColor" stroke-width="1.8"/>',
  eyeOff:
    '<path d="M3 3l18 18M10.6 10.6a2.8 2.8 0 0 0 3.8 3.8M9.9 5.2A10.7 10.7 0 0 1 12 5c6.2 0 10 7 10 7a16.8 16.8 0 0 1-3.3 4.2M6.2 6.2A16.8 16.8 0 0 0 2 12s3.8 7 10 7c1.4 0 2.7-.3 3.9-.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
};

export function icon(name, size = 20) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('width', String(size));
  svg.setAttribute('height', String(size));
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = ICONS[name] ?? '';
  return svg;
}

export function buildGrowthRings() {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'growth-rings-bg');
  svg.setAttribute('viewBox', '0 0 1200 900');
  svg.setAttribute('preserveAspectRatio', 'xMaxYMin slice');
  svg.setAttribute('aria-hidden', 'true');
  for (let i = 1; i <= 7; i++) {
    const circle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    circle.setAttribute('cx', '1128');
    circle.setAttribute('cy', '-144');
    circle.setAttribute('r', String(90 + i * 74));
    svg.appendChild(circle);
  }
  return svg;
}

export function buildBioSegmented({ labels, values, selected, heightClass = '', onChanged }) {
  const count = labels.length;
  const idx = Math.max(0, Math.min(count - 1, selected));
  const thumb = el('div', {
    className: 'bio-seg-thumb',
    style: {
      width: `calc((100% - 8px) / ${count})`,
      transform: `translateX(${idx * 100}%)`,
    },
  });

  return el(
    'div',
    { className: `bio-seg ${heightClass}`, role: 'tablist' },
    thumb,
    labels.map((label, i) =>
      el(
        'button',
        {
          type: 'button',
          role: 'tab',
          'aria-selected': i === idx ? 'true' : 'false',
          className: `bio-seg-btn ${i === idx ? 'active' : ''}`,
          onClick: () => {
            if (i !== idx) onChanged(values ? values[i] : i, i);
          },
        },
        label
      )
    )
  );
}

export function buildCustomHeader({
  leadingIcon = 'arrowBack',
  onLeading,
  title,
  subtitle = null,
  trailing = null,
  center = false,
  narrow = false,
  showLeading = true,
}) {
  return el(
    'header',
    { className: `bio-header ${narrow ? 'narrow' : ''} ${center ? 'compact-center' : ''}` },
    showLeading && onLeading
      ? el(
          'button',
          {
            type: 'button',
            className: 'circle-icon-btn',
            'aria-label': leadingIcon === 'close' ? '关闭' : '返回',
            onClick: onLeading,
          },
          icon(leadingIcon, 21)
        )
      : center
        ? el('div', { style: { width: '44px', flexShrink: '0' } })
        : null,
    center
      ? el(
          'div',
          { className: 'bio-header-center' },
          el('div', { className: 'bio-header-main' }, title),
          subtitle ? el('div', { className: 'bio-header-sub' }, subtitle) : null
        )
      : el('div', { className: 'bio-header-title' }, title),
    trailing ?? (center ? el('div', { style: { width: '44px', flexShrink: '0' } }) : null)
  );
}

export function buildProgress(percent, { heightClass = '', prevPercent = null } = {}) {
  const safe = Math.max(0, Math.min(100, Number(percent) || 0));
  const fill = el('div', { className: 'bio-progress-fill' });
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (prevPercent !== null && !reduce) {
    const start = Math.max(0, Math.min(100, Number(prevPercent) || 0));
    fill.style.width = `${start}%`;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        fill.style.width = `${safe}%`;
      });
    });
  } else {
    fill.style.width = `${safe}%`;
  }
  return el('div', { className: `bio-progress ${heightClass}` }, fill);
}

export function buildStampMark(ok, { size = 38, glyph = null, pop = false } = {}) {
  return el(
    'div',
    {
      className: `stamp-mark ${ok ? 'ok' : 'bad'} ${pop ? 'is-pop' : ''}`,
      style: { width: `${size}px`, height: `${size}px` },
    },
    icon(glyph ?? (ok ? 'check' : 'close'), Math.round(size * 0.5))
  );
}

export function buildMasteryPill(mastery, compact = false) {
  const cls =
    mastery === Mastery.mastered
      ? 'mastered'
      : mastery === Mastery.practicing
        ? 'practicing'
        : 'unknown';
  return el(
    'span',
    { className: `mastery-pill ${cls} ${compact ? 'compact' : ''}` },
    el('span', { className: 'pill-dot' }),
    el('span', null, Mastery.label(mastery))
  );
}

export function buildSpecimenStrip(items) {
  const nodes = [];
  items.forEach((item, i) => {
    if (i > 0) {
      nodes.push(el('div', { className: 'specimen-divider' }));
    }
    nodes.push(
      el(
        'div',
        { className: 'specimen-item' },
        el(
          'div',
          { className: 'specimen-label-row' },
          item.iconName ? icon(item.iconName, 13) : null,
          el('span', null, item.label)
        ),
        el(
          'div',
          {
            className: 'specimen-value',
            style: item.valueColor ? { color: item.valueColor } : null,
          },
          item.value
        )
      )
    );
  });
  return el('div', { className: 'specimen-strip' }, nodes);
}

export function buildHairline(indent = false) {
  return el('div', { className: `hairline ${indent ? 'indent' : ''}` });
}

export function buildSectionHeader(title, iconName) {
  return el(
    'div',
    { className: 'section-header-line' },
    icon(iconName, 14),
    el('span', { className: 'section-header-title' }, title),
    el('span', { className: 'section-header-bar' })
  );
}

export function showToast(message, durationMs = 2400) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const item = el('div', { className: 'toast' }, message);
  root.appendChild(item);
  setTimeout(() => {
    if (!item.parentNode) return;
    if (reduce) {
      item.parentNode.removeChild(item);
      return;
    }
    item.classList.add('is-leaving');
    setTimeout(() => {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 200);
  }, durationMs);
}

export function clearModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

function animateCloseModal(backdrop, onDone) {
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduce || !backdrop.parentNode) {
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    onDone();
    return;
  }
  backdrop.classList.add('is-closing');
  setTimeout(() => {
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
    onDone();
  }, 170);
}

export function openDialog({ title, body, actions = [], dismissible = true }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(null);
      return;
    }
    let closed = false;
    const close = (val = null) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      animateCloseModal(backdrop, () => resolve(val));
    };
    const onKey = (e) => {
      if (dismissible && e.key === 'Escape') close(null);
    };
    if (dismissible) {
      document.addEventListener('keydown', onKey);
    }

    const card = el(
      'div',
      { className: 'dialog-card', role: 'dialog', 'aria-modal': 'true' },
      title ? el('div', { className: 'dialog-header' }, title) : null,
      el('div', { className: 'dialog-body' }, body),
      actions.length > 0
        ? el(
            'div',
            { className: 'dialog-actions' },
            actions.map((act) =>
              el(
                'button',
                {
                  type: 'button',
                  className: `dialog-btn ${act.variant ?? 'ghost'}`,
                  onClick: () => close(act.value),
                },
                act.label
              )
            )
          )
        : null
    );

    const backdrop = el(
      'div',
      {
        className: 'modal-backdrop',
        onClick: (e) => {
          if (dismissible && e.target === backdrop) close(null);
        },
      },
      card
    );
    root.appendChild(backdrop);
  });
}

export function openSheet({ title, subtitle, content, footer }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(null);
      return;
    }
    let closed = false;
    const close = (val = null) => {
      if (closed) return;
      closed = true;
      document.removeEventListener('keydown', onKey);
      animateCloseModal(backdrop, () => resolve(val));
    };
    const onKey = (e) => {
      if (e.key === 'Escape') close(null);
    };
    document.addEventListener('keydown', onKey);

    const card = el(
      'div',
      { className: 'sheet-card', role: 'dialog', 'aria-modal': 'true' },
      el('div', { className: 'sheet-handle' }),
      title
        ? el(
            'div',
            { className: 'dialog-header', style: { paddingTop: '8px' } },
            title,
            subtitle
              ? el(
                  'div',
                  {
                    style: {
                      fontSize: '12px',
                      fontWeight: '400',
                      color: 'var(--on-surface-variant)',
                      marginTop: '4px',
                    },
                  },
                  subtitle
                )
              : null
          )
        : null,
      el('div', { className: 'sheet-list' }, typeof content === 'function' ? content(close) : content),
      footer ? buildHairline() : null,
      footer ? footer(close) : null
    );

    const backdrop = el(
      'div',
      {
        className: 'modal-backdrop sheet-mode',
        onClick: (e) => {
          if (e.target === backdrop) close(null);
        },
      },
      card
    );
    root.appendChild(backdrop);
  });
}

export function buildMasteryBar(stats) {
  const widths = [stats.unmastered, stats.practicing, stats.mastered];
  const colors = [
    'var(--mastery-unknown)',
    'var(--mastery-practicing)',
    'var(--mastery-mastered)',
  ];
  const total = widths.reduce((a, b) => a + b, 0);

  return el(
    'div',
    { className: 'mastery-bar' },
    total > 0
      ? widths.map((w, i) =>
          w > 0
            ? el('div', {
                className: 'mastery-seg',
                style: { flex: String(w), background: colors[i] },
              })
            : null
        )
      : null
  );
}

export function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}

export function buildBookmarkButton({ active, onToggle, size = 40, ariaLabel = '收藏', popKey = '' }) {
  const shouldPop = Boolean(popKey) && _lastPopKey === popKey && Date.now() - _lastPopAt < 450;
  return el(
    'button',
    {
      type: 'button',
      className: `circle-icon-btn bookmark-btn press-scale ${active ? 'is-fav' : ''} ${shouldPop ? 'is-popping' : ''}`,
      style: { width: `${size}px`, height: `${size}px` },
      title: active ? '取消收藏' : '收藏',
      'aria-label': active ? `取消${ariaLabel}` : ariaLabel,
      'aria-pressed': active ? 'true' : 'false',
      onClick: (e) => {
        e.stopPropagation();
        if (popKey) {
          _lastPopKey = popKey;
          _lastPopAt = Date.now();
        }
        e.currentTarget.classList.remove('is-popping');
        void e.currentTarget.offsetWidth;
        e.currentTarget.classList.add('is-popping');
        haptic('light');
        playSound('tap', _soundEnabledRef);
        onToggle?.();
      },
    },
    icon(active ? 'bookmarkFilled' : 'bookmark', Math.round(size * 0.48))
  );
}

export function animateCount(targetEl, targetValue, durationMs = 900) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reduced || durationMs <= 0) {
    targetEl.textContent = `${targetValue}%`;
    return;
  }
  const start = performance.now();
  function tick(now) {
    const t = Math.min(1, (now - start) / durationMs);
    const eased = 1 - Math.pow(1 - t, 3);
    targetEl.textContent = `${Math.round(targetValue * eased)}%`;
    if (t < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
