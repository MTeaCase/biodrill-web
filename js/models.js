/**
 * 三档掌握度：未掌握 0 -> 练习中 1（第一次答对）-> 已掌握 2（第二次答对）；答错清零。
 */
export const Mastery = Object.freeze({
  unknown: 0,
  practicing: 1,
  mastered: 2,

  of(level) {
    if (level <= 0) return 0;
    if (level === 1) return 1;
    return 2;
  },

  next(before, correct) {
    if (!correct) return 0;
    return before === 0 ? 1 : 2;
  },

  label(level) {
    switch (level) {
      case 0:
        return '未掌握';
      case 1:
        return '练习中';
      default:
        return '已掌握';
    }
  },
});

const TEMPLATE_RE = /\{\{\d+\}\}/g;
const BLANK_RE = /_{2,}|＿{2,}/g;
const textEncoder = new TextEncoder();

export class Question {
  constructor({
    seedId,
    srcId,
    ord = 0,
    no = 0,
    unit = '',
    stem = '',
    answer = false,
    analysis = '',
    mode = 'judge',
    lesson = '',
    blanks = [],
  }) {
    this.seedId = seedId;
    this.srcId = srcId;
    this.ord = ord;
    this.no = no;
    this.unit = unit;
    this.stem = stem;
    this.answer = answer;
    this.analysis = analysis;
    this.mode = mode;
    this.lesson = lesson;
    this.blanks = blanks;
  }

  get isBlank() {
    return this.mode === 'blank';
  }

  /** 跨题库唯一键：题库种子 id + 题内 id。 */
  get key() {
    return `${this.seedId}:${this.srcId}`;
  }

  get displayStem() {
    return this.isBlank ? this.stem.replace(TEMPLATE_RE, '____') : this.stem;
  }

  /** 题干按占位符切成「文本 / 空」片段，供填空页渲染。 */
  get segments() {
    return this.stem.split(TEMPLATE_RE);
  }

  /** 用于章节/课节筛选的精确粒度键：有 lesson（节）优先按节，否则按 unit（章/专题单元）。 */
  get scopeKey() {
    return (this.lesson || this.unit).trim();
  }

  /** 展示用简短单元标签（列表行）。 */
  get shortUnit() {
    return this.lesson || this.unit;
  }

  /** 展示用完整位置标签（答题卡/详情卡）。 */
  get unitLabel() {
    return this.lesson && this.unit ? `${this.unit} · ${this.lesson}` : this.lesson || this.unit;
  }
}

export class BankBook {
  constructor({ seedId, kind = 'book', name = '未命名题库', subtitle = '', questions = [] }) {
    this.seedId = seedId;
    this.kind = kind;
    this.name = name;
    this.subtitle = subtitle;
    this.questions = questions;
  }

  get isBook() {
    return this.kind === 'book';
  }
}

/**
 * 解析判断题库 JSON。
 */
export function parseJudgeBank(text) {
  const root = typeof text === 'string' ? JSON.parse(text) : text;
  const book = root.book;
  const seedId = String(book.seedId);
  const list = Array.isArray(root.questions) ? root.questions : [];

  const questions = list.map(
    (q) =>
      new Question({
        seedId,
        srcId: Number(q.srcId),
        ord: Number(q.ord ?? 0),
        no: Number(q.no ?? 0),
        unit: String(q.unit ?? ''),
        stem: String(q.stem ?? ''),
        answer: Boolean(q.answer ?? false),
        analysis: String(q.analysis ?? ''),
        mode: String(q.mode ?? 'judge'),
        lesson: String(q.lesson ?? ''),
        blanks: [],
      })
  );

  return new BankBook({
    seedId,
    kind: String(book.kind ?? 'book'),
    name: String(book.name ?? '未命名题库'),
    subtitle: String(book.subtitle ?? ''),
    questions,
  });
}

/**
 * 填空题库解析器，支持三种格式（列表 / 扁平 / 嵌套）。
 * 规则与原 Flutter/Android 版完全一致。
 */
export class BlankImport {
  constructor({ questions, lessons }) {
    this.questions = questions;
    /** 课节名 -> 题数（保持出现顺序的 Map） */
    this.lessons = lessons;
  }

