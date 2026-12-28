import { AiConfig } from './ai_grading.js';
import { BackupCodec } from './backup.js';
import { createCheckpoint } from './checkpoint.js';
import {
  BankBook,
  BlankImport,
  Mastery,
  createDaily,
  createMistake,
  createProgress,
  parseJudgeBank,
  todayKey,
} from './models.js';
import { PointStatusFilter, parsePointBank } from './point_bank.js';
import { WebStorage } from './storage.js';

export const ASSET_BANKS = [
  'assets/banks/bank_book_bx1.json',
  'assets/banks/bank_book_bx2.json',
  'assets/banks/bank_book_sxb1.json',
  'assets/banks/bank_book_sxb2.json',
  'assets/banks/bank_book_sxb3.json',
  'assets/banks/bank_topic_sxb1.json',
  'assets/banks/bank_topic_history.json',
];

export const BLANK_BANKS = [
  {
    seed: 'bx1-blank',
    name: '必修一',
    subtitle: '分子与细胞',
    asset: 'assets/banks/blank_bx1.json',
  },
  {
    seed: 'bx2-blank',
    name: '必修二',
    subtitle: '遗传与进化',
    asset: 'assets/banks/blank_bx2.json',
  },
  {
    seed: 'sxb1-book',
    name: '选择性必修一',
    subtitle: '稳态与调节',
    asset: 'assets/banks/blank_sxb1.json',
  },
  {
    seed: 'bx4-blank',
    name: '选择性必修二',
    subtitle: '生物与环境',
    asset: 'assets/banks/blank_bx4.json',
  },
  {
    seed: 'bx5-blank',
    name: '选择性必修三',
    subtitle: '生物技术与工程',
    asset: 'assets/banks/blank_bx5.json',
  },
];

export const POINT_BANKS = [
  { seed: 'kp-bx1', asset: 'assets/banks/kp_bx1.json' },
  { seed: 'kp-bx2', asset: 'assets/banks/kp_bx2.json' },
  { seed: 'kp-sxb1', asset: 'assets/banks/kp_sxb1.json' },
  { seed: 'kp-sxb2', asset: 'assets/banks/kp_sxb2.json' },
  { seed: 'kp-sxb3', asset: 'assets/banks/kp_sxb3.json' },
];

async function defaultLoadText(path) {
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`加载题库失败（HTTP ${res.status}）：${path}`);
  }
  return res.text();
}

export class AppState {
  static isBuiltinFree(nowMs = Date.now()) {
    return nowMs < new Date(2027, 0, 1).getTime();
  }

  constructor(storage = WebStorage, { now = () => Date.now() } = {}) {
    this._storage = storage;
    this._now = now;
    this.judgeBooks = [];
    this.blankBooks = [];
    this.pointBooks = [];
    this._blankData = new Map();

    this.progress = {};
    this.mistakes = {};
    this.daily = {};
    this.lessonsDone = {};
    this.favorites = new Set();
    this.notes = {};
    this.uncertain = new Set();
    this.practiceCheckpoint = null;

    this.theme = 'system';
    this.mode = 'judge';
    this.count = 10;
    this.pointSeed = '';
    this.soundEnabled = false;
    this.advanceMs = 0;
    this.inviteCode = '';
    this.unlocked = false;
    this.aiGrading = false;

    this.aiUseCustom = false;
    this.aiBaseUrl = '';
    this.aiModel = '';
    this.aiApiKey = '';

    this._ready = false;
    this._saveTimer = null;
    this._listeners = new Set();
  }

  subscribe(listener) {
    this._listeners.add(listener);
    return () => this._listeners.delete(listener);
  }

  notify() {
    for (const fn of this._listeners) {
      fn(this);
    }
  }

  get builtinFree() {
    return AppState.isBuiltinFree(this._now());
  }

  get aiReady() {
    return this.aiUseCustom
      ? this.aiBaseUrl.trim().length > 0 &&
          this.aiModel.trim().length > 0 &&
          this.aiApiKey.trim().length > 0
      : this.builtinFree || this.inviteCode.trim().length > 0;
  }

  get aiConfig() {
    return new AiConfig({
      custom: this.aiUseCustom,
      baseUrl: this.aiBaseUrl,
      model: this.aiModel,
      apiKey: this.aiApiKey,
      token: this.inviteCode,
      freeBuiltin: this.builtinFree,
    });
  }

