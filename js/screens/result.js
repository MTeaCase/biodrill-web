import { buildAppBar, el, icon } from '../ui/components.js';

export function createResultSession({ nav, title, total, correct, wrong, elapsedMs, aiRun }) {
  if (!aiRun) {
    return {
      render: () => renderStaticResult({ nav, title, total, correct, wrong, elapsedMs }),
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

      const statusTitleEl = el('div', { className: 'ai-status-title' }, '');
      const statusSubEl = el('div', { className: 'ai-status-sub' }, '');
      const progressFillEl = el('div', { className: 'progress-fill', style: { width: '0%' } });

      const statusCard = el(
        'div',
        { className: 'card ai-status-card' },
        statusTitleEl,
        statusSubEl,
        el('div', { className: 'progress-track', style: { marginTop: '10px' } }, progressFillEl)
      );

      const errorMsgEl = el('div', { className: 'ai-error-msg' }, '');
      const errorBox = el(
        'div',
        { className: 'card ai-error-box', style: { display: 'none' } },
        el('div', { className: 'ai-error-title' }, icon('cancelCircle', 18), el('span', null, '批阅失败')),
        errorMsgEl,
        el(
          'div',
          { className: 'ai-error-actions' },
          el(
            'button',
            { type: 'button', className: 'btn-primary', onClick: () => aiRun.retry() },
            '重试'
          ),
          el(
            'button',
            { type: 'button', className: 'btn-tonal', onClick: () => aiRun.fallbackLocal() },
            '用标准答案判分'
          )
        )
      );

      const scoreEl = el('div', { className: 'result-score' }, '0%');
      const scoreSubEl = el('div', { className: 'result-sub' }, '');
      const scoreTimeEl = el('div', { className: 'result-time' }, '');
      const summaryBox = el(
        'div',
        { className: 'fade-in-panel', style: { display: 'none' } },
        scoreEl,
        scoreSubEl,
        scoreTimeEl
      );

      const backBtn = el(
        'button',
        {
          type: 'button',
          className: 'btn-tonal',
          style: { width: '100%' },
          onClick: () => nav.popToRoot(),
        },
        '返回首页'
      );

      const summaryPane = el('div', { className: 'col-stack' }, statusCard, errorBox, summaryBox, backBtn);

      const rowControls = new Map();
      const rowsListEl = el(
        'div',
        { className: 'col-stack' },
        aiRun.rows.map((row) => {
          const badgeEl = el('span', { className: 'ai-badge is-waiting' }, '待批阅');
          const stdEl = el(
            'div',
            { className: 'wrong-answer', style: { display: 'none' } },
            `标准答案：${row.question.blanks.join('；')}`
          );
          const reasonEl = el('div', { className: 'wrong-note ai-reason-stream', style: { display: 'none' } }, '');
          const cardEl = el(
            'div',
            { className: 'card ai-row' },
            el(
              'div',
              { className: 'ai-row-head' },
              el('span', { className: 'ai-row-index' }, `第 ${row.index + 1} 题`),
              badgeEl
            ),
            el('div', { className: 'wrong-stem' }, row.question.displayStem),
            el('div', { className: 'ai-user-ans' }, `你的答案：${row.userAnswer}`),
            stdEl,
            reasonEl
          );
          rowControls.set(row.id, { cardEl, badgeEl, stdEl, reasonEl });
          return cardEl;
        })
      );

      let animatedScoreDone = false;

      function syncRow(row) {
        const ctrl = rowControls.get(row.id);
        if (!ctrl) return;
        const { cardEl, badgeEl, stdEl, reasonEl } = ctrl;

        cardEl.classList.remove('is-grading', 'is-ok', 'is-err');
        badgeEl.classList.remove('is-waiting', 'is-grading', 'is-ok', 'is-err');

        if (!row.revealed) {
          if (row.status === 'grading') {
            cardEl.classList.add('is-grading');
            badgeEl.classList.add('is-grading');
            badgeEl.textContent = '正在批阅…';
          } else {
            badgeEl.classList.add('is-waiting');
            badgeEl.textContent = '待批阅';
          }
          stdEl.style.display = 'none';
          reasonEl.style.display = 'none';
          return;
        }

        if (row.ok) {
          cardEl.classList.add('is-ok');
          badgeEl.classList.add('is-ok');
          badgeEl.textContent = '✓ 正确';
          stdEl.style.display = 'none';
        } else {
          cardEl.classList.add('is-err');
          badgeEl.classList.add('is-err');
          badgeEl.textContent = '✗ 有误';
          stdEl.style.display = row.question.blanks.length > 0 ? '' : 'none';
        }

        if (row.reason) {
          reasonEl.textContent = row.reason;
          reasonEl.style.display = '';
        } else {
          reasonEl.style.display = 'none';
        }
      }

      function syncPhase() {
        const revealed = aiRun.revealedCount;
        const tot = aiRun.total;
        const pct = tot === 0 ? 100 : Math.round((revealed * 100) / tot);
        progressFillEl.style.width = `${pct}%`;

        if (aiRun.phase === 'connecting') {
          statusTitleEl.textContent = '正在连接批改服务…';
          statusSubEl.textContent = `共 ${tot} 题，收到结果后立即逐题显示`;
          errorBox.style.display = 'none';
          summaryBox.style.display = 'none';
          animatedScoreDone = false;
        } else if (aiRun.phase === 'streaming') {
          statusTitleEl.textContent = `正在逐题批阅 ${revealed} / ${tot}`;
          statusSubEl.textContent =
            revealed === 0 ? '模型正在审阅第一题…' : '其余题目正随模型返回逐题点亮';
          errorBox.style.display = 'none';
          summaryBox.style.display = 'none';
        } else if (aiRun.phase === 'error') {
          statusTitleEl.textContent = '批阅中断';
          statusSubEl.textContent = `已展示 ${revealed} / ${tot} 题`;
          errorMsgEl.textContent = aiRun.errorMessage;
          errorBox.style.display = '';
          summaryBox.style.display = 'none';
        } else if (aiRun.phase === 'finished') {
          const okCount = aiRun.correctCount;
          const wrongCount = tot - okCount;
          statusTitleEl.textContent =
            wrongCount === 0 ? '全部批阅完成，全对！' : `批阅完成 · 错题 ${wrongCount} 道`;
          statusSubEl.textContent = `共 ${tot} 题已全部结算`;
          errorBox.style.display = 'none';
          summaryBox.style.display = '';

          const percent = tot === 0 ? 0 : Math.round((okCount * 100) / tot);
          scoreSubEl.textContent = `答对 ${okCount} / ${tot} 题`;
          scoreTimeEl.textContent = `用时 ${formatDuration(aiRun.elapsedMs)}`;
          if (!animatedScoreDone) {
            animatedScoreDone = true;
            animateCount(scoreEl, percent);
          } else {
            scoreEl.textContent = `${percent}%`;
          }
        }
      }

      function syncAll() {
        for (const row of aiRun.rows) {
          syncRow(row);
        }
        syncPhase();
      }

      syncAll();
      unsub = aiRun.subscribe((type, payload) => {
        if (type === 'row' && payload) {
          syncRow(payload);
        } else if (type === 'phase') {
          syncPhase();
        } else if (type === 'reset') {
          animatedScoreDone = false;
          syncAll();
        }
      });

      return el(
        'div',
        null,
        buildAppBar({
          title,
          leading: 'close',
          center: true,
          onLeading: () => nav.popToRoot(),
        }),
        el(
          'div',
          { className: 'page-shell wide-max' },
          el('div', { className: 'two-pane result-grid' }, summaryPane, rowsListEl)
        )
      );
    },
  };
}

