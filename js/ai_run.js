import { AiGrading, AiGradingError } from './ai_grading.js';
import { normalizeBlankAnswer } from './models.js';

/**
 * 一轮 AI 批改的实时状态管理器：
 *   - 将流式到达的结论区分为「已定论」与「已亮出」
 *   - 第一道题立即亮出，其余按 55ms 节奏（多题自动合批）依次点亮
 *   - 评语（reason）直接随字符流实时追加到已亮出行
 *   - 批改完成或兜底本地判分时统一写入学习统计，避免重复记账
 */
export class AiRun {
  constructor({
    state,
    items,
    startedAt = Date.now(),
    fetchImpl = globalThis.fetch,
    gradeFn = null,
    tickMs = 55,
  }) {
    this.state = state;
    this.items = items;
    this.startedAt = startedAt;
    this._fetchImpl = fetchImpl;
    this._gradeFn = gradeFn ?? ((opts) => AiGrading.grade(opts));
    this._tickMs = tickMs;

    this.total = items.length;
    this.phase = 'connecting'; // connecting | streaming | finished | error
    this.errorMessage = '';
    this.elapsedMs = 0;

    this.rows = items.map((item, idx) => ({
      index: idx,
      id: item.question.srcId,
      question: item.question,
      values: item.values,
      userAnswer: item.values.join('；'),
      status: 'waiting', // waiting | grading | done
      revealed: false,
      ok: null,
      reason: '',
    }));

    this._byId = new Map(this.rows.map((row) => [row.id, row]));
    this._shownIds = new Set();
    this._settledIds = new Set();
    this._queue = [];
    this._queueSet = new Set();
    this._timer = null;
    this._awaitingDrain = false;
    this._recorded = false;
    this._started = false;
    this._disposed = false;
    this._abortController = null;
    this._listeners = new Set();
  }

  get settledCount() {
    return this._settledIds.size;
  }

  get revealedCount() {
    return this._shownIds.size;
  }

  get correctCount() {
    let n = 0;
    for (const row of this.rows) {
      if (row.ok === true) n += 1;
    }
    return n;
  }

  subscribe(fn) {
    this._listeners.add(fn);
    return () => this._listeners.delete(fn);
  }

  _notify(eventType, payload = null) {
    if (this._disposed) return;
    for (const fn of this._listeners) {
      fn(eventType, payload, this);
    }
  }

  async start() {
    if (this._disposed || this._started) return;
    this._started = true;
    this.phase = 'connecting';
    this.errorMessage = '';
    this._notify('phase');

    const controller = new AbortController();
    this._abortController = controller;

    try {
      const wrongMap = await this._gradeFn({
        config: this.state.aiConfig,
        items: this.items,
        fetchImpl: this._fetchImpl,
        signal: controller.signal,
        listener: {
          onOpen: () => {
            if (this._abortController !== controller || this._disposed) return;
            if (this.phase === 'connecting') {
              this.phase = 'streaming';
              this._notify('phase');
            }
          },
          onGrading: (id) => {
            if (this._abortController !== controller || this._disposed) return;
            if (this.phase === 'connecting') {
              this.phase = 'streaming';
              this._notify('phase');
            }
            const row = this._byId.get(id);
            if (!row || row.revealed || row.status !== 'waiting') return;
            row.status = 'grading';
            this._notify('row', row);
          },
          onVerdict: (id, ok) => {
            if (this._abortController !== controller || this._disposed) return;
            const row = this._byId.get(id);
            if (!row) return;
            if (this.phase === 'connecting') {
              this.phase = 'streaming';
              this._notify('phase');
            }
            if (!this._settledIds.has(id)) {
              this._settledIds.add(id);
              row.ok = Boolean(ok);
              this._enqueueReveal(id);
              this._notify('phase');
            }
          },
          onReason: (id, reasonText) => {
            if (this._abortController !== controller || this._disposed) return;
            const row = this._byId.get(id);
            if (!row) return;
            const next = String(reasonText ?? '');
            if (row.reason === next) return;
            row.reason = next;
            this._notify('row', row);
          },
          onGraded: (id, ok, fullReason) => {
            if (this._abortController !== controller || this._disposed) return;
            const row = this._byId.get(id);
            if (!row) return;
            row.ok = Boolean(ok);
            if (fullReason && String(fullReason).length >= row.reason.length) {
              row.reason = String(fullReason);
            }
            if (!this._settledIds.has(id)) {
              this._settledIds.add(id);
              this._enqueueReveal(id);
            }
            this._notify('row', row);
            this._notify('phase');
          },
        },
      });

      if (this._abortController !== controller || this._disposed) return;
      this._finishSuccess(wrongMap);
    } catch (error) {
      if (this._abortController !== controller || this._disposed) return;
      this._stopTimer();
      this.phase = 'error';
      this.errorMessage =
        error instanceof AiGradingError ? error.message : String(error?.message ?? error);
      this._notify('phase');
    }
  }

