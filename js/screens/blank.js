import { AiRun } from '../ai_run.js';
import { normalizeBlankAnswer } from '../models.js';
import { haptic, playSound } from '../ui/feedback.js';
import {
  buildBookmarkButton,
  buildCustomHeader,
  buildProgress,
  buildStampMark,
  el,
  icon,
  showToast,
} from '../ui/components.js';

export { normalizeBlankAnswer };

const CIRCLED_DIGITS = '①②③④⑤⑥⑦⑧⑨⑩⑪⑫';

function circled(idx) {
  return idx < CIRCLED_DIGITS.length ? CIRCLED_DIGITS[idx] : String(idx + 1);
}

export function createBlankSession({ state, nav, book, questions, title, markDone = false }) {
  const startedAt = Date.now();
  let index = 0;
  let answered = false;
  let correct = null;
  let blankResults = [];
  let values = new Array(questions[0]?.blanks?.length ?? 0).fill('');
  let prevPct = 0;
  let enterQuestion = true;
  let animateFeedback = false;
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
    prevPct = (index / questions.length) * 100;
    enterQuestion = false;
    animateFeedback = true;
    if (aiMode()) {
      haptic('light');
      playSound('tap', state.soundEnabled);
      pending.push({ question: q, values: trimmed });
      answered = true;
      nav.rerender();
      return;
    }

    const results = q.blanks.map(
      (ans, i) => normalizeBlankAnswer(trimmed[i] ?? '') === normalizeBlankAnswer(ans)
    );
    const ok = results.every(Boolean);
    haptic(ok ? 'ok' : 'bad');
    playSound(ok ? 'ok' : 'bad', state.soundEnabled);
    answered = true;
    correct = ok;
    blankResults = results;
    if (!ok) {
      wrong.push({ question: q, userAnswer: trimmed.join('；') });
    }
    state.recordAnswer(q, ok);
  }

  function next() {
    prevPct = ((index + 1) / questions.length) * 100;
    index += 1;
    answered = false;
    correct = null;
    blankResults = [];
    enterQuestion = true;
    animateFeedback = false;
    resetValues();
    nav.rerender();
  }

  function dedupQuestions(list) {
    const seen = new Set();
    const out = [];
    for (const q of list) {
      if (!seen.has(q.key)) {
        seen.add(q.key);
        out.push(q);
      }
    }
    return out;
  }

  function finish() {
    if (markDone) {
      state.markLessonDone(book.seedId, title);
    }
    if (aiMode() && pending.length > 0) {
      const aiRun = new AiRun({
        state,
        items: pending.map((entry) => ({
          question: entry.question,
          values: entry.values,
        })),
        startedAt,
      });
      pending.length = 0;
      nav.replace('result', {
        title,
        aiRun,
        elapsedMs: Date.now() - startedAt,
        onRetryWrong: (wrongQs) => {
          const unique = dedupQuestions(wrongQs);
          if (unique.length > 0) {
            nav.replace('blank', { book, questions: unique, title: '错题重练', markDone: false });
          }
        },
        onRetryAll: () =>
          nav.replace('blank', { book, questions: [...questions], title, markDone }),
      });
      return;
    }
    pushResult();
  }

  function pushResult() {
    const elapsedMs = Date.now() - startedAt;
    const wrongQuestions = dedupQuestions(wrong.map((item) => item.question));
    nav.replace('result', {
      title,
      total: questions.length,
      correct: questions.length - wrong.length,
      wrong,
      elapsedMs,
      onRetryWrong:
        wrongQuestions.length > 0
          ? () =>
              nav.replace('blank', {
                book,
                questions: wrongQuestions,
                title: '错题重练',
                markDone: false,
              })
          : null,
      onRetryAll: () =>
        nav.replace('blank', { book, questions: [...questions], title, markDone }),
    });
  }

  return {
    render() {
      const q = questions[index];
      const pct = ((index + (answered ? 1 : 0)) / questions.length) * 100;
      const isLast = index === questions.length - 1;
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
            onFocus: () => {
              setTimeout(() => inp.scrollIntoView({ block: 'center', behavior: 'smooth' }), 150);
            },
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

      const feedbackAnim = animateFeedback ? (aiMode() ? '' : correct ? 'enter-ok' : 'enter-err') : '';
      const feedbackPop = animateFeedback;
      animateFeedback = false;

      const feedback = answered
        ? aiMode()
          ? el(
              'div',
              { className: 'feedback-box neutral' },
              el(
                'div',
                { className: 'feedback-head' },
                buildStampMark(true, { size: 38, glyph: 'editNote', pop: feedbackPop }),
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
              { className: `feedback-box ${correct ? 'ok' : 'err'} ${feedbackAnim}` },
              el(
                'div',
                { className: 'feedback-head' },
                buildStampMark(correct, { size: 38, pop: feedbackPop }),
                el(
                  'span',
                  null,
                  correct ? '全部正确' : `有 ${blankResults.filter((x) => !x).length} 个空不对`
                )
              ),
              el(
                'div',
                { className: 'feedback-body' },
                q.blanks.map((ans, idx) =>
                  el('div', { style: { marginBottom: '5px' } }, `${circled(idx)} 标准答案：${ans}`)
                ),
                q.analysis
                  ? el(
                      'div',
                      { style: { marginTop: '6px', fontSize: '12.5px', color: 'var(--on-surface-variant)' } },
                      q.analysis
                    )
                  : null
              )
            )
        : el(
            'div',
            { className: 'bio-card hint-tint' },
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

      const titleChip = el('div', { className: 'title-chip' }, icon('eco', 13), el('span', null, title));

      const qAnimClass = enterQuestion ? 'enter-q' : '';
      enterQuestion = false;
      const stemCard = el(
        'div',
        { className: `bio-card grad stem-card ${qAnimClass}` },
        el('div', { className: 'blank-stem-wrap' }, ...stemNodes)
      );

      const currentPrevPct = prevPct;
      prevPct = pct;

      return el(
        'div',
        { className: 'practice-wrap' },
        buildCustomHeader({
          leadingIcon: 'close',
          onLeading: () => nav.pop(),
          title: `${index + 1} / ${questions.length}`,
          subtitle: '知识点填空',
          center: true,
          trailing: buildBookmarkButton({
            active: state.isFavorite(q.key),
            popKey: q.key,
            onToggle: () => state.toggleFavorite(q.key),
          }),
        }),
        el(
          'div',
          { className: 'practice-progress-wrap' },
          buildProgress(pct, { heightClass: 'h5', prevPercent: currentPrevPct })
        ),
        el(
          'div',
          { className: 'practice-body' },
          el(
            'div',
            { className: 'two-pane practice-grid' },
            el(
              'div',
              { className: 'col-stack' },
              titleChip,
              stemCard,
              el(
                'div',
                { className: 'practice-actions' },
                answered
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'bio-btn press-scale',
                        onClick: () => (isLast ? finish() : next()),
                      },
                      icon(isLast ? 'flag' : 'arrowForward', 20),
                      el('span', null, isLast ? '完成' : '下一题')
                    )
                  : el(
                      'button',
                      {
                        type: 'button',
                        className: 'bio-btn press-scale',
                        onClick: submit,
                      },
                      icon('check', 20),
                      el('span', null, '提交')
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
