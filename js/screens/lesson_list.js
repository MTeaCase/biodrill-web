import { buildCustomHeader, el, icon } from '../ui/components.js';

export function renderLessonListScreen({ state, nav, book }) {
  const lessons = state.lessonsOf(book);
  const names = Array.from(lessons.keys());
  const doneCount = names.filter((n) => state.isLessonDone(book.seedId, n)).length;
  const seenQuestions = state.questionsWithProgress(book, { onlySeen: true });

  return el(
    'div',
    null,
    buildCustomHeader({
      leadingIcon: 'arrowBack',
      onLeading: () => nav.pop(),
      title: '指定课节',
      narrow: true,
      trailing: el('span', { className: 'bio-header-pill' }, `${names.length} 课节`),
    }),
    el(
      'div',
      { className: 'page-shell' },
      el(
        'div',
        {
          style: {
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: '4px 4px 12px',
            fontSize: '12.5px',
            color: 'var(--on-surface-variant)',
          },
        },
        el('span', null, `已完成 ${doneCount} / ${names.length} 课`),
        el('span', { style: { fontSize: '11px' } }, `${names.length} 课节`)
      ),
      names.map((name, idx) => {
        const total = lessons.get(name) ?? 0;
        const isDone = state.isLessonDone(book.seedId, name);
        const answered = seenQuestions.filter((q) => q.lesson === name).length;
        const ratio = total === 0 ? 0 : Math.max(0, Math.min(1, answered / total));

        return el(
          'button',
          {
            type: 'button',
            className: 'lesson-card',
            onClick: () => {
              const qs = book.questions.filter((q) => q.lesson === name);
              if (qs.length > 0) {
                nav.push('blank', { book, questions: qs, title: name, markDone: true });
              }
            },
          },
          progressRing(isDone ? 1 : ratio, isDone, idx + 1),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title', style: { lineHeight: '1.4' } }, name),
            el(
              'div',
              {
                className: 'tile-sub',
                style: { color: isDone ? 'var(--judge-true)' : 'var(--on-surface-variant)' },
              },
              isDone ? `已完成 · ${total} 题` : `${total} 题 · 已练 ${answered}`
            )
          ),
          el('span', { style: { color: 'var(--outline)', display: 'flex' } }, icon('chevronRight', 20))
        );
      })
    )
  );
}

function progressRing(ratio, isDone, number) {
  const r = 14;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - ratio);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 36 36');
  svg.setAttribute('width', '34');
  svg.setAttribute('height', '34');
  svg.style.position = 'absolute';
  svg.style.transform = 'rotate(-90deg)';

  const bg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  bg.setAttribute('cx', '18');
  bg.setAttribute('cy', '18');
  bg.setAttribute('r', String(r));
  bg.setAttribute('fill', 'none');
  bg.setAttribute('stroke', 'var(--surface-variant)');
  bg.setAttribute('stroke-width', '3');
  svg.appendChild(bg);

  const fg = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  fg.setAttribute('cx', '18');
  fg.setAttribute('cy', '18');
  fg.setAttribute('r', String(r));
  fg.setAttribute('fill', 'none');
  fg.setAttribute('stroke', isDone ? 'var(--judge-true)' : 'var(--primary)');
  fg.setAttribute('stroke-width', '3');
  fg.setAttribute('stroke-linecap', 'round');
  fg.setAttribute('stroke-dasharray', c.toFixed(2));
  fg.setAttribute('stroke-dashoffset', offset.toFixed(2));
  svg.appendChild(fg);

  return el(
    'div',
    { className: 'lesson-ring' },
    svg,
    isDone
      ? el('span', { style: { color: 'var(--judge-true)', display: 'flex' } }, icon('check', 16))
      : el('span', { className: 'lesson-ring-num' }, String(number))
  );
}