  async init({ loadText = defaultLoadText } = {}) {
    if (this._ready) return;
    this._load();

    const judgeTexts = await Promise.all(ASSET_BANKS.map((path) => loadText(path)));
    for (const text of judgeTexts) {
      this.judgeBooks.push(parseJudgeBank(text));
    }

    const blankTexts = await Promise.all(BLANK_BANKS.map((def) => loadText(def.asset)));
    for (let i = 0; i < BLANK_BANKS.length; i++) {
      const def = BLANK_BANKS[i];
      const parsed = BlankImport.parse(blankTexts[i], { seedId: def.seed });
      if (parsed.questions.length === 0) continue;
      this._blankData.set(def.seed, parsed);
      this.blankBooks.push(
        new BankBook({
          seedId: def.seed,
          kind: 'book',
          name: def.name,
          subtitle: def.subtitle,
          questions: parsed.questions,
        })
      );
    }

    const pointTexts = await Promise.all(POINT_BANKS.map((def) => loadText(def.asset)));
    for (let i = 0; i < POINT_BANKS.length; i++) {
      this.pointBooks.push(parsePointBank(pointTexts[i], POINT_BANKS[i].seed));
    }

    this._pruneUncertain();
    this._ready = true;
    this.notify();
  }

  // ---------------------------------------------------------------- 题库

  lessonsOf(book) {
    return this._blankData.get(book.seedId)?.lessons ?? new Map();
  }

  booksOf(kind) {
    if (kind === 'blank') return this.blankBooks;
    return this.judgeBooks.filter((b) => b.kind === kind);
  }

  get allBooks() {
    return [...this.judgeBooks, ...this.blankBooks];
  }

  bookBySeed(seedId) {
    return this.allBooks.find((b) => b.seedId === seedId) ?? null;
  }

  pointBookBySeed(seedId) {
    return this.pointBooks.find((b) => b.seedId === seedId) ?? null;
  }

  questionByKey(key) {
    for (const book of this.allBooks) {
      const hit = book.questions.find((q) => q.key === key);
      if (hit) return hit;
    }
    return null;
  }

  _judgeKeySet() {
    const keys = new Set();
    for (const book of this.judgeBooks) {
      for (const q of book.questions) {
        if (!q.isBlank) keys.add(q.key);
      }
    }
    return keys;
  }

  _pruneUncertain() {
    if (this.judgeBooks.length === 0) return;
    const valid = this._judgeKeySet();
    for (const key of [...this.uncertain]) {
      if (!valid.has(key)) this.uncertain.delete(key);
    }
  }

  savePracticeCheckpoint(checkpoint, { immediate = true, notify = false } = {}) {
    const next = createCheckpoint({ ...checkpoint, updatedAt: Date.now() });
    if (!next) return;
    this.practiceCheckpoint = next;
    if (immediate) this.saveNow();
    else this._scheduleSave();
    if (notify) this.notify();
  }

  clearPracticeCheckpoint({ notify = true } = {}) {
    if (!this.practiceCheckpoint) return;
    this.practiceCheckpoint = null;
    this.saveNow();
    if (notify) this.notify();
  }

  // ---------------------------------------------------------------- 统计

  stats(book) {
    let seen = 0;
    let unmastered = 0;
    let practicing = 0;
    let mastered = 0;

    for (const question of book.questions) {
      const p = this.progress[question.key];
      if (!p || p.seen === 0) {
        unmastered += 1;
        continue;
      }
      seen += 1;
      switch (p.mastery) {
        case Mastery.unknown:
          unmastered += 1;
          break;
        case Mastery.practicing:
          practicing += 1;
          break;
        case Mastery.mastered:
          mastered += 1;
          break;
      }
    }

    const today = this.daily[todayKey()] ?? createDaily();
    let totalLessons = 0;
    let completedLessons = 0;
    if (book.questions.length > 0 && book.questions[0].isBlank) {
      const lessons = this.lessonsOf(book);
      totalLessons = lessons.size;
      for (const name of lessons.keys()) {
        if (Object.prototype.hasOwnProperty.call(this.lessonsDone, `${book.seedId}|${name}`)) {
          completedLessons += 1;
        }
      }
    }

    const total = book.questions.length;
    const fresh = Math.max(0, Math.min(total, total - seen));
    const percentSeen = total <= 0 ? 0 : Math.round((seen * 100) / total);

    return {
      total,
      seen,
      unmastered,
      practicing,
      mastered,
      todayAnswered: today.answered,
      todayCorrect: today.correct,
      completedLessons,
      totalLessons,
      fresh,
      percentSeen,
    };
  }

