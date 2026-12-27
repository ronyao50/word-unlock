/**
 * 本地持久化：expo-sqlite（同步 API）
 * - progress 表：每词一行 学习进度/复习阶段/下次复习时间/收藏/不认识标记
 * - kv 表：设置项等小键值
 * 选择 SQLite 而非 AsyncStorage 的原因：
 *   1) 需要按 dueAt/stage 做条件查询与统计，SQL 更直接；
 *   2) 单机离线、数据量(最多几百词)小，但写入需原子可靠（SQLite 事务/单语句）；
 *   3) 避免引入额外依赖，expo-sqlite 与 SDK 版本同步维护。
 * 容错：数据库打开/读写异常时自动退回内存 Map，保证 App 仍可使用（本次会话内有效）。
 */
import * as SQLite from 'expo-sqlite';
import { WORDS } from '../data/words';
import { translateText } from '../i18n';
import {
  BUILTIN_LIB_ID,
  type AppSettings,
  type CustomLibrary,
  type Progress,
  type ScopeMode,
  type Stats,
  type ThemeId,
  type Word,
  type WordMode,
  type WordPick,
} from '../types';
import { applyKnown, applyUnknown, initialProgress, isDue } from './scheduler';
import { normalizeHex } from '../theme';

export const DEFAULT_SETTINGS: AppSettings = {
  themeId: 'sky',
  customPrimary: '#3B82F6',
  customAccent: '#E0F2FE',
  customDark: false,
  unlockEnabled: true,
  screenOnEnabled: false,
  notifyActions: true,
  language: 'zh',
  disclaimerAccepted: false,
  wordMode: 'due',
  scopeMode: 'all',
  scopeLibIds: [],
  scopeWordIdxs: [],
  fullscreen: false,
  speechEnabled: true,
  autoSpeak: true,
  accent: 'gb',
  speechRate: 1.0,
};

interface ProgressRow {
  idx: number;
  stage: number;
  dueAt: number | null;
  seen: number;
  lapses: number;
  favorite: number;
  struggling: number;
  knownCount: number;
  unknownCount: number;
  lastReviewedAt: number | null;
}

let db: SQLite.SQLiteDatabase | null = null;
let dbFailed = false;
const memProgress = new Map<number, Progress>();
const memKv = new Map<string, string>();

function openDb(): SQLite.SQLiteDatabase | null {
  if (db) return db;
  if (dbFailed) return null;
  try {
    db = SQLite.openDatabaseSync('word-unlock.db');
    db.execSync(
      `PRAGMA journal_mode = WAL;
       CREATE TABLE IF NOT EXISTS progress (
         idx INTEGER PRIMARY KEY NOT NULL,
         stage INTEGER NOT NULL DEFAULT 0,
         dueAt INTEGER,
         seen INTEGER NOT NULL DEFAULT 0,
         lapses INTEGER NOT NULL DEFAULT 0,
         favorite INTEGER NOT NULL DEFAULT 0,
         struggling INTEGER NOT NULL DEFAULT 0,
         knownCount INTEGER NOT NULL DEFAULT 0,
         unknownCount INTEGER NOT NULL DEFAULT 0,
         lastReviewedAt INTEGER,
         updatedAt INTEGER NOT NULL DEFAULT 0
       );
       CREATE TABLE IF NOT EXISTS kv (
         key TEXT PRIMARY KEY NOT NULL,
         value TEXT NOT NULL
       );
       CREATE TABLE IF NOT EXISTS custom_libraries (
         id TEXT PRIMARY KEY NOT NULL,
         name TEXT NOT NULL,
         createdAt INTEGER NOT NULL
       );
       CREATE TABLE IF NOT EXISTS custom_words (
         id INTEGER PRIMARY KEY AUTOINCREMENT,
         libId TEXT NOT NULL,
         word TEXT NOT NULL,
         meaning TEXT NOT NULL,
         createdAt INTEGER NOT NULL
       );`
    );
    return db;
  } catch (e) {
    console.warn('[storage] 打开数据库失败，退回内存存储', e);
    dbFailed = true;
    db = null;
    return null;
  }
}

export function initStorage(): void {
  openDb();
}

