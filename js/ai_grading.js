import { aiGradingPrompt } from './ai_prompt.js';

export class AiConfig {
  constructor({ custom = false, baseUrl = '', model = '', apiKey = '', token = '' } = {}) {
    this.custom = Boolean(custom);
    this.baseUrl = String(baseUrl ?? '');
    this.model = String(model ?? '');
    this.apiKey = String(apiKey ?? '');
    this.token = String(token ?? '');
  }

  get usable() {
    return this.custom
      ? this.baseUrl.trim().length > 0 &&
          this.model.trim().length > 0 &&
          this.apiKey.trim().length > 0
      : this.token.trim().length > 0;
  }

  get label() {
    if (!this.custom) return this.token.trim().length === 0 ? '未配置' : '内置服务';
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

  async grade({ config, items, fetchImpl = globalThis.fetch }) {
    if (!config.usable) {
      throw new AiGradingError('还没配置批改服务：填入接口和 API Key，或输入邀请码');
    }
    const wrong = new Map();
    for (let start = 0; start < items.length; start += this.batchSize) {
      const batch = items.slice(start, start + this.batchSize);
      const result = config.custom
        ? await this._postCustom(config, batch, fetchImpl)
        : await this._postBuiltin(config.token, batch, fetchImpl);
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

  async _postBuiltin(token, batch, fetchImpl) {
    const payload = {
      token,
      questions: this.questionsPayload(batch),
    };

    const response = await fetchWithTimeout(
      fetchImpl,
      this.endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body: JSON.stringify(payload),
      },
      60000,
      '批阅超时，请检查网络'
    );

    if (response.status === 401) {
      throw new AiGradingError('邀请码无效或已过期，请重新验证');
    }
    if (response.status !== 200) {
      throw new AiGradingError(`服务错误 ${response.status}`);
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

    const out = new Map();
    const list = Array.isArray(root.wrongQuestions) ? root.wrongQuestions : [];
    for (const item of list) {
      if (!item || item.id === undefined || item.id === null) continue;
      const id = Math.trunc(Number(item.id));
      if (!Number.isFinite(id)) continue;
      out.set(id, item.reason == null ? '' : String(item.reason));
    }
    return out;
  },

  async _postCustom(config, batch, fetchImpl) {
    const base = config.baseUrl.trim();
    const url = base.endsWith('/chat/completions')
      ? base
      : `${base.replace(/\/+$/, '')}/chat/completions`;

    const body = {
      model: config.model.trim(),
      temperature: 0,
      messages: [
        { role: 'system', content: aiGradingPrompt },
        {
          role: 'user',
          content: JSON.stringify({ questions: this.questionsPayload(batch) }),
        },
      ],
    };

    const response = await fetchWithTimeout(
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
      90000,
      '接口超时（90 秒），模型可能太慢，换个模型试试'
    );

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
    return parseModelContent(content, batch);
  },
};

async function fetchWithTimeout(fetchImpl, url, options, timeoutMs, timeoutMessage) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } catch (error) {
    if (error && error.name === 'AbortError') {
      throw new AiGradingError(timeoutMessage);
    }
    throw new AiGradingError(
      `请求失败：${error?.message ?? error}\n网页版受浏览器 CORS 限制，自建接口若不允许跨域，会连不上；可改用安卓版。`
    );
  } finally {
    clearTimeout(timer);
  }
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

export function parseModelContent(content, batch) {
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

  const validIds = new Set(batch.map((item) => item.question.srcId));
  const rawWrong = parsed.wrongQuestions;
  const out = new Map();
  let reported = 0;
  if (Array.isArray(rawWrong)) {
    for (const entry of rawWrong) {
      if (!entry || typeof entry !== 'object') continue;
      reported += 1;
      if (entry.id === undefined || entry.id === null) continue;
      const id = Math.trunc(Number(entry.id));
      if (!Number.isFinite(id) || !validIds.has(id)) continue;
      out.set(id, entry.reason == null ? '' : String(entry.reason));
    }
  }

  if (reported > 0 && out.size === 0) {
    throw new AiGradingError('模型返回的错题对不上题号，结果不可信，请重试');
  }
  return out;
}

function shortText(body) {
  return body.length <= 120 ? body : `${body.slice(0, 120)}…`;
}