  // ---------------------------------------------------------------- 作答

  recordAnswer(question, correct) {
    const now = Date.now();
    const before = this.progress[question.key] ?? createProgress();
    const after = Mastery.next(before.mastery, correct);

    this.progress[question.key] = {
      seen: before.seen + 1,
      wrong: correct ? before.wrong : before.wrong + 1,
      mastery: after,
      lastAt: now,
      lastCorrect: correct,
    };

    const dateKey = todayKey();
    const today = this.daily[dateKey] ?? createDaily();
    this.daily[dateKey] = {
      answered: today.answered + 1,
      correct: today.correct + (correct ? 1 : 0),
    };

    const mistake = this.mistakes[question.key] ?? createMistake();
    if (correct) {
      const streak = mistake.streak + 1;
      if (streak >= 2) {
        delete this.mistakes[question.key];
      } else if (Object.prototype.hasOwnProperty.call(this.mistakes, question.key)) {
        this.mistakes[question.key] = {
          ...mistake,
          streak,
          lastAt: now,
        };
      }
    } else {
      this.mistakes[question.key] = {
        wrong: mistake.wrong + 1,
        streak: 0,
        lastAt: now,
      };
    }

    this._scheduleSave();
    this.notify();
    return after;
  }

  clearPracticeData() {
    this.progress = {};
    this.mistakes = {};
    this.daily = {};
    this.lessonsDone = {};
    this.favorites = new Set();
    this.notes = {};
    this.uncertain = new Set();
    this.practiceCheckpoint = null;
    this.saveNow();
    this.notify();
  }

  markLessonDone(seedId, lesson) {
    this.lessonsDone[`${seedId}|${lesson}`] = Date.now();
    this._scheduleSave();
    this.notify();
  }

  isLessonDone(seedId, lesson) {
    return Object.prototype.hasOwnProperty.call(this.lessonsDone, `${seedId}|${lesson}`);
  }

  // ---------------------------------------------------------------- 记录

  questionsWithProgress(book, { onlySeen = false } = {}) {
    const list = [];
    for (const question of book.questions) {
      const p = this.progress[question.key];
      if (onlySeen && (!p || p.seen === 0)) continue;
      list.push(question);
    }
    list.sort((a, b) => {
      const la = this.progress[a.key]?.lastAt ?? 0;
      const lb = this.progress[b.key]?.lastAt ?? 0;
      return lb - la || a.ord - b.ord;
    });
    return list;
  }

  mistakesOf(book) {
    const list = book.questions.filter((q) =>
      Object.prototype.hasOwnProperty.call(this.mistakes, q.key)
    );
    list.sort((a, b) => {
      const la = this.mistakes[a.key]?.lastAt ?? 0;
      const lb = this.mistakes[b.key]?.lastAt ?? 0;
      return lb - la || a.ord - b.ord;
    });
    return list;
  }

  progressOf(question) {
    return this.progress[question.key] ?? createProgress();
  }

  mistakeOf(question) {
    return this.mistakes[question.key] ?? createMistake();
  }

  // ---------------------------------------------------------------- 知识点快过

  recordPoint(point, remembered) {
    return this.recordAnswer(point.toQuestion(), remembered);
  }

  pointStats(book) {
    let seen = 0;
    let unmastered = 0;
    let practicing = 0;
    let mastered = 0;

    for (const point of book.points) {
      const p = this.progress[point.toQuestion().key];
      if (!p || p.seen === 0) {
        unmastered += 1;
        continue;
      }
      seen += 1;
      switch (p.mastery) {
        case Mastery.unknown:
          unmastered += 1;
          break;
        case Mastery.practicing:
          practicing += 1;
          break;
        case Mastery.mastered:
          mastered += 1;
          break;
      }
    }

    const total = book.points.length;
    const fresh = Math.max(0, Math.min(total, total - seen));
    const percentSeen = total <= 0 ? 0 : Math.round((seen * 100) / total);
    return { total, seen, unmastered, practicing, mastered, fresh, percentSeen };
  }