function rowToProgress(r: ProgressRow): Progress {
  return {
    idx: r.idx,
    stage: r.stage,
    dueAt: r.dueAt,
    seen: !!r.seen,
    lapses: r.lapses,
    favorite: !!r.favorite,
    struggling: !!r.struggling,
    knownCount: r.knownCount,
    unknownCount: r.unknownCount,
    lastReviewedAt: r.lastReviewedAt,
  };
}

function progressToRow(p: Progress): (number | null)[] {
  return [
    p.idx,
    p.stage,
    p.dueAt,
    p.seen ? 1 : 0,
    p.lapses,
    p.favorite ? 1 : 0,
    p.struggling ? 1 : 0,
    p.knownCount,
    p.unknownCount,
    p.lastReviewedAt,
    Date.now(),
  ];
}

export function getProgress(idx: number): Progress | null {
  const conn = openDb();
  if (!conn) return memProgress.get(idx) ?? null;
  try {
    const row = conn.getFirstSync<ProgressRow>('SELECT * FROM progress WHERE idx = ?', idx);
    return row ? rowToProgress(row) : memProgress.get(idx) ?? null;
  } catch (e) {
    console.warn('[storage] getProgress 失败', e);
    return memProgress.get(idx) ?? null;
  }
}

export function saveProgress(p: Progress): void {
  memProgress.set(p.idx, p);
  const conn = openDb();
  if (!conn) return;
  try {
    conn.runSync(
      `INSERT OR REPLACE INTO progress
       (idx, stage, dueAt, seen, lapses, favorite, struggling, knownCount, unknownCount, lastReviewedAt, updatedAt)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ...progressToRow(p)
    );
  } catch (e) {
    console.warn('[storage] saveProgress 失败', e);
  }
}

export function getAllProgressMap(): Map<number, Progress> {
  const conn = openDb();
  const map = new Map<number, Progress>(memProgress);
  if (!conn) return map;
  try {
    const rows = conn.getAllSync<ProgressRow>('SELECT * FROM progress');
    for (const r of rows) {
      const p = rowToProgress(r);
      map.set(p.idx, p);
      memProgress.set(p.idx, p);
    }
  } catch (e) {
    console.warn('[storage] getAllProgressMap 失败', e);
  }
  return map;
}

export function reviewKnown(idx: number, now: number = Date.now()): Progress {
  const cur = getProgress(idx) ?? initialProgress(idx);
  const next = applyKnown(cur, now);
  saveProgress(next);
  return next;
}

export function reviewUnknown(idx: number, now: number = Date.now()): Progress {
  const cur = getProgress(idx) ?? initialProgress(idx);
  const next = applyUnknown(cur, now);
  saveProgress(next);
  return next;
}

export function toggleFavorite(idx: number): Progress {
  const cur = getProgress(idx) ?? initialProgress(idx);
  const next: Progress = { ...cur, favorite: !cur.favorite };
  saveProgress(next);
  return next;
}

/** 从生词本移除：清除收藏与“不认识”标记，不影响既有复习进度 */
export function removeFromWordbook(idx: number): Progress {
  const cur = getProgress(idx) ?? initialProgress(idx);
  const next: Progress = { ...cur, favorite: false, struggling: false };
  saveProgress(next);
  return next;
}

export function getWordbook(kind: 'all' | 'favorite' | 'struggling'): Progress[] {
  const map = getAllProgressMap();
  const list: Progress[] = [];
  for (const w of getAllWords()) {
    const p = map.get(w.idx);
    if (!p) continue;
    if (kind === 'favorite' && !p.favorite) continue;
    if (kind === 'struggling' && !p.struggling) continue;
    if (kind === 'all' && !p.favorite && !p.struggling) continue;
    list.push(p);
  }
  list.sort((a, b) => (b.lastReviewedAt ?? 0) - (a.lastReviewedAt ?? 0));
  return list;
}

/**
 * 取词策略（由设置 wordMode 控制）：
 *   mode='due'（到期优先）：到期复习词 → 未学新词 → 随机词
 *   mode='new'（没背的）：只取未学新词（优先避开当前词），全部背过后转随机抽查
 *   mode='random'（随机抽查）：抽查范围内全部词条纯随机抽（避开当前词）
 */
export function pickNextWord(now: number = Date.now(), excludeIdx?: number, mode: WordMode = 'due'): WordPick | null {
  const poolAll = getScopedWordPool();
  if (poolAll.length === 0) return null;
  const map = getAllProgressMap();

  const randomFrom = (pool: Word[]): WordPick => {
    const list = pool.length > 0 ? pool : poolAll;
    const chosen = list[Math.floor(Math.random() * list.length)];
    return {
      word: chosen,
      progress: map.get(chosen.idx) ?? initialProgress(chosen.idx),
      source: 'random',
    };
  };

  if (mode === 'random') {
    return randomFrom(poolAll.filter((w) => w.idx !== excludeIdx));
  }

  if (mode === 'new') {
    for (const w of poolAll) {
      const p = map.get(w.idx) ?? initialProgress(w.idx);
      if (!p.seen && w.idx !== excludeIdx) return { word: w, progress: p, source: 'new' };
    }
    for (const w of poolAll) {
      const p = map.get(w.idx) ?? initialProgress(w.idx);
      if (!p.seen) return { word: w, progress: p, source: 'new' };
    }
    return randomFrom(poolAll.filter((w) => w.idx !== excludeIdx));
  }

  // mode === 'due'
  let duePick: { word: Word; progress: Progress } | null = null;
  for (const w of poolAll) {
    const p = map.get(w.idx);
    if (!p || !isDue(p, now)) continue;
    if (!duePick || (p.dueAt ?? 0) < (duePick.progress.dueAt ?? 0)) duePick = { word: w, progress: p };
  }
  if (duePick) return { word: duePick.word, progress: duePick.progress, source: 'review' };

  for (const w of poolAll) {
    const p = map.get(w.idx) ?? initialProgress(w.idx);
    if (!p.seen && w.idx !== excludeIdx) return { word: w, progress: p, source: 'new' };
  }

  return randomFrom(poolAll.filter((w) => w.idx !== excludeIdx));
}

export function getStats(now: number = Date.now()): Stats {
  const map = getAllProgressMap();
  const pool = getScopedWordPool();
  let newCount = 0;
  let dueCount = 0;
  let learnedCount = 0;
  let favoriteCount = 0;
  let strugglingCount = 0;
  for (const w of pool) {
    const p = map.get(w.idx);
    if (!p || !p.seen) {
      newCount += 1;
      continue;
    }
    learnedCount += 1;
    if (isDue(p, now)) dueCount += 1;
    if (p.favorite) favoriteCount += 1;
    if (p.struggling) strugglingCount += 1;
  }
  return { total: pool.length, newCount, dueCount, learnedCount, favoriteCount, strugglingCount };
}

function sanitizeSettings(raw: Partial<AppSettings> | null | undefined): AppSettings {
  const s = { ...DEFAULT_SETTINGS, ...(raw ?? {}) };
  const rate = Number(s.speechRate);
  const themeId: ThemeId =
    s.themeId === 'lilac' || s.themeId === 'mecha' || s.themeId === 'custom' ? s.themeId : 'sky';
  return {
    themeId,
    customPrimary: normalizeHex(s.customPrimary) || DEFAULT_SETTINGS.customPrimary,
    customAccent: normalizeHex(s.customAccent) || DEFAULT_SETTINGS.customAccent,
    customDark: !!s.customDark,
    unlockEnabled: !!s.unlockEnabled,
    screenOnEnabled: !!s.screenOnEnabled,
    notifyActions: !!s.notifyActions,
    language: s.language === 'en' ? 'en' : 'zh',
    disclaimerAccepted: !!s.disclaimerAccepted,
    wordMode: s.wordMode === 'new' || s.wordMode === 'random' ? s.wordMode : 'due',
    scopeMode: s.scopeMode === 'libraries' || s.scopeMode === 'words' ? s.scopeMode : 'all',
    scopeLibIds: Array.isArray(s.scopeLibIds)
      ? s.scopeLibIds.filter((x): x is string => typeof x === 'string' && x !== BUILTIN_LIB_ID)
      : [],
    scopeWordIdxs: Array.isArray(s.scopeWordIdxs)
      ? Array.from(new Set(s.scopeWordIdxs.map(Number).filter((n) => Number.isInteger(n) && n > 0)))
      : [],
    fullscreen: !!s.fullscreen,
    speechEnabled: !!s.speechEnabled,
    autoSpeak: !!s.autoSpeak,
    accent: s.accent === 'us' ? 'us' : 'gb',
    speechRate: Number.isFinite(rate) ? Math.min(1.2, Math.max(0.6, rate)) : 1.0,
  };
}

export function getSettings(): AppSettings {
  const conn = openDb();
  let text: string | null | undefined = memKv.get('settings');
  if (conn) {
    try {
      const row = conn.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', 'settings');
      if (row) text = row.value;
    } catch (e) {
      console.warn('[storage] getSettings 失败', e);
    }
  }
  if (!text) return { ...DEFAULT_SETTINGS };
  try {
    return sanitizeSettings(JSON.parse(text) as Partial<AppSettings>);
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): AppSettings {
  const clean = sanitizeSettings(settings);
  const text = JSON.stringify(clean);
  memKv.set('settings', text);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', 'settings', text);
    } catch (e) {
      console.warn('[storage] saveSettings 失败', e);
    }
  }
  return clean;
}

/** 清空学习记录（进度/收藏/复习计划），保留设置 */
export function clearLearningRecords(): void {
  memProgress.clear();
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('DELETE FROM progress');
    } catch (e) {
      console.warn('[storage] clearLearningRecords 失败', e);
    }
  }
}

const PROCESSED_IDS_KEY = 'processed_action_ids';
const PROCESSED_IDS_MAX = 300;
let processedIdsCache: string[] | null = null;

function loadProcessedIds(): string[] {
  if (processedIdsCache) return processedIdsCache;
  let text: string | undefined = memKv.get(PROCESSED_IDS_KEY);
  const conn = openDb();
  if (conn) {
    try {
      const row = conn.getFirstSync<{ value: string }>('SELECT value FROM kv WHERE key = ?', PROCESSED_IDS_KEY);
      if (row) text = row.value;
    } catch {
      // ignore
    }
  }
  let list: string[] = [];
  if (text) {
    try {
      const parsed = JSON.parse(text);
      if (Array.isArray(parsed)) list = parsed.filter((x) => typeof x === 'string');
    } catch {
      // ignore
    }
  }
  processedIdsCache = list;
  return list;
}

function saveProcessedIds(ids: string[]): void {
  processedIdsCache = ids;
  const text = JSON.stringify(ids);
  memKv.set(PROCESSED_IDS_KEY, text);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('INSERT OR REPLACE INTO kv (key, value) VALUES (?, ?)', PROCESSED_IDS_KEY, text);
    } catch {
      // ignore
    }
  }
}

/**
 * 应用原生通知按钮排队的动作（统一走 expo-sqlite，和 App 内按钮同一套调度规则）。
 * 按动作 id 去重，返回本次实际生效条数。
 */
export function applyPendingReviewActions(lines: string[]): number {
  if (!lines || lines.length === 0) return 0;
  const ids = loadProcessedIds();
  const idSet = new Set(ids);
  let applied = 0;

  for (const line of lines) {
    try {
      const o = JSON.parse(line) as { id?: string; kind?: string; idx?: number };
      const id = typeof o.id === 'string' && o.id ? o.id : `${Date.now()}_${Math.random()}`;
      if (idSet.has(id)) continue;
      const idx = Number(o.idx);
      if (!Number.isFinite(idx) || idx <= 0) continue;
      const now = Date.now();
      if (o.kind === 'known') {
        reviewKnown(idx, now);
      } else if (o.kind === 'unknown') {
        reviewUnknown(idx, now);
      } else if (o.kind === 'favorite') {
        const cur = getProgress(idx) ?? initialProgress(idx);
        if (!cur.favorite) saveProgress({ ...cur, favorite: true, lastReviewedAt: now });
      } else {
        continue;
      }
      idSet.add(id);
      ids.push(id);
      applied++;
    } catch {
      // 跳过坏行
    }
  }

  if (applied > 0) {
    saveProcessedIds(ids.slice(-PROCESSED_IDS_MAX));
  }
  return applied;
}

// ==================== 自定义词库与抽查范围 ====================

/** 自定义单词 idx 起点：避开内置 1~525（且为正数，原生通知按钮校验 idx >= 0） */
export const CUSTOM_IDX_BASE = 100000;

interface CustomWordRow {
  id: number;
  libId: string;
  word: string;
  meaning: string;
  createdAt: number;
}

let customLibsCache: CustomLibrary[] | null = null;
let customRowsCache: CustomWordRow[] | null = null;
let customWordsCache: Word[] | null = null;
const memCustomLibs = new Map<string, CustomLibrary>();
const memCustomRows = new Map<number, CustomWordRow>();

function invalidateCustomCache(): void {
  customLibsCache = null;
  customRowsCache = null;
  customWordsCache = null;
}

function loadCustomLibs(): CustomLibrary[] {
  if (customLibsCache) return customLibsCache;
  const conn = openDb();
  let list: CustomLibrary[] | null = null;
  if (conn) {
    try {
      list = conn.getAllSync<CustomLibrary>('SELECT * FROM custom_libraries ORDER BY createdAt ASC');
    } catch (e) {
      console.warn('[storage] 读取自定义词库失败', e);
    }
  }
  if (list) {
    memCustomLibs.clear();
    for (const l of list) memCustomLibs.set(l.id, l);
  } else {
    list = Array.from(memCustomLibs.values());
  }
  list.sort((a, b) => a.createdAt - b.createdAt);
  customLibsCache = list;
  return list;
}

function loadCustomRows(): CustomWordRow[] {
  if (customRowsCache) return customRowsCache;
  const conn = openDb();
  let list: CustomWordRow[] | null = null;
  if (conn) {
    try {
      list = conn.getAllSync<CustomWordRow>('SELECT * FROM custom_words ORDER BY id ASC');
    } catch (e) {
      console.warn('[storage] 读取自定义单词失败', e);
    }
  }
  if (list) {
    memCustomRows.clear();
    for (const r of list) memCustomRows.set(r.id, r);
  } else {
    list = Array.from(memCustomRows.values());
  }
  list.sort((a, b) => a.id - b.id);
  customRowsCache = list;
  return list;
}

export function getCustomLibraries(): CustomLibrary[] {
  return loadCustomLibs().map((l) => ({ ...l }));
}

export function getCustomWords(libId?: string): Word[] {
  if (!customWordsCache) {
    const libMap = new Map(loadCustomLibs().map((l) => [l.id, l.name]));
    customWordsCache = loadCustomRows().map((r) => ({
      idx: CUSTOM_IDX_BASE + r.id,
      libId: r.libId,
      unit: libMap.get(r.libId) || '自定义词库',
      section: '',
      word: r.word,
      clean: r.word,
      ipa: '',
      pos: '',
      meaning: r.meaning,
      ref: '',
      isStar: false,
    }));
  }
  const all = customWordsCache;
  return libId ? all.filter((w) => w.libId === libId) : all.slice();
}

export function getAllWords(): Word[] {
  return WORDS.concat(getCustomWords());
}

export function getAnyWord(idx: number): Word | undefined {
  const builtin = getWordByIdxBuiltin(idx);
  if (builtin) return builtin;
  return getCustomWords().find((w) => w.idx === idx);
}

function getWordByIdxBuiltin(idx: number): Word | undefined {
  return idx >= 1 && idx <= WORDS.length && WORDS[idx - 1]?.idx === idx
    ? WORDS[idx - 1]
    : WORDS.find((w) => w.idx === idx);
}

export function countLibWords(libId: string): number {
  if (libId === BUILTIN_LIB_ID) return WORDS.length;
  return loadCustomRows().filter((r) => r.libId === libId).length;
}

export function createCustomLibrary(rawName?: string): CustomLibrary {
  const existing = loadCustomLibs();
  let name = (rawName || '').trim().slice(0, 40);
  if (!name) {
    let n = existing.length + 1;
    while (existing.some((l) => l.name === `我的词库 ${n}`)) n += 1;
    name = `我的词库 ${n}`;
  }
  const lib: CustomLibrary = {
    id: `lib_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    name,
    createdAt: Date.now(),
  };
  memCustomLibs.set(lib.id, lib);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('INSERT OR REPLACE INTO custom_libraries (id, name, createdAt) VALUES (?, ?, ?)', lib.id, lib.name, lib.createdAt);
    } catch (e) {
      console.warn('[storage] 新建词库写库失败', e);
    }
  }
  invalidateCustomCache();
  return lib;
}

