/**
 * 字符级 AI 批改流式增量解析器。
 *
 * 在模型吐出原始 JSON 字符流的过程中即时识别：
 *   - "id": 7        -> onGrading(7)
 *   - "ok": false    -> onVerdict(7, false)（不等 reason 立即亮红叉/绿勾）
 *   - "reason": "…"  -> onReason(7, partialText)（评语逐字长出，正确处理分片转义）
 *   - 对象闭合 }      -> onGraded(7, ok, fullReason)
 *
 * 兼容新格式 {"results":[...]} 与旧格式 {"wrongQuestions":[...]}，
 * 自动跳过前置废话与 ```json 代码围栏，并限制 64KB 缓冲上限防止超长异常流。
 */

const MAX_BUFFER_CHARS = 65536;

export class AiStreamParser {
  constructor({ validIds, onGrading, onVerdict, onReason, onGraded } = {}) {
    this.validIds = validIds instanceof Set ? validIds : new Set(validIds ?? []);
    this.onGrading = onGrading ?? (() => {});
    this.onVerdict = onVerdict ?? (() => {});
    this.onReason = onReason ?? (() => {});
    this.onGraded = onGraded ?? (() => {});

    this._totalChars = 0;
    this._overflowed = false;
    this._started = false;
    this._ended = false;

    this._depth = 0;
    this._arrayDepth = 0;

    this._inString = false;
    this._strBuf = '';
    this._escMode = 0; // 0: normal, 1: after '\', 2: collecting \uXXXX
    this._uniBuf = '';
    this._readingReason = false;

    this._topExpectKey = false;
    this._topKey = '';

    this._inItemArray = false;
    this._itemArrayKey = '';
    this._itemArrayBracketDepth = 0;

    this._curItem = null;
    this._emittedGradingIds = new Set();
    this._emittedVerdictIds = new Set();
    this._emittedGradedIds = new Set();
    this._reasonDirtyId = null;
  }

  get overflowed() {
    return this._overflowed;
  }

  feed(chunk) {
    if (!chunk || this._overflowed || this._ended) return;
    const text = String(chunk);
    this._totalChars += text.length;
    if (this._totalChars > MAX_BUFFER_CHARS) {
      this._overflowed = true;
      return;
    }

    for (let i = 0; i < text.length; i++) {
      if (this._ended) break;
      const ch = text[i];

      if (!this._started) {
        if (ch === '{') {
          this._started = true;
          this._handleOpenBrace();
        }
        continue;
      }

      if (this._inString) {
        this._handleStringChar(ch);
      } else {
        this._handleNormalChar(ch);
      }
    }

    this._flushReasonDirty();
  }

  _handleStringChar(ch) {
    if (this._escMode === 2) {
      if (/[0-9a-fA-F]/.test(ch)) {
        this._uniBuf += ch;
        if (this._uniBuf.length === 4) {
          const decoded = String.fromCharCode(parseInt(this._uniBuf, 16));
          this._appendStringChar(decoded);
          this._escMode = 0;
          this._uniBuf = '';
        }
        return;
      }
      // 非法 \u 序列回退
      this._appendStringChar(`\\u${this._uniBuf}`);
      this._escMode = 0;
      this._uniBuf = '';
      // 继续按正常转义/字符处理当前字符
    }

    if (this._escMode === 1) {
      this._escMode = 0;
      switch (ch) {
        case '"':
          this._appendStringChar('"');
          return;
        case '\\':
          this._appendStringChar('\\');
          return;
        case '/':
          this._appendStringChar('/');
          return;
        case 'b':
          this._appendStringChar('\b');
          return;
        case 'f':
          this._appendStringChar('\f');
          return;
        case 'n':
          this._appendStringChar('\n');
          return;
        case 'r':
          this._appendStringChar('\r');
          return;
        case 't':
          this._appendStringChar('\t');
          return;
        case 'u':
          this._escMode = 2;
          this._uniBuf = '';
          return;
        default:
          this._appendStringChar(ch);
          return;
      }
    }

    if (ch === '\\') {
      this._escMode = 1;
      return;
    }

    if (ch === '"') {
      this._inString = false;
      this._finishString();
      return;
    }

    this._appendStringChar(ch);
  }

