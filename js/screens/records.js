import { Mastery } from '../models.js';
import {
  buildBioSegmented,
  buildBookmarkButton,
  buildCustomHeader,
  buildHairline,
  buildMasteryPill,
  buildSpecimenStrip,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

export function createRecordsSession({ state, nav, book }) {
  let filter = null;
  let favOnly = false;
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

  function buildDetailBody(q) {
    const p = state.progressOf(q);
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

    return el(
      'div',
      null,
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
            { style: { marginTop: '12px', fontSize: '13px', color: 'var(--on-surface)' } },
            `正确答案：${q.answer ? '正确' : '错误'}`
          ),
      q.analysis
        ? el(
            'div',
            null,
            el('div', { style: { marginTop: '14px' } }, buildHairline()),
            el(
              'div',
              { style: { marginTop: '12px', fontSize: '12.5px', lineHeight: '1.65', color: 'var(--on-surface-variant)' } },
              q.analysis
            )
          )
        : null,
      el(
        'div',
        { style: { marginTop: '16px' } },
        buildSpecimenStrip([
          { label: '练过', value: `${p.seen} 次`, iconName: 'repeat' },
          { label: '答错', value: `${p.wrong} 次`, iconName: 'close' },
          { label: '掌握度', value: Mastery.label(p.mastery), iconName: 'eco' },
        ])
      )
    );
  }

  function showDetailSheet(q) {
    openSheet({
      content: () => [el('div', { style: { padding: '4px 14px 16px' } }, buildDetailBody(q))],
    });
  }

  return {
    render() {
      const questions = state.questionsWithProgress(book);
      const favCount = questions.filter((q) => state.isFavorite(q.key)).length;
      const visible = questions.filter((q) => {
        if (favOnly && !state.isFavorite(q.key)) return false;
        if (filter !== null && state.progressOf(q).mastery !== filter) return false;
        return true;
      });

      const counts = {
        unknown: questions.filter((q) => state.progressOf(q).mastery === Mastery.unknown).length,
        practicing: questions.filter((q) => state.progressOf(q).mastery === Mastery.practicing).length,
        mastered: questions.filter((q) => state.progressOf(q).mastery === Mastery.mastered).length,
      };
      const seenTotal = questions.filter((q) => state.progressOf(q).seen > 0).length;

      const overviewCard = el(
        'div',
        { className: 'bio-card r20 overview-card' },
        el(
          'div',
          { className: 'overview-grid' },
          statCell(counts.mastered, '已掌握', 'var(--mastery-mastered)'),
          el('div', { className: 'overview-vdiv' }),
          statCell(counts.practicing, '练习中', 'var(--mastery-practicing)'),
          el('div', { className: 'overview-vdiv' }),
          statCell(counts.unknown, '未掌握', 'var(--mastery-unknown)')
        ),
        el('div', { style: { marginTop: '12px' } }, buildHairline()),
        el(
          'div',
          { style: { marginTop: '10px', display: 'flex', alignItems: 'center', gap: '5px', fontSize: '11px', color: 'var(--on-surface-variant)' } },
          el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('bolt', 14)),
          el('span', null, `练过 ${seenTotal} / ${questions.length} 题`)
        )
      );

      const filters = [null, Mastery.unknown, Mastery.practicing, Mastery.mastered];
      const segFilter = buildBioSegmented({
        labels: ['全部', '未掌握', '练习中', '已掌握'],
        values: filters,
        selected: Math.max(0, filters.indexOf(filter)),
        heightClass: 'h42',
        onChanged: (nextFilter) => {
          filter = nextFilter;
          nav.rerender();
        },
      });

      const favChip = el(
        'button',
        {
          type: 'button',
          className: `kp-filter-chip ${favOnly ? 'active' : ''}`,
          style: { alignSelf: 'flex-start' },
          onClick: () => {
            favOnly = !favOnly;
            nav.rerender();
          },
        },
        icon(favOnly ? 'bookmarkFilled' : 'bookmark', 15),
        el('span', null, `只看收藏 ${favCount}`)
      );

      const listEl =
        visible.length === 0
          ? el(
              'div',
              { className: 'empty-box' },
              el('div', { className: 'empty-icon-box' }, icon('timeline', 25)),
              el('div', { className: 'empty-title' }, '这一档还没有记录'),
              el(
                'div',
                { className: 'empty-sub' },
                '练过的题会按掌握度归档；连续答对两次会进入「已掌握」。'
              )
            )
          : el(
              'div',
              null,
              visible.map((q) => {
                const p = state.progressOf(q);
                const isSel = selected && selected.key === q.key;
                return el(
                  'div',
                  {
                    role: 'button',
                    tabIndex: 0,
                    className: `record-card ${isSel ? 'selected' : ''}`,
                    onClick: () => {
                      if (window.innerWidth >= 1000) {
                        selected = q;
                        nav.rerender();
                      } else {
                        showDetailSheet(q);
                      }
                    },
                    onKeydown: (e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (window.innerWidth >= 1000) {
                          selected = q;
                          nav.rerender();
                        } else {
                          showDetailSheet(q);
                        }
                      }
                    },
                  },
                  el(
                    'div',
                    { className: 'record-top-row' },
                    el('span', { className: 'dot dot-lg', style: { background: masteryColor(p.mastery) } }),
                    el('div', { className: 'record-stem' }, q.displayStem)
                  ),
                  el(
                    'div',
                    { className: 'record-meta-row indent' },
                    el('span', { className: 'record-unit' }, q.shortUnit || book.name),
                    el('span', { className: 'record-counts' }, `练 ${p.seen} · 错 ${p.wrong}`),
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

      const detailPane = !selected
        ? el(
            'div',
            { className: 'bio-card hint-tint' },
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
        : el('div', { className: 'bio-card' }, buildDetailBody(selected));

      return el(
        'div',
        null,
        buildCustomHeader({
          leadingIcon: 'arrowBack',
          onLeading: () => nav.pop(),
          title: '练习记录',
          trailing: el('span', { className: 'bio-header-count' }, `${visible.length} 题`),
        }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el(
            'div',
            { className: 'two-pane' },
            el('div', { className: 'col-stack', style: { gap: '12px' } }, overviewCard, segFilter, favChip, listEl),
            el('div', { className: 'col-stack' }, detailPane)
          )
        )
      );
    },
  };
}

function statCell(value, label, color) {
  return el(
    'div',
    { className: 'overview-cell' },
    el('div', { className: 'overview-num', style: { color } }, String(value)),
    el('div', { className: 'overview-label' }, label)
  );
}
