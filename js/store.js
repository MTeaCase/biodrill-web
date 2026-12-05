import { AiConfig } from './ai_grading.js';
import { BackupCodec } from './backup.js';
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
import { WebStorage } from './storage.js';

export const ASSET_BANKS = [
  'assets/banks/bank_book_sxb1.json',
  'assets/banks/bank_book_sxb2.json',
  'assets/banks/bank_topic_sxb1.json',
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
    this._blankData = new Map();

    this.progress = {};
    this.mistakes = {};
    this.daily = {};
    this.lessonsDone = {};

    this.theme = 'system';
    this.mode = 'judge';
    this.count = 10;
    this.inviteCode = '';
    this.unlocked = false;
    this.aiGrading = false;

    this.aiUseCustom = false;
    this.aiBaseUrl = '';
    this.aiModel = '';
    this.aiApiKey = '';

    this.autoBackup = true;
    this.backupIntervalHours = 6;
    this.backupKeep = 3;
    this.lastBackupAt = 0;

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
      return lb - la;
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
      return lb - la;
    });
    return list;
  }

  progressOf(question) {
    return this.progress[question.key] ?? createProgress();
  }

  mistakeOf(question) {
    return this.mistakes[question.key] ?? createMistake();
  }

  // ---------------------------------------------------------------- 偏好

  setTheme(value) {
    this.theme = value;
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

  backupNow() {
    const ok = this._storage.writeSnapshot(BackupCodec.build(this), this.backupKeep);
    if (ok) {
      this.lastBackupAt = Date.now();
      this._scheduleSave();
      this.notify();
    }
    return ok;
  }

  maybeAutoBackup() {
    if (!this.autoBackup) return false;
    const interval = this.backupIntervalHours * 3600 * 1000;
    if (Date.now() - this.lastBackupAt < interval) return false;
    return this.backupNow();
  }

  restoreBackup(text) {
    const merged = BackupCodec.restore(this, text);
    this.notify();
    return merged;
  }

  setAutoBackup(value) {
    this.autoBackup = Boolean(value);
    this._scheduleSave();
    this.notify();
  }

  setBackupPolicy(hours, keep) {
    this.backupIntervalHours = hours;
    this.backupKeep = keep;
    this._scheduleSave();
    this.notify();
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
          if (v && typeof v === 'object') this.mistakes[k] = createMistake(v);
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
      const prefs = json.prefs;
      if (prefs && typeof prefs === 'object') {
        if (typeof prefs.theme === 'string') this.theme = prefs.theme;
        if (typeof prefs.mode === 'string') this.mode = prefs.mode;
        if (typeof prefs.count === 'number') this.count = Math.trunc(prefs.count);
        if (typeof prefs.invite === 'string') this.inviteCode = prefs.invite;
        if (typeof prefs.unlocked === 'boolean') this.unlocked = prefs.unlocked;
        if (typeof prefs.ai === 'boolean') this.aiGrading = prefs.ai;
        if (typeof prefs.aiCustom === 'boolean') this.aiUseCustom = prefs.aiCustom;
        if (typeof prefs.aiBase === 'string') this.aiBaseUrl = prefs.aiBase;
        if (typeof prefs.aiModel === 'string') this.aiModel = prefs.aiModel;
        if (typeof prefs.aiKey === 'string') this.aiApiKey = prefs.aiKey;
        if (typeof prefs.autoBackup === 'boolean') this.autoBackup = prefs.autoBackup;
        if (typeof prefs.backupInterval === 'number') {
          this.backupIntervalHours = Math.trunc(prefs.backupInterval);
        }
        if (typeof prefs.backupKeep === 'number') {
          this.backupKeep = Math.trunc(prefs.backupKeep);
        }
        if (typeof prefs.lastBackupAt === 'number') {
          this.lastBackupAt = Math.trunc(prefs.lastBackupAt);
        }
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
    return {
      progress: this.progress,
      mistakes: this.mistakes,
      daily: this.daily,
      lessons: this.lessonsDone,
      prefs: {
        theme: this.theme,
        mode: this.mode,
        count: this.count,
        invite: this.inviteCode,
        unlocked: this.unlocked,
        ai: this.aiGrading,
        aiCustom: this.aiUseCustom,
        aiBase: this.aiBaseUrl,
        aiModel: this.aiModel,
        aiKey: this.aiApiKey,
        autoBackup: this.autoBackup,
        backupInterval: this.backupIntervalHours,
        backupKeep: this.backupKeep,
        lastBackupAt: this.lastBackupAt,
      },
    };
  }
}

export const appState = new AppState();