  _appendStringChar(decoded) {
    if (this._readingReason && this._curItem) {
      this._curItem.reason += decoded;
      if (this._curItem.id !== null && this.validIds.has(this._curItem.id)) {
        this._reasonDirtyId = this._curItem.id;
      }
      return;
    }
    this._strBuf += decoded;
  }

  _finishString() {
    if (this._readingReason) {
      this._readingReason = false;
      this._flushReasonDirty();
      return;
    }

    const s = this._strBuf;
    this._strBuf = '';

    if (this._depth === 1 && this._topExpectKey) {
      this._topKey = s;
      this._topExpectKey = false;
      return;
    }

    if (this._depth === 2 && this._curItem) {
      if (this._curItem.expectKey) {
        this._curItem.currentKey = s;
        this._curItem.expectKey = false;
        return;
      }
      if (this._curItem.readingValue && this._curItem.currentKey === 'id') {
        const parsed = Number.parseInt(s.trim(), 10);
        if (Number.isFinite(parsed)) {
          this._assignItemId(parsed);
        }
        this._curItem.readingValue = false;
      }
    }
  }

  _flushReasonDirty() {
    if (
      this._reasonDirtyId !== null &&
      this._curItem &&
      this._curItem.id === this._reasonDirtyId
    ) {
      this.onReason(this._curItem.id, this._curItem.reason);
    }
    this._reasonDirtyId = null;
  }

  _handleNormalChar(ch) {
    if (ch === '"') {
      this._inString = true;
      this._strBuf = '';
      this._escMode = 0;
      this._uniBuf = '';
      if (
        this._depth === 2 &&
        this._curItem &&
        this._curItem.readingValue &&
        this._curItem.currentKey === 'reason'
      ) {
        this._readingReason = true;
      }
      return;
    }

    if (ch === '{') {
      this._flushPrimitiveValue();
      this._handleOpenBrace();
      return;
    }

    if (ch === '}') {
      this._flushPrimitiveValue();
      if (this._depth === 2 && this._curItem) {
        this._finalizeItem(this._curItem);
        this._curItem = null;
      }
      this._depth = Math.max(0, this._depth - 1);
      if (this._depth === 0) {
        this._ended = true;
      }
      return;
    }

    if (ch === '[') {
      this._flushPrimitiveValue();
      if (
        this._depth === 1 &&
        (this._topKey === 'results' || this._topKey === 'wrongQuestions' || this._topKey === '')
      ) {
        this._inItemArray = true;
        this._itemArrayKey = this._topKey || 'results';
        this._itemArrayBracketDepth = this._arrayDepth + 1;
      }
      this._arrayDepth += 1;
      return;
    }

    if (ch === ']') {
      this._flushPrimitiveValue();
      if (this._inItemArray && this._arrayDepth === this._itemArrayBracketDepth) {
        this._inItemArray = false;
        this._itemArrayKey = '';
      }
      this._arrayDepth = Math.max(0, this._arrayDepth - 1);
      return;
    }

    if (ch === ':') {
      if (this._depth === 2 && this._curItem) {
        this._curItem.expectKey = false;
        this._curItem.readingValue = true;
        this._curItem.valueBuf = '';
        if (this._curItem.currentKey === 'reason') {
          this._curItem.hasReason = true;
          if (
            this._curItem.inLegacyWrong &&
            this._curItem.ok === null &&
            this._curItem.id !== null &&
            this.validIds.has(this._curItem.id)
          ) {
            this._assignItemVerdict(false);
          }
        }
      }
      return;
    }

    if (ch === ',') {
      this._flushPrimitiveValue();
      if (this._depth === 1) {
        this._topExpectKey = true;
        this._topKey = '';
      } else if (this._depth === 2 && this._curItem) {
        this._curItem.expectKey = true;
        this._curItem.currentKey = null;
        this._curItem.readingValue = false;
        this._curItem.valueBuf = '';
      }
      return;
    }

    if (/\s/.test(ch)) {
      this._flushPrimitiveValue();
      return;
    }

    if (
      this._depth === 2 &&
      this._curItem &&
      this._curItem.readingValue &&
      this._curItem.currentKey !== 'reason'
    ) {
      this._curItem.valueBuf += ch;
      // 布尔值一写完就立刻触发判分图标，无需等逗号
      if (
        !this._curItem.hasReason &&
        (this._curItem.currentKey === 'ok' || this._curItem.currentKey === 'correct')
      ) {
        if (this._curItem.valueBuf === 'true') {
          this._assignItemVerdict(true);
          this._curItem.readingValue = false;
          this._curItem.valueBuf = '';
        } else if (this._curItem.valueBuf === 'false') {
          this._assignItemVerdict(false);
          this._curItem.readingValue = false;
          this._curItem.valueBuf = '';
        }
      }
    }
  }

