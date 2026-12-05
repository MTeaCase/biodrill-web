import { aiGradingPrompt } from './ai_prompt.js';
import { AiStreamParser } from './ai_stream_parser.js';

export class AiConfig {
  constructor({
    custom = false,
    baseUrl = '',
    model = '',
    apiKey = '',
    token = '',
    freeBuiltin = false,
  } = {}) {
    this.custom = Boolean(custom);
    this.baseUrl = String(baseUrl ?? '');
    this.model = String(model ?? '');
    this.apiKey = String(apiKey ?? '');
    this.token = String(token ?? '');
    this.freeBuiltin = Boolean(freeBuiltin);
  }

  get usable() {
    return this.custom
      ? this.baseUrl.trim().length > 0 &&
          this.model.trim().length > 0 &&
          this.apiKey.trim().length > 0
      : this.freeBuiltin || this.token.trim().length > 0;
  }

  get label() {
    if (!this.custom) {
      if (this.token.trim().length > 0) return '内置服务';
      return this.freeBuiltin ? '内置服务（限时免费）' : '未配置';
    }
    if (!this.usable) return '自定义接口（未填完）';
    return `自定义接口 · ${this.model.trim()}`;
  }
}

export class AiGradingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AiGradingError';
  }
}

export const AiGrading = {
  endpoint: 'https://api.zzlltt.xyz/api/ai-grading',
  batchSize: 80,
  streamTotalTimeoutMs: 150000,
  streamIdleTimeoutMs: 45000,

  async grade({ config, items, fetchImpl = globalThis.fetch, listener = null, signal = null }) {
    if (!config.usable) {
      throw new AiGradingError('还没配置批改服务：填入接口和 API Key，或输入邀请码');
    }
    const wrong = new Map();
    for (let start = 0; start < items.length; start += this.batchSize) {
      const batch = items.slice(start, start + this.batchSize);
      const result = config.custom
        ? await this._postCustom(config, batch, fetchImpl, listener, signal)
        : await this._postBuiltin(config.token, batch, fetchImpl, listener, signal);
      for (const [k, v] of result.entries()) {
        wrong.set(k, v);
      }
    }
    return wrong;
  },

  questionsPayload(batch) {
    return batch.map((item) => ({
      id: item.question.srcId,
      question: item.question.displayStem,
      correctAnswer: item.question.blanks.join('；'),
      userAnswer: item.values.join('；').replaceAll('　', ' ').trim(),
    }));
  },

  async _postBuiltin(token, batch, fetchImpl, listener, signal) {
    const payload = {
      token,
      questions: this.questionsPayload(batch),
      stream: true,
      format: 'delta',
    };

    const { response, controller, cleanup } = await startFetchWithTotalTimeout(
      fetchImpl,
      this.endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
      },
      this.streamTotalTimeoutMs,
      '批阅超时，请检查网络',
      signal
    );

    try {
      if (response.status === 401) {
        throw new AiGradingError('邀请码无效或已过期，请重新验证');
      }
      if (response.status === 503) {
        throw new AiGradingError('批改服务暂不可用（503）');
      }
      if (response.status !== 200) {
        throw new AiGradingError(`服务错误 ${response.status}`);
      }

      if (isEventStreamResponse(response)) {
        return await this._readBuiltinStream(
          response.body.getReader(),
          batch,
          listener,
          controller,
          this.streamIdleTimeoutMs
        );
      }

      let root;
      try {
        root = await response.json();
      } catch {
        throw new AiGradingError('批阅结果无法解析');
      }
      if (!root || root.success !== true) {
        throw new AiGradingError(root?.error ? String(root.error) : '批阅失败');
      }
      listener?.onOpen?.();
      return parseStructuredGrading(root, batch, listener, new Set());
    } finally {
      cleanup();
    }
  },

  async _readBuiltinStream(reader, batch, listener, controller, idleTimeoutMs) {
    const validIds = new Set(batch.map((item) => item.question.srcId));
    const reported = new Set();
    let donePayload = null;
    let opened = false;

    const parser = new AiStreamParser({
      validIds,
      onGrading: (id) => listener?.onGrading?.(id),
      onVerdict: (id, ok) => listener?.onVerdict?.(id, ok),
      onReason: (id, text) => listener?.onReason?.(id, text),
      onGraded: (id, ok, reason) => {
        if (reported.has(id)) return;
        reported.add(id);
        listener?.onGraded?.(id, ok, reason);
      },
    });

    for await (const rawData of readSseDataEvents(reader, idleTimeoutMs, controller)) {
      if (!rawData || rawData === '[DONE]') continue;
      let frame;
      try {
        frame = JSON.parse(rawData);
      } catch {
        continue;
      }
      if (!frame || typeof frame !== 'object') continue;

      const type = frame.type;
      if (type === 'open') {
        if (!opened) {
          opened = true;
          listener?.onOpen?.();
        }
      } else if (type === 'delta') {
        if (!opened) {
          opened = true;
          listener?.onOpen?.();
        }
        if (typeof frame.text === 'string') {
          parser.feed(frame.text);
        }
      } else if (type === 'graded') {
        if (!opened) {
          opened = true;
          listener?.onOpen?.();
        }
        const id = normalizeId(frame.id);
        if (id === null || !validIds.has(id)) continue;
        const ok = frame.ok !== undefined ? Boolean(frame.ok) : true;
        const reason = frame.reason == null ? '' : String(frame.reason);
        listener?.onVerdict?.(id, ok);
        if (reason) listener?.onReason?.(id, reason);
        if (!reported.has(id)) {
          reported.add(id);
          listener?.onGraded?.(id, ok, reason);
        }
      } else if (type === 'wrong') {
        if (!opened) {
          opened = true;
          listener?.onOpen?.();
        }
        const id = normalizeId(frame.id);
        if (id === null || !validIds.has(id)) continue;
        const reason = frame.reason == null ? '' : String(frame.reason);
        listener?.onVerdict?.(id, false);
        if (reason) listener?.onReason?.(id, reason);
        if (!reported.has(id)) {
          reported.add(id);
          listener?.onGraded?.(id, false, reason);
        }
      } else if (type === 'done') {
        donePayload = frame;
      } else if (type === 'error') {
        throw new AiGradingError(frame.error ? String(frame.error) : '批阅失败');
      }
    }

    if (!donePayload) {
      throw new AiGradingError('批阅连接意外中断，请重试');
    }
    return parseStructuredGrading(donePayload, batch, listener, reported);
  },

  async _postCustom(config, batch, fetchImpl, listener, signal) {
    const base = config.baseUrl.trim();
    const url = base.endsWith('/chat/completions')
      ? base
      : `${base.replace(/\/+$/, '')}/chat/completions`;

    const body = {
      model: config.model.trim(),
      temperature: 0,
      stream: Boolean(listener),
      messages: [
        { role: 'system', content: aiGradingPrompt },
        {
          role: 'user',
          content: JSON.stringify({ questions: this.questionsPayload(batch) }),
        },
      ],
    };

    const { response, controller, cleanup } = await startFetchWithTotalTimeout(
      fetchImpl,
      url,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          Authorization: `Bearer ${config.apiKey.trim()}`,
        },
        body: JSON.stringify(body),
      },
      this.streamTotalTimeoutMs,
      '接口超时，模型可能太慢，换个模型试试',
      signal
    );

    try {
      if (response.status === 401 || response.status === 403) {
        throw new AiGradingError('API Key 无效，或没有调用这个模型的权限');
      }
      if (response.status === 404) {
        throw new AiGradingError('接口地址不对（404）：一般要填到 /v1 这一层');
      }
      if (response.status === 429) {
        throw new AiGradingError('接口限流了（429），过一会儿再试');
      }
      if (response.status !== 200) {
        const text = await response.text().catch(() => '');
        throw new AiGradingError(`接口返回 ${response.status}：${shortText(text)}`);
      }

      if (isEventStreamResponse(response)) {
        return await this._readCustomStream(
          response.body.getReader(),
          batch,
          listener,
          controller,
          this.streamIdleTimeoutMs
        );
      }

      let root;
      try {
        root = await response.json();
      } catch {
        throw new AiGradingError('接口返回的不是 JSON');
      }

      const content = extractContent(root);
      if (!content.trim()) {
        throw new AiGradingError('模型返回了空内容');
      }
      listener?.onOpen?.();
      return parseModelContent(content, batch, listener, new Set());
    } finally {
      cleanup();
    }
  },

  async _readCustomStream(reader, batch, listener, controller, idleTimeoutMs) {
    const validIds = new Set(batch.map((item) => item.question.srcId));
    const reported = new Set();
    let fullContent = '';
    let opened = false;

    const parser = new AiStreamParser({
      validIds,
      onGrading: (id) => listener?.onGrading?.(id),
      onVerdict: (id, ok) => listener?.onVerdict?.(id, ok),
      onReason: (id, text) => listener?.onReason?.(id, text),
      onGraded: (id, ok, reason) => {
        if (reported.has(id)) return;
        reported.add(id);
        listener?.onGraded?.(id, ok, reason);
      },
    });

    for await (const rawData of readSseDataEvents(reader, idleTimeoutMs, controller)) {
      if (!rawData) continue;
      if (rawData === '[DONE]') break;
      let chunk;
      try {
        chunk = JSON.parse(rawData);
      } catch {
        continue;
      }
      if (chunk?.error?.message) {
        throw new AiGradingError(String(chunk.error.message));
      }
      const delta = extractDeltaContent(chunk);
      if (!delta) continue;
      if (!opened) {
        opened = true;
        listener?.onOpen?.();
      }
      fullContent += delta;
      parser.feed(delta);
    }

    if (!fullContent.trim()) {
      throw new AiGradingError('模型返回了空内容');
    }
    return parseModelContent(fullContent, batch, listener, reported);
  },
};