export function renameCustomLibrary(id: string, rawName: string): void {
  const name = rawName.trim().slice(0, 40);
  if (!name) return;
  const libs = loadCustomLibs();
  const target = libs.find((l) => l.id === id);
  if (target) memCustomLibs.set(id, { ...target, name });
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('UPDATE custom_libraries SET name = ? WHERE id = ?', name, id);
    } catch (e) {
      console.warn('[storage] 重命名词库失败', e);
    }
  }
  invalidateCustomCache();
}

function removeProgressForIdxs(idxs: number[]): void {
  if (idxs.length === 0) return;
  const conn = openDb();
  for (const idx of idxs) {
    memProgress.delete(idx);
    if (conn) {
      try {
        conn.runSync('DELETE FROM progress WHERE idx = ?', idx);
      } catch (e) {
        console.warn('[storage] 删除进度失败', e);
      }
    }
  }
}

export function deleteCustomLibrary(id: string): void {
  const rows = loadCustomRows().filter((r) => r.libId === id);
  removeProgressForIdxs(rows.map((r) => CUSTOM_IDX_BASE + r.id));
  memCustomLibs.delete(id);
  for (const r of rows) memCustomRows.delete(r.id);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('DELETE FROM custom_words WHERE libId = ?', id);
      conn.runSync('DELETE FROM custom_libraries WHERE id = ?', id);
    } catch (e) {
      console.warn('[storage] 删除自定义词库失败', e);
    }
  }
  // 同步清理抽查范围里引用到该库的设置
  const s = getSettings();
  if (s.scopeLibIds.includes(id)) {
    saveSettings({ ...s, scopeLibIds: s.scopeLibIds.filter((x) => x !== id) });
  }
  invalidateCustomCache();
}

