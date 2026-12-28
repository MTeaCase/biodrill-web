/**
 * 未完成练习的轻量快照，对齐 Android 1.1.2 `PracticeCheckpoint`。
 * 题目本身仍从内置题库恢复，只持久化题目键和会话状态。
 */
export function createCheckpoint(raw = {}) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = String(raw.kind ?? '');
  if (kind !== 'judge' && kind !== 'blank' && kind !== 'point') return null;
  const bookSeedId = String(raw.bookSeedId ?? '');
  if (!bookSeedId) return null;

  const wrongAnswers = {};
  if (raw.wrongAnswers && typeof raw.wrongAnswers === 'object' && !Array.isArray(raw.wrongAnswers)) {
    for (const [k, v] of Object.entries(raw.wrongAnswers)) {
      if (k) wrongAnswers[k] = String(v ?? '');
    }
  }

  const pendingAnswers = {};
  if (raw.pendingAnswers && typeof raw.pendingAnswers === 'object' && !Array.isArray(raw.pendingAnswers)) {
    for (const [k, v] of Object.entries(raw.pendingAnswers)) {
      if (k && Array.isArray(v)) {
        pendingAnswers[k] = v.map((item) => String(item ?? ''));
      }
    }
  }

  return {
    kind,
    bookSeedId,
    title: String(raw.title ?? ''),
    questionKeys: Array.isArray(raw.questionKeys) ? raw.questionKeys.map((k) => String(k ?? '')).filter(Boolean) : [],
    index: Math.max(0, Math.trunc(Number(raw.index ?? 0) || 0)),
    answered: Boolean(raw.answered ?? false),
    choice: typeof raw.choice === 'boolean' ? raw.choice : null,
    correct: typeof raw.correct === 'boolean' ? raw.correct : null,
    fields: Array.isArray(raw.fields) ? raw.fields.map((v) => String(v ?? '')) : [],
    wrongAnswers,
    pendingAnswers,
    aiMode: Boolean(raw.aiMode ?? false),
    markDone: Boolean(raw.markDone ?? false),
    elapsedMs: Math.max(0, Math.trunc(Number(raw.elapsedMs ?? 0) || 0)),
    pointKeys: Array.isArray(raw.pointKeys) ? raw.pointKeys.map((k) => String(k ?? '')).filter(Boolean) : [],
    pointCursor: Math.max(0, Math.trunc(Number(raw.pointCursor ?? 0) || 0)),
    pointPlanned: Math.max(0, Math.trunc(Number(raw.pointPlanned ?? 0) || 0)),
    pointRemembered: Math.max(0, Math.trunc(Number(raw.pointRemembered ?? 0) || 0)),
    pointForgotten: Math.max(0, Math.trunc(Number(raw.pointForgotten ?? 0) || 0)),
    pointSections: Array.isArray(raw.pointSections) ? raw.pointSections.map((s) => String(s ?? '')).filter(Boolean) : [],
    pointFilter: String(raw.pointFilter ?? 'all'),
    updatedAt: Math.trunc(Number(raw.updatedAt ?? Date.now()) || Date.now()),
  };
}