function isEventStreamResponse(response) {
  if (!response?.body || typeof response.body.getReader !== 'function') return false;
  const contentType = getHeader(response, 'content-type').toLowerCase();
  return contentType.includes('text/event-stream');
}

function getHeader(response, name) {
  const headers = response?.headers;
  if (!headers) return '';
  if (typeof headers.get === 'function') return String(headers.get(name) ?? '');
  const target = name.toLowerCase();
  for (const [k, v] of Object.entries(headers)) {
    if (k.toLowerCase() === target) return String(v ?? '');
  }
  return '';
}

async function startFetchWithTotalTimeout(fetchImpl, url, options, totalTimeoutMs, timeoutMessage, externalSignal) {
  const controller = new AbortController();
  let timedOut = false;
  let abortedExternally = false;

  const onExternalAbort = () => {
    abortedExternally = true;
    controller.abort();
  };
  if (externalSignal) {
    if (externalSignal.aborted) {
      abortedExternally = true;
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, totalTimeoutMs);

  const cleanup = () => {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  };

  try {
    const response = await fetchImpl(url, { ...options, signal: controller.signal });
    return { response, controller, cleanup };
  } catch (error) {
    cleanup();
    if (abortedExternally || (error && error.name === 'AbortError' && !timedOut)) {
      throw new AiGradingError('已取消批阅');
    }
    if (timedOut || (error && error.name === 'AbortError')) {
      throw new AiGradingError(timeoutMessage);
    }
    throw new AiGradingError(
      `请求失败：${error?.message ?? error}\n网页版受浏览器 CORS 限制，自建接口若不允许跨域，会连不上；可改用安卓版。`
    );
  }
}

async function* readSseDataEvents(reader, idleTimeoutMs, controller) {
  const decoder = new TextDecoder();
  let buffer = '';

  const readChunkWithIdle = () =>
    new Promise((resolve, reject) => {
      const idleTimer = setTimeout(() => {
        try {
          controller?.abort?.();
        } catch {
          // ignore
        }
        reject(new AiGradingError('流式响应超时，请重试'));
      }, idleTimeoutMs);

      reader.read().then(
        (res) => {
          clearTimeout(idleTimer);
          resolve(res);
        },
        (err) => {
          clearTimeout(idleTimer);
          if (err && err.name === 'AbortError') {
            reject(new AiGradingError('批阅超时，请重试'));
          } else {
            reject(new AiGradingError(`流式读取失败：${err?.message ?? err}`));
          }
        }
      );
    });

  while (true) {
    const { value, done } = await readChunkWithIdle();
    if (done) {
      buffer += decoder.decode();
      break;
    }
    buffer += decoder.decode(value, { stream: true });
    buffer = buffer.replace(/\r\n/g, '\n');

    let sepIdx;
    while ((sepIdx = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, sepIdx);
      buffer = buffer.slice(sepIdx + 2);
      const data = extractSseData(block);
      if (data !== null) yield data;
    }
  }

  const tail = buffer.replace(/\r\n/g, '\n').trim();
  if (tail) {
    const data = extractSseData(tail);
    if (data !== null) yield data;
  }
}

function extractSseData(block) {
  const lines = block.split('\n');
  const dataLines = [];
  for (const line of lines) {
    if (line.startsWith('data:')) {
      dataLines.push(line.slice(5).trimStart());
    }
  }
  if (dataLines.length === 0) return null;
  return dataLines.join('\n').trim();
}

export function extractContent(root) {
  if (!root || typeof root !== 'object') return '';
  const choices = root.choices;
  if (Array.isArray(choices) && choices.length > 0) {
    const first = choices[0];
    const message = first?.message;
    if (message && typeof message === 'object') {
      if (typeof message.content === 'string') return message.content;
      if (Array.isArray(message.content)) {
        return message.content
          .map((part) => (part && typeof part === 'object' ? String(part.text ?? '') : ''))
          .join('');
      }
    }
    if (typeof first?.text === 'string') return first.text;
  }
  return '';
}

function extractDeltaContent(root) {
  const choice = root?.choices?.[0];
  if (!choice || typeof choice !== 'object') return '';
  const delta = choice.delta;
  if (delta && typeof delta === 'object') {
    if (typeof delta.content === 'string') return delta.content;
    if (Array.isArray(delta.content)) {
      return delta.content
        .map((part) => (part && typeof part === 'object' ? String(part.text ?? '') : ''))
        .join('');
    }
  }
  if (typeof choice.text === 'string') return choice.text;
  return '';
}

export function parseModelContent(content, batch, listener = null, reported = new Set()) {
  const text = String(content)
    .replace(/```json/gi, '')
    .replace(/```/g, '')
    .trim();
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end <= start) {
    throw new AiGradingError('模型没有按约定的 JSON 格式返回，重试一次通常就好');
  }

  let parsed;
  try {
    parsed = JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new AiGradingError('模型返回的 JSON 解析失败，重试一次通常就好');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new AiGradingError('模型返回的结构不对');
  }

  return parseStructuredGrading(parsed, batch, listener, reported);
}

