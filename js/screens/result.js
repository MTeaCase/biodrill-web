import { haptic, playSound } from '../ui/feedback.js';
import {
  animateCount,
  buildCustomHeader,
  buildHairline,
  buildProgress,
  buildSpecimenStrip,
  buildStampMark,
  el,
  formatDuration,
  icon,
} from '../ui/components.js';

export function createResultSession({
  state,
  nav,
  title,
  total,
  correct,
  wrong,
  elapsedMs,
  aiRun,
  onRetryWrong = null,
  onRetryAll = null,
}) {
  let playedComplete = false;
  if (!aiRun) {
    return {
      onMount() {
        if (!playedComplete) {
          playedComplete = true;
          haptic('complete');
          playSound('complete', state?.soundEnabled);
        }
      },
      render: () =>
        renderStaticResult({
          nav,
          title,
          total,
          correct,
          wrong,
          elapsedMs,
          onRetryWrong,
          onRetryAll,
        }),
    };
  }

  let unsub = null;

  return {
    onMount() {
      aiRun.start();
    },

    onUnmount() {
      unsub?.();
      unsub = null;
      aiRun.dispose();
    },

    render() {
      if (unsub) {
        unsub();
        unsub = null;
      }

      const root = el('div');

      function draw() {
        root.innerHTML = '';
        if (aiRun.phase === 'finished') {
          if (!playedComplete) {
            playedComplete = true;
            haptic('complete');
            playSound('complete', state?.soundEnabled);
          }
          const okCount = aiRun.correctCount;
          const totalCount = aiRun.total;
          const wrongs = aiRun.rows
            .filter((r) => r.ok === false)
            .map((r) => ({
              question: r.question,
              userAnswer: r.userAnswer,
              note: r.reason || r.question.analysis,
            }));
          const wrongQs = wrongs.map((item) => item.question);
          root.appendChild(
            renderStaticResult({
              nav,
              title,
              total: totalCount,
              correct: okCount,
              wrong: wrongs,
              elapsedMs: aiRun.elapsedMs,
              alreadyAnimated: false,
              onRetryWrong:
                wrongQs.length > 0 && onRetryWrong ? () => onRetryWrong(wrongQs) : null,
              onRetryAll,
            })
          );
          return;
        }
        root.appendChild(renderGradingView());
      }

      function renderGradingView() {
        const statusTitleEl = el('div', { className: 'ai-status-title' }, '');
        const statusSubEl = el('div', { className: 'ai-status-sub' }, '');
        const progressWrap = el('div', { style: { marginTop: '12px' } }, buildProgress(0, { heightClass: 'h6' }));

        const statusCard = el(
          'div',
          { className: 'bio-card grad ai-status-card' },
          el('div', { className: 'ai-status-head' }, el('div', { className: 'spinner' }), statusTitleEl),
          statusSubEl,
          progressWrap
        );

        const errorMsgEl = el('div', { className: 'ai-error-msg' }, '');
        const errorBox = el(
          'div',
          { className: 'ai-error-box', style: { display: 'none' } },
          el('div', { className: 'ai-error-title' }, '批阅失败'),
          errorMsgEl,
          el(
            'div',
            { className: 'ai-error-actions' },
            el(
              'button',
              {
                type: 'button',
                className: 'btn-tonal',
                style: { width: 'auto' },
                onClick: () => aiRun.retry(),
              },
              '重试'
            ),
            el(
              'button',
              {
                type: 'button',
                className: 'text-btn',
                onClick: () => aiRun.fallbackLocal(),
              },
              '用标准答案判分'
            )
          )
        );

        const rowControls = new Map();
        const rowsListEl = el(
          'div',
          { className: 'col-stack', style: { gap: '8px' } },
          aiRun.rows.map((row) => {
            const markEl = el('div', { className: 'ai-row-mark is-waiting' }, icon('circleOutline', 17));
            const reasonEl = el('div', { className: 'ai-reason-stream', style: { display: 'none' } }, '');
            const cardEl = el(
              'div',
              { className: 'ai-row' },
              el(
                'div',
                { className: 'ai-row-top' },
                el('span', { className: 'ai-row-index' }, String(row.index + 1)),
                el('div', { className: 'ai-row-stem' }, row.question.displayStem),
                markEl
              ),
              reasonEl
            );
            rowControls.set(row.id, { cardEl, markEl, reasonEl });
            return cardEl;
          })
        );

        function syncRow(row) {
          const ctrl = rowControls.get(row.id);
          if (!ctrl) return;
          const { cardEl, markEl, reasonEl } = ctrl;

          cardEl.classList.remove('is-grading', 'is-ok', 'is-err');
          markEl.classList.remove('is-waiting', 'is-ok', 'is-err');
          markEl.innerHTML = '';

          if (!row.revealed) {
            if (row.status === 'grading') {
              cardEl.classList.add('is-grading');
              markEl.appendChild(el('div', { className: 'spinner' }));
              reasonEl.textContent = row.reason || '正在批阅…';
              reasonEl.style.display = '';
            } else {
              markEl.classList.add('is-waiting');
              markEl.appendChild(icon('circleOutline', 17));
              reasonEl.style.display = 'none';
            }
            return;
          }

          if (row.ok) {
            cardEl.classList.add('is-ok');
            markEl.classList.add('is-ok');
            markEl.appendChild(icon('checkCircle', 20));
            reasonEl.style.display = 'none';
          } else {
            cardEl.classList.add('is-err');
            markEl.classList.add('is-err');
            markEl.appendChild(icon('cancelCircle', 20));
            if (row.reason) {
              reasonEl.textContent = row.reason;
              reasonEl.style.display = '';
            } else {
              reasonEl.style.display = 'none';
            }
          }
        }

        function syncPhase() {
          const revealed = aiRun.revealedCount;
          const tot = aiRun.total;
          const pct = tot === 0 ? 100 : Math.round((revealed * 100) / tot);
          const fill = progressWrap.querySelector('.bio-progress-fill');
          if (fill) fill.style.width = `${pct}%`;

          if (aiRun.phase === 'connecting') {
            statusTitleEl.textContent = `正在逐题批阅 ${revealed} / ${tot}`;
            statusSubEl.textContent = `共 ${tot} 题，正在连接批改服务…`;
            errorBox.style.display = 'none';
          } else if (aiRun.phase === 'streaming') {
            statusTitleEl.textContent = `正在逐题批阅 ${revealed} / ${tot}`;
            statusSubEl.textContent =
              revealed === 0 ? '模型正在审阅第一题…' : '其余题目正随模型返回逐题点亮';
            errorBox.style.display = 'none';
          } else if (aiRun.phase === 'error') {
            statusTitleEl.textContent = `批阅中断 · ${revealed} / ${tot}`;
            statusSubEl.textContent = '已完成的部分已保留，可重试或改用标准答案判分';
            errorMsgEl.textContent = aiRun.errorMessage;
            errorBox.style.display = '';
          }
        }

        for (const row of aiRun.rows) {
          syncRow(row);
        }
        syncPhase();

        unsub = aiRun.subscribe((type, payload) => {
          if (aiRun.phase === 'finished') {
            draw();
            return;
          }
          if (type === 'row' && payload) {
            syncRow(payload);
          } else if (type === 'phase') {
            syncPhase();
          } else if (type === 'reset') {
            for (const r of aiRun.rows) syncRow(r);
            syncPhase();
          }
        });

        return el(
          'div',
          null,
          buildCustomHeader({
            showLeading: false,
            center: true,
            title: '正在批阅',
            subtitle: title,
            narrow: true,
          }),
          el(
            'div',
            { className: 'page-shell', style: { maxWidth: '720px' } },
            el('div', { className: 'col-stack', style: { gap: '14px' } }, statusCard, rowsListEl, errorBox)
          )
        );
      }

      draw();
      return root;
    },
  };
}