function renderStaticResult({ nav, title, total, correct, wrong, elapsedMs }) {
  const percent = total === 0 ? 0 : Math.round((correct * 100) / total);
  const scoreEl = el('div', { className: 'result-score' }, '0%');

  animateCount(scoreEl, percent);

  const wrongPane =
    wrong.length === 0
      ? el(
          'div',
          { style: { fontSize: '14px', color: 'var(--on-surface-variant)' } },
          '没有错题'
        )
      : el(
          'div',
          null,
          el(
            'div',
            { style: { fontSize: '14px', fontWeight: '700', marginBottom: '10px' } },
            `错题 ${wrong.length} 道`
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

  const summaryPane = el(
    'div',
    { className: 'col-stack' },
    scoreEl,
    el('div', { className: 'result-sub' }, `答对 ${correct} / ${total} 题`),
    el('div', { className: 'result-time' }, `用时 ${formatDuration(elapsedMs)}`),
    el(
      'button',
      {
        type: 'button',
        className: 'btn-tonal',
        onClick: () => nav.popToRoot(),
      },
      '返回首页'
    )
  );

  return el(
    'div',
    null,
    buildAppBar({
      title,
      leading: 'close',
      center: true,
      onLeading: () => nav.popToRoot(),
    }),
    el(
      'div',
      { className: 'page-shell wide-max' },
      el('div', { className: 'two-pane result-grid' }, summaryPane, wrongPane)
    )
  );
}

function animateCount(node, target) {
  if (target <= 0) {
    node.textContent = '0%';
    return;
  }
  const duration = 650;
  const start = performance.now();
  function frame(now) {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    node.textContent = `${Math.round(target * eased)}%`;
    if (t < 1) requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}

function formatDuration(ms) {
  const seconds = Math.max(0, Math.floor(ms / 1000));
  if (seconds < 60) return `${seconds} 秒`;
  return `${Math.floor(seconds / 60)} 分 ${seconds % 60} 秒`;
}