  pointStatusOf(point) {
    const key = point.toQuestion().key;
    const p = this.progress[key];
    const seen = p?.seen ?? 0;
    const mastery = p?.mastery ?? Mastery.unknown;
    if (seen === 0) return PointStatusFilter.FRESH;
    if (mastery === Mastery.mastered) return PointStatusFilter.MASTERED;
    if (Object.prototype.hasOwnProperty.call(this.mistakes, key) || mastery === Mastery.unknown) {
      return PointStatusFilter.REVIEW;
    }
    return PointStatusFilter.PRACTICING;
  }

  filterPoints(book, sections = new Set(), filter = PointStatusFilter.ALL) {
    const scoped =
      !sections || sections.size === 0
        ? book.points
        : book.points.filter((p) => sections.has(p.sectionKey));
    if (filter === PointStatusFilter.ALL) return scoped;
    return scoped.filter((p) => this.pointStatusOf(p) === filter);
  }

  pointStatusCounts(book, sections = new Set()) {
    const scoped =
      !sections || sections.size === 0
        ? book.points
        : book.points.filter((p) => sections.has(p.sectionKey));
    const counts = {
      [PointStatusFilter.ALL]: scoped.length,
      [PointStatusFilter.FRESH]: 0,
      [PointStatusFilter.PRACTICING]: 0,
      [PointStatusFilter.MASTERED]: 0,
      [PointStatusFilter.REVIEW]: 0,
    };
    for (const p of scoped) {
      const status = this.pointStatusOf(p);
      counts[status] = (counts[status] ?? 0) + 1;
    }
    return counts;
  }

  snapshotPoint(point) {
    const key = point.toQuestion().key;
    const day = todayKey();
    const prog = this.progress[key];
    const mistake = this.mistakes[key];
    const daily = this.daily[day];
    return {
      key,
      progress: prog ? { ...prog } : null,
      mistake: mistake ? { ...mistake } : null,
      dailyKey: day,
      daily: daily ? { ...daily } : null,
    };
  }

  restorePoint(snapshot) {
    if (!snapshot) return;
    if (snapshot.progress === null) {
      delete this.progress[snapshot.key];
    } else {
      this.progress[snapshot.key] = { ...snapshot.progress };
    }
    if (snapshot.mistake === null) {
      delete this.mistakes[snapshot.key];
    } else {
      this.mistakes[snapshot.key] = { ...snapshot.mistake };
    }
    if (snapshot.daily === null) {
      delete this.daily[snapshot.dailyKey];
    } else {
      this.daily[snapshot.dailyKey] = { ...snapshot.daily };
    }
    this._scheduleSave();
    this.notify();
  }

  // ---------------------------------------------------------------- 笔记 / 不确定标记 / 收藏

  noteOf(key) {
    if (!key || !Object.prototype.hasOwnProperty.call(this.notes, key)) return '';
    return this.notes[key] ?? '';
  }

  saveNote(key, text) {
    const cleanKey = String(key ?? '').trim();
    if (!cleanKey) return;
    const trimmed = String(text ?? '').trim();
    if (!trimmed) {
      delete this.notes[cleanKey];
    } else {
      this.notes[cleanKey] = trimmed;
    }
    this.saveNow();
    this.notify();
  }

  isUncertain(key) {
    return this.uncertain.has(key);
  }

  toggleUncertain(question) {
    if (!question || question.isBlank || question.mode !== 'judge') return false;
    const key = question.key;
    let active = false;
    if (this.uncertain.has(key)) {
      this.uncertain.delete(key);
      active = false;
    } else {
      this.uncertain.add(key);
      active = true;
    }
    this.saveNow();
    this.notify();
    return active;
  }

  writeAnnotations(target, mapKey = (k) => k) {
    const outNotes = {};
    for (const [key, value] of Object.entries(this.notes)) {
      if (typeof value !== 'string') continue;
      const trimmed = value.trim();
      const mapped = mapKey(key);
      if (mapped && trimmed) outNotes[mapped] = trimmed;
    }
    target.notes = outNotes;
    target.uncertain = [...new Set([...this.uncertain].map(mapKey).filter(Boolean))].sort();
  }