function buildScoreRing(percent, scoreEl) {
  const r = 41;
  const c = 2 * Math.PI * r;
  const targetOffset = c * (1 - Math.max(0, Math.min(100, percent)) / 100);
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'result-ring-svg');
  svg.setAttribute('viewBox', '0 0 96 96');
  svg.setAttribute('width', '96');
  svg.setAttribute('height', '96');
  svg.setAttribute('aria-hidden', 'true');

  const track = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  track.setAttribute('class', 'result-ring-track');
  track.setAttribute('cx', '48');
  track.setAttribute('cy', '48');
  track.setAttribute('r', String(r));

  const arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
  arc.setAttribute('class', 'result-ring-arc');
  arc.setAttribute('cx', '48');
  arc.setAttribute('cy', '48');
  arc.setAttribute('r', String(r));
  arc.setAttribute('stroke-dasharray', String(c));

  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduce) {
    arc.setAttribute('stroke-dashoffset', String(targetOffset));
  } else {
    arc.setAttribute('stroke-dashoffset', String(c));
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        arc.setAttribute('stroke-dashoffset', String(targetOffset));
      });
    });
  }

  svg.appendChild(track);
  svg.appendChild(arc);
  return el('div', { className: 'result-ring-wrap' }, svg, scoreEl);
}

