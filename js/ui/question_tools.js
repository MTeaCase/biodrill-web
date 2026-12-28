import { el, icon, showToast } from './components.js';
import { haptic, playSound } from './feedback.js';

/**
 * 复制纯文本到剪贴板（优先 Clipboard API，降级 textarea execCommand）。
 */
export async function copyPlainText(text, message = '题目已复制') {
  const content = String(text ?? '');
  if (!content) return false;
  let copied = false;
  try {
    if (globalThis.navigator?.clipboard?.writeText) {
      await globalThis.navigator.clipboard.writeText(content);
      copied = true;
    }
  } catch {
    copied = false;
  }
  if (!copied) {
    try {
      const ta = document.createElement('textarea');
      ta.value = content;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-9999px';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      copied = Boolean(document.execCommand?.('copy'));
      document.body.removeChild(ta);
    } catch {
      copied = false;
    }
  }
  if (copied) {
    haptic('light');
    showToast(message);
  } else {
    showToast('复制失败，请手动复制');
  }
  return copied;
}

/**
 * 为题干区域绑定移动端长按复制（480ms），不干扰滚动、不拦截填空输入框选中与粘贴。
 */
export function attachLongPressCopy(targetEl, getText) {
  if (!targetEl) return;
  let timer = null;
  let startX = 0;
  let startY = 0;

  const isIgnoredTarget = (evTarget) => {
    if (!evTarget || !(evTarget instanceof Element)) return false;
    return Boolean(evTarget.closest('input, textarea, select, button, a'));
  };

  const clear = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  targetEl.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (isIgnoredTarget(e.target)) return;
    if (e.pointerType === 'mouse') return; // 桌面端保留原生选中，复制通过键盘可达的按钮触发
    startX = e.clientX;
    startY = e.clientY;
    clear();
    timer = setTimeout(() => {
      timer = null;
      copyPlainText(getText());
    }, 480);
  });

  targetEl.addEventListener('pointermove', (e) => {
    if (timer === null) return;
    if (Math.hypot(e.clientX - startX, e.clientY - startY) > 10) {
      clear();
    }
  });

  targetEl.addEventListener('pointerup', clear);
  targetEl.addEventListener('pointercancel', clear);
  targetEl.addEventListener('pointerleave', clear);
}

/**
 * 个人笔记弹窗（纯文本编辑 / 取消 / 保存 / 删除笔记）。
 * - 已有内容且清空后保存按钮显示「删除笔记」；
 * - 原无内容且输入为空白时禁用主按钮；
 * - 保存时自动 trim()；取消不写入。
 */
export function openNoteDialog({ state, question, onClose }) {
  const existing = state.noteOf(question.key);
  let settled = false;

  const root = document.getElementById('modal-root');
  if (!root) {
    onClose?.();
    return Promise.resolve(false);
  }

  return new Promise((resolve) => {
    const textarea = el('textarea', {
      className: 'note-textarea',
      rows: 4,
      placeholder: '记下题干限定词、易错点或解题思路…',
      value: existing,
      'aria-label': '个人笔记',
    });

    const saveBtn = el(
      'button',
      {
        type: 'button',
        className: 'dialog-btn primary',
      },
      '保存'
    );

    const syncBtn = () => {
      const hasDraft = textarea.value.trim().length > 0;
      const hasExisting = existing.length > 0;
      saveBtn.disabled = !hasDraft && !hasExisting;
      if (!hasDraft && hasExisting) {
        saveBtn.textContent = '删除笔记';
        saveBtn.classList.add('danger');
        saveBtn.classList.remove('primary');
      } else {
        saveBtn.textContent = '保存';
        saveBtn.classList.add('primary');
        saveBtn.classList.remove('danger');
      }
    };
    textarea.addEventListener('input', syncBtn);
    syncBtn();

    const finish = (saved) => {
      if (settled) return;
      settled = true;
      document.removeEventListener('keydown', onKey);
      backdrop.classList.add('is-closing');
      setTimeout(() => {
        if (backdrop.parentNode) backdrop.parentNode.removeChild(backdrop);
        onClose?.();
        resolve(saved);
      }, 150);
    };

    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        finish(false);
      }
    };
    document.addEventListener('keydown', onKey);

    saveBtn.addEventListener('click', () => {
      const next = textarea.value.trim();
      state.saveNote(question.key, next);
      showToast(next ? '笔记已保存' : '笔记已删除');
      finish(true);
    });

    const cancelBtn = el(
      'button',
      {
        type: 'button',
        className: 'dialog-btn ghost',
        onClick: () => finish(false),
      },
      '取消'
    );

    const card = el(
      'div',
      { className: 'dialog-card note-dialog-card', role: 'dialog', 'aria-modal': 'true' },
      el('div', { className: 'dialog-header' }, '个人笔记'),
      el('div', { className: 'dialog-body' }, textarea),
      el('div', { className: 'dialog-actions' }, cancelBtn, saveBtn)
    );

    const backdrop = el(
      'div',
      {
        className: 'modal-backdrop',
        onClick: (e) => {
          if (e.target === backdrop) finish(false);
        },
      },
      card
    );

    root.appendChild(backdrop);
    queueMicrotask(() => {
      textarea.focus();
      const len = textarea.value.length;
      try {
        textarea.setSelectionRange(len, len);
      } catch {
        // ignore
      }
    });
  });
}

/**
 * 题目工具栏：复制完整题干 / 写笔记或查看笔记 / （仅判断题）标记不确定。
 */
export function buildQuestionTools({
  state,
  question,
  onInteract = null,
  onNoteOpen = null,
  onNoteClose = null,
  onChanged = null,
}) {
  const isJudge = !question.isBlank && question.mode === 'judge';
  const note = state.noteOf(question.key);
  const uncertain = isJudge && state.isUncertain(question.key);

  const noteBtn = el(
    'button',
    {
      type: 'button',
      className: `qtool-btn ${note ? 'active' : ''}`,
      onClick: (e) => {
        e.stopPropagation();
        onInteract?.();
        onNoteOpen?.();
        openNoteDialog({
          state,
          question,
          onClose: () => {
            onNoteClose?.();
            onChanged?.();
          },
        });
      },
    },
    icon('editNote', 15),
    el('span', null, note ? '查看笔记' : '写笔记')
  );

  const copyBtn = el(
    'button',
    {
      type: 'button',
      className: 'qtool-btn',
      onClick: (e) => {
        e.stopPropagation();
        playSound('tap', state.soundEnabled);
        copyPlainText(question.displayStem);
      },
    },
    icon('copy', 15),
    el('span', null, '复制题干')
  );

  const uncertainBtn = isJudge
    ? el(
        'button',
        {
          type: 'button',
          className: `qtool-btn ${uncertain ? 'active uncertain' : ''}`,
          'aria-pressed': uncertain ? 'true' : 'false',
          onClick: (e) => {
            e.stopPropagation();
            onInteract?.();
            haptic('light');
            playSound('tap', state.soundEnabled);
            state.toggleUncertain(question);
            onChanged?.();
          },
        },
        icon(uncertain ? 'check' : 'helpCircle', 15),
        el('span', null, uncertain ? '已标不确定' : '标记不确定')
      )
    : null;

  return el('div', { className: 'question-tools-row' }, noteBtn, uncertainBtn, copyBtn);
}
