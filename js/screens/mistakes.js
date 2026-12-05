import { buildAppBar, el, icon, openSheet } from '../ui/components.js';

export function createMistakesSession({ state, nav, book }) {
  let selected = null;

  function practice(list, isBlank) {
    if (list.length === 0) return;
    if (isBlank) {
      nav.push('blank', { book, questions: list, title: '错题重练' });
    } else {
      nav.push('judge', { book, questions: list });
    }
  }

  function showMobileDetail(q, isBlank) {
    openSheet({
      title: '错题详情',
      content: (close) => [
        el(
          'div',
          { style: { padding: '4px 12px 12px' } },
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
            'button',
            {
              type: 'button',
              className: 'btn-tonal',
              style: { marginTop: '14px' },
              onClick: () => {
                close();
                practice([q], isBlank);
              },
            },
            '重练这道'
          )
        ),
      ],
    });
  }

  return {
    render() {
      const questions = state.mistakesOf(book);
      const isBlank = book.questions.length > 0 && book.questions[0].isBlank;
      if (selected && !questions.some((q) => q.key === selected.key)) {
        selected = null;
      }

      const listEl =
        questions.length === 0
          ? el('div', { className: 'empty-state' }, '还没有错题')
          : el(
              'div',
              null,
              questions.map((q) => {
                const m = state.mistakeOf(q);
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
                        showMobileDetail(q, isBlank);
                      }
                    },
                  },
                  el(
                    'div',
                    { className: 'tile-main' },
                    el('div', { className: 'record-stem' }, q.displayStem),
                    el(
                      'div',
                      { className: 'record-sub' },
                      `${q.unit || book.name} · 错 ${m.wrong} 次 · 连对 ${m.streak}`
                    )
                  )
                );
              })
            );

      const sidePane = el(
        'div',
        { className: 'col-stack' },
        el(
          'div',
          { className: 'card' },
          el(
            'div',
            { className: 'card-header-row' },
            el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('replay', 18)),
            el('span', null, '错题重练')
          ),
          el(
            'div',
            { className: 'card-body-text' },
            '连对 2 次的题会自动移出。可以只重练当前选中的这道，也可以整本错题再来一轮。'
          ),
          el('div', { style: { height: '12px' } }),
          selected
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'btn-tonal',
                  style: { marginBottom: '8px' },
                  onClick: () => practice([selected], isBlank),
                },
                '重练这道'
              )
            : null,
          el(
            'button',
            {
              type: 'button',
              className: 'btn-primary',
              disabled: questions.length === 0,
              onClick: () => practice(questions, isBlank),
            },
            '重练全部错题'
          )
        ),
        selected
          ? el(
              'div',
              { className: 'card' },
              el('div', { style: { fontSize: '14.5px', lineHeight: '1.7' } }, selected.displayStem),
              selected.isBlank && selected.blanks.length > 0
                ? el(
                    'div',
                    { style: { marginTop: '10px', fontSize: '13px' } },
                    `标准答案：${selected.blanks.join('；')}`
                  )
                : el(
                    'div',
                    { style: { marginTop: '10px', fontSize: '13px' } },
                    `正确答案：${selected.answer ? '正确' : '错误'}`
                  ),
              selected.analysis
                ? el(
                    'div',
                    {
                      style: {
                        marginTop: '10px',
                        fontSize: '12.5px',
                        lineHeight: '1.6',
                        color: 'var(--on-surface-variant)',
                      },
                    },
                    selected.analysis
                  )
                : null
            )
          : null
      );

      return el(
        'div',
        null,
        buildAppBar({ title: `错题本 · ${questions.length} 道`, onLeading: () => nav.pop() }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el('div', { className: 'two-pane' }, listEl, sidePane)
        ),
        questions.length > 0
          ? el(
              'button',
              {
                type: 'button',
                className: 'fab mobile-only',
                onClick: () => practice(questions, isBlank),
              },
              icon('replay', 18),
              el('span', null, '再练一轮')
            )
          : null
      );
    },
  };
}