export function parseStructuredGrading(root, batch, listener = null, reported = new Set()) {
  const validIds = new Set(batch.map((item) => item.question.srcId));
  const outWrong = new Map();

  const listResults = Array.isArray(root?.results)
    ? root.results
    : Array.isArray(root?.graded)
      ? root.graded
      : null;

  if (listResults) {
    let entries = 0;
    let matched = 0;
    const verdictById = new Map();

    for (const entry of listResults) {
      if (!entry || typeof entry !== 'object') continue;
      entries += 1;
      const id = normalizeId(entry.id);
      if (id === null || !validIds.has(id)) continue;
      matched += 1;
      const ok = entry.ok !== undefined ? Boolean(entry.ok) : entry.correct !== undefined ? Boolean(entry.correct) : true;
      const reason = entry.reason == null ? '' : String(entry.reason);
      verdictById.set(id, { ok, reason });
    }

    if (entries > 0 && matched === 0) {
      throw new AiGradingError('模型返回的批改结果对不上题号，结果不可信，请重试');
    }

    for (const item of batch) {
      const id = item.question.srcId;
      const v = verdictById.get(id) ?? { ok: true, reason: '' };
      if (!v.ok) {
        outWrong.set(id, v.reason);
      }
      if (listener && !reported.has(id)) {
        reported.add(id);
        listener.onVerdict?.(id, v.ok);
        if (v.reason) listener.onReason?.(id, v.reason);
        listener.onGraded?.(id, v.ok, v.reason);
      }
    }
    return outWrong;
  }

  const rawWrong = root?.wrongQuestions;
  let reportedWrong = 0;
  if (Array.isArray(rawWrong)) {
    for (const entry of rawWrong) {
      if (!entry || typeof entry !== 'object') continue;
      reportedWrong += 1;
      const id = normalizeId(entry.id);
      if (id === null || !validIds.has(id)) continue;
      outWrong.set(id, entry.reason == null ? '' : String(entry.reason));
    }
  }

  if (reportedWrong > 0 && outWrong.size === 0) {
    throw new AiGradingError('模型返回的错题对不上题号，结果不可信，请重试');
  }

  for (const item of batch) {
    const id = item.question.srcId;
    const isWrong = outWrong.has(id);
    const reason = isWrong ? outWrong.get(id) : '';
    if (listener && !reported.has(id)) {
      reported.add(id);
      listener.onVerdict?.(id, !isWrong);
      if (reason) listener.onReason?.(id, reason);
      listener.onGraded?.(id, !isWrong, reason);
    }
  }
  return outWrong;
}

function normalizeId(raw) {
  if (raw === undefined || raw === null) return null;
  const id = Math.trunc(Number(raw));
  return Number.isFinite(id) ? id : null;
}

function shortText(body) {
  return body.length <= 120 ? body : `${body.slice(0, 120)}…`;
}