function upsertRow(libId: string, rawWord: string, rawMeaning: string): 'added' | 'updated' | 'invalid' {
  const word = rawWord.trim().slice(0, 80);
  const meaning = rawMeaning.trim().slice(0, 500);
  if (!word || !meaning) return 'invalid';
  const rows = loadCustomRows();
  const found = rows.find((r) => r.libId === libId && r.word.toLowerCase() === word.toLowerCase());
  const now = Date.now();
  const conn = openDb();
  if (found) {
    const next: CustomWordRow = { ...found, word, meaning };
    memCustomRows.set(found.id, next);
    if (conn) {
      try {
        conn.runSync('UPDATE custom_words SET word = ?, meaning = ? WHERE id = ?', word, meaning, found.id);
      } catch (e) {
        console.warn('[storage] 更新自定义词失败', e);
      }
    }
    return 'updated';
  }
  const nextId = rows.reduce((m, r) => Math.max(m, r.id), 0) + 1;
  const rec: CustomWordRow = { id: nextId, libId, word, meaning, createdAt: now };
  memCustomRows.set(nextId, rec);
  if (conn) {
    try {
      conn.runSync('INSERT INTO custom_words (id, libId, word, meaning, createdAt) VALUES (?, ?, ?, ?, ?)', nextId, libId, word, meaning, now);
    } catch (e) {
      console.warn('[storage] 插入自定义词失败', e);
    }
  }
  return 'added';
}

