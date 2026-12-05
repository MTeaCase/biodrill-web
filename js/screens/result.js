import { buildAppBar, el } from '../ui/components.js';

export function renderResultScreen({ nav, title, total, correct, wrong, elapsedMs }) {
  const percent = total === 0 ? 0 : Math.round((correct * 100) / total);
  const scoreEl = el('div', { className: 'result-score' }, '0%');

  animateCount(scoreEl, percent);

  const wrongPane =
    wrong.length === 0
      ? el(
          'div',
          { style: { fontSize: '14px', color: 'var(--on-surface-variant)' } },
          '没有错题'
        )
      : el(
          'div',
          null,
          el(
            'div',
            { style: { fontSize: '14px', fontWeight: '700', marginBottom: '10px' } },
            `错题 ${wrong.length} 道`
          ),
          wrong.map((item) => {
            const q = item.question;
            const note = item.note ?? q.analysis;
            return el(
              'div',
              { className: 'wrong-card' },
              el('div', { className: 'wrong-stem' }, q.displayStem),
              el('div', { className: 'wrong-user' }, `你的答案：${item.userAnswer}`),
              q.isBlank && q.blanks.length > 0
                ? el('div', { className: 'wrong-answer' }, `标准答案：${q.blanks.join('；')}`)
                : el(
                    'div',
                    { className: 'wrong-answer' },
                    `正确答案：${q.answer ? '正确' : '错误'}`
                  ),
              note ? el('div', { className: 'wrong-note' }, note) : null
            );
          })
        );

  const summaryPane = el(
    'div',
    { className: 'col-stack' },
    scoreEl,
    el('div', { className: 'result-sub' }, `答对 ${correct} / ${total} 题`),
    el('div', { className: 'result-time' }, `用时 ${formatDuration(elapsedMs)}`),
    el(
      'button',
      {
        type: 'button',
        className: 'btn-tonal',
        onClick: () => nav.popToRoot(),
      },
      '返回首页'
    )
  );

  return el(
    'div',
    null,
    buildAppBar({
      title,
      leading: 'close',
      center: true,
      onLeading: () => nav.popToRoot(),
    }),
    el(
      'div',
      { className: 'page-shell wide-max' },
      el('div', { className: 'two-pane result-grid' }, summaryPane, wrongPane)
    )
  );
}

function animateCount(node, target) {
  if (target <= 0) {
    node.textContent = '0%';
    return;
  }
  const duration = 650;
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = `${Math.round(target * eased)}%`;
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