  static parse(text, { seedId }) {
    const decoded = typeof text === 'string' ? JSON.parse(text) : text;
    let chapters = [];
    if (Array.isArray(decoded)) {
      chapters = decoded;
    } else if (decoded && typeof decoded === 'object') {
      chapters = Array.isArray(decoded['章节']) ? decoded['章节'] : [];
    }

    const questions = [];
    const lessons = new Map();
    const used = new Set();
    let ord = 0;

    function addLesson(lessonName, items) {
      let count = 0;
      const list = Array.isArray(items) ? items : [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const stem = String(item['题干'] ?? '');
        if (stem.includes('图')) continue;

        const no = Number(item['题号'] ?? 0);
        const built = BlankImport._build(stem, String(item['答案'] ?? ''));
        if (!built) continue;

        let id = BlankImport.stableId(lessonName, no);
        while (used.has(id)) {
          id = id === 0x7fffffff ? 1 : id + 1;
        }
        used.add(id);

        ord += 1;
        count += 1;
        questions.push(
          new Question({
            seedId,
            srcId: id,
            ord,
            no,
            unit: lessonName,
            stem: built.stem,
            answer: false,
            analysis: built.analysis,
            mode: 'blank',
            lesson: lessonName,
            blanks: built.blanks,
          })
        );
      }
      if (count > 0) {
        lessons.set(lessonName, (lessons.get(lessonName) ?? 0) + count);
      }
    }

    for (const chapter of chapters) {
      if (!chapter || typeof chapter !== 'object') continue;
      const contents = chapter['课节内容'];
      if (Array.isArray(contents)) {
        for (const lesson of contents) {
          if (!lesson || typeof lesson !== 'object') continue;
          addLesson(String(lesson['课节'] ?? ''), lesson['题目']);
        }
        continue;
      }

      const classes = chapter['课节'];
      if (Array.isArray(classes)) {
        for (const lesson of classes) {
          if (!lesson || typeof lesson !== 'object') continue;
          addLesson(String(lesson['课节'] ?? ''), lesson['题目']);
        }
      } else if (typeof classes === 'string') {
        addLesson(classes, chapter['题目']);
      }
    }

    return new BlankImport({ questions, lessons });
  }

  static _build(stem, answer) {
    const matches = stem.match(BLANK_RE);
    const holes = matches ? matches.length : 0;
    const parts = answer
      .split(/[；;]/)
      .map((e) => e.trim())
      .filter((e) => e.length > 0);
    if (parts.length === 0) return null;

    if (holes === 0) {
      return {
        stem: `${stem.trimEnd()}　答：{{1}}`,
        blanks: [parts.join('；')],
        analysis: '',
      };
    }

    if (holes === 1) {
      let index = 0;
      const template = stem.replace(BLANK_RE, () => {
        index += 1;
        return `{{${index}}}`;
      });
      return {
        stem: template,
        blanks: [parts.join('；')],
        analysis: '',
      };
    }

    if (parts.length < holes) return null;

    const blanks = parts.slice(0, holes);
    const analysis = parts.length > holes ? parts.slice(holes).join('；') : '';
    let index = 0;
    const template = stem.replace(BLANK_RE, () => {
      index += 1;
      return `{{${index}}}`;
    });
    return { stem: template, blanks, analysis };
  }

  /**
   * FNV-1a 32 位，取正整数：同课节同题号永远得到同一个 id。
   * 使用 Math.imul 保证与 Dart 32-bit 整数乘法完全一致。
   */
  static stableId(lesson, no) {
    let hash = 0x811c9dc5;
    const bytes = textEncoder.encode(`${lesson}|${no}`);
    for (let i = 0; i < bytes.length; i++) {
      hash ^= bytes[i];
      hash = Math.imul(hash, 0x01000193) >>> 0;
    }
    const positive = hash & 0x7fffffff;
    return positive === 0 ? 1 : positive;
  }
}

export function createProgress(raw = {}) {
  return {
    seen: Math.trunc(Number(raw.seen ?? 0)),
    wrong: Math.trunc(Number(raw.wrong ?? 0)),
    mastery: Mastery.of(Math.trunc(Number(raw.mastery ?? 0))),
    lastAt: Math.trunc(Number(raw.lastAt ?? 0)),
    lastCorrect: Boolean(raw.lastCorrect ?? false),
  };
}

export function createMistake(raw = {}) {
  return {
    wrong: Math.trunc(Number(raw.wrong ?? 0)),
    streak: Math.trunc(Number(raw.streak ?? 0)),
    lastAt: Math.trunc(Number(raw.lastAt ?? 0)),
  };
}

export function createDaily(raw = {}) {
  return {
    answered: Math.trunc(Number(raw.answered ?? 0)),
    correct: Math.trunc(Number(raw.correct ?? 0)),
  };
}

export function todayKey(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