  mergeAnnotations(json, mapKey = (k) => String(k ?? '').trim()) {
    const prevCount = Object.keys(this.notes).length + this.uncertain.size;
    if (json?.notes && typeof json.notes === 'object' && !Array.isArray(json.notes)) {
      for (const [rawKey, rawVal] of Object.entries(json.notes)) {
        if (typeof rawVal !== 'string') continue;
        const key = mapKey(rawKey);
        const trimmed = rawVal.trim();
        if (!key || !trimmed) continue;
        if (!Object.prototype.hasOwnProperty.call(this.notes, key)) {
          this.notes[key] = trimmed;
        }
      }
    }
    if (Array.isArray(json?.uncertain)) {
      const validJudgeKeys = this.judgeBooks.length > 0 ? this._judgeKeySet() : null;
      for (const rawKey of json.uncertain) {
        if (typeof rawKey !== 'string') continue;
        const key = mapKey(rawKey);
        if (!key) continue;
        if (validJudgeKeys && !validJudgeKeys.has(key)) continue;
        this.uncertain.add(key);
      }
    }
    return Object.keys(this.notes).length + this.uncertain.size - prevCount;
  }

  setAdvanceMs(ms) {
    const allowed = [0, 500, 1000, 2000, 3000];
    const num = Math.trunc(Number(ms));
    const next = allowed.includes(num) ? num : 0;
    if (this.advanceMs === next) return;
    this.advanceMs = next;
    this.saveNow();
    this.notify();
  }

  isFavorite(key) {
    return this.favorites.has(key);
  }

  toggleFavorite(key) {
    if (!key) return false;
    if (this.favorites.has(key)) {
      this.favorites.delete(key);
      this._scheduleSave();
      this.notify();
      return false;
    }
    this.favorites.add(key);
    this._scheduleSave();
    this.notify();
    return true;
  }

  setFavorite(key, favorite) {
    if (!key) return;
    const had = this.favorites.has(key);
    const want = Boolean(favorite);
    if (had === want) return;
    if (want) this.favorites.add(key);
    else this.favorites.delete(key);
    this._scheduleSave();
    this.notify();
  }

  setPointSeed(seedId) {
    const next = String(seedId ?? '');
    if (this.pointSeed === next) return;
    this.pointSeed = next;
    this._scheduleSave();
    this.notify();
  }

  // ---------------------------------------------------------------- 偏好

  setTheme(value) {
    this.theme = value;
    this._scheduleSave();
    this.notify();
  }

  setSoundEnabled(value) {
    const next = Boolean(value);
    if (this.soundEnabled === next) return;
    this.soundEnabled = next;
    this._scheduleSave();
    this.notify();
  }

  setMode(value) {
    this.mode = value;
    this._scheduleSave();
    this.notify();
  }

  setCount(value) {
    const n = Math.trunc(Number(value));
    this.count = Math.max(1, Math.min(200, Number.isFinite(n) ? n : 10));
    this._scheduleSave();
    this.notify();
  }

  setInvite(code) {
    this.inviteCode = String(code ?? '').trim();
    this.unlocked = false;
    this.saveNow();
    this.notify();
  }

  setUnlocked(value) {
    this.unlocked = Boolean(value);
    this.saveNow();
    this.notify();
  }

  setAiGrading(value) {
    this.aiGrading = Boolean(value);
    this._scheduleSave();
    this.notify();
  }

  setAiUseCustom(value) {
    this.aiUseCustom = Boolean(value);
    this._scheduleSave();
    this.notify();
  }

  setAiCustomApi({ baseUrl, model, apiKey } = {}) {
    if (baseUrl !== undefined) this.aiBaseUrl = String(baseUrl).trim();
    if (model !== undefined) this.aiModel = String(model).trim();
    if (apiKey !== undefined) this.aiApiKey = String(apiKey).trim();
    this._scheduleSave();
    this.notify();
  }

  // ---------------------------------------------------------------- 备份

  backupJson() {
    return BackupCodec.build(this);
  }

  restoreBackup(text) {
    const merged = BackupCodec.restore(this, text);
    this.notify();
    return merged;
  }

  // ---------------------------------------------------------------- 持久化

