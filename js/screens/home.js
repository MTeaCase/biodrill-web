import { openExternal } from '../storage.js';
import { androidApkUrl, releaseListUrl } from '../version.js';
import {
  buildMasteryBar,
  buildModePicker,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

export function renderHomeScreen({ state, nav, uiState }) {
  const books = state.booksOf(state.mode === 'blank' ? 'blank' : uiState.kind);
  let currentBook = books.find((b) => b.seedId === uiState.selectedSeed) ?? books[0] ?? null;
  const stats = currentBook ? state.stats(currentBook) : null;

  const topBar = el(
    'div',
    { className: 'top-bar' },
    buildModePicker({
      mode: state.mode,
      onSelected: (nextMode) => state.setMode(nextMode),
    }),
    el(
      'button',
      {
        type: 'button',
        className: 'icon-btn',
        title: '设置',
        'aria-label': '设置',
        onClick: () => nav.push('settings'),
      },
      icon('settings', 22)
    )
  );

  const kindSwitcher =
    state.mode !== 'blank'
      ? el(
          'div',
          { className: 'kind-switcher' },
          kindPill('book', '课本同步', uiState),
          kindPill('topic', '专题', uiState)
        )
      : null;

  const bankCard = currentBook ? buildBankCard(currentBook, stats, books) : buildEmptyBankCard();

  const startBtn = el(
    'button',
    {
      type: 'button',
      className: 'btn-primary',
      disabled: !currentBook,
      onClick: () => currentBook && startPractice(currentBook),
    },
    '开始练习'
  );

  const countCard = state.mode !== 'blank' ? buildCountCard(state) : null;

  const shortcuts = [
    entryTile({
      iconName: 'history',
      bg: 'var(--secondary-container)',
      fg: 'var(--on-secondary-container)',
      title: '练习记录',
      subtitle: '每题练过几次、错过几次',
      onClick: currentBook ? () => nav.push('records', { book: currentBook }) : null,
    }),
    entryTile({
      iconName: 'close',
      bg: 'var(--judge-false-bg)',
      fg: 'var(--judge-false)',
      title: '错题本',
      subtitle: '连对 2 次自动移出',
      trailing: currentBook ? `${state.mistakesOf(currentBook).length} 道` : null,
      dangerTrailing: true,
      onClick: currentBook ? () => nav.push('mistakes', { book: currentBook }) : null,
    }),
  ];

  const deskHint = el(
    'div',
    { className: 'card' },
    el(
      'div',
      { className: 'card-header-row' },
      el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('lightbulb', 18)),
      el('span', null, '提示')
    ),
    el(
      'div',
      { className: 'card-body-text' },
      '网页版的进度存在浏览器本地。换浏览器、清缓存或用无痕模式，都会让进度与配置丢失。'
    ),
    el(
      'div',
      { className: 'card-body-text' },
      '建议在设置里定期「导出备份」或「立即备份」，换设备时用「从文件恢复」。'
    )
  );

  const androidCard = el(
    'div',
    { className: 'card' },
    el(
      'div',
      { className: 'card-header-row' },
      el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('android', 18)),
      el('span', null, '安卓版')
    ),
    el(
      'div',
      { className: 'card-body-text' },
      '网页版进度存在浏览器本地；装 APK 可以离线练，清缓存也不会丢。'
    ),
    el('div', { style: { height: '12px' } }),
    el(
      'button',
      {
        type: 'button',
        className: 'btn-tonal',
        onClick: () => openExternal(androidApkUrl),
      },
      icon('download', 18),
      '下载安卓版 APK'
    ),
    el(
      'div',
      { className: 'align-end' },
      el(
        'button',
        {
          type: 'button',
          className: 'text-btn',
          style: { fontSize: '12px', color: 'var(--on-surface-variant)' },
          onClick: () => openExternal(releaseListUrl),
        },
        '全部版本'
      )
    )
  );

  return el(
    'div',
    { className: 'page-shell wide-max' },
    topBar,
    kindSwitcher,
    el(
      'div',
      { className: 'two-pane' },
      el('div', { className: 'col-stack' }, bankCard, startBtn, countCard),
      el('div', { className: 'col-stack' }, el('div', { className: 'col-stack', style: { gap: '4px' } }, ...shortcuts), deskHint, androidCard)
    )
  );

  function kindPill(value, label, ui) {
    return el(
      'button',
      {
        type: 'button',
        className: `kind-pill ${ui.kind === value ? 'active' : ''}`,
        onClick: () => {
          ui.kind = value;
          nav.rerender();
        },
      },
      label
    );
  }

  function unitsOf(book) {
    const units = [];
    const seen = new Set();
    for (const q of book.questions) {
      const u = q.unit.trim();
      if (!u || seen.has(u)) continue;
      seen.add(u);
      units.push(u);
    }
    return units;
  }

  function selectedUnits(book) {
    return uiState.unitFilter.get(book.seedId) ?? new Set();
  }

  function scopedQuestions(book) {
    const chosen = selectedUnits(book);
    if (chosen.size === 0) return book.questions;
    const scoped = book.questions.filter((q) => chosen.has(q.unit.trim()));
    return scoped.length === 0 ? book.questions : scoped;
  }

  function unitStat(book, unit) {
    let total = 0;
    let seen = 0;
    for (const q of book.questions) {
      if (q.unit.trim() !== unit) continue;
      total += 1;
      if ((state.progress[q.key]?.seen ?? 0) > 0) seen += 1;
    }
    return { total, seen };
  }

  function buildBankCard(book, s, bookList) {
    const blankMode = state.mode === 'blank';
    const percent = blankMode
      ? s.totalLessons === 0
        ? 0
        : Math.round((s.completedLessons * 100) / s.totalLessons)
      : s.percentSeen;
    const units = blankMode ? [] : unitsOf(book);
    const chosen = selectedUnits(book);
    const scoped = scopedQuestions(book);
    const filterLabel =
      chosen.size === 0
        ? `全部 · ${book.questions.length} 题`
        : chosen.size === 1
          ? `${Array.from(chosen)[0]} · ${scoped.length} 题`
          : `已选 ${chosen.size} 章 · ${scoped.length} 题`;

    return el(
      'div',
      { className: 'card hero' },
      el(
        'div',
        { className: 'hero-kicker-row' },
        el(
          'div',
          { className: 'hero-kicker' },
          blankMode ? '课本同步' : uiState.kind === 'topic' ? '专题' : '课本同步'
        ),
        bookList.length > 1
          ? el(
              'button',
              {
                type: 'button',
                className: 'text-btn',
                onClick: () => pickBank(bookList, book),
              },
              '切换'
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
      !blankMode && units.length > 1
        ? el(
            'button',
            {
              type: 'button',
              className: 'unit-filter-btn',
              onClick: () => pickUnits(book, units),
            },
            el('span', { style: { display: 'flex', color: 'var(--on-surface-variant)' } }, icon('filter', 18)),
            el('span', { className: 'unit-filter-label' }, '章节范围'),
            el(
              'span',
              { className: `unit-filter-val ${chosen.size > 0 ? 'filtered' : ''}` },
              filterLabel
            ),
            el('span', { style: { display: 'flex', color: 'var(--on-surface-variant)' } }, icon('chevronDown', 18))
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
      el(
        'div',
        { className: 'progress-track' },
        el('div', { className: 'progress-fill', style: { width: `${percent}%` } })
      ),
      el('div', { className: 'mastery-heading' }, '掌握度'),
      buildMasteryBar(s),
      el(
        'div',
        { className: 'mastery-legend' },
        legendItem('未掌握', s.unmastered, 'var(--mastery-unknown)'),
        legendItem('练习中', s.practicing, 'var(--mastery-practicing)'),
        legendItem('已掌握', s.mastered, 'var(--mastery-mastered)')
      ),
      el('div', { className: 'today-line' }, `今日已练 ${s.todayAnswered} 题 · 答对 ${s.todayCorrect} 题`)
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

  function buildEmptyBankCard() {
    return el(
      'div',
      { className: 'card' },
      el('div', { style: { fontSize: '20px', fontWeight: '700' } }, '题库没能加载'),
      el(
        'div',
        { className: 'card-body-text', style: { marginTop: '6px' } },
        '题库随网页静态资源提供，正常不会出现这个提示。刷新页面通常就能恢复。'
      )
    );
  }

  function buildCountCard(appState) {
    const input = el('input', {
      type: 'number',
      min: '1',
      max: '200',
      className: 'count-input',
      value: String(appState.count),
      'aria-label': '每次题量',
      onChange: () => commit(),
      onKeydown: (e) => {
        if (e.key === 'Enter') {
          commit();
          input.blur();
        }
      },
    });
    const commit = () => {
      const parsed = Number.parseInt(input.value.trim(), 10);
      const next = Number.isFinite(parsed) ? Math.max(1, Math.min(200, parsed)) : appState.count;
      appState.setCount(next);
      input.value = String(next);
    };
    const adjust = (delta) => {
      const next = Math.max(1, Math.min(200, appState.count + delta));
      appState.setCount(next);
      input.value = String(next);
    };

    return el(
      'div',
      { className: 'card count-card' },
      el(
        'div',
        null,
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
            className: 'icon-btn',
            'aria-label': '减少 5 题',
            onClick: () => adjust(-5),
          },
          icon('minusCircle', 22)
        ),
        input,
        el(
          'button',
          {
            type: 'button',
            className: 'icon-btn',
            'aria-label': '增加 5 题',
            onClick: () => adjust(5),
          },
          icon('plusCircle', 22)
        )
      )
    );
  }

  function entryTile({ iconName, bg, fg, title, subtitle, trailing, dangerTrailing, onClick }) {
    return el(
      'button',
      {
        type: 'button',
        className: 'entry-tile',
        disabled: !onClick,
        onClick,
      },
      el('div', { className: 'soft-icon', style: { background: bg, color: fg } }, icon(iconName, 20)),
      el(
        'div',
        { className: 'tile-main' },
        el('div', { className: 'tile-title' }, title),
        el('div', { className: 'tile-sub' }, subtitle)
      ),
      el(
        'div',
        { className: `tile-trailing ${dangerTrailing ? 'danger' : ''}` },
        trailing ? el('span', null, trailing) : null,
        icon('chevronRight', 18)
      )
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

  async function pickUnits(book, units) {
    let temp = new Set(selectedUnits(book));
    const subEl = el('span');

    const renderList = (container) => {
      container.innerHTML = '';
      const all = temp.size === 0;
      subEl.textContent = all
        ? '本轮从整本题库抽题'
        : `本轮只从所选 ${temp.size} 章抽题，总进度不受影响`;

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

      for (const u of units) {
        const st = unitStat(book, u);
        container.appendChild(
          el(
            'label',
            { className: 'check-row', style: { cursor: 'pointer' } },
            el('input', {
              type: 'checkbox',
              className: 'check-box',
              checked: all || temp.has(u),
              onChange: (e) => {
                const next = temp.size === 0 ? new Set(units) : new Set(temp);
                if (e.target.checked) {
                  next.add(u);
                } else {
                  next.delete(u);
                }
                temp = next.size === 0 || next.size >= units.length ? new Set() : next;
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
              className: 'btn-primary',
              style: { width: '132px', height: '42px' },
              onClick: () => close(temp),
            },
            '确定'
          )
        ),
    });

    if (!result) return;
    if (result.size === 0 || result.size >= units.length) {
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
      title: '选择练习方式',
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
      nav.push('blank', { book, questions: items, title: name });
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
