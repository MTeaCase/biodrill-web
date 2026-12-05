import { AiGrading, AiGradingError } from '../ai_grading.js';
import {
  buildAppBar,
  el,
  icon,
  openDialog,
  openLoadingDialog,
  showToast,
} from '../ui/components.js';

const CIRCLED_DIGITS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';

function circled(idx) {
  return idx < CIRCLED_DIGITS.length ? CIRCLED_DIGITS[idx] : String(idx + 1);
}

export function normalizeBlankAnswer(raw) {
  let out = '';
  for (const ch of String(raw ?? '')) {
    const code = ch.codePointAt(0);
    const half = code >= 0xff01 && code <= 0xff5e ? String.fromCodePoint(code - 0xfee0) : ch;
    const lower = half.toLowerCase();
    if (/[\p{L}\p{N}]/u.test(lower)) {
      out += lower;
    }
  }
  return out;
}

export function createBlankSession({ state, nav, book, questions, title }) {
  const startedAt = Date.now();
  let index = 0;
  let answered = false;
  let correct = null;
  let blankResults = [];
  let values = new Array(questions[0].blanks.length).fill('');
  const wrong = [];
  const pending = [];

  const aiMode = () => state.aiGrading && state.aiReady;

  function resetValues() {
    values = new Array(questions[index].blanks.length).fill('');
  }

  function submit() {
    const trimmed = values.map((v) => v.trim());
    if (trimmed.every((v) => v.length === 0)) {
      showToast('至少填一个空');
      return;
    }

    const q = questions[index];
    if (aiMode()) {
      pending.push({ question: q, values: trimmed });
      answered = true;
      nav.rerender();
      return;
    }

    const results = q.blanks.map(
      (ans, i) => normalizeBlankAnswer(trimmed[i] ?? '') === normalizeBlankAnswer(ans)
    );
    const ok = results.every(Boolean);
    state.recordAnswer(q, ok);
    answered = true;
    correct = ok;
    blankResults = results;
    if (!ok) {
      wrong.push({ question: q, userAnswer: trimmed.join('；') });
    }
    nav.rerender();
  }

  function next() {
    index += 1;
    answered = false;
    correct = null;
    blankResults = [];
    resetValues();
    nav.rerender();
  }

  async function finish() {
    if (title !== '随机 5 题') {
      state.markLessonDone(book.seedId, title);
    }
    if (aiMode()) {
      await gradeWithAi();
      return;
    }
    pushResult();
  }

  async function gradeWithAi() {
    if (pending.length === 0) {
      pushResult();
      return;
    }
    const items = pending.map((entry) => ({
      question: entry.question,
      values: entry.values,
    }));

    const closeLoading = openLoadingDialog('正在批阅本轮题目，模型首字延迟较高，请稍候…');
    try {
      const wrongMap = await AiGrading.grade({ config: state.aiConfig, items });
      closeLoading();
      applyAiResult(wrongMap);
      pushResult();
    } catch (error) {
      closeLoading();
      const msg = error instanceof AiGradingError ? error.message : String(error?.message ?? error);
      const choice = await openDialog({
        title: '批阅失败',
        body: el(
          'div',
          { style: { whiteSpace: 'pre-line' } },
          `${msg}\n\n可以重试，或用标准答案判分。`
        ),
        actions: [
          { label: '重试', value: 'retry', variant: 'ghost' },
          { label: '用标准答案判分', value: 'local', variant: 'ghost' },
          { label: '取消', value: 'cancel', variant: 'primary' },
        ],
      });
      if (choice === 'retry') {
        await gradeWithAi();
      } else if (choice === 'local') {
        gradeLocally();
        pushResult();
      }
    }
  }

  function applyAiResult(wrongMap) {
    for (const entry of pending) {
      const q = entry.question;
      const reason = wrongMap.get(q.srcId);
      const isOk = reason === undefined;
      state.recordAnswer(q, isOk);
      if (!isOk) {
        wrong.push({
          question: q,
          userAnswer: entry.values.join('；'),
          note: reason,
        });
      }
    }
    pending.length = 0;
  }

  function gradeLocally() {
    for (const entry of pending) {
      const q = entry.question;
      const vals = entry.values;
      const isOk =
        q.blanks.length === vals.length &&
        vals.every((v, i) => normalizeBlankAnswer(v) === normalizeBlankAnswer(q.blanks[i]));
      state.recordAnswer(q, isOk);
      if (!isOk) {
        wrong.push({ question: q, userAnswer: vals.join('；') });
      }
    }
    pending.length = 0;
  }

  function pushResult() {
    const elapsedMs = Date.now() - startedAt;
    nav.replace('result', {
      title,
      total: questions.length,
      correct: questions.length - wrong.length,
      wrong,
      elapsedMs,
    });
  }

  return {
    render() {
      const q = questions[index];
      const pct = ((index + (answered ? 1 : 0)) / questions.length) * 100;
      const inputs = [];

      const segments = q.segments;
      const stemNodes = [];
      for (let i = 0; i < segments.length; i++) {
        if (segments[i]) {
          stemNodes.push(el('span', null, segments[i]));
        }
        if (i < q.blanks.length) {
          const isWide = q.blanks.length === 1 && q.blanks[i].length > 10;
          const resultClass =
            answered && !aiMode()
              ? blankResults[i]
                ? 'is-correct'
                : 'is-wrong'
              : '';
          const inp = el('input', {
            type: 'text',
            className: `blank-input ${isWide ? 'wide' : ''} ${resultClass}`,
            placeholder: circled(i),
            value: values[i] ?? '',
            disabled: answered,
            'aria-label': `第 ${i + 1} 空`,
            onInput: (e) => {
              values[i] = e.target.value;
            },
            onKeydown: (e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (i + 1 < inputs.length) {
                  inputs[i + 1].focus();
                } else if (!answered) {
                  submit();
                }
              }
            },
          });
          inputs.push(inp);
          stemNodes.push(inp);
        }
      }

      if (!answered) {
        queueMicrotask(() => {
          if (inputs[0] && document.activeElement !== inputs[0] && !document.querySelector('.modal-backdrop')) {
            inputs[0].focus();
          }
        });
      }

      const feedback = answered
        ? aiMode()
          ? el(
              'div',
              { className: 'feedback-box neutral' },
              el(
                'div',
                { className: 'feedback-head' },
                el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('editNote', 20)),
                el('span', null, '已记录，待统一批阅')
              ),
              el(
                'div',
                { className: 'feedback-body' },
                '本轮做完后一起提交给 AI 评阅，结果在结果页显示。'
              )
            )
          : el(
              'div',
              { className: `feedback-box ${correct ? 'ok' : 'err'}` },
              el(
                'div',
                { className: 'feedback-head' },
                icon(correct ? 'checkCircle' : 'cancelCircle', 20),
                el(
                  'span',
                  null,
                  correct
                    ? '全部正确'
                    : `有 ${blankResults.filter((x) => !x).length} 个空不对`
                )
              ),
              el(
                'div',
                { className: 'feedback-body' },
                q.blanks.map((ans, idx) =>
                  el('div', { style: { marginBottom: '4px' } }, `${circled(idx)} 标准答案：${ans}`)
                ),
                q.analysis
                  ? el(
                      'div',
                      { style: { marginTop: '6px', color: 'var(--on-surface-variant)' } },
                      q.analysis
                    )
                  : null
              )
            )
        : el(
            'div',
            { className: 'card' },
            el(
              'div',
              { className: 'card-header-row' },
              el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('editNote', 18)),
              el('span', null, '批改')
            ),
            el(
              'div',
              { className: 'card-body-text' },
              aiMode()
                ? '本轮的作答会先记录下来，做完后一次性提交 AI 批阅，结果显示在这里。'
                : '提交后这里显示每个空的对错与标准答案。'
            )
          );

      return el(
        'div',
        { className: 'practice-wrap' },
        buildAppBar({
          title: `${index + 1} / ${questions.length}`,
          leading: 'close',
          center: true,
          onLeading: () => nav.pop(),
        }),
        el(
          'div',
          { className: 'progress-track thin' },
          el('div', { className: 'progress-fill', style: { width: `${pct}%` } })
        ),
        el(
          'div',
          { className: 'practice-body' },
          el('div', { className: 'lesson-chip' }, title),
          el(
            'div',
            { className: 'two-pane' },
            el(
              'div',
              { className: 'col-stack' },
              el('div', { className: 'blank-stem-wrap' }, ...stemNodes),
              el(
                'div',
                { className: 'practice-actions' },
                answered
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn-primary',
                        onClick: () => (index === questions.length - 1 ? finish() : next()),
                      },
                      index === questions.length - 1 ? '完成' : '下一题'
                    )
                  : el(
                      'button',
                      {
                        type: 'button',
                        className: 'btn-primary',
                        onClick: submit,
                      },
                      '提交'
                    )
              )
            ),
            el('div', { className: 'col-stack' }, feedback)
          )
        )
      );
    },
  };
}
