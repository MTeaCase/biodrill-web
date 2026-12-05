/**
 * 轻量 DOM 构建工具与通用 UI 组件（弹窗、抽屉、Toast、SVG 图标）。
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
    '<path d="M15 18l-6-6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
  close:
    '<path d="M18 6L6 18M6 6l12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  check:
    '<path d="M5 13l4 4L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>',
  checkCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M8.5 12.5l2.3 2.3 4.7-4.8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  cancelCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M15 9l-6 6M9 9l6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>',
  history:
    '<path d="M3 12a9 9 0 1 0 3-6.7L3 8" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M3 3v5h5M12 7v5l3 2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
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
  save:
    '<path d="M5 4h11l3 3v13H5V4zm3 0v5h7V4M8 20v-6h8v6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  restore:
    '<path d="M4 12a8 8 0 1 0 2.3-5.6L4 8.7M4 4v4.7h4.7M12 8v4l2.5 1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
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
  touch:
    '<path d="M12 11V5a2 2 0 1 1 4 0v6m0-2a2 2 0 1 1 4 0v5a6 6 0 0 1-6 6h-2a6 6 0 0 1-5-2.7l-2.5-3.8a1.5 1.5 0 0 1 2.3-1.9L10 13V5" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
  replay:
    '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
  minusCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 12h8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
  plusCircle:
    '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 12h8M12 8v8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>',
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

export function showToast(message, durationMs = 2600) {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const item = el('div', { className: 'toast' }, message);
  root.appendChild(item);
  setTimeout(() => {
    if (item.parentNode) item.parentNode.removeChild(item);
  }, durationMs);
}

export function clearModal() {
  const root = document.getElementById('modal-root');
  if (root) root.innerHTML = '';
}

export function openDialog({ title, body, actions = [], dismissible = true }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(null);
      return;
    }
    const close = (val = null) => {
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      document.removeEventListener('keydown', onKey);
      resolve(val);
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
    return { close };
  });
}

export function openLoadingDialog(text) {
  const root = document.getElementById('modal-root');
  const backdrop = el(
    'div',
    { className: 'modal-backdrop' },
    el(
      'div',
      { className: 'dialog-card', role: 'alertdialog', 'aria-busy': 'true' },
      el(
        'div',
        {
          className: 'dialog-body',
          style: { display: 'flex', alignItems: 'center', gap: '14px', padding: '22px 20px' },
        },
        el('div', { className: 'spinner' }),
        el('div', null, text)
      )
    )
  );
  root?.appendChild(backdrop);
  return () => {
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
  };
}

export function openSheet({ title, subtitle, content, footer }) {
  return new Promise((resolve) => {
    const root = document.getElementById('modal-root');
    if (!root) {
      resolve(null);
      return;
    }
    const close = (val = null) => {
      if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
      document.removeEventListener('keydown', onKey);
      resolve(val);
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
      footer ? el('div', { className: 'divider' }) : null,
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

export function buildAppBar({ title, leading = 'back', onLeading, center = false }) {
  return el(
    'header',
    { className: 'app-bar' },
    el(
      'div',
      { className: 'app-bar-inner' },
      el(
        'button',
        {
          type: 'button',
          className: 'icon-btn',
          'aria-label': leading === 'close' ? '关闭' : '返回',
          onClick: onLeading,
        },
        icon(leading === 'close' ? 'close' : 'arrowBack', 22)
      ),
      el('div', { className: `app-bar-title ${center ? 'center' : ''}` }, title),
      center ? el('div', { style: { width: '40px' } }) : null
    )
  );
}

export function buildModePicker({ mode, onSelected }) {
  const title = mode === 'blank' ? '知识点填空' : '正误判断';
  const trigger = el(
    'button',
    {
      type: 'button',
      className: 'mode-trigger',
      onClick: () => openModePopover(trigger, mode, onSelected),
    },
    el(
      'div',
      { className: 'mode-trigger-row' },
      el('span', null, title),
      icon('chevronDown', 18)
    ),
    el('div', { className: 'mode-trigger-sub' }, '选择练习方式')
  );
  return trigger;
}

function openModePopover(anchor, currentMode, onSelected) {
  const rect = anchor.getBoundingClientRect();
  const root = document.getElementById('modal-root');
  if (!root) return;

  const close = () => {
    if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
  };

  const pop = el(
    'div',
    {
      className: 'mode-popover',
      style: {
        left: `${Math.max(12, Math.min(rect.left, window.innerWidth - 260))}px`,
        top: `${rect.bottom + 6}px`,
      },
    },
    el(
      'button',
      {
        type: 'button',
        className: 'mode-option',
        onClick: () => {
          close();
          if (currentMode !== 'judge') onSelected('judge');
        },
      },
      el('div', { className: 'mode-option-title' }, '正误判断'),
      currentMode === 'judge'
        ? el('span', { style: { color: 'var(--primary)' } }, icon('check', 18))
        : null
    ),
    el(
      'button',
      {
        type: 'button',
        className: 'mode-option',
        onClick: () => {
          close();
          if (currentMode !== 'blank') onSelected('blank');
        },
      },
      el(
        'div',
        null,
        el('div', { className: 'mode-option-title' }, '知识点填空'),
        el('div', { className: 'mode-option-sub' }, '五本教材全内置，按空作答')
      ),
      currentMode === 'blank'
        ? el('span', { style: { color: 'var(--primary)' } }, icon('check', 18))
        : null
    )
  );

  const backdrop = el(
    'div',
    {
      className: 'popover-backdrop',
      onClick: (e) => {
        if (e.target === backdrop) close();
      },
    },
    pop
  );
  root.appendChild(backdrop);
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