  _load() {
    const raw = this._storage.read();
    if (!raw) return;
    try {
      const json = JSON.parse(raw);
      if (!json || typeof json !== 'object') return;

      if (json.progress && typeof json.progress === 'object') {
        for (const [k, v] of Object.entries(json.progress)) {
          if (v && typeof v === 'object') this.progress[k] = createProgress(v);
        }
      }
      if (json.mistakes && typeof json.mistakes === 'object') {
        for (const [k, v] of Object.entries(json.mistakes)) {
          if (!v || typeof v !== 'object') continue;
          const m = createMistake(v);
          if (m.wrong > 0 && m.streak < 2) {
            this.mistakes[k] = m;
          }
        }
      }
      if (json.daily && typeof json.daily === 'object') {
        for (const [k, v] of Object.entries(json.daily)) {
          if (v && typeof v === 'object') this.daily[k] = createDaily(v);
        }
      }
      if (json.lessons && typeof json.lessons === 'object') {
        for (const [k, v] of Object.entries(json.lessons)) {
          if (typeof v === 'number') this.lessonsDone[k] = Math.trunc(v);
        }
      }
      if (Array.isArray(json.favorites)) {
        for (const rawKey of json.favorites) {
          const k = String(rawKey ?? '').trim();
          if (k) this.favorites.add(k);
        }
      }
      if (json.notes && typeof json.notes === 'object' && !Array.isArray(json.notes)) {
        for (const [k, v] of Object.entries(json.notes)) {
          if (typeof v !== 'string') continue;
          const cleanKey = String(k ?? '').trim();
          const trimmed = v.trim();
          if (cleanKey && trimmed) this.notes[cleanKey] = trimmed;
        }
      }
      if (Array.isArray(json.uncertain)) {
        for (const rawKey of json.uncertain) {
          if (typeof rawKey !== 'string') continue;
          const k = rawKey.trim();
          if (k) this.uncertain.add(k);
        }
      }
      if (json.practiceCheckpoint && typeof json.practiceCheckpoint === 'object') {
        this.practiceCheckpoint = createCheckpoint(json.practiceCheckpoint);
      }
      const prefs = json.prefs;
      if (prefs && typeof prefs === 'object') {
        if (typeof prefs.theme === 'string') this.theme = prefs.theme;
        if (typeof prefs.mode === 'string') this.mode = prefs.mode;
        if (typeof prefs.count === 'number') this.count = Math.trunc(prefs.count);
        if (typeof prefs.pointSeed === 'string') this.pointSeed = prefs.pointSeed;
        if (typeof prefs.sound === 'boolean') this.soundEnabled = prefs.sound;
        if (typeof prefs.advanceMs === 'number') {
          const allowed = [0, 500, 1000, 2000, 3000];
          const val = Math.trunc(prefs.advanceMs);
          this.advanceMs = allowed.includes(val) ? val : 0;
        }
        if (typeof prefs.invite === 'string') this.inviteCode = prefs.invite;
        if (typeof prefs.unlocked === 'boolean') this.unlocked = prefs.unlocked;
        if (typeof prefs.ai === 'boolean') this.aiGrading = prefs.ai;
        if (typeof prefs.aiCustom === 'boolean') this.aiUseCustom = prefs.aiCustom;
        if (typeof prefs.aiBase === 'string') this.aiBaseUrl = prefs.aiBase;
        if (typeof prefs.aiModel === 'string') this.aiModel = prefs.aiModel;
        if (typeof prefs.aiKey === 'string') this.aiApiKey = prefs.aiKey;
      }
    } catch {
      // 状态损坏当新装
    }
  }

  _scheduleSave() {
    clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this.saveNow(), 250);
  }

  saveNow() {
    try {
      this._storage.write(JSON.stringify(this._payload()));
    } catch {
      // 落盘失败不影响练习
    }
  }

  _payload() {
    const out = {
      progress: this.progress,
      mistakes: this.mistakes,
      daily: this.daily,
      lessons: this.lessonsDone,
      favorites: [...this.favorites].sort(),
      prefs: {
        theme: this.theme,
        mode: this.mode,
        count: this.count,
        pointSeed: this.pointSeed,
        sound: this.soundEnabled,
        advanceMs: this.advanceMs,
        invite: this.inviteCode,
        unlocked: this.unlocked,
        ai: this.aiGrading,
        aiCustom: this.aiUseCustom,
        aiBase: this.aiBaseUrl,
        aiModel: this.aiModel,
        aiKey: this.aiApiKey,
      },
    };
    this.writeAnnotations(out);
    if (this.practiceCheckpoint) {
      out.practiceCheckpoint = this.practiceCheckpoint;
    }
    return out;
  }
}

export const appState = new AppState();