  _handleOpenBrace() {
    this._depth += 1;
    if (this._depth === 1) {
      this._topExpectKey = true;
      this._topKey = '';
    } else if (this._depth === 2 && this._inItemArray) {
      this._curItem = {
        id: null,
        ok: null,
        reason: '',
        hasReason: false,
        inLegacyWrong: this._itemArrayKey === 'wrongQuestions',
        expectKey: true,
        currentKey: null,
        readingValue: false,
        valueBuf: '',
      };
    }
  }

  _flushPrimitiveValue() {
    if (this._depth !== 2 || !this._curItem || !this._curItem.readingValue) return;
    const raw = this._curItem.valueBuf.trim();
    if (!raw) return;

    if (this._curItem.currentKey === 'id') {
      const id = Number.parseInt(raw, 10);
      if (Number.isFinite(id)) {
        this._assignItemId(id);
      }
      this._curItem.readingValue = false;
      this._curItem.valueBuf = '';
    } else if (
      !this._curItem.hasReason &&
      (this._curItem.currentKey === 'ok' || this._curItem.currentKey === 'correct')
    ) {
      if (raw === 'true') this._assignItemVerdict(true);
      else if (raw === 'false') this._assignItemVerdict(false);
      this._curItem.readingValue = false;
      this._curItem.valueBuf = '';
    }
  }

  _assignItemId(id) {
    if (!this._curItem) return;
    this._curItem.id = id;
    if (!this.validIds.has(id)) return;

    if (!this._emittedGradingIds.has(id)) {
      this._emittedGradingIds.add(id);
      this.onGrading(id);
    }
    if (this._curItem.ok !== null) {
      this._emitVerdictOnce(id, this._curItem.ok);
    }
    if (this._curItem.reason) {
      this.onReason(id, this._curItem.reason);
    }
  }

  _assignItemVerdict(val) {
    if (!this._curItem) return;
    this._curItem.ok = Boolean(val);
    if (this._curItem.id !== null && this.validIds.has(this._curItem.id)) {
      this._emitVerdictOnce(this._curItem.id, this._curItem.ok);
    }
  }

  _emitVerdictOnce(id, ok) {
    if (this._emittedVerdictIds.has(id)) return;
    this._emittedVerdictIds.add(id);
    this.onVerdict(id, ok);
  }

  _finalizeItem(item) {
    this._flushReasonDirty();
    if (item.id === null || !this.validIds.has(item.id)) return;
    const ok = item.ok !== null ? item.ok : item.inLegacyWrong ? false : true;
    this._emitVerdictOnce(item.id, ok);
    if (item.reason) {
      this.onReason(item.id, item.reason);
    }
    if (!this._emittedGradedIds.has(item.id)) {
      this._emittedGradedIds.add(item.id);
      this.onGraded(item.id, ok, item.reason);
    }
  }
}