export function addCustomWord(libId: string, word: string, meaning: string): { kind: 'added' | 'updated' | 'invalid'; message: string } {
  const lib = loadCustomLibs().find((l) => l.id === libId);
  if (!lib) return { kind: 'invalid', message: translateText('词库不存在，请先新建或选择一个自定义词库') };
  const kind = upsertRow(libId, word, meaning);
  invalidateCustomCache();
  if (kind === 'invalid') return { kind, message: translateText('单词和中文意思都不能为空') };
  return {
    kind,
    message:
      kind === 'updated'
        ? translateText('“{w}”已存在，已更新它的意思', { w: word.trim() })
        : translateText('已添加“{w}”到「{lib}」', { w: word.trim(), lib: lib.name }),
  };
}

export function updateCustomWordByIdx(idx: number, newWord: string, newMeaning: string): { ok: boolean; message: string } {
  const id = idx - CUSTOM_IDX_BASE;
  const row = loadCustomRows().find((r) => r.id === id);
  if (!row) return { ok: false, message: translateText('该单词不存在或已被删除') };
  const word = newWord.trim().slice(0, 80);
  const meaning = newMeaning.trim().slice(0, 500);
  if (!word || !meaning) return { ok: false, message: translateText('单词和中文意思都不能为空') };
  // 若改成同库内另一个已有单词，则合并到已有条目并删掉当前行
  const dup = loadCustomRows().find((r) => r.libId === row.libId && r.id !== id && r.word.toLowerCase() === word.toLowerCase());
  if (dup) {
    upsertRow(row.libId, word, meaning);
    deleteCustomWord(idx);
    return { ok: true, message: translateText('目标单词已存在，已合并意思并移除重复条目') };
  }
  const next = { ...row, word, meaning };
  memCustomRows.set(id, next);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('UPDATE custom_words SET word = ?, meaning = ? WHERE id = ?', word, meaning, id);
    } catch (e) {
      console.warn('[storage] 修改自定义词失败', e);
    }
  }
  invalidateCustomCache();
  return { ok: true, message: translateText('已保存修改') };
}

