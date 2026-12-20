import {
  buildBookmarkButton,
  buildCustomHeader,
  buildMasteryPill,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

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
    const favWrap = el('div');
    const syncFav = () => {
      favWrap.innerHTML = '';
      favWrap.appendChild(
        buildBookmarkButton({
          active: state.isFavorite(q.key),
          size: 36,
          onToggle: () => {
            state.toggleFavorite(q.key);
            syncFav();
          },
        })
      );
    };
    syncFav();

    openSheet({
      content: (close) => [
        el(
          'div',
          { style: { padding: '4px 14px 16px' } },
          el(
            'div',
            { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' } },
            q.unitLabel
              ? el(
                  'div',
                  {
                    style: {
                      fontSize: '10.5px',
                      letterSpacing: '1px',
                      fontWeight: '600',
                      color: 'var(--on-surface-variant)',
                    },
                  },
                  q.unitLabel
                )
              : el('span'),
            favWrap
          ),
          el('div', { style: { fontSize: '15px', lineHeight: '1.7' } }, q.displayStem),
          q.isBlank && q.blanks.length > 0
            ? el(
                'div',
                null,
                el('div', { style: { marginTop: '14px', fontSize: '10.5px', color: 'var(--on-surface-variant)' } }, '标准答案'),
                el('div', { style: { marginTop: '4px', fontSize: '13px', lineHeight: '1.6' } }, q.blanks.join('；'))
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
                    marginTop: '14px',
                    fontSize: '12.5px',
                    lineHeight: '1.65',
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
              className: 'bio-btn h50 press-scale',
              style: { marginTop: '18px' },
              onClick: () => {
                close();
                practice([q], isBlank);
              },
            },
            icon('replay', 18),
            el('span', null, '重练这道')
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

      const heroCard = el(
        'div',
        { className: 'bio-card grad', style: { padding: '16px 18px' } },
        el(
          'div',
          { style: { display: 'flex', alignItems: 'center', gap: '11px' } },
          el(
            'div',
            {
              className: 'soft-icon',
              style: {
                width: '38px',
                height: '38px',
                background: 'rgba(178, 58, 46, 0.09)',
                color: 'var(--judge-false)',
              },
            },
            icon('replay', 20)
          ),
          el(
            'div',
            { style: { flex: '1', minWidth: '0' } },
            el('div', { style: { fontSize: '13.5px', fontWeight: '600' } }, '连对 2 次自动移出'),
            el(
              'div',
              { style: { fontSize: '10.5px', color: 'var(--on-surface-variant)', marginTop: '2px' } },
              '错了就回来，直到把它练成会的。'
            )
          )
        ),
        el('div', { style: { height: '13px' } }),
        el(
          'button',
          {
            type: 'button',
            className: 'bio-btn h48 press-scale',
            disabled: questions.length === 0,
            onClick: () => practice(questions, isBlank),
          },
          icon('replay', 18),
          el('span', null, questions.length === 0 ? '暂无错题可重练' : `重练全部 ${questions.length} 道`)
        )
      );

      const listEl =
        questions.length === 0
          ? el(
              'div',
              { className: 'empty-box' },
              el('div', { className: 'empty-icon-box' }, icon('taskAlt', 27)),
              el('div', { className: 'empty-title' }, '这本没有错题'),
              el('div', { className: 'empty-sub' }, '答错的题会自动进来；连对两次就毕业。')
            )
          : el(
              'div',
              null,
              questions.map((q) => {
                const m = state.mistakeOf(q);
                const p = state.progressOf(q);
                const isSel = selected && selected.key === q.key;
                return el(
                  'div',
                  {
                    role: 'button',
                    tabIndex: 0,
                    className: `record-card mistake-row ${isSel ? 'selected' : ''}`,
                    onClick: () => {
                      if (window.innerWidth >= 1000) {
                        selected = q;
                        nav.rerender();
                      } else {
                        showMobileDetail(q, isBlank);
                      }
                    },
                    onKeydown: (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (window.innerWidth >= 1000) {
                          selected = q;
                          nav.rerender();
                        } else {
                          showMobileDetail(q, isBlank);
                        }
                      }
                    },
                  },
                  el('div', { className: 'record-stem' }, q.displayStem),
                  el(
                    'div',
                    { className: 'record-meta-row' },
                    el('span', { className: 'record-unit' }, q.shortUnit || book.name),
                    el('span', { className: 'wrong-count-pill' }, `错 ${m.wrong} 次`),
                    el('span', { style: { flexShrink: '0' } }, `连对 ${m.streak}`),
                    el(
                      'div',
                      { className: 'record-right-group' },
                      buildBookmarkButton({
                        active: state.isFavorite(q.key),
                        size: 30,
                        onToggle: () => state.toggleFavorite(q.key),
                      }),
                      buildMasteryPill(p.mastery, true),
                      el('span', { style: { color: 'var(--outline)', display: 'flex' } }, icon('chevronRight', 17))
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
          { className: 'bio-card hint-tint' },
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
          el('div', { style: { height: '14px' } }),
          el(
            'button',
            {
              type: 'button',
              className: 'bio-btn h48 press-scale',
              disabled: questions.length === 0,
              onClick: () => practice(questions, isBlank),
            },
            icon('replay', 18),
            el('span', null, questions.length === 0 ? '暂无错题' : `重练全部 ${questions.length} 道`)
          )
        ),
        selected
          ? el(
              'div',
              { className: 'bio-card', style: { padding: '16px 18px 18px' } },
              el(
                'div',
                { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: '8px' } },
                selected.unitLabel
                  ? el(
                      'div',
                      {
                        style: {
                          fontSize: '10.5px',
                          letterSpacing: '1px',
                          fontWeight: '600',
                          color: 'var(--on-surface-variant)',
                        },
                      },
                      selected.unitLabel
                    )
                  : el('span'),
                buildBookmarkButton({
                  active: state.isFavorite(selected.key),
                  size: 36,
                  onToggle: () => state.toggleFavorite(selected.key),
                })
              ),
              el('div', { style: { fontSize: '14.5px', lineHeight: '1.7' } }, selected.displayStem),
              selected.isBlank && selected.blanks.length > 0
                ? el(
                    'div',
                    null,
                    el('div', { style: { marginTop: '12px', fontSize: '10.5px', color: 'var(--on-surface-variant)' } }, '标准答案'),
                    el('div', { style: { marginTop: '4px', fontSize: '12.5px' } }, selected.blanks.join('；'))
                  )
                : el(
                    'div',
                    { style: { marginTop: '12px', fontSize: '12.5px' } },
                    `正确答案：${selected.answer ? '正确' : '错误'}`
                  ),
              selected.analysis
                ? el(
                    'div',
                    {
                      style: {
                        marginTop: '12px',
                        fontSize: '12.5px',
                        lineHeight: '1.65',
                        color: 'var(--on-surface-variant)',
                      },
                    },
                    selected.analysis
                  )
                : null,
              el('div', { style: { height: '14px' } }),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn-tonal',
                  onClick: () => practice([selected], isBlank),
                },
                '重练这道'
              )
            )
          : null
      );

      return el(
        'div',
        null,
        buildCustomHeader({
          leadingIcon: 'arrowBack',
          onLeading: () => nav.pop(),
          title: '错题本',
          trailing: el(
            'span',
            { className: `bio-header-pill ${questions.length > 0 ? 'danger' : ''}` },
            `${questions.length} 道`
          ),
        }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el(
            'div',
            { className: 'two-pane' },
            el('div', { className: 'col-stack', style: { gap: '14px' } }, heroCard, listEl),
            sidePane
          )
        )
      );
    },
  };
}
