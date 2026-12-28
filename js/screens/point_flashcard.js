import { Mastery } from '../models.js';
import { PointQueue, PointStatusFilter } from '../point_bank.js';
import { haptic, playSound } from '../ui/feedback.js';
import {
  buildBookmarkButton,
  buildCustomHeader,
  buildHairline,
  buildMasteryPill,
  buildProgress,
  buildSpecimenStrip,
  el,
  icon,
  openSheet,
} from '../ui/components.js';

const SWIPE_THRESHOLD_PX = 105;
const FLING_DISTANCE_PX = 460;

function shuffledCopy(list) {
  const arr = [...list];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
}

function scopeSummary(book, sections) {
  if (!sections || sections.size === 0) return '全部章节';
  const byUnit = book.sectionsByUnit();
  let totalSections = 0;
  for (const list of byUnit.values()) totalSections += list.length;
  if (sections.size >= totalSections) return '全部章节';

  const unitOrder = [];
  const seenUnits = new Set();
  for (const p of book.points) {
    if (sections.has(p.sectionKey) && !seenUnits.has(p.unit)) {
      seenUnits.add(p.unit);
      unitOrder.push(p.unit);
    }
  }
  let fullUnits = 0;
  for (const u of unitOrder) {
    const keys = (byUnit.get(u) ?? []).map((s) => `${u}\u0000${s}`);
    if (keys.length > 0 && keys.every((k) => sections.has(k))) {
      fullUnits += 1;
    }
  }
  return fullUnits === unitOrder.length
    ? `已选 ${unitOrder.length} 章`
    : `已选 ${unitOrder.length} 章 ${sections.size} 节`;
}

