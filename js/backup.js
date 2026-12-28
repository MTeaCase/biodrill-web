import {
  ANDROID_KEY_SCHEME,
  shouldMapFromAndroid,
  toAndroidKey,
  toWebKey,
} from './android_key_map.js';
import { createDaily, createMistake, createProgress } from './models.js';

/**
 * 备份格式（沿用 0.6.0）：biodrill-backup v1。
 * 只备份学习数据：进度 / 错题 / 打卡 / 已完成课节 / 收藏 / 笔记 / 不确定标记，不含任何密钥或邀请码。
 * 导出统一使用 Android 1.1.2 键名体系；导入时自动识别 Android 1.1.2 与旧版 Web 备份并双向映射。
 */
export const BackupCodec = Object.freeze({
  format: 'biodrill-backup',
  version: 1,

  build(state) {
    const root = {
      format: this.format,
      version: this.version,
      keyScheme: ANDROID_KEY_SCHEME,
      exportedAt: Date.now(),
      progress: [],
      mistakes: [],
      daily: [],
      lessons: [],
      favorites: [],
      notes: {},
      uncertain: [],
    };

    for (const [key, value] of Object.entries(state.progress)) {
      const [seedId, srcId] = splitKey(toAndroidKey(key));
      root.progress.push({
        seedId,
        srcId,
        seen: value.seen,
        wrong: value.wrong,
        mastery: value.mastery,
        lastAt: value.lastAt,
        lastCorrect: value.lastCorrect,
      });
    }

    for (const [key, value] of Object.entries(state.mistakes)) {
      const [seedId, srcId] = splitKey(toAndroidKey(key));
      root.mistakes.push({
        seedId,
        srcId,
        wrong: value.wrong,
        streak: value.streak,
        lastAt: value.lastAt,
      });
    }

    for (const [date, value] of Object.entries(state.daily)) {
      root.daily.push({
        date,
        answered: value.answered,
        correct: value.correct,
      });
    }

    for (const [key, completedAt] of Object.entries(state.lessonsDone)) {
      const idx = key.indexOf('|');
      if (idx <= 0) continue;
      root.lessons.push({
        seedId: key.slice(0, idx),
        lesson: key.slice(idx + 1),
        completedAt,
      });
    }

    if (state.favorites instanceof Set) {
      root.favorites = [...new Set([...state.favorites].map(toAndroidKey).filter(Boolean))].sort();
    }

    if (typeof state.writeAnnotations === 'function') {
      state.writeAnnotations(root, toAndroidKey);
    }

    return JSON.stringify(root);
  },

  isValid(text) {
    try {
      const json = JSON.parse(text);
      return Boolean(
        json &&
          typeof json === 'object' &&
          json.format === this.format &&
          Number(json.version ?? 0) >= 1
      );
    } catch {
      return false;
    }
  },

  /**
   * 合并进当前数据（各项取较大值；笔记冲突保留本机；不确定与收藏取并集），返回合并条数。
   */
  restore(state, text) {
    const json = JSON.parse(text);
    const mapKey = shouldMapFromAndroid(json) ? toWebKey : (k) => String(k ?? '').trim();
    let merged = 0;

    if (Array.isArray(json.progress)) {
      for (const item of json.progress) {
        if (!item || typeof item !== 'object') continue;
        const seedId = String(item.seedId ?? '');
        const srcId = Number(item.srcId);
        if (!seedId || !Number.isFinite(srcId)) continue;
        const key = mapKey(makeKey(seedId, srcId));
        const incoming = createProgress(item);
        const current = state.progress[key];
        state.progress[key] = !current
          ? incoming
          : {
              seen: Math.max(current.seen, incoming.seen),
              wrong: Math.max(current.wrong, incoming.wrong),
              mastery: Math.max(current.mastery, incoming.mastery),
              lastAt: Math.max(current.lastAt, incoming.lastAt),
              lastCorrect:
                incoming.lastAt > current.lastAt ? incoming.lastCorrect : current.lastCorrect,
            };
        merged += 1;
      }
    }

    if (Array.isArray(json.mistakes)) {
      for (const item of json.mistakes) {
        if (!item || typeof item !== 'object') continue;
        const seedId = String(item.seedId ?? '');
        const srcId = Number(item.srcId);
        if (!seedId || !Number.isFinite(srcId)) continue;
        const key = mapKey(makeKey(seedId, srcId));
        const incoming = createMistake(item);
        if (incoming.wrong <= 0 || incoming.streak >= 2) continue;
        const current = state.mistakes[key];
        if (!current) {
          const prog = state.progress[key];
          // 已在更高版本进度里答对掌握并移出错题本的题，不被旧备份重新拉回错题本
          if (prog && prog.mastery >= 2 && prog.lastCorrect && prog.lastAt >= incoming.lastAt) {
            continue;
          }
          state.mistakes[key] = incoming;
        } else {
          const streak =
            incoming.lastAt > current.lastAt
              ? incoming.streak
              : incoming.lastAt < current.lastAt
                ? current.streak
                : Math.min(current.streak, incoming.streak);
          if (streak >= 2) {
            delete state.mistakes[key];
          } else {
            state.mistakes[key] = {
              wrong: Math.max(current.wrong, incoming.wrong),
              streak,
              lastAt: Math.max(current.lastAt, incoming.lastAt),
            };
          }
        }
        merged += 1;
      }
    }

    if (Array.isArray(json.daily)) {
      for (const item of json.daily) {
        if (!item || typeof item !== 'object') continue;
        const date = String(item.date ?? '');
        if (!date) continue;
        const incoming = createDaily(item);
        const current = state.daily[date];
        state.daily[date] = !current
          ? incoming
          : {
              answered: Math.max(current.answered, incoming.answered),
              correct: Math.max(current.correct, incoming.correct),
            };
        merged += 1;
      }
    }

    if (Array.isArray(json.lessons)) {
      for (const item of json.lessons) {
        if (!item || typeof item !== 'object') continue;
        const seedId = String(item.seedId ?? '');
        const lesson = String(item.lesson ?? '');
        const completedAt = Math.trunc(Number(item.completedAt ?? 0));
        if (!seedId || !lesson) continue;
        const key = `${seedId}|${lesson}`;
        const current = state.lessonsDone[key] ?? 0;
        state.lessonsDone[key] = Math.max(current, completedAt);
        merged += 1;
      }
    }

    if (Array.isArray(json.favorites)) {
      if (!(state.favorites instanceof Set)) {
        state.favorites = new Set();
      }
      for (const rawKey of json.favorites) {
        const key = mapKey(rawKey);
        if (!key) continue;
        state.favorites.add(key);
        merged += 1;
      }
    }

    if (typeof state.mergeAnnotations === 'function') {
      merged += state.mergeAnnotations(json, mapKey);
    }

    state.saveNow();
    return merged;
  },
});

function splitKey(key) {
  const index = key.indexOf(':');
  if (index <= 0) return [key, 0];
  const src = Number.parseInt(key.slice(index + 1), 10);
  return [key.slice(0, index), Number.isFinite(src) ? src : 0];
}

function makeKey(seedId, srcId) {
  const seed = String(seedId ?? '');
  const src = Math.trunc(Number(srcId ?? 0));
  return `${seed}:${src}`;
}