export function deleteCustomWord(idx: number): void {
  const id = idx - CUSTOM_IDX_BASE;
  if (id <= 0) return;
  memCustomRows.delete(id);
  removeProgressForIdxs([idx]);
  const conn = openDb();
  if (conn) {
    try {
      conn.runSync('DELETE FROM custom_words WHERE id = ?', id);
    } catch (e) {
      console.warn('[storage] 删除自定义单词失败', e);
    }
  }
  invalidateCustomCache();
}

export function importCustomWordsBatch(libId: string, items: { word: string; meaning: string }[]): { added: number; updated: number } {
  let added = 0;
  let updated = 0;
  for (const it of items) {
    const r = upsertRow(libId, it.word || '', it.meaning || '');
    if (r === 'added') added += 1;
    else if (r === 'updated') updated += 1;
  }
  invalidateCustomCache();
  return { added, updated };
}

// ---------- 导入文本/JSON 解析 ----------

function unquote(s: string): string {
  let t = s.trim();
  if (t.length >= 2 && ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'")))) {
    t = t.slice(1, -1).replace(/""/g, '"').trim();
  }
  return t;
}

function isHeaderRow(word: string, meaning: string): boolean {
  const w = word.toLowerCase();
  const m = meaning.toLowerCase();
  return (w === 'word' || w === '单词' || w === 'english' || w === '词汇') &&
    (m === 'meaning' || m === '释义' || m === '中文' || m === '意思' || m.startsWith('中文'));
}