export function createPointFlashcardSession({
  state,
  nav,
  book,
  initialFilter = PointStatusFilter.ALL,
  checkpoint = null,
}) {
  const hasCheckpoint = Boolean(checkpoint && checkpoint.kind === 'point');
  let selectedSections = new Set(hasCheckpoint ? checkpoint.pointSections ?? [] : []);
  let statusFilter = PointStatusFilter.fromRouteKey(
    hasCheckpoint ? checkpoint.pointFilter ?? initialFilter : initialFilter
  );
  let roundPoints = state.filterPoints(book, selectedSections, statusFilter);
  let queue = new PointQueue(shuffledCopy(roundPoints));
  let flipped = false;
  let showSummary = false;
  let sessionStats = { remembered: 0, forgotten: 0 };
  let lastUndo = null;
  let animatingOut = false;
  let prevPct = 0;
  let enterMode = 'next'; // 'next' | 'undo-left' | 'undo-right' | ''
  let hintDismissed = false;

  if (hasCheckpoint && Array.isArray(checkpoint.pointKeys) && checkpoint.pointKeys.length > 0) {
    const byKey = new Map(book.points.map((p) => [p.key, p]));
    const restored = checkpoint.pointKeys.map((k) => byKey.get(k)).filter(Boolean);
    if (restored.length > 0) {
      queue.restore(restored, checkpoint.pointCursor ?? 0, checkpoint.pointPlanned ?? restored.length);
      sessionStats = {
        remembered: checkpoint.pointRemembered ?? 0,
        forgotten: checkpoint.pointForgotten ?? 0,
      };
      showSummary = queue.isFinished();
      prevPct = queue.size() === 0 ? 0 : (queue.done() / queue.size()) * 100;
      hintDismissed = true;
    }
  }

  function savePointCheckpoint() {
    if (queue.isFinished() || queue.size() === 0) {
      state.clearPracticeCheckpoint({ notify: false });
      return;
    }
    state.savePracticeCheckpoint(
      {
        kind: 'point',
        bookSeedId: book.seedId,
        title: book.name,
        pointKeys: queue.items().map((p) => p.key),
        pointCursor: queue.done(),
        pointPlanned: queue.planned(),
        pointRemembered: sessionStats.remembered,
        pointForgotten: sessionStats.forgotten,
        pointSections: [...selectedSections],
        pointFilter: statusFilter,
      },
      { immediate: true, notify: false }
    );
  }

  let activeCardEl = null;

  function applyFilter(sections, filter) {
    selectedSections = new Set(sections);
    statusFilter = PointStatusFilter.fromRouteKey(filter);
    roundPoints = state.filterPoints(book, selectedSections, statusFilter);
    queue.reset(shuffledCopy(roundPoints));
    flipped = false;
    showSummary = false;
    sessionStats = { remembered: 0, forgotten: 0 };
    lastUndo = null;
    animatingOut = false;
    prevPct = 0;
    enterMode = 'next';
    savePointCheckpoint();
    nav.rerender();
  }

  function restartRound() {
    queue.reset(shuffledCopy(roundPoints));
    flipped = false;
    showSummary = false;
    sessionStats = { remembered: 0, forgotten: 0 };
    lastUndo = null;
    animatingOut = false;
    prevPct = 0;
    enterMode = 'next';
    savePointCheckpoint();
    nav.rerender();
  }

  function commitSwipe(remembered) {
    const point = queue.current();
    if (!point) return;
    prevPct = queue.size() === 0 ? 0 : (queue.done() / queue.size()) * 100;
    hintDismissed = true;
    const statsBefore = { ...sessionStats };
    const snapshot = state.snapshotPoint(point);

    // 先更新队列与会话态，再写 store 避免 notify 触发的中间态重绘
    if (remembered) {
      sessionStats = { ...sessionStats, remembered: sessionStats.remembered + 1 };
    } else {
      sessionStats = { ...sessionStats, forgotten: sessionStats.forgotten + 1 };
      queue.requeue(point);
    }
    lastUndo = { point, remembered, snapshot, statsBefore };
    queue.advance();
    flipped = false;
    showSummary = queue.isFinished();
    animatingOut = false;
    enterMode = 'next';

    if (showSummary) {
      haptic('complete');
      playSound('complete', state.soundEnabled);
    } else {
      haptic(remembered ? 'ok' : 'bad');
      playSound(remembered ? 'ok' : 'bad', state.soundEnabled);
    }

    state.recordPoint(point, remembered);
    savePointCheckpoint();
  }

  function triggerSwipe(remembered, cardInnerEl) {
    if (animatingOut || showSummary || queue.isFinished()) return;
    const point = queue.current();
    if (!point) return;
    animatingOut = true;

    const target = remembered ? FLING_DISTANCE_PX : -FLING_DISTANCE_PX;
    const reduce = prefersReducedMotion();
    const elToMove = cardInnerEl || activeCardEl;

    if (!elToMove || reduce) {
      commitSwipe(remembered);
      return;
    }

    elToMove.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1), opacity 190ms ease';
    elToMove.style.transform = `translateX(${target}px) rotate(${remembered ? 12 : -12}deg)`;
    elToMove.style.opacity = '0.25';
    setTimeout(() => {
      commitSwipe(remembered);
    }, 190);
  }

  function undoLast() {
    if (!lastUndo || animatingOut) return;
    prevPct = queue.size() === 0 ? 0 : (queue.done() / queue.size()) * 100;
    const action = lastUndo;
    queue.undo(action.point, action.remembered);
    sessionStats = { ...action.statsBefore };
    lastUndo = null;
    flipped = false;
    showSummary = false;
    enterMode = action.remembered ? 'undo-right' : 'undo-left';
    haptic('light');
    playSound('undo', state.soundEnabled);
    state.restorePoint(action.snapshot);
    savePointCheckpoint();
  }

  function toggleFlip() {
    if (animatingOut || showSummary || !queue.current()) return;
    hintDismissed = true;
    flipped = !flipped;
    haptic('flip');
    playSound('flip', state.soundEnabled);
    const cue = activeCardEl?.closest('.kp-deck-wrap')?.querySelector('.kp-first-cue');
    if (cue) cue.remove();
    const flipper = activeCardEl?.querySelector('.kp-flipper');
    if (flipper) {
      flipper.classList.toggle('is-flipped', flipped);
    } else {
      nav.rerender();
    }
  }

  function handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (document.querySelector('.modal-backdrop')) return;
    if (e.key === 'z' || e.key === 'Z') {
      if (lastUndo) {
        e.preventDefault();
        undoLast();
      }
      return;
    }
    if (showSummary || queue.isFinished()) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      triggerSwipe(false);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      triggerSwipe(true);
    } else if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      toggleFlip();
    }
  }

  async function openFilterSheet() {
    const byUnit = book.sectionsByUnit();
    const allSectionKeys = [];
    for (const [unitName, secList] of byUnit.entries()) {
      for (const secName of secList) {
        allSectionKeys.push(`${unitName}\u0000${secName}`);
      }
    }

    let draftSections = new Set(selectedSections);
    let draftStatus = statusFilter;

    const normalizeDraft = (next) =>
      next.size === 0 || next.size >= allSectionKeys.length ? new Set() : next;

    const bodyWrap = el('div');
    const applyBtnLabelEl = el('span', null, '');

    const syncApplyCount = () => {
      const matched = state.filterPoints(book, draftSections, draftStatus).length;
      applyBtnLabelEl.textContent = `应用筛选（${matched}）`;
    };

    const renderBody = () => {
      bodyWrap.innerHTML = '';
      const all = draftSections.size === 0;
      const counts = state.pointStatusCounts(book, draftSections);
      syncApplyCount();

      // 状态筛选区
      bodyWrap.appendChild(
        el(
          'div',
          { style: { padding: '6px 14px 10px' } },
          el('div', { className: 'kp-sheet-section-title' }, '掌握状态'),
          el(
            'div',
            { className: 'kp-status-chip-row' },
            PointStatusFilter.entries.map((key) =>
              el(
                'button',
                {
                  type: 'button',
                  className: `kp-filter-chip ${draftStatus === key ? 'active' : ''}`,
                  onClick: () => {
                    draftStatus = key;
                    renderBody();
                  },
                },
                `${PointStatusFilter.label(key)} ${counts[key] ?? 0}`
              )
            )
          )
        )
      );

      bodyWrap.appendChild(el('div', { style: { padding: '0 14px 6px' } }, buildHairline()));

      // 范围筛选区
      bodyWrap.appendChild(
        el(
          'div',
          { className: 'kp-scope-action-row' },
          el('span', { className: 'kp-sheet-section-title', style: { marginBottom: '0' } }, '章节范围'),
          !all
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'text-btn',
                  style: { fontSize: '11.5px', padding: '2px 6px' },
                  onClick: () => {
                    draftSections = new Set();
                    renderBody();
                  },
                },
                '恢复全部'
              )
            : el('span', null, '取消勾选取子集')
        )
      );

      bodyWrap.appendChild(
        el(
          'label',
          { className: 'check-row', style: { cursor: 'pointer' } },
          el('input', {
            type: 'checkbox',
            className: 'check-box',
            checked: all,
            onChange: (e) => {
              if (!e.target.checked && all) {
                // 全选时取消「全部章节」，保留第 1 章方便快速勾选子集
                const firstUnit = byUnit.entries().next().value;
                if (firstUnit) {
                  draftSections = new Set(firstUnit[1].map((s) => `${firstUnit[0]}\u0000${s}`));
                } else {
                  draftSections = new Set();
                }
              } else {
                draftSections = new Set();
              }
              renderBody();
            },
          }),
          el(
            'div',
            { className: 'tile-main' },
            el('div', { className: 'tile-title' }, '全部章节'),
            el('div', { className: 'tile-sub' }, `共 ${book.total} 条 · ${allSectionKeys.length} 节`)
          )
        )
      );

      for (const [unitName, secList] of byUnit.entries()) {
        const unitKeys = secList.map((s) => `${unitName}\u0000${s}`);
        const chAll = all || unitKeys.every((k) => draftSections.has(k));
        const chSome = !all && unitKeys.some((k) => draftSections.has(k));
        const chCount = book.points.filter((p) => p.unit === unitName).length;

        const chBox = el('input', {
          type: 'checkbox',
          className: 'check-box',
          checked: chAll,
          onChange: (e) => {
            const next = draftSections.size === 0 ? new Set(allSectionKeys) : new Set(draftSections);
            for (const k of unitKeys) {
              if (e.target.checked) next.add(k);
              else next.delete(k);
            }
            draftSections = normalizeDraft(next);
            renderBody();
          },
        });
        chBox.indeterminate = chSome && !chAll;

        bodyWrap.appendChild(
          el(
            'label',
            { className: 'check-row chapter-group-row', style: { cursor: 'pointer' } },
            chBox,
            el(
              'div',
              { className: 'tile-main' },
              el('div', { className: 'tile-title' }, unitName),
              el('div', { className: 'tile-sub' }, `${secList.length} 节 · 共 ${chCount} 条`)
            )
          )
        );

        for (const secName of secList) {
          const sk = `${unitName}\u0000${secName}`;
          const secCount = book.points.filter((p) => p.sectionKey === sk).length;
          bodyWrap.appendChild(
            el(
              'label',
              { className: 'check-row section-child-row', style: { cursor: 'pointer' } },
              el('input', {
                type: 'checkbox',
                className: 'check-box',
                checked: all || draftSections.has(sk),
                onChange: (e) => {
                  const next = draftSections.size === 0 ? new Set(allSectionKeys) : new Set(draftSections);
                  if (e.target.checked) next.add(sk);
                  else next.delete(sk);
                  draftSections = normalizeDraft(next);
                  renderBody();
                },
              }),
              el(
                'div',
                { className: 'tile-main' },
                el('div', { className: 'tile-title', style: { fontWeight: '500', fontSize: '13.5px' } }, secName),
                el('div', { className: 'tile-sub' }, `共 ${secCount} 条`)
              )
            )
          );
        }
      }
    };

    renderBody();

    const applied = await openSheet({
      title: '筛选知识点',
      content: () => bodyWrap,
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
              onClick: () => close({ sections: new Set(), status: PointStatusFilter.ALL }),
            },
            '重置全部'
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'bio-btn h48',
              style: { width: '164px', boxShadow: 'none' },
              onClick: () => close({ sections: draftSections, status: draftStatus }),
            },
            applyBtnLabelEl
          )
        ),
    });

    if (!applied) return;
    applyFilter(applied.sections, applied.status);
  }

  function buildCardDeck(point) {
    const q = point.toQuestion();
    const prog = state.progressOf(q);
    const mistake = state.mistakeOf(q);
    const streakLabel = mistake.streak > 0 ? `${mistake.streak} 次` : '—';

    const okBadge = el('div', { className: 'kp-swipe-badge ok', style: { opacity: '0' } }, '已记住 · 下一张');
    const badBadge = el('div', { className: 'kp-swipe-badge bad', style: { opacity: '0' } }, '还没过 · 稍后再刷');

    const frontFace = el(
      'div',
      { className: 'kp-card-face kp-card-front' },
      el(
        'div',
        { className: 'kp-card-meta' },
        el('span', { className: 'stem-unit-dot' }),
        el('span', { className: 'stem-unit-text' }, `${point.unit} · ${point.section}`)
      ),
      el('div', { className: 'kp-card-body' }, el('div', { className: 'kp-card-text' }, point.text)),
      el(
        'div',
        { className: 'kp-card-hint' },
        icon('repeat', 14),
        el('span', null, '轻点翻面查看掌握度 · 左滑还没过 / 右滑已记住')
      ),
      okBadge,
      badBadge
    );

    const backFace = el(
      'div',
      { className: 'kp-card-face kp-card-back' },
      el(
        'div',
        { className: 'kp-card-meta' },
        buildMasteryPill(prog.mastery),
        el('span', { className: 'stem-unit-text', style: { marginLeft: 'auto' } }, point.section)
      ),
      el(
        'div',
        { className: 'kp-card-back-body' },
        el('div', { className: 'kp-back-statement' }, point.text),
        el('div', { style: { marginTop: '18px', width: '100%' } },
          buildSpecimenStrip([
            { label: '看过', value: `${prog.seen} 次`, iconName: 'eye' },
            { label: '没记住', value: `${prog.wrong} 次`, iconName: 'close' },
            { label: '连对', value: streakLabel, iconName: 'check' },
          ])
        )
      ),
      el(
        'div',
        { className: 'kp-card-hint' },
        icon('repeat', 14),
        el('span', null, '再次点击翻回正面')
      )
    );

    const flipper = el('div', { className: `kp-flipper ${flipped ? 'is-flipped' : ''}` }, frontFace, backFace);
    const enterCls =
      enterMode === 'undo-left'
        ? 'is-enter-undo-left'
        : enterMode === 'undo-right'
          ? 'is-enter-undo-right'
          : enterMode === 'next'
            ? 'is-enter-next'
            : '';
    enterMode = '';
    const cardMotion = el('div', { className: `kp-card-motion ${enterCls}` }, flipper);
    activeCardEl = cardMotion;

    // 背后层叠虚影卡，拖动时随进度平滑浮现放大
    const remain = queue.remaining();
    const backLayer1 = remain >= 2 ? el('div', { className: 'kp-stack-layer kp-stack-back-1' }) : null;
    const backLayer2 = remain >= 3 ? el('div', { className: 'kp-stack-layer kp-stack-back-2' }) : null;

    // 1.0.9 最终手势逻辑：按本次手势累计位移在松手时判断（阈值 105px）
    let pointerId = null;
    let startX = 0;
    let startY = 0;
    let gestureDx = 0;
    let dragging = false;
    let axisLocked = null;

    const resetVisual = () => {
      const reduce = prefersReducedMotion();
      cardMotion.style.transition = reduce ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
      cardMotion.style.transform = 'translateX(0px) rotate(0deg)';
      cardMotion.classList.remove('is-swipe-ok', 'is-swipe-bad');
      okBadge.style.opacity = '0';
      badBadge.style.opacity = '0';
      if (backLayer1) {
        backLayer1.style.transition = reduce ? 'none' : '';
        backLayer1.style.transform = '';
        backLayer1.style.opacity = '';
      }
      if (backLayer2) {
        backLayer2.style.transition = reduce ? 'none' : '';
        backLayer2.style.transform = '';
        backLayer2.style.opacity = '';
      }
    };

    cardMotion.addEventListener('pointerdown', (e) => {
      if (animatingOut || e.button > 0) return;
      pointerId = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      gestureDx = 0;
      dragging = true;
      axisLocked = null;
      cardMotion.style.transition = 'none';
      if (backLayer1) backLayer1.style.transition = 'none';
      if (backLayer2) backLayer2.style.transition = 'none';
      try {
        cardMotion.setPointerCapture(pointerId);
      } catch {
        // ignore capture issues
      }
    });

    cardMotion.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pointerId || animatingOut) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!axisLocked) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        axisLocked = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      }
      if (axisLocked !== 'x') return;

      gestureDx = dx;
      const rot = Math.max(-12, Math.min(12, dx / 28));
      const progress = Math.max(-1, Math.min(1, dx / SWIPE_THRESHOLD_PX));
      const absProg = Math.abs(progress);
      cardMotion.style.transform = `translateX(${dx}px) rotate(${rot}deg)`;
      if (backLayer1) {
        backLayer1.style.transform = `translateY(${7 - absProg * 7}px) scale(${0.968 + absProg * 0.032})`;
        backLayer1.style.opacity = String(0.72 + absProg * 0.28);
      }
      if (backLayer2) {
        backLayer2.style.transform = `translateY(${13 - absProg * 6}px) scale(${0.936 + absProg * 0.032})`;
        backLayer2.style.opacity = String(0.42 + absProg * 0.3);
      }

      const rightAlpha = Math.max(0, progress);
      const leftAlpha = Math.max(0, -progress);
      okBadge.style.opacity = rightAlpha > 0.08 ? String(rightAlpha) : '0';
      badBadge.style.opacity = leftAlpha > 0.08 ? String(leftAlpha) : '0';
      cardMotion.classList.toggle('is-swipe-ok', rightAlpha > 0.12);
      cardMotion.classList.toggle('is-swipe-bad', leftAlpha > 0.12);
    });

    const endGesture = (e) => {
      if (!dragging || e.pointerId !== pointerId) return;
      dragging = false;
      try {
        cardMotion.releasePointerCapture(pointerId);
      } catch {
        // ignore
      }
      pointerId = null;

      if (animatingOut) return;
      if (axisLocked === 'x' && Math.abs(gestureDx) >= SWIPE_THRESHOLD_PX) {
        triggerSwipe(gestureDx > 0, cardMotion);
      } else if (!axisLocked) {
        resetVisual();
        toggleFlip();
      } else {
        resetVisual();
      }
      axisLocked = null;
    };

    cardMotion.addEventListener('pointerup', endGesture);
    cardMotion.addEventListener('pointercancel', endGesture);

    const actionsRow = el(
      'div',
      { className: 'kp-actions-row' },
      el(
        'button',
        {
          type: 'button',
          className: 'judge-block false-btn kp-action-btn press-scale',
          onClick: () => triggerSwipe(false, cardMotion),
        },
        icon('close', 21),
        el('span', null, '还没过')
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'kp-flip-btn press-scale',
          onClick: () => toggleFlip(),
        },
        icon('repeat', 18),
        el('span', null, '翻面')
      ),
      el(
        'button',
        {
          type: 'button',
          className: 'judge-block true-btn kp-action-btn press-scale',
          onClick: () => triggerSwipe(true, cardMotion),
        },
        icon('check', 21),
        el('span', null, '已记住')
      )
    );

    const firstCue =
      !hintDismissed && queue.done() === 0
        ? el('div', { className: 'kp-first-cue' }, '← 左滑还没过 · 轻点翻面 · 右滑已记住 →')
        : null;

    const kbdRow = el(
      'div',
      { className: 'kbd-hint-row' },
      el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, '←'), '还没过'),
      el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, 'Space'), '翻面'),
      el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, '→'), '已记住'),
      el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, 'Z'), '撤销')
    );

    return el(
      'div',
      { className: 'kp-deck-wrap' },
      firstCue,
      el('div', { className: 'kp-card-stage' }, backLayer2, backLayer1, cardMotion),
      actionsRow,
      kbdRow
    );
  }

  function buildSummaryCard() {
    const stats = state.pointStats(book);
    return el(
      'div',
      { className: 'bio-card score-grad kp-summary-card' },
      el('div', { className: 'kp-summary-title' }, '本轮快过完成'),
      el('div', { className: 'kp-summary-sub' }, `本轮 ${queue.planned()} 条 · 已过 ${queue.done()} 张`),
      el(
        'div',
        { className: 'kp-summary-grid two' },
        summaryStat(sessionStats.remembered, '已记住', 'var(--judge-true)'),
        summaryStat(sessionStats.forgotten, '稍后再刷', 'var(--judge-false)')
      ),
      el(
        'div',
        { className: 'kp-summary-grid three' },
        summaryStat(stats.seen, '已看'),
        summaryStat(stats.mastered, '已掌握', 'var(--primary)'),
        summaryStat(stats.fresh, '未看过')
      ),
      lastUndo
        ? el(
            'button',
            {
              type: 'button',
              className: 'text-btn kp-undo-text-btn',
              onClick: () => undoLast(),
            },
            icon('undo', 17),
            el('span', null, '撤销上一张')
          )
        : null,
      el(
        'div',
        { className: 'col-stack', style: { gap: '10px', marginTop: '14px' } },
        el(
          'button',
          { type: 'button', className: 'bio-btn press-scale', onClick: () => restartRound() },
          icon('replay', 19),
          el('span', null, '再来一轮')
        ),
        el(
          'button',
          { type: 'button', className: 'btn-tonal', onClick: () => nav.popToRoot() },
          '返回首页'
        )
      )
    );
  }

  return {
    onMount() {
      window.addEventListener('keydown', handleKeyDown);
      if (!hasCheckpoint && queue.size() > 0 && !showSummary) savePointCheckpoint();
    },
    onUnmount() {
      window.removeEventListener('keydown', handleKeyDown);
    },
    render() {
      const point = queue.current();
      const emptyRound = queue.size() === 0;
      const pct = emptyRound ? 0 : Math.min(100, (queue.done() / queue.size()) * 100);
      const favKey = point ? point.toQuestion().key : '';

      const trailingControls = el(
        'div',
        { style: { display: 'flex', alignItems: 'center', gap: '6px', flexShrink: '0' } },
        point && !showSummary
          ? buildBookmarkButton({
              active: state.isFavorite(favKey),
              popKey: favKey,
              onToggle: () => state.toggleFavorite(favKey),
            })
          : null,
        el(
          'button',
          {
            type: 'button',
            className: 'circle-icon-btn',
            title: '撤销上一张',
            'aria-label': '撤销上一张',
            disabled: !lastUndo,
            onClick: () => undoLast(),
          },
          icon('undo', 20)
        )
      );

      const chipsRow = el(
        'div',
        { className: 'kp-chips-row' },
        el(
          'button',
          {
            type: 'button',
            className: `kp-filter-chip grow ${selectedSections.size > 0 ? 'active' : ''}`,
            onClick: () => openFilterSheet(),
          },
          icon('filter', 15),
          el('span', { className: 'ellipsis' }, `范围 · ${scopeSummary(book, selectedSections)}`)
        ),
        el(
          'button',
          {
            type: 'button',
            className: `kp-filter-chip grow ${statusFilter !== PointStatusFilter.ALL ? 'active' : ''}`,
            onClick: () => openFilterSheet(),
          },
          el('span', { className: 'ellipsis' }, `状态 · ${PointStatusFilter.label(statusFilter)}`)
        )
      );

      let mainContent;
      if (book.points.length === 0) {
        mainContent = el(
          'div',
          { className: 'empty-box' },
          el('div', { className: 'empty-title' }, '这本教材还没有知识点清单。')
        );
      } else if (emptyRound) {
        mainContent = el(
          'div',
          { className: 'empty-box' },
          el('div', { className: 'empty-icon-box' }, icon('filter', 24)),
          el('div', { className: 'empty-title' }, '当前筛选下没有知识点'),
          el('div', { className: 'empty-sub' }, '可以放宽章节范围或切换状态，再开始一轮快过。'),
          el(
            'div',
            { style: { display: 'flex', gap: '10px', justifyContent: 'center', marginTop: '16px' } },
            el(
              'button',
              {
                type: 'button',
                className: 'kp-filter-chip active',
                onClick: () => openFilterSheet(),
              },
              icon('filter', 15),
              el('span', null, '调整筛选')
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'kp-filter-chip',
                onClick: () => applyFilter(new Set(), PointStatusFilter.ALL),
              },
              '查看全部'
            )
          )
        );
      } else if (showSummary || queue.isFinished() || !point) {
        mainContent = buildSummaryCard();
      } else {
        mainContent = buildCardDeck(point);
      }

      const currentPrevPct = prevPct;
      prevPct = pct;

      return el(
        'div',
        { className: 'practice-wrap kp-page-wrap' },
        buildCustomHeader({
          leadingIcon: 'arrowBack',
          onLeading: () => nav.pop(),
          title: book.name,
          subtitle: emptyRound
            ? `知识点快过 · 共 ${book.total} 条`
            : `知识点快过 · 已过 ${queue.done()} · 剩 ${queue.remaining()}`,
          trailing: trailingControls,
          center: true,
        }),
        el(
          'div',
          { className: 'practice-progress-wrap' },
          buildProgress(pct, { heightClass: 'h5', prevPercent: currentPrevPct })
        ),
        el('div', { className: 'kp-shell' }, chipsRow, mainContent)
      );
    },
  };
}

function summaryStat(value, label, color = 'var(--on-surface)') {
  return el(
    'div',
    { className: 'kp-summary-stat' },
    el('div', { className: 'kp-summary-val', style: { color } }, String(value)),
    el('div', { className: 'kp-summary-label' }, label)
  );
}