  retry() {
    if (this._disposed) return;
    this._stopTimer();
    if (this._abortController) {
      try {
        this._abortController.abort();
      } catch {
        // ignore
      }
      this._abortController = null;
    }

    this._started = false;
    this._awaitingDrain = false;
    this._shownIds.clear();
    this._settledIds.clear();
    this._queue.length = 0;
    this._queueSet.clear();
    for (const row of this.rows) {
      row.status = 'waiting';
      row.revealed = false;
      row.ok = null;
      row.reason = '';
    }
    this._notify('reset');
    this.start();
  }

  fallbackLocal() {
    if (this._disposed) return;
    this._stopTimer();
    if (this._abortController) {
      try {
        this._abortController.abort();
      } catch {
        // ignore
      }
      this._abortController = null;
    }

    this._queue.length = 0;
    this._queueSet.clear();
    this._awaitingDrain = false;

    for (const row of this.rows) {
      const q = row.question;
      const vals = row.values;
      const isOk =
        q.blanks.length === vals.length &&
        vals.every((v, i) => normalizeBlankAnswer(v) === normalizeBlankAnswer(q.blanks[i]));
      row.ok = isOk;
      row.reason = '';
      row.status = 'done';
      row.revealed = true;
      this._settledIds.add(row.id);
      this._shownIds.add(row.id);
    }

    this._recordStatsOnce();
    this.elapsedMs = Date.now() - this.startedAt;
    this.phase = 'finished';
    this.errorMessage = '';
    this._notify('reset');
    this._notify('phase');
  }

  dispose() {
    this._disposed = true;
    this._stopTimer();
    if (this._abortController) {
      try {
        this._abortController.abort();
      } catch {
        // ignore
      }
      this._abortController = null;
    }
    this._listeners.clear();
  }

  _finishSuccess(wrongMap) {
    for (const row of this.rows) {
      const isWrong = wrongMap.has(row.id);
      row.ok = !isWrong;
      if (isWrong) {
        const reason = wrongMap.get(row.id);
        if (reason) row.reason = reason;
      }
      if (!this._settledIds.has(row.id)) {
        this._settledIds.add(row.id);
      }
      this._enqueueReveal(row.id);
      if (row.revealed) {
        this._notify('row', row);
      }
    }

    this._recordStatsOnce();
    this.elapsedMs = Date.now() - this.startedAt;

    if (this._queue.length === 0) {
      this.phase = 'finished';
      this._notify('phase');
    } else {
      this._awaitingDrain = true;
      this._notify('phase');
    }
  }

  _recordStatsOnce() {
    if (this._recorded) return;
    this._recorded = true;
    for (const row of this.rows) {
      this.state.recordAnswer(row.question, Boolean(row.ok));
    }
  }

  _enqueueReveal(id) {
    if (this._shownIds.has(id) || this._queueSet.has(id)) return;
    // 只有已亮出为空且队列为空时才立刻点亮，否则统一进队列按节拍揭示
    if (this._shownIds.size === 0 && this._queue.length === 0) {
      this._revealNow(id);
      return;
    }
    this._queue.push(id);
    this._queueSet.add(id);
    this._ensureTimer();
  }

  _revealNow(id) {
    const row = this._byId.get(id);
    if (!row || this._shownIds.has(id)) return;
    this._shownIds.add(id);
    row.status = 'done';
    row.revealed = true;
    this._notify('row', row);
    this._notify('phase');
  }

  _ensureTimer() {
    if (this._timer !== null || this._disposed) return;
    this._timer = setInterval(() => {
      if (this._disposed) {
        this._stopTimer();
        return;
      }
      const batchCount = Math.max(1, Math.ceil(this._queue.length / 12));
      for (let i = 0; i < batchCount && this._queue.length > 0; i++) {
        const nextId = this._queue.shift();
        this._queueSet.delete(nextId);
        this._revealNow(nextId);
      }
      if (this._queue.length === 0) {
        this._stopTimer();
        if (this._awaitingDrain) {
          this._awaitingDrain = false;
          this.phase = 'finished';
          this._notify('phase');
        }
      }
    }, this._tickMs);
  }

  _stopTimer() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }
}
