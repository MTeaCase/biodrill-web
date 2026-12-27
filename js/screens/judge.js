import { Mastery } from '../models.js';
import { haptic, playSound } from '../ui/feedback.js';
import {
  buildBookmarkButton,
  buildCustomHeader,
  buildMasteryPill,
  buildProgress,
  buildStampMark,
  el,
  icon,
} from '../ui/components.js';

export function createJudgeSession({ state, nav, book, questions }) {
  const startedAt = Date.now();
  let index = 0;
  let correct = null;
  let after = null;
  let prevPct = 0;
  let enterQuestion = true;
  let animateFeedback = false;
  const wrong = [];

  function answer(picked) {
    if (correct !== null) return;
    const q = questions[index];
    const isCorrect = picked !== null && picked === q.answer;
    prevPct = (index / questions.length) * 100;
    correct = isCorrect;
    after = Mastery.next(state.progressOf(q).mastery, isCorrect);
    enterQuestion = false;
    animateFeedback = true;
    haptic(isCorrect ? 'ok' : 'bad');
    playSound(isCorrect ? 'ok' : 'bad', state.soundEnabled);
    if (!isCorrect) {
      wrong.push({
        question: q,
        userAnswer: picked === null ? '不会' : picked ? '正确' : '错误',
      });
    }
    after = state.recordAnswer(q, isCorrect);
  }

  function next() {
    prevPct = ((index + 1) / questions.length) * 100;
    index += 1;
    correct = null;
    after = null;
    enterQuestion = true;
    animateFeedback = false;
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
    const elapsedMs = Date.now() - startedAt;
    const wrongQuestions = dedupQuestions(wrong.map((item) => item.question));
    nav.replace('result', {
      title: book.name,
      total: questions.length,
      correct: questions.length - wrong.length,
      wrong,
      elapsedMs,
      onRetryWrong:
        wrongQuestions.length > 0
          ? () => nav.replace('judge', { book, questions: wrongQuestions })
          : null,
      onRetryAll: () => nav.replace('judge', { book, questions: [...questions] }),
    });
  }

  function handleKeyDown(e) {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (correct === null) {
      if (e.key === '1' || e.key === 'ArrowLeft') {
        e.preventDefault();
        answer(true);
      } else if (e.key === '2' || e.key === 'ArrowRight') {
        e.preventDefault();
        answer(false);
      } else if (e.key === '3') {
        e.preventDefault();
        answer(null);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (index === questions.length - 1) finish();
      else next();
    }
  }

  return {
    onMount() {
      window.addEventListener('keydown', handleKeyDown);
    },
    onUnmount() {
      window.removeEventListener('keydown', handleKeyDown);
    },
    render() {
      const q = questions[index];
      const answered = correct !== null;
      const pct = ((index + (answered ? 1 : 0)) / questions.length) * 100;
      const isLast = index === questions.length - 1;

      const actions = el(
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
              'div',
              null,
              el(
                'div',
                { className: 'judge-btn-row' },
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'judge-block true-btn press-scale',
                    onClick: () => answer(true),
                  },
                  icon('check', 23),
                  el('span', null, '正确')
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'judge-block false-btn press-scale',
                    onClick: () => answer(false),
                  },
                  icon('close', 23),
                  el('span', null, '错误')
                )
              ),
              el(
                'div',
                { className: 'idk-row' },
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'text-btn',
                    onClick: () => answer(null),
                  },
                  '不会，看答案'
                )
              ),
              el(
                'div',
                { className: 'kbd-hint-row' },
                el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, '1'), '正确'),
                el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, '2'), '错误'),
                el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, '3'), '不会'),
                el('span', { className: 'kbd-item' }, el('span', { className: 'kbd-key' }, 'Enter'), '下一题')
              )
            )
      );

      const feedbackAnim = animateFeedback ? (correct ? 'enter-ok' : 'enter-err') : '';
      const feedbackPop = animateFeedback;
      animateFeedback = false;

      const feedbackBox = answered
        ? el(
            'div',
            { className: `feedback-box ${correct ? 'ok' : 'err'} ${feedbackAnim}` },
            el(
              'div',
              { className: 'feedback-head' },
              buildStampMark(correct, { size: 38, pop: feedbackPop }),
              el(
                'span',
                null,
                correct ? '回答正确' : `回答错误（正确答案：${q.answer ? '正确' : '错误'}）`
              )
            ),
            q.analysis ? el('div', { className: 'feedback-body' }, q.analysis) : null,
            after !== null
              ? el(
                  'div',
                  { className: 'feedback-meta' },
                  el('span', null, '掌握度'),
                  buildMasteryPill(after)
                )
              : null
          )
        : el(
            'div',
            { className: 'bio-card hint-tint' },
            el(
              'div',
              { className: 'card-header-row' },
              el('span', { style: { color: 'var(--primary)', display: 'flex' } }, icon('book', 18)),
              el('span', null, '解析')
            ),
            el(
              'div',
              { className: 'card-body-text' },
              '作答后这里显示对错、答案、解析与掌握度变化。可使用快捷键：1 正确 · 2 错误 · 3 不会 · Enter 下一题。'
            )
          );

      const qAnimClass = enterQuestion ? 'enter-q' : '';
      enterQuestion = false;
      const stemCard = el(
        'div',
        { className: `bio-card grad stem-card ${qAnimClass}` },
        q.unitLabel
          ? el(
              'div',
              { className: 'stem-unit-row' },
              el('span', { className: 'stem-unit-dot' }),
              el('span', { className: 'stem-unit-text' }, q.unitLabel)
            )
          : null,
        el('div', { className: 'stem-text' }, q.stem)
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
          subtitle: '正误判断',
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
            el('div', { className: 'col-stack' }, stemCard, actions),
            el('div', { className: 'col-stack' }, feedbackBox)
          )
        )
      );
    },
  };
}
