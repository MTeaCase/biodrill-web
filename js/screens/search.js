import { Mastery } from '../models.js';
import { searchPoints, searchQuestions } from '../point_bank.js';
import { buildHighlightedNodes } from '../ui/feedback.js';
import { attachLongPressCopy, buildQuestionTools } from '../ui/question_tools.js';
import {
  buildBookmarkButton,
  buildCustomHeader,
  buildHairline,
  buildMasteryPill,
  buildSpecimenStrip,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

export function createSearchSession({ state, nav }) {
  let query = '';
  let favoritesOnly = false;
  let debounceTimer = null;

  let inputEl = null;
  let clearBtnEl = null;
  let countEl = null;
  let favChipEl = null;
  let scopeHintEl = null;
  let resultsEl = null;

  const allBooks = () => [...state.judgeBooks, ...state.blankBooks];

  function computeHits() {
    const books = allBooks();
    const pointBooks = state.pointBooks ?? [];
    const hasQuery = query.trim().length > 0;

    let questionHits = [];
    let pointHits = [];

    if (hasQuery) {
      questionHits = searchQuestions(books, query);
      pointHits = searchPoints(pointBooks, query);
      if (favoritesOnly) {
        questionHits = questionHits.filter((h) => state.isFavorite(h.question.key));
        pointHits = pointHits.filter((h) => state.isFavorite(h.point.toQuestion().key));
      }
    } else if (favoritesOnly) {
      for (const book of books) {
        for (const question of book.questions) {
          if (state.isFavorite(question.key)) {
            questionHits.push({ book, question });
          }
        }
      }
      for (const book of pointBooks) {
        for (const point of book.points) {
          if (state.isFavorite(point.toQuestion().key)) {
            pointHits.push({ book, point });
          }
        }
      }
    }

    return { hasQuery, questionHits, pointHits, books, pointBooks };
  }

  function showQuestionDetail({ book, question }) {
    const p = state.progressOf(question);
    const favBtnWrap = el('div');

    const syncFavBtn = () => {
      favBtnWrap.innerHTML = '';
      favBtnWrap.appendChild(
        buildBookmarkButton({
          active: state.isFavorite(question.key),
          onToggle: () => {
            state.toggleFavorite(question.key);
            syncFavBtn();
          },
        })
      );
    };
    syncFavBtn();

    const toolsWrap = el('div');
    const syncTools = () => {
      toolsWrap.innerHTML = '';
      toolsWrap.appendChild(
        buildQuestionTools({
          state,
          question,
          onChanged: () => syncTools(),
        })
      );
    };
    syncTools();

    const stemEl = el('div', { style: { flex: '1', fontSize: '15px', lineHeight: '1.7' } }, question.displayStem);
    attachLongPressCopy(stemEl, () => question.displayStem);

    openSheet({
      title: book.name,
      subtitle: question.unitLabel || (question.isBlank ? '知识点填空' : '正误判断'),
      content: () => [
        el(
          'div',
          { style: { padding: '6px 14px 16px' } },
          el(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' } },
            stemEl,
            favBtnWrap
          ),
          toolsWrap,
          question.isBlank && question.blanks.length > 0
            ? el(
                'div',
                null,
                el('div', { style: { marginTop: '14px', fontSize: '10.5px', color: 'var(--on-surface-variant)' } }, '标准答案'),
                el('div', { style: { marginTop: '4px', fontSize: '13px', lineHeight: '1.6' } }, question.blanks.join('；'))
              )
            : el(
                'div',
                { style: { marginTop: '12px', fontSize: '13px', color: 'var(--on-surface)' } },
                `正确答案：${question.answer ? '正确' : '错误'}`
              ),
          question.analysis
            ? el(
                'div',
                null,
                el('div', { style: { marginTop: '14px' } }, buildHairline()),
                el(
                  'div',
                  { style: { marginTop: '12px', fontSize: '12.5px', lineHeight: '1.65', color: 'var(--on-surface-variant)' } },
                  question.analysis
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
        ),
      ],
    });
  }

  function showPointDetail({ book, point }) {
    const q = point.toQuestion();
    const p = state.progressOf(q);
    const favBtnWrap = el('div');

    const syncFavBtn = () => {
      favBtnWrap.innerHTML = '';
      favBtnWrap.appendChild(
        buildBookmarkButton({
          active: state.isFavorite(q.key),
          onToggle: () => {
            state.toggleFavorite(q.key);
            syncFavBtn();
          },
        })
      );
    };
    syncFavBtn();

    openSheet({
      title: book.name,
      subtitle: `${point.unit} · ${point.section}`,
      content: () => [
        el(
          'div',
          { style: { padding: '6px 14px 16px' } },
          el(
            'div',
            { style: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px' } },
            el('div', { style: { flex: '1', fontSize: '15px', lineHeight: '1.75' } }, point.text),
            favBtnWrap
          ),
          el(
            'div',
            { style: { marginTop: '16px' } },
            buildSpecimenStrip([
              { label: '看过', value: `${p.seen} 次`, iconName: 'eye' },
              { label: '没记住', value: `${p.wrong} 次`, iconName: 'close' },
              { label: '掌握度', value: Mastery.label(p.mastery), iconName: 'eco' },
            ])
          )
        ),
      ],
    });
  }

  function updateResults() {
    if (!resultsEl) return;
    const { hasQuery, questionHits, pointHits, books, pointBooks } = computeHits();

    if (clearBtnEl) clearBtnEl.style.display = query.length > 0 ? 'flex' : 'none';
    if (countEl) {
      countEl.textContent =
        hasQuery || favoritesOnly ? `题目 ${questionHits.length} · 知识点 ${pointHits.length}` : '';
    }
    if (favChipEl) {
      favChipEl.classList.toggle('active', favoritesOnly);
      favChipEl.innerHTML = '';
      favChipEl.appendChild(icon(favoritesOnly ? 'bookmarkFilled' : 'bookmark', 15));
      favChipEl.appendChild(el('span', null, `只看收藏 ${state.favorites.size}`));
    }
    if (scopeHintEl) {
      if (hasQuery) {
        const qTotal = books.reduce((s, b) => s + b.questions.length, 0);
        const pTotal = pointBooks.reduce((s, b) => s + b.total, 0);
        scopeHintEl.textContent = `在 ${qTotal} 题 / ${pTotal} 条知识点中检索`;
        scopeHintEl.style.display = '';
      } else {
        scopeHintEl.style.display = 'none';
      }
    }

    resultsEl.innerHTML = '';

    if (!hasQuery && !favoritesOnly) {
      const hotTerms = ['内环境', '渗透压', '光合作用', '减数分裂', 'ATP', '激素'];
      resultsEl.appendChild(
        el(
          'div',
          { className: 'empty-box' },
          el('div', { className: 'empty-icon-box' }, icon('search', 24)),
          el('div', { className: 'empty-title' }, '搜索题目与知识点'),
          el(
            'div',
            { className: 'empty-sub' },
            '输入关键词，点书签可收藏，也可以切到「只看收藏」。'
          ),
          el(
            'div',
            { className: 'search-hot-wrap' },
            el('div', { className: 'search-hot-label' }, '常用热词'),
            el(
              'div',
              { className: 'search-hot-chips' },
              hotTerms.map((term) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'kp-filter-chip',
                    onClick: () => {
                      query = term;
                      if (inputEl) inputEl.value = term;
                      updateResults();
                    },
                  },
                  term
                )
              )
            )
          )
        )
      );
      return;
    }

    if (questionHits.length === 0 && pointHits.length === 0) {
      resultsEl.appendChild(
        el(
          'div',
          { className: 'empty-box' },
          el('div', { className: 'empty-icon-box' }, icon(favoritesOnly && !hasQuery ? 'bookmark' : 'search', 24)),
          el('div', { className: 'empty-title' }, favoritesOnly && !hasQuery ? '还没有收藏' : '没有找到相关内容'),
          el(
            'div',
            { className: 'empty-sub' },
            favoritesOnly && !hasQuery
              ? '在题目、错题或快过卡片上点书签，就会出现在这里。'
              : '换个更短的关键词，或者检查错别字再试试。'
          )
        )
      );
      return;
    }

    if (questionHits.length > 0) {
      resultsEl.appendChild(
        el(
          'div',
          { className: 'search-section-head' },
          el('span', null, '题目'),
          el('span', { className: 'bio-header-pill' }, `${questionHits.length}`)
        )
      );
      for (const hit of questionHits) {
        const { book, question } = hit;
        const p = state.progressOf(question);
        resultsEl.appendChild(
          el(
            'div',
            {
              className: 'record-card search-row',
              role: 'button',
              tabIndex: 0,
              onClick: () => showQuestionDetail(hit),
              onKeydown: (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  showQuestionDetail(hit);
                }
              },
            },
            el(
              'div',
              { className: 'search-row-top' },
              el(
                'div',
                { style: { flex: '1', minWidth: '0' } },
                el(
                  'div',
                  { className: 'search-row-kicker' },
                  `${book.name}${question.shortUnit ? ` · ${question.shortUnit}` : ''}`
                ),
                el('div', { className: 'record-stem' }, buildHighlightedNodes(question.displayStem, query))
              ),
              buildBookmarkButton({
                active: state.isFavorite(question.key),
                size: 34,
                popKey: question.key,
                onToggle: () => state.toggleFavorite(question.key),
              })
            ),
            el(
              'div',
              { className: 'record-meta-row' },
              el('span', { className: 'record-unit' }, question.isBlank ? '填空题' : '判断题'),
              el('span', { className: 'record-counts' }, `练 ${p.seen} · 错 ${p.wrong}`),
              el('div', { className: 'record-right-group' }, buildMasteryPill(p.mastery, true))
            )
          )
        );
      }
    }

    if (pointHits.length > 0) {
      resultsEl.appendChild(
        el(
          'div',
          { className: 'search-section-head', style: { marginTop: questionHits.length > 0 ? '14px' : '0' } },
          el('span', null, '知识点'),
          el('span', { className: 'bio-header-pill' }, `${pointHits.length}`)
        )
      );
      for (const hit of pointHits) {
        const { book, point } = hit;
        const q = point.toQuestion();
        const p = state.progressOf(q);
        resultsEl.appendChild(
          el(
            'div',
            {
              className: 'record-card search-row',
              role: 'button',
              tabIndex: 0,
              onClick: () => showPointDetail(hit),
              onKeydown: (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  showPointDetail(hit);
                }
              },
            },
            el(
              'div',
              { className: 'search-row-top' },
              el(
                'div',
                { style: { flex: '1', minWidth: '0' } },
                el('div', { className: 'search-row-kicker' }, `${book.name} · ${point.unit} / ${point.section}`),
                el('div', { className: 'record-stem' }, buildHighlightedNodes(point.text, query))
              ),
              buildBookmarkButton({
                active: state.isFavorite(q.key),
                size: 34,
                popKey: q.key,
                onToggle: () => state.toggleFavorite(q.key),
              })
            ),
            el(
              'div',
              { className: 'record-meta-row' },
              el('span', { className: 'record-unit' }, '知识点快过'),
              el('span', { className: 'record-counts' }, `看过 ${p.seen}`),
              el('div', { className: 'record-right-group' }, buildMasteryPill(p.mastery, true))
            )
          )
        );
      }
    }
  }

  return {
    onUnmount() {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    },
    render() {
      // 若正在搜索输入框输入时因收藏切换触发重绘，恢复焦点与光标位置
      const wasFocused = document.activeElement === inputEl;
      const selStart = wasFocused ? inputEl.selectionStart : null;

      clearBtnEl = el(
        'button',
        {
          type: 'button',
          className: 'search-clear-btn',
          'aria-label': '清空搜索',
          style: { display: query.length > 0 ? 'flex' : 'none' },
          onClick: () => {
            query = '';
            if (inputEl) {
              inputEl.value = '';
              inputEl.focus();
            }
            updateResults();
          },
        },
        icon('cancel', 18)
      );

      inputEl = el('input', {
        type: 'search',
        className: 'search-input',
        placeholder: '搜索题干、解析、答案或知识点…',
        value: query,
        onInput: (e) => {
          query = e.target.value;
          clearTimeout(debounceTimer);
          debounceTimer = setTimeout(() => updateResults(), 120);
        },
      });

      const searchBox = el(
        'div',
        { className: 'search-box-wrap' },
        el('span', { className: 'search-lead-icon' }, icon('search', 19)),
        inputEl,
        clearBtnEl
      );

      favChipEl = el('button', {
        type: 'button',
        className: `kp-filter-chip ${favoritesOnly ? 'active' : ''}`,
        onClick: () => {
          favoritesOnly = !favoritesOnly;
          updateResults();
        },
      });

      scopeHintEl = el('span', { className: 'search-scope-hint' });
      countEl = el('span', { className: 'bio-header-count' }, '');
      resultsEl = el('div', { className: 'search-results-list' });

      updateResults();

      if (wasFocused && inputEl) {
        queueMicrotask(() => {
          inputEl?.focus();
          if (selStart !== null) {
            try {
              inputEl?.setSelectionRange(selStart, selStart);
            } catch {
              // ignore
            }
          }
        });
      }

      return el(
        'div',
        null,
        buildCustomHeader({
          leadingIcon: 'arrowBack',
          onLeading: () => nav.pop(),
          title: '搜索',
          trailing: countEl,
          narrow: true,
        }),
        el(
          'div',
          { className: 'page-shell', style: { maxWidth: '820px' } },
          searchBox,
          el(
            'div',
            { className: 'search-filter-row' },
            favChipEl,
            scopeHintEl
          ),
          resultsEl
        )
      );
    },
  };
}
