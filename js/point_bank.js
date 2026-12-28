import { Question } from './models.js';

const textEncoder = new TextEncoder();

/**
 * FNV-1a 32 位取正（UTF-8 字节，0 -> 1）：与原生 PointBank.kt / BlankImport.stableId 同一算法。
 */
export function fnv1aPositive(input) {
  let hash = 0x811c9dc5;
  const bytes = textEncoder.encode(String(input ?? ''));
  for (let i = 0; i < bytes.length; i++) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  const positive = hash & 0x7fffffff;
  return positive === 0 ? 1 : positive;
}

export const PointStatusFilter = Object.freeze({
  ALL: 'all',
  FRESH: 'fresh',
  PRACTICING: 'practicing',
  MASTERED: 'mastered',
  REVIEW: 'review',

  entries: ['all', 'fresh', 'practicing', 'mastered', 'review'],

  label(key) {
    switch (key) {
      case 'fresh':
        return '未看';
      case 'practicing':
        return '看一次';
      case 'mastered':
        return '已掌握';
      case 'review':
        return '待复习';
      default:
        return '全部';
    }
  },

  fromRouteKey(raw) {
    const k = String(raw ?? '').toLowerCase();
    return this.entries.includes(k) ? k : this.ALL;
  },
});

export class KnowledgePoint {
  constructor({ unit = '', section = '', text = '', key = '' }) {
    this.unit = unit;
    this.section = section;
    this.text = text;
    this.key = key || `${unit}|${section}|${text}`;
    this._question = null;
  }

  get sectionKey() {
    return `${this.unit}\u0000${this.section}`;
  }

  /** 转为判断题模型，共用 kp-book seed 与 FNV-1a hash，天然与原生 1.0.10 进度/收藏互通。 */
  toQuestion() {
    if (!this._question) {
      this._question = new Question({
        seedId: 'kp-book',
        srcId: fnv1aPositive(this.key),
        unit: this.unit,
        lesson: this.section,
        stem: this.text,
        answer: true,
        mode: 'judge',
      });
    }
    return this._question;
  }
}

export class PointBank {
  constructor({ seedId, name = '', unitCount = 0, points = [] }) {
    this.seedId = seedId;
    this.name = name || seedId;
    this.unitCount = unitCount;
    this.points = points;
  }

  get total() {
    return this.points.length;
  }

  get sectionCount() {
    return new Set(this.points.map((p) => p.section)).size;
  }

  units() {
    const out = [];
    const seen = new Set();
    for (const p of this.points) {
      if (!seen.has(p.unit)) {
        seen.add(p.unit);
        out.push(p.unit);
      }
    }
    return out;
  }

  /** 章 -> 课节列表（保持首次出现顺序）。 */
  sectionsByUnit() {
    const map = new Map();
    for (const p of this.points) {
      if (!map.has(p.unit)) map.set(p.unit, []);
      const list = map.get(p.unit);
      if (!list.includes(p.section)) list.push(p.section);
    }
    return map;
  }
}

export function parsePointBank(text, seedId) {
  const root = typeof text === 'string' ? JSON.parse(text) : text;
  const points = [];
  const seen = new Set();
  let unitCount = 0;
  const units = Array.isArray(root?.units) ? root.units : [];

  for (const unit of units) {
    if (!unit || typeof unit !== 'object') continue;
    const unitName = String(unit.unit ?? '');
    if (unitName.length > 0) unitCount += 1;
    const sections = Array.isArray(unit.sections) ? unit.sections : [];
    for (const section of sections) {
      if (!section || typeof section !== 'object') continue;
      const sectionName = String(section.section ?? '');
      const list = Array.isArray(section.points) ? section.points : [];
      for (const rawText of list) {
        const t = String(rawText ?? '').trim();
        if (!t) continue;
        const key = `${unitName}|${sectionName}|${t}`;
        if (seen.has(key)) continue;
        seen.add(key);
        points.push(new KnowledgePoint({ unit: unitName, section: sectionName, text: t, key }));
      }
    }
  }

  return new PointBank({
    seedId,
    name: String(root?.textbook ?? seedId),
    unitCount,
    points,
  });
}

/**
 * 快过队列：记住的卡向前推进；忘了的卡追加到队尾再过一遍。
 * 游标语义与原生 PointQueue.kt 完全一致，支持「撤销上一张」。
 */
export class PointQueue {
  constructor(points = []) {
    this._items = [...points];
    this._cursor = 0;
    this._planned = points.length;
  }

  current() {
    return this._cursor >= 0 && this._cursor < this._items.length
      ? this._items[this._cursor]
      : null;
  }

  advance() {
    this._cursor += 1;
  }

  requeue(point) {
    this._items.push(point);
  }

  undo(point, remembered) {
    if (this._cursor <= 0) return;
    if (!remembered && this._items.length > 0) {
      const last = this._items[this._items.length - 1];
      if (last && point && last.key === point.key) {
        this._items.pop();
      }
    }
    this._cursor -= 1;
  }

  reset(points = []) {
    this._items = [...points];
    this._cursor = 0;
    this._planned = points.length;
  }

  isFinished() {
    return this._cursor >= this._items.length;
  }

  done() {
    return this._cursor;
  }

  planned() {
    return this._planned;
  }

  remaining() {
    return Math.max(0, this._items.length - this._cursor);
  }

  size() {
    return this._items.length;
  }

  items() {
    return [...this._items];
  }

  restore(points = [], cursor = 0, planned = points.length) {
    this._items = [...points];
    this._cursor = Math.max(0, Math.min(this._items.length, Math.trunc(cursor) || 0));
    this._planned = Math.max(0, Math.trunc(planned) || this._items.length);
  }
}

export function searchQuestions(books, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  for (const book of books) {
    for (const question of book.questions) {
      if (
        question.stem.toLowerCase().includes(q) ||
        question.displayStem.toLowerCase().includes(q) ||
        question.analysis.toLowerCase().includes(q) ||
        question.unit.toLowerCase().includes(q) ||
        question.lesson.toLowerCase().includes(q) ||
        question.blanks.some((b) => String(b).toLowerCase().includes(q))
      ) {
        hits.push({ book, question });
      }
    }
  }
  return hits;
}

export function searchPoints(pointBooks, query) {
  const q = String(query ?? '').trim().toLowerCase();
  if (!q) return [];
  const hits = [];
  for (const book of pointBooks) {
    for (const point of book.points) {
      if (
        point.text.toLowerCase().includes(q) ||
        point.unit.toLowerCase().includes(q) ||
        point.section.toLowerCase().includes(q)
      ) {
        hits.push({ book, point });
      }
    }
  }
  return hits;
}