export function parseWordLine(rawLine: string): { word: string; meaning: string } | null {
  let line = rawLine.replace(/\uFEFF/g, '').trim();
  if (!line || line.startsWith('#') || line.startsWith('//')) return null;
  // 去掉行首序号：1. / 1、 / 1)
  line = line.replace(/^\d{1,4}\s*[.)、:：]\s*(?=\S)/, '').trim();

  let word = '';
  let meaning = '';

  // 带引号的 CSV 整行优先（避免意思里英文逗号干扰）
  const csvQuoted = line.match(/^"((?:[^"]|"")*)"\s*[,，\t]\s*"?([\s\S]*?)"?$/);
  if (csvQuoted) {
    word = unquote(csvQuoted[1]);
    meaning = unquote(csvQuoted[2]);
  } else if (line.includes('\t')) {
    const parts = line.split('\t').map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      word = parts[0];
      // 兼容 单词\t音标\t意思 三列：把最后一段非音标或全段拼接
      meaning = parts.length === 2 ? parts[1] : parts.slice(1).filter((p) => !/^\/[^/]+\/$/.test(p)).join(' ');
      if (!meaning) meaning = parts[parts.length - 1];
    }
  } else if (line.includes('|')) {
    const i = line.indexOf('|');
    word = line.slice(0, i);
    meaning = line.slice(i + 1);
  } else {
    // 逗号分隔：取第一个逗号（英文,或中文，）
    const cm = line.match(/^([^,，]+)[,，]\s*([\s\S]+)$/);
    if (cm) {
      word = cm[1];
      meaning = cm[2];
    } else {
      // 空格分隔：优先切在“中文字符/词性缩写前的空格”，兼容 junk food 垃圾食品
      const sp = line.match(/^(.+?)\s+(?=[\u4e00-\u9fa5（【\[]|(?:n|v|vt|vi|adj|adv|prep|conj|pron|num|art|int|modal)\.)/i);
      if (sp) {
        word = sp[1];
        meaning = line.slice(sp[1].length).trim();
      } else {
        const ws = line.match(/^(\S+)\s+(\S[\s\S]*)$/);
        if (ws) {
          word = ws[1];
          meaning = ws[2];
        }
      }
    }
  }

  word = unquote(word);
  meaning = unquote(meaning);
  if (!word || !meaning) return null;
  if (word.length > 80 || meaning.length > 500) return null;
  if (!/[A-Za-z]/.test(word)) return null;
  if (isHeaderRow(word, meaning)) return null;
  return { word, meaning };
}

