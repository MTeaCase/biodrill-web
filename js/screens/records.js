import { Mastery } from '../models.js';
import { buildAppBar, el, icon, openSheet } from '../ui/components.js';

export function createRecordsSession({ state, nav, book }) {
  let filter = null;
  let selected = null;

  function masteryColor(level) {
    switch (level) {
      case Mastery.unknown:
        return 'var(--mastery-unknown)';
      case Mastery.practicing:
        return 'var(--mastery-practicing)';
      default:
        return 'var(--mastery-mastered)';
    }
  }

  function showDetailSheet(q) {
    const p = state.progressOf(q);
    openSheet({
      title: '题目详情',
      content: () => [
        el(
          'div',
          { style: { padding: '4px 12px 10px' } },
          el('div', { style: { fontSize: '15px', lineHeight: '1.7' } }, q.displayStem),
          q.isBlank && q.blanks.length > 0
            ? el(
                'div',
                { style: { marginTop: '12px', fontSize: '13px' } },
                `标准答案：${q.blanks.join('；')}`
              )
            : el(
                'div',
                { style: { marginTop: '12px', fontSize: '13px' } },
                `正确答案：${q.answer ? '正确' : '错误'}`
              ),
          q.analysis
            ? el(
                'div',
                {
                  style: {
                    marginTop: '10px',
                    fontSize: '13px',
                    lineHeight: '1.6',
                    color: 'var(--on-surface-variant)',
                  },
                },
                q.analysis
              )
            : null,
          el(
            'div',
            {
              style: {
                marginTop: '12px',
                fontSize: '12px',
                color: 'var(--on-surface-variant)',
              },
            },
            `练 ${p.seen} 次 · 错 ${p.wrong} 次 · ${Mastery.label(p.mastery)}`
          )
        ),
      ],
    });
  }

  return {
    render() {
      const questions = state.questionsWithProgress(book);
      const visible =
        filter === null
          ? questions
          : questions.filter((q) => state.progressOf(q).mastery === filter);

      const chips = el(
        'div',
        { className: 'chip-row' },
        [
          ['全部', null],
          ['未掌握', Mastery.unknown],
          ['练习中', Mastery.practicing],
          ['已掌握', Mastery.mastered],
        ].map(([label, val]) =>
          el(
            'button',
            {
              type: 'button',
              className: `chip ${filter === val ? 'selected' : ''}`,
              onClick: () => {
                filter = val;
                nav.rerender();
              },
            },
            label
          )
        )
      );

      const listEl =
        visible.length === 0
          ? el('div', { className: 'empty-state' }, '还没有记录')
          : el(
              'div',
              null,
              visible.map((q) => {
                const p = state.progressOf(q);
                const isSel = selected && selected.key === q.key;
                return el(
                  'button',
                  {
                    type: 'button',
                    className: `record-card ${isSel ? 'selected' : ''}`,
                    onClick: () => {
                      if (window.innerWidth >= 1000) {
                        selected = q;
                        nav.rerender();
                      } else {
                        showDetailSheet(q);
                      }
                    },
                  },
                  el('span', {
                    className: 'dot dot-lg',
                    style: { background: masteryColor(p.mastery), marginTop: '6px' },
                  }),
                  el(
                    'div',
                    { className: 'tile-main' },
                    el('div', { className: 'record-stem' }, q.displayStem),
                    el(
                      'div',
                      { className: 'record-sub' },
                      `${q.unit || book.name} · 练 ${p.seen} 次 · 错 ${p.wrong} 次 · ${Mastery.label(p.mastery)}`
                    )
                  )
                );
              })
            );

      const detailPane = !selected
        ? el(
            'div',
            { className: 'card' },
            el(
              'div',
              { className: 'card-header-row' },
              el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('touch', 18)),
              el('span', null, '题目详情')
            ),
            el(
              'div',
              { className: 'card-body-text' },
              '点左侧任意一条记录，这里显示完整题干、标准答案、解析与练习次数。'
            )
          )
        : (() => {
            const p = state.progressOf(selected);
            return el(
              'div',
              { className: 'card' },
              el('div', { style: { fontSize: '15px', lineHeight: '1.7' } }, selected.displayStem),
              selected.isBlank && selected.blanks.length > 0
                ? el(
                    'div',
                    { style: { marginTop: '12px', fontSize: '13px' } },
                    `标准答案：${selected.blanks.join('；')}`
                  )
                : el(
                    'div',
                    { style: { marginTop: '12px', fontSize: '13px' } },
                    `正确答案：${selected.answer ? '正确' : '错误'}`
                  ),
              selected.analysis
                ? el(
                    'div',
                    {
                      style: {
                        marginTop: '10px',
                        fontSize: '13px',
                        lineHeight: '1.6',
                        color: 'var(--on-surface-variant)',
                      },
                    },
                    selected.analysis
                  )
                : null,
              el(
                'div',
                {
                  style: {
                    marginTop: '12px',
                    fontSize: '12px',
                    color: 'var(--on-surface-variant)',
                  },
                },
                `练 ${p.seen} 次 · 错 ${p.wrong} 次 · ${Mastery.label(p.mastery)}`
              )
            );
          })();

      return el(
        'div',
        null,
        buildAppBar({ title: '练习记录', onLeading: () => nav.pop() }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el(
            'div',
            { className: 'two-pane' },
            el('div', null, chips, listEl),
            el('div', { className: 'col-stack' }, detailPane)
          )
        )
      );
    },
  };
}
