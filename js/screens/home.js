import { PointStatusFilter } from '../point_bank.js';
import { openExternal } from '../storage.js';
import { androidApkUrl, apkVersion, releaseListUrl } from '../version.js';
import {
  buildBioSegmented,
  buildGrowthRings,
  buildHairline,
  buildMasteryBar,
  buildProgress,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

export function renderHomeScreen({ state, nav, uiState, onResume = null }) {
  const isPointMode = state.mode === 'point';
  const isBlankMode = state.mode === 'blank';
  const pointBooks = state.pointBooks ?? [];
  const activePointBook = isPointMode
    ? pointBooks.find((b) => b.seedId === (state.pointSeed || uiState.pointSeed)) ?? pointBooks[0] ?? null
    : null;
  const activePointStats = activePointBook ? state.pointStats(activePointBook) : null;

  const books = isPointMode ? [] : state.booksOf(isBlankMode ? 'blank' : uiState.kind);
  const currentBook = isPointMode
    ? null
    : books.find((b) => b.seedId === uiState.selectedSeed) ?? books[0] ?? null;
  const stats = currentBook ? state.stats(currentBook) : null;

  const animate = !uiState.homeAnimated;
  uiState.homeAnimated = true;

  const fade = (node, idx = 0) => {
    if (!node || !animate) return node;
    node.classList.add('fade-up');
    node.style.setProperty('--stagger', String(idx));
    return node;
  };

  // Track unsaved count input value so pressing Start immediately after typing works
  let pendingCountInput = null;
  const commitPendingCount = () => {
    if (!pendingCountInput) return;
    const parsed = Number.parseInt(pendingCountInput.value.trim(), 10);
    const next = Number.isFinite(parsed) ? Math.max(1, Math.min(200, parsed)) : state.count;
    if (next !== state.count) {
      state.setCount(next);
    }
    pendingCountInput.value = String(next);
  };

  function brandMark(large = false) {
    return el(
      'div',
      { className: `brand-mark ${large ? 'lg' : ''}` },
      el('img', {
        src: 'assets/brand/app_icon.png',
        alt: '生物练习',
        onError: (e) => {
          e.target.style.display = 'none';
          const fallback = icon('eco', large ? 22 : 20);
          fallback.style.color = '#FFFFFF';
          e.target.parentNode?.appendChild(fallback);
        },
      })
    );
  }

  function searchBtn() {
    return el(
      'button',
      {
        type: 'button',
        className: 'circle-icon-btn lg',
        title: '搜索',
        'aria-label': '搜索题目与知识点',
        onClick: () => {
          commitPendingCount();
          nav.push('search');
        },
      },
      icon('search', 20)
    );
  }

  function settingsBtn() {
    return el(
      'button',
      {
        type: 'button',
        className: 'circle-icon-btn lg',
        title: '设置',
        'aria-label': '设置',
        onClick: () => {
          commitPendingCount();
          nav.push('settings');
        },
      },
      icon('settings', 21)
    );
  }

  const modeValues = ['judge', 'blank', 'point'];
  const modeSeg = () =>
    buildBioSegmented({
      labels: ['正误判断', '知识点填空', '知识点快过'],
      values: modeValues,
      selected: Math.max(0, modeValues.indexOf(state.mode)),
      onChanged: (nextMode) => state.setMode(nextMode),
    });

  const mobileHeader = fade(
    el(
      'div',
      { className: 'home-mobile-header' },
      brandMark(false),
      el(
        'div',
        { style: { flex: '1', minWidth: '0' } },
        el('div', { className: 'brand-title' }, '生物练习'),
        el('div', { className: 'brand-sub' }, 'BioDrill · 高中生物')
      ),
      searchBtn(),
      settingsBtn()
    ),
    0
  );

  const desktopHeader = el(
    'div',
    { className: 'home-desktop-header' },
    brandMark(true),
    el(
      'div',
      null,
      el('div', { className: 'brand-title' }, '生物练习'),
      el('div', { className: 'brand-sub' }, 'BioDrill · 高中生物 · 离线题库')
    ),
    el('div', { style: { flex: '1' } }),
    el('div', { style: { width: '372px' } }, modeSeg()),
    searchBtn(),
    settingsBtn()
  );

  const modeHint = isPointMode
    ? `${pointBooks.length} 本清单 · ${pointBooks.reduce((sum, b) => sum + b.total, 0)} 条`
    : isBlankMode
      ? `${state.blankBooks.length} 本教材 · ${state.blankBooks.reduce((sum, b) => sum + b.questions.length, 0)} 题`
      : `${state.judgeBooks.length} 本题库 · 章节可筛`;

  const modeBlock = fade(
    el(
      'div',
      { className: 'home-mobile-only-mode' },
      el(
        'div',
        { className: 'mode-header-kicker' },
        el('span', { className: 'kicker-label' }, '练习方式'),
        el('span', { className: 'kicker-hint' }, modeHint)
      ),
      modeSeg()
    ),
    1
  );

  const kindBlock =
    state.mode === 'judge'
      ? fade(
          el(
            'div',
            { className: 'kind-row' },
            el('span', { className: 'kicker-label' }, '题库范围'),
            el(
              'div',
              { style: { width: '206px' } },
              buildBioSegmented({
                labels: ['课本同步', '专题'],
                values: ['book', 'topic'],
                selected: uiState.kind === 'topic' ? 1 : 0,
                heightClass: 'h40',
                onChanged: (nextKind) => {
                  uiState.kind = nextKind;
                  nav.rerender();
                },
              })
            )
          ),
          2
        )
      : null;

  const bankCard = fade(
    isPointMode
      ? activePointBook
        ? buildPointBankCard(activePointBook, activePointStats, pointBooks)
        : buildEmptyBankCard()
      : currentBook
        ? buildBankCard(currentBook, stats, books)
        : buildEmptyBankCard(),
    3
  );

  const startBtn = fade(
    el(
      'button',
      {
        type: 'button',
        className: 'bio-btn press-scale',
        disabled: isPointMode ? !activePointBook : !currentBook,
        onClick: () => {
          commitPendingCount();
          if (isPointMode && activePointBook) {
            nav.push('point', { book: activePointBook, initialFilter: PointStatusFilter.ALL });
          } else if (currentBook) {
            startPractice(currentBook);
          }
        },
      },
      icon('play', 20),
      el('span', null, isPointMode ? '开始快过' : '开始练习')
    ),
    4
  );

  const countCard = state.mode === 'judge' ? fade(buildCountCard(), 5) : null;

  const shortcutsCard = fade(
    isPointMode
      ? buildPointShortcutsCard(activePointBook)
      : el(
          'div',
          { className: 'bio-card', style: { padding: '10px 8px' } },
          entryTile({
            iconName: 'history',
            title: '练习记录',
            subtitle: '每题练过几次、错过几次',
            onClick: currentBook
              ? () => {
                  commitPendingCount();
                  nav.push('records', { book: currentBook });
                }
              : null,
          }),
          buildHairline(true),
          entryTile({
            iconName: 'bookmark',
            title: '错题本',
            subtitle: '连对 2 次自动移出',
            trailing: currentBook ? `${state.mistakesOf(currentBook).length} 道` : null,
            amberTrailing: true,
            onClick: currentBook
              ? () => {
                  commitPendingCount();
                  nav.push('mistakes', { book: currentBook });
                }
              : null,
          })
        ),
    6
  );

  const deskHint = fade(
    el(
      'div',
      { className: 'bio-card hint-tint' },
      el(
        'div',
        { className: 'card-header-row' },
        el('span', { style: { color: 'var(--tertiary)', display: 'flex' } }, icon('lightbulb', 18)),
        el('span', null, '提示')
      ),
      el(
        'div',
        { className: 'card-body-text' },
        '网页版的进度存在浏览器本地。换浏览器、清缓存或用无痕模式，都会让进度与激活状态丢失。'
      ),
      el(
        'div',
        { className: 'card-body-text' },
        '建议在设置里定期「导出备份」，换设备时用「从文件恢复」。'
      )
    ),
    2
  );

  const androidCard = fade(
    el(
      'div',
      { className: 'bio-card', style: { padding: '14px 16px 10px' } },
      el(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '10px' } },
        el('div', { className: 'android-badge-icon' }, icon('android', 19)),
        el(
          'div',
          null,
          el('div', { style: { fontWeight: '600', fontSize: '14.5px' } }, `安卓版 v${apkVersion}`),
          el(
            'div',
            { style: { fontSize: '10.5px', color: 'var(--on-surface-variant)', marginTop: '2px' } },
            '原生安装包（universal），离线可练'
          )
        )
      ),
      el('div', { style: { height: '10px' } }),
      el(
        'button',
        {
          type: 'button',
          className: 'btn-tonal',
          onClick: () => openExternal(androidApkUrl),
        },
        icon('download', 18),
        el('span', null, `下载安卓版 APK（v${apkVersion}）`)
      ),
      el(
        'div',
        { className: 'align-end' },
        el(
          'button',
          {
            type: 'button',
            className: 'text-btn',
            style: { fontSize: '11.5px', color: 'var(--on-surface-variant)' },
            onClick: () => openExternal(releaseListUrl),
          },
          '全部版本'
        )
      )
    ),
    7
  );

  const swapKey = `${state.mode}|${uiState.kind}`;
  const modeChanged = uiState.lastSwapKey && uiState.lastSwapKey !== swapKey;
  uiState.lastSwapKey = swapKey;
  const swapClass = modeChanged ? 'home-pane-swap' : '';

  const cp = state.practiceCheckpoint;
  const resumeCard = cp
    ? (() => {
        const kindLabel =
          cp.kind === 'judge' ? '正误判断' : cp.kind === 'blank' ? '知识点填空' : cp.kind === 'point' ? '知识点快过' : '练习';
        const total =
          cp.kind === 'point'
            ? Math.max(cp.pointPlanned ?? 0, cp.pointKeys?.length ?? 0)
            : (cp.questionKeys?.length ?? 0);
        const current = cp.kind === 'point' ? (cp.pointCursor ?? 0) + 1 : (cp.index ?? 0) + 1;
        const safeTotal = Math.max(1, total);
        const safeCurrent = Math.min(safeTotal, Math.max(1, current));
        return fade(
          el(
            'div',
            { className: 'bio-card r20 resume-card' },
            el(
              'div',
              { className: 'resume-icon-box' },
              icon('play', 18)
            ),
            el(
              'div',
              { className: 'resume-main' },
              el('div', { className: 'resume-title' }, '继续练习'),
              el('div', { className: 'resume-sub' }, `${cp.title || '上次练习'} · ${kindLabel}`),
              el('div', { className: 'resume-meta' }, `第 ${safeCurrent} / ${safeTotal}`)
            ),
            el(
              'div',
              { className: 'resume-actions' },
              el(
                'button',
                {
                  type: 'button',
                  className: 'text-btn',
                  style: { fontSize: '12px', color: 'var(--on-surface-variant)', padding: '6px 8px' },
                  onClick: () => state.clearPracticeCheckpoint({ notify: true }),
                },
                '放弃'
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'btn-tonal resume-go-btn',
                  onClick: () => {
                    commitPendingCount();
                    onResume?.();
                  },
                },
                '继续'
              )
            )
          ),
          0
        );
      })()
    : null;

  return el(
    'div',
    { className: 'page-shell wide-max' },
    buildGrowthRings(),
    mobileHeader,
    desktopHeader,
    el(
      'div',
      { className: `two-pane ${swapClass}` },
      el('div', { className: 'col-stack' }, resumeCard, modeBlock, kindBlock, bankCard, startBtn, countCard),
      el('div', { className: 'col-stack' }, shortcutsCard, deskHint, androidCard)
    )
  );

  function scopeMetaOf(book) {
    const hasLessons = book.questions.some((q) => q.lesson.trim().length > 0);
    const groups = [];
    const groupMap = new Map();
    const leaves = [];
    const seenLeaves = new Set();

    for (const q of book.questions) {
      const leaf = q.scopeKey;
      if (!leaf) continue;
      if (!seenLeaves.has(leaf)) {
        seenLeaves.add(leaf);
        leaves.push(leaf);
      }
      if (hasLessons) {
        const ch = q.unit.trim() || '其他';
        let grp = groupMap.get(ch);
        if (!grp) {
          grp = { chapter: ch, lessons: [] };
          groupMap.set(ch, grp);
          groups.push(grp);
        }
        if (!grp.lessons.includes(leaf)) grp.lessons.push(leaf);
      }
    }
    return { hasLessons, groups, leaves };
  }

  function selectedUnits(book) {
    return uiState.unitFilter.get(book.seedId) ?? new Set();
  }

  function scopedQuestions(book) {
    const chosen = selectedUnits(book);
    if (chosen.size === 0) return book.questions;
    const scoped = book.questions.filter((q) => chosen.has(q.scopeKey));
    return scoped.length === 0 ? book.questions : scoped;
  }

  function scopeStat(book, matchFn) {
    let total = 0;
    let seen = 0;
    for (const q of book.questions) {
      if (!matchFn(q)) continue;
      total += 1;
      if ((state.progress[q.key]?.seen ?? 0) > 0) seen += 1;
    }
    return { total, seen };
  }

  function formatScopeFilterLabel(book, scopeMeta, chosen, scopedLen) {
    if (chosen.size === 0) return `全部 · ${book.questions.length} 题`;
    if (chosen.size === 1) return `${Array.from(chosen)[0]} · ${scopedLen} 题`;
    if (scopeMeta.hasLessons) {
      const exactChapter = scopeMeta.groups.find(
        (g) =>
          g.lessons.length === chosen.size && g.lessons.every((lesson) => chosen.has(lesson))
      );
      if (exactChapter) return `${exactChapter.chapter} · ${scopedLen} 题`;
      return `已选 ${chosen.size} 节 · ${scopedLen} 题`;
    }
    return `已选 ${chosen.size} 章 · ${scopedLen} 题`;
  }

  function buildBankCard(book, s, bookList) {
    const blankMode = state.mode === 'blank';
    const percent = blankMode
      ? s.totalLessons === 0
        ? 0
        : Math.round((s.completedLessons * 100) / s.totalLessons)
      : s.percentSeen;
    const scopeMeta = blankMode ? { hasLessons: false, groups: [], leaves: [] } : scopeMetaOf(book);
    const chosen = selectedUnits(book);
    const scoped = scopedQuestions(book);
    const filterLabel = formatScopeFilterLabel(book, scopeMeta, chosen, scoped.length);

    return el(
      'div',
      { className: 'bio-card grad hero-bank-card' },
      el(
        'div',
        { className: 'hero-top-row' },
        el(
          'span',
          { className: 'label-chip' },
          blankMode ? '知识点填空' : uiState.kind === 'topic' ? '专题' : '课本同步'
        ),
        bookList.length > 1
          ? el(
              'button',
              {
                type: 'button',
                className: 'switch-book-btn',
                onClick: () => pickBank(bookList, book),
              },
              icon('swap', 17),
              el('span', null, '切换')
            )
          : null
      ),
      el('div', { className: 'hero-title' }, book.name),
      el(
        'div',
        { className: 'hero-sub' },
        blankMode
          ? `${book.subtitle} · ${s.totalLessons} 课 · ${s.total} 题`
          : `${book.subtitle} · ${s.total} 题`
      ),
      !blankMode && scopeMeta.leaves.length > 1
        ? el(
            'button',
            {
              type: 'button',
              className: 'unit-filter-btn',
              onClick: () => pickUnits(book, scopeMeta),
            },
            el('span', { style: { display: 'flex', color: 'var(--on-surface-variant)' } }, icon('filter', 18)),
            el('span', { className: 'unit-filter-label' }, '章节范围'),
            el(
              'span',
              { className: `unit-filter-val ${chosen.size > 0 ? 'filtered' : ''}` },
              filterLabel
            ),
            el('span', { style: { display: 'flex', color: 'var(--on-surface-variant)' } }, icon('chevronDown', 20))
          )
        : null,
      el(
        'div',
        { className: 'hero-stat-row' },
        el(
          'div',
          null,
          el('span', { className: 'hero-big-num' }, String(blankMode ? s.completedLessons : s.seen)),
          el(
            'span',
            { className: 'hero-big-den' },
            blankMode ? `/ ${s.totalLessons} 课` : `/ ${s.total} 题`
          )
        ),
        el(
          'div',
          { className: 'hero-remain' },
          blankMode
            ? s.completedLessons >= s.totalLessons
              ? '全部课节已完成'
              : `还有 ${s.totalLessons - s.completedLessons} 课未完成`
            : s.fresh > 0
              ? `还有 ${s.fresh} 题没练过`
              : '全部练过'
        )
      ),
      el('div', { style: { marginTop: '12px' } }, buildProgress(percent)),
      el(
        'div',
        { className: 'mastery-head-row' },
        el('span', { className: 'kicker-label' }, '掌握度'),
        el('span', { className: 'mastery-cover-text' }, `${percent}% 已覆盖`)
      ),
      buildMasteryBar(s),
      el(
        'div',
        { className: 'mastery-legend' },
        legendItem('未掌握', s.unmastered, 'var(--mastery-unknown)'),
        legendItem('练习中', s.practicing, 'var(--mastery-practicing)'),
        legendItem('已掌握', s.mastered, 'var(--mastery-mastered)')
      ),
      el('div', { style: { marginTop: '16px' } }, buildHairline()),
      el(
        'div',
        { className: 'today-line' },
        el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('bolt', 15)),
        el('span', null, `今日已练 ${s.todayAnswered} 题 · 答对 ${s.todayCorrect} 题`)
      )
    );
  }

  function legendItem(label, value, color) {
    return el(
      'div',
      { className: 'mastery-legend-item' },
      el('span', { className: 'dot', style: { background: color } }),
      el('span', null, label),
      el('span', { className: 'mastery-legend-val' }, String(value))
    );
  }

  function buildPointBankCard(book, s, bookList) {
    const pendingReview = Math.max(0, s.seen - s.practicing - s.mastered);
    return el(
      'div',
      { className: 'bio-card grad hero-bank-card' },
      el(
        'div',
        { className: 'hero-top-row' },
        el('span', { className: 'label-chip' }, '知识点快过'),
        bookList.length > 1
          ? el(
              'button',
              {
                type: 'button',
                className: 'switch-book-btn',
                onClick: () => pickPointBank(bookList, book),
              },
              icon('swap', 17),
              el('span', null, '切换')
            )
          : null
      ),
      el('div', { className: 'hero-title' }, book.name),
      el(
        'div',
        { className: 'hero-sub' },
        `${book.total} 条知识点 · ${book.sectionCount} 个课节 · ${book.unitCount} 章`
      ),
      el(
        'div',
        { className: 'hero-stat-row' },
        el(
          'div',
          null,
          el('span', { className: 'hero-big-num' }, String(s.seen)),
          el('span', { className: 'hero-big-den' }, `/ ${s.total} 条`)
        ),
        el(
          'div',
          { className: 'hero-remain' },
          s.fresh > 0 ? `还有 ${s.fresh} 条未看` : '全部已看'
        )
      ),
      el('div', { style: { marginTop: '12px' } }, buildProgress(s.percentSeen)),
      el(
        'div',
        { className: 'mastery-head-row' },
        el('span', { className: 'kicker-label' }, '掌握度'),
        el('span', { className: 'mastery-cover-text' }, `${s.percentSeen}% 已看`)
      ),
      buildMasteryBar({
        unmastered: s.fresh,
        practicing: s.practicing,
        mastered: s.mastered,
      }),
      el(
        'div',
        { className: 'mastery-legend' },
        legendItem('未看', s.fresh, 'var(--mastery-unknown)'),
        legendItem('看一次', s.practicing, 'var(--mastery-practicing)'),
        legendItem('已掌握', s.mastered, 'var(--mastery-mastered)')
      ),
      el('div', { style: { marginTop: '16px' } }, buildHairline()),
      el(
        'div',
        { className: 'today-line' },
        el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('bolt', 15)),
        el('span', null, `待复习 ${pendingReview} 条（看过但还没掌握）`)
      )
    );
  }

  function buildPointShortcutsCard(book) {
    const reviewCount = book ? state.filterPoints(book, new Set(), PointStatusFilter.REVIEW).length : 0;
    const masteredCount = book ? state.filterPoints(book, new Set(), PointStatusFilter.MASTERED).length : 0;
    return el(
      'div',
      { className: 'bio-card', style: { padding: '10px 8px' } },
      entryTile({
        iconName: 'replay',
        title: '快过待复习',
        subtitle: '还没记住或看过未掌握的知识点',
        trailing: book ? `${reviewCount} 条` : null,
        amberTrailing: true,
        onClick: book
          ? () => nav.push('point', { book, initialFilter: PointStatusFilter.REVIEW })
          : null,
      }),
      buildHairline(true),
      entryTile({
        iconName: 'taskAlt',
        title: '快过已掌握',
        subtitle: '回顾已经记住的知识点卡片',
        trailing: book ? `${masteredCount} 条` : null,
        onClick: book
          ? () => nav.push('point', { book, initialFilter: PointStatusFilter.MASTERED })
          : null,
      })
    );
  }

  async function pickPointBank(bookList, active) {
    const picked = await openSheet({
      title: '切换知识点清单',
      content: (close) =>
        bookList.map((b) =>
          el(
            'button',
            {
              type: 'button',
              className: 'entry-tile',
              style: { padding: '12px 14px' },
              onClick: () => close(b.seedId),
            },
            el(
              'div',
              { className: 'tile-main' },
              el('div', { className: 'tile-title' }, b.name),
              el('div', { className: 'tile-sub' }, `${b.total} 条知识点 · ${b.unitCount} 章`)
            ),
            b.seedId === active.seedId
              ? el('span', { style: { color: 'var(--primary)' } }, icon('check', 18))
              : null
          )
        ),
    });
    if (picked) {
      uiState.pointSeed = picked;
      state.setPointSeed(picked);
    }
  }

  function buildEmptyBankCard() {
    return el(
      'div',
      { className: 'bio-card' },
      el('div', { style: { fontSize: '20px', fontWeight: '700' } }, '题库没能加载'),
      el(
        'div',
        { className: 'card-body-text', style: { marginTop: '6px' } },
        '题库随网页静态资源提供，正常不会出现这个提示。刷新页面通常就能恢复。'
      )
    );
  }

  function buildCountCard() {
    const input = el('input', {
      type: 'number',
      min: '1',
      max: '200',
      className: 'count-input',
      value: String(state.count),
      'aria-label': '每次题量',
      onChange: () => commit(),
      onBlur: () => commit(),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          commit();
          input.blur();
        }
      },
    });
    pendingCountInput = input;

    const commit = () => {
      const parsed = Number.parseInt(input.value.trim(), 10);
      const next = Number.isFinite(parsed) ? Math.max(1, Math.min(200, parsed)) : state.count;
      state.setCount(next);
      input.value = String(next);
    };
    const adjust = (delta) => {
      const base = Number.parseInt(input.value.trim(), 10);
      const current = Number.isFinite(base) ? base : state.count;
      const next = Math.max(1, Math.min(200, current + delta));
      state.setCount(next);
      input.value = String(next);
    };

    return el(
      'div',
      { className: 'bio-card r20 count-card' },
      el(
        'div',
        { style: { flex: '1', minWidth: '0' } },
        el('div', { className: 'count-title' }, '每次题量'),
        el('div', { className: 'count-sub' }, '每轮随机抽题，练过的也会出现')
      ),
      el(
        'div',
        { className: 'count-controls' },
        el(
          'button',
          {
            type: 'button',
            className: 'step-btn',
            'aria-label': '减少 5 题',
            onClick: () => adjust(-5),
          },
          icon('minus', 20)
        ),
        input,
        el(
          'button',
          {
            type: 'button',
            className: 'step-btn',
            'aria-label': '增加 5 题',
            onClick: () => adjust(5),
          },
          icon('plus', 20)
        )
      )
    );
  }

  function entryTile({ iconName, title, subtitle, trailing, amberTrailing, onClick }) {
    return el(
      'button',
      {
        type: 'button',
        className: 'entry-tile',
        disabled: !onClick,
        onClick,
      },
      el('div', { className: 'shortcut-icon-box' }, icon(iconName, 20)),
      el(
        'div',
        { className: 'tile-main' },
        el('div', { className: 'tile-title' }, title),
        el('div', { className: 'tile-sub' }, subtitle)
      ),
      trailing
        ? el('div', { className: `tile-trailing ${amberTrailing ? 'amber' : ''}` }, trailing)
        : null,
      el('span', { style: { color: 'var(--outline)', display: 'flex' } }, icon('chevronRight', 20))
    );
  }

  async function pickBank(bookList, active) {
    const picked = await openSheet({
      title: '切换题库',
      content: (close) =>
        bookList.map((b) =>
          el(
            'button',
            {
              type: 'button',
              className: 'entry-tile',
              style: { padding: '12px 14px' },
              onClick: () => close(b.seedId),
            },
            el(
              'div',
              { className: 'tile-main' },
              el('div', { className: 'tile-title' }, b.name),
              el('div', { className: 'tile-sub' }, b.subtitle)
            ),
            b.seedId === active.seedId
              ? el('span', { style: { color: 'var(--primary)' } }, icon('check', 18))
              : null
          )
        ),
    });
    if (picked) {
      uiState.selectedSeed = picked;
      nav.rerender();
    }
  }

  async function pickUnits(book, scopeMeta) {
    const { hasLessons, groups, leaves } = scopeMeta;
    let temp = new Set(selectedUnits(book));
    const subEl = el('span');

    const normalizeTemp = (next) =>
      next.size === 0 || next.size >= leaves.length ? new Set() : next;

    const renderList = (container) => {
      container.innerHTML = '';
      const all = temp.size === 0;
      subEl.textContent = all
        ? '本轮从整本题库抽题'
        : `本轮只从所选 ${temp.size} ${hasLessons ? '节' : '章'}抽题，总进度不受影响`;

      container.appendChild(
        el(
          'label',
          { className: 'check-row', style: { cursor: 'pointer' } },
          el('input', {
            type: 'checkbox',
            className: 'check-box',
            checked: all,
            onChange: () => {
              temp = new Set();
              renderList(container);
            },
          }),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title' }, '全部'),
            el('div', { className: 'tile-sub' }, `共 ${book.questions.length} 题`)
          )
        )
      );

      if (!hasLessons) {
        for (const u of leaves) {
          const st = scopeStat(book, (q) => q.scopeKey === u);
          container.appendChild(
            el(
              'label',
              { className: 'check-row', style: { cursor: 'pointer' } },
              el('input', {
                type: 'checkbox',
                className: 'check-box',
                checked: all || temp.has(u),
                onChange: (e) => {
                  const next = temp.size === 0 ? new Set(leaves) : new Set(temp);
                  if (e.target.checked) next.add(u);
                  else next.delete(u);
                  temp = normalizeTemp(next);
                  renderList(container);
                },
              }),
              el(
                'div',
                { className: 'tile-main' },
                el('div', { className: 'tile-title', style: { fontWeight: '500' } }, u),
                el('div', { className: 'tile-sub' }, `共 ${st.total} 题 · 已练 ${st.seen} · 剩 ${st.total - st.seen}`)
              )
            )
          );
        }
        return;
      }

      for (const grp of groups) {
        const chStat = scopeStat(book, (q) => (q.unit.trim() || '其他') === grp.chapter);
        const chAll = all || grp.lessons.every((l) => temp.has(l));
        const chSome = !all && grp.lessons.some((l) => temp.has(l));
        const chBox = el('input', {
          type: 'checkbox',
          className: 'check-box',
          checked: chAll,
          onChange: (e) => {
            const next = temp.size === 0 ? new Set(leaves) : new Set(temp);
            for (const l of grp.lessons) {
              if (e.target.checked) next.add(l);
              else next.delete(l);
            }
            temp = normalizeTemp(next);
            renderList(container);
          },
        });
        chBox.indeterminate = chSome && !chAll;

        container.appendChild(
          el(
            'label',
            { className: 'check-row chapter-group-row', style: { cursor: 'pointer' } },
            chBox,
            el(
              'div',
              { className: 'tile-main' },
              el('div', { className: 'tile-title' }, grp.chapter),
              el(
                'div',
                { className: 'tile-sub' },
                `${grp.lessons.length} 节 · 共 ${chStat.total} 题 · 已练 ${chStat.seen} · 剩 ${chStat.total - chStat.seen}`
              )
            )
          )
        );

        for (const lesson of grp.lessons) {
          const st = scopeStat(book, (q) => q.scopeKey === lesson);
          container.appendChild(
            el(
              'label',
              { className: 'check-row section-child-row', style: { cursor: 'pointer' } },
              el('input', {
                type: 'checkbox',
                className: 'check-box',
                checked: all || temp.has(lesson),
                onChange: (e) => {
                  const next = temp.size === 0 ? new Set(leaves) : new Set(temp);
                  if (e.target.checked) next.add(lesson);
                  else next.delete(lesson);
                  temp = normalizeTemp(next);
                  renderList(container);
                },
              }),
              el(
                'div',
                { className: 'tile-main' },
                el('div', { className: 'tile-title', style: { fontWeight: '500', fontSize: '13.5px' } }, lesson),
                el('div', { className: 'tile-sub' }, `共 ${st.total} 题 · 已练 ${st.seen} · 剩 ${st.total - st.seen}`)
              )
            )
          );
        }
      }
    };

    const listWrap = el('div');
    renderList(listWrap);

    const result = await openSheet({
      title: '章节范围',
      subtitle: subEl,
      content: () => listWrap,
      footer: (close) =>
        el(
          'div',
          {
            style: {
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 16px 14px',
            },
          },
          el(
            'button',
            {
              type: 'button',
              className: 'text-btn',
              onClick: () => close(new Set()),
            },
            '重置为全部'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'bio-btn h48',
              style: { width: '132px', boxShadow: 'none' },
              onClick: () => close(temp),
            },
            '确定'
          )
        ),
    });

    if (!result) return;
    if (result.size === 0 || result.size >= leaves.length) {
      uiState.unitFilter.delete(book.seedId);
    } else {
      uiState.unitFilter.set(book.seedId, result);
    }
    nav.rerender();
  }

  async function startPractice(book) {
    if (state.mode === 'blank') {
      await startBlank(book);
      return;
    }
    const scoped = scopedQuestions(book);
    const take = Math.max(1, Math.min(state.count, scoped.length));
    const picked = shuffledCopy(scoped).slice(0, take);
    nav.push('judge', { book, questions: picked });
  }

  async function startBlank(book) {
    const byLesson = new Map();
    for (const q of book.questions) {
      if (!byLesson.has(q.lesson)) byLesson.set(q.lesson, []);
      byLesson.get(q.lesson).push(q);
    }
    const lessons = Array.from(byLesson.keys());

    const choice = await openSheet({
      title: '怎么练这一轮？',
      content: (close) => [
        sheetOption('shuffle', '随机抽一课', () => close('lesson')),
        sheetOption('filter', '随机 5 题（不同课节）', () => close('five')),
        sheetOption('list', '指定课节', () => close('pick')),
      ],
    });
    if (!choice) return;

    if (choice === 'lesson') {
      const name = lessons[Math.floor(Math.random() * lessons.length)];
      const items = shuffledCopy(byLesson.get(name));
      nav.push('blank', { book, questions: items, title: name, markDone: true });
      return;
    }
    if (choice === 'five') {
      const picked = [];
      for (const lesson of shuffledCopy(lessons).slice(0, 5)) {
        const items = byLesson.get(lesson);
        picked.push(items[Math.floor(Math.random() * items.length)]);
      }
      if (picked.length > 0) {
        nav.push('blank', { book, questions: picked, title: '随机 5 题' });
      }
      return;
    }
    nav.push('lessons', { book });
  }

  function sheetOption(iconName, label, onClick) {
    return el(
      'button',
      {
        type: 'button',
        className: 'entry-tile',
        style: { padding: '12px 14px' },
        onClick,
      },
      el('span', { style: { display: 'flex', color: 'var(--on-surface-variant)' } }, icon(iconName, 20)),
      el('div', { className: 'tile-main' }, el('div', { className: 'tile-title' }, label))
    );
  }
}

function shuffledCopy(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
