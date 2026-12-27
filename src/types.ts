/** 全局类型定义 */

/** words.json 原始字段（来自爬取结果 八年级上册英语单词表.html） */
export interface RawWord {
  idx: number;
  unit: string;
  section: string;
  word: string;
  clean: string;
  ipa: string;
  pos: string;
  meaning: string;
  ref?: string | number;
  pdf_page?: number;
  book_page?: number;
  /** 兼容：如未来补充例句，以下字段任选其一即可显示例句区 */
  example?: string;
  examples?: string[];
  sentence?: string;
}

/** 运行时词条（已做字段归一化） */
export interface Word {
  idx: number;
  unit: string;
  section: string;
  /** 展示用单词（可能带 * 前缀） */
  word: string;
  /** 去掉 * 与首尾空格的单词，用于发音、匹配、搜索 */
  clean: string;
  ipa: string;
  pos: string;
  meaning: string;
  ref: string;
  pdfPage?: number;
  bookPage?: number;
  /** 是否小学阶段已学过的二级词（原文 * 前缀） */
  isStar: boolean;
  /** 归一化后的例句；无则为 undefined */
  example?: string;
  /** 所属自定义词库 id（内置词库为 undefined） */
  libId?: string;
}

export interface CustomLibrary {
  id: string;
  name: string;
  createdAt: number;
}

export type Accent = 'gb' | 'us';

/** 每个词的学习进度（持久化到 SQLite） */
export interface Progress {
  idx: number;
  /** 已完成的学习阶段：0 = 未掌握/新词；1..6 对应 1/2/4/7/15/30 天间隔 */
  stage: number;
  /** 下次复习时间戳(ms)；null = 尚未安排 */
  dueAt: number | null;
  /** 是否已经被学习过（认识或不认识都算） */
  seen: boolean;
  /** 累计遗忘次数（点了“不认识”） */
  lapses: number;
  favorite: boolean;
  /** 最近一次点“不认识”后置为 true，点“认识”后清除 */
  struggling: boolean;
  knownCount: number;
  unknownCount: number;
  lastReviewedAt: number | null;
}

export type WordMode = 'due' | 'new' | 'random';
export type Language = 'zh' | 'en';
export type ThemeId = 'sky' | 'lilac' | 'mecha' | 'custom';
export type ScopeMode = 'all' | 'libraries' | 'words';
export const BUILTIN_LIB_ID = 'builtin';

export interface AppSettings {
  /** 主题：sky=晴空雪雾(默认) / lilac=丁香晨雾 / mecha=机甲电光 / custom=自定义 */
  themeId: ThemeId;
  /** 自定义主题主色（#RRGGBB） */
  customPrimary: string;
  /** 自定义主题强调色（#RRGGBB） */
  customAccent: string;
  /** 自定义主题是否使用深色底 */
  customDark: boolean;
  /** 解锁后是否弹出提醒（原生层读取） */
  unlockEnabled: boolean;
  /** 亮屏瞬间是否弹出提醒（原生层动态监听 ACTION_SCREEN_ON，进程存活时生效） */
  screenOnEnabled: boolean;
  /** true = 全屏卡片(FullScreenIntent)，false = 高优先级通知 */
  fullscreen: boolean;
  /** 通知底部是否显示【记下了/生词本/收藏】交互按钮 */
  notifyActions: boolean;
  /** 界面语言：zh=中文（默认），en=English */
  language: Language;
  /** 是否已阅读并同意免责声明 */
  disclaimerAccepted: boolean;
  /** 报词方式：due=到期优先，new=没背的（未学新词），random=随机抽查 */
  wordMode: WordMode;
  /** 抽查范围：all=全部词库，libraries=指定词库（多选），words=指定某几个单词 */
  scopeMode: ScopeMode;
  /** scopeMode='libraries' 时选中的词库 id 列表（内置词库 id 为 'builtin'） */
  scopeLibIds: string[];
  /** scopeMode='words' 时选中的具体单词 idx 列表（可同时含内置词与自定义词） */
  scopeWordIdxs: number[];
  /** 发音功能总开关 */
  speechEnabled: boolean;
  /** 进入卡片时自动读一次 */
  autoSpeak: boolean;
  accent: Accent;
  /** 0.6 ~ 1.2 */
  speechRate: number;
}

export type SelectionSource = 'review' | 'new' | 'random' | 'empty';

export interface WordPick {
  word: Word;
  progress: Progress;
  source: SelectionSource;
}

export interface Stats {
  total: number;
  newCount: number;
  dueCount: number;
  learnedCount: number;
  favoriteCount: number;
  strugglingCount: number;
}

export interface NativeStatus {
  available: boolean;
  notificationsEnabled: boolean;
  ignoringBatteryOptimizations: boolean;
  fullScreenAllowed: boolean;
  lastTriggerAt?: number;
  lastResult?: string;
  lastTestAt?: number;
  lastTestResult?: string;
}

/** 写给原生层的通知快照（解锁时通知/全屏卡片显示用） */
export interface UnlockSnapshot {
  idx: number;
  word: string;
  ipa: string;
  meaning: string;
  dueCount: number;
  newCount: number;
}