export function parseWordsFromText(raw: string): { items: { word: string; meaning: string }[]; skipped: number } {
  const text = (raw || '').replace(/\uFEFF/g, '').trim();
  const items: { word: string; meaning: string }[] = [];
  let skipped = 0;

  if (text.startsWith('[') || text.startsWith('{')) {
    try {
      const parsed = JSON.parse(text);
      let list: unknown[] | null = null;
      if (Array.isArray(parsed)) list = parsed;
      else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        if (Array.isArray(obj.words)) list = obj.words;
        else if (Array.isArray(obj.data)) list = obj.data;
        else {
          // 兼容 {"apple":"苹果"} 字典格式
          const entries = Object.entries(obj);
          if (entries.length > 0 && entries.every(([, v]) => typeof v === 'string')) {
            for (const [w, m] of entries) {
              const word = String(w).trim();
              const meaning = String(m).trim();
              if (word && meaning) items.push({ word, meaning });
            }
            return { items, skipped: 0 };
          }
        }
      }
      if (list) {
        for (const it of list) {
          if (typeof it === 'string') {
            const p = parseWordLine(it);
            if (p) items.push(p);
            else skipped += 1;
          } else if (it && typeof it === 'object') {
            const o = it as Record<string, unknown>;
            const word = String(o.word ?? o.clean ?? o.en ?? o.english ?? '').trim();
            const meaning = String(o.meaning ?? o.translation ?? o.cn ?? o.chinese ?? o['意思'] ?? o['释义'] ?? '').trim();
            if (word && meaning) items.push({ word: word.slice(0, 80), meaning: meaning.slice(0, 500) });
            else skipped += 1;
          } else {
            skipped += 1;
          }
        }
        return { items, skipped };
      }
    } catch {
      // JSON 解析失败则按普通文本逐行解析
    }
  }

  const lines = text.split(/\r?\n/);
  for (const l of lines) {
    if (!l.trim()) continue;
    const p = parseWordLine(l);
    if (p) items.push(p);
    else skipped += 1;
  }
  return { items, skipped };
}

// ---------- 抽查范围过滤 ----------

export function getScopedWordPool(settings?: AppSettings): Word[] {
  const s = settings ?? getSettings();
  const all = getAllWords();
  let pool: Word[] = all;
  if (s.scopeMode === 'libraries') {
    const ids = new Set(s.scopeLibIds);
    pool = all.filter((w) => !!w.libId && ids.has(w.libId));
  } else if (s.scopeMode === 'words') {
    const wanted = new Set(s.scopeWordIdxs);
    pool = all.filter((w) => wanted.has(w.idx));
  }
  // 兜底：所选范围为空（如词被删光/未勾选）时退回全部词库，保证卡片始终可用
  return pool.length > 0 ? pool : all;
}

export function describeScope(settings?: AppSettings): string {
  const s = settings ?? getSettings();
  if (s.scopeMode === 'all') return translateText('全部词库');
  if (s.scopeMode === 'libraries') {
    const names: string[] = [];
    const libs = s.scopeLibIds;
    for (const l of getCustomLibraries()) {
      if (libs.includes(l.id)) names.push(l.name);
    }
    if (names.length === 0) return translateText('未选词库（暂按全部）');
    if (names.length <= 2) return names.join(translateText('、'));
    return translateText('{a} 等 {n} 个词库', { a: names[0], n: names.length });
  }
  const wanted = new Set(s.scopeWordIdxs);
  const cnt = getAllWords().filter((w) => wanted.has(w.idx)).length;
  return cnt > 0 ? translateText('指定单词（已选 {n} 词）', { n: cnt }) : translateText('未选单词（暂按全部）');
}