function renderStaticResult({
  nav,
  title,
  total,
  correct,
  wrong,
  elapsedMs,
  onRetryWrong = null,
  onRetryAll = null,
}) {
  const percent = total === 0 ? 0 : Math.round((correct * 100) / total);
  const isHighScore = total > 0 && percent >= 90;
  const scoreEl = el('div', { className: 'result-score' }, '0%');
  animateCount(scoreEl, percent);

  const scoreCard = el(
    'div',
    { className: `bio-card score-grad score-card ${isHighScore ? 'is-celebrate' : ''}` },
    el(
      'div',
      { className: 'score-top-row' },
      el('span', { className: 'kicker-label' }, '正确率'),
      el('span', { className: 'time-pill' }, `用时 ${formatDuration(elapsedMs)}`)
    ),
    el(
      'div',
      { className: 'result-ring-row' },
      buildScoreRing(percent, scoreEl),
      el(
        'div',
        { style: { flex: '1', minWidth: '0' } },
        isHighScore
          ? el(
              'div',
              { className: 'celebrate-badge' },
              icon('eco', 13),
              el('span', null, percent === 100 ? '全部掌握' : '表现出色')
            )
          : null,
        el('div', { className: 'result-sub', style: { marginTop: '0' } }, `答对 ${correct} / ${total} 题`)
      )
    ),
    el('div', { style: { marginTop: '16px' } }, buildProgress(percent, { prevPercent: 0 })),
    el('div', { style: { marginTop: '16px' } }, buildHairline()),
    el(
      'div',
      { style: { marginTop: '12px' } },
      buildSpecimenStrip([
        { label: '本轮题数', value: `${total} 题`, iconName: 'listNum' },
        {
          label: '错题',
          value: `${wrong.length} 道`,
          valueColor: wrong.length === 0 ? 'var(--primary)' : 'var(--judge-false)',
          iconName: 'flag',
        },
      ])
    )
  );

  const wrongPane =
    wrong.length === 0
      ? el(
          'div',
          { className: 'no-wrong-row' },
          buildStampMark(true, { size: 34 }),
          el('span', null, '没有错题')
        )
      : el(
          'div',
          null,
          el(
            'div',
            { className: 'wrong-head-row' },
            el('span', { style: { fontSize: '14px', fontWeight: '700' } }, `错题 ${wrong.length} 道`),
            el(
              'span',
              { style: { fontSize: '10.5px', letterSpacing: '1.1px', color: 'var(--on-surface-variant)' } },
              '答案与解析'
            )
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

  const retryWrongBtn =
    wrong.length > 0 && onRetryWrong
      ? el(
          'button',
          {
            type: 'button',
            className: 'bio-btn press-scale',
            onClick: () => onRetryWrong(),
          },
          icon('replay', 20),
          el('span', null, `重练本轮错题（${wrong.length}）`)
        )
      : null;

  const retryAllBtn = onRetryAll
    ? el(
        'button',
        {
          type: 'button',
          className: retryWrongBtn ? 'btn-tonal press-scale' : 'bio-btn press-scale',
          onClick: () => onRetryAll(),
        },
        icon('repeat', 19),
        el('span', null, '再练一轮')
      )
    : null;

  const backBtn = el(
    'button',
    {
      type: 'button',
      className: retryWrongBtn || retryAllBtn ? 'btn-tonal press-scale' : 'bio-btn press-scale',
      onClick: () => nav.popToRoot(),
    },
    icon('home', 20),
    el('span', null, '返回首页')
  );

  const actionsArea = el(
    'div',
    { className: 'result-back-area col-stack', style: { gap: '10px' } },
    retryWrongBtn,
    retryAllBtn,
    backBtn
  );

  return el(
    'div',
    null,
    buildCustomHeader({
      leadingIcon: 'close',
      onLeading: () => nav.popToRoot(),
      center: true,
      title: '本轮结束',
      subtitle: title,
    }),
    el(
      'div',
      { className: 'page-shell wide-max' },
      el(
        'div',
        { className: 'result-layout' },
        el('div', { className: 'result-score-area' }, scoreCard),
        el('div', { className: 'result-wrongs-area' }, wrongPane),
        actionsArea
      )
    )
  );
}
