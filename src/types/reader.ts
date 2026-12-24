// 墨韻直讀 — 核心型別定義

/** 單一章節資料結構 */
export interface Chapter {
  id: number;
  title: string;
  /** 章節在完整段落陣列中的起始索引 */
  startParagraphIndex: number;
  /** 章節結束段落索引（不含） */
  endParagraphIndex: number;
}

/** 書籤項目 */
export interface Bookmark {
  id: string;
  paragraphIndex: number;
  chapterTitle: string;
  excerpt: string;
  createdAt: number;
}

/** 書櫃中的書籍中繼資料（持久化至本機 JSON） */
export interface BookRecord {
  id: string;
  title: string;
  author?: string;
  filePath: string;
  format: 'txt' | 'md' | 'epub';
  encoding?: string;
  /** 閱讀進度（0 ~ 100） */
  progress: number;
  /** 上次閱讀的段落索引 */
  lastParagraphIndex: number;
  /** 上次捲動位置（垂直/橫向像素偏移比例 0 ~ 1） */
  scrollRatio: number;
  totalChars: number;
  addedAt: number;
  lastReadAt: number;
  bookmarks: Bookmark[];
  /** 自訂封面圖片（本機壓縮後的 DataURL，離線儲存） */
  coverImage?: string;
  /** 是否為內建示範書 */
  isSample?: boolean;
}

/** 載入到記憶體中的完整書籍內容 */
export interface LoadedBook {
  record: BookRecord;
  /** 原始段落陣列（未經簡繁轉換） */
  rawParagraphs: string[];
  /** 解析後的章節目錄 */
  chapters: Chapter[];
}

/** 護眼主題配色 */
export interface ReaderTheme {
  id: string;
  name: string;
  background: string;
  text: string;
  mutedText: string;
  accent: string;
  panelBg: string;
  borderColor: string;
  isDark: boolean;
  /** 進度膠囊背景色（仿截圖左上角） */
  badgeBg: string;
  badgeText: string;
}

/** 簡繁轉換模式 */
export type ConvertMode = 'original' | 's2tw' | 'tw2s';

/** 閱讀翻頁模式 */
export type ReadingMode = 'paginated' | 'scroll';

/** 文字排版方向（預設直式） */
export type WritingDirection = 'vertical' | 'horizontal';

/** 使用者排版與功能設定 */
export interface ReaderSettings {
  themeId: string;
  writingDirection: WritingDirection; // 直式（預設）或橫式
  textBrightness: number; // 文字亮度（0.3 ~ 1.0，預設 1.0）
  fontFamily: string;
  fontSize: number; // px，預設 24
  lineHeight: number; // 倍率，預設 2.1
  letterSpacing: number; // em，預設 0.12
  paddingY: number; // 上下留白 px，預設 48
  paddingX: number; // 左右留白 px，預設 56
  textIndent: number; // 首行縮排字數（0~2），預設 2
  tateChuYoko: boolean; // 兩位數數字縱中橫
  verticalPunctuation: boolean; // 直排標點最佳化
  readingMode: ReadingMode; // 分頁或橫向連續捲動
  convertMode: ConvertMode; // 原文 / 轉繁體(台灣) / 轉簡體
  showProgressBadge: boolean; // 左上角進度標籤
  ttsRate: number; // TTS 朗讀語速（0.5 ~ 2.0）
  ttsVoiceURI: string; // 選用的系統語音 URI
  bossKey: string; // 全域老闆鍵快捷鍵（例如 Alt+Q）
}

/** Electron Preload 暴露給前端的安全 API 介面 */
export interface ElectronAPI {
  windowMinimize: () => Promise<void>;
  windowMaximize: () => Promise<void>;
  windowClose: () => Promise<void>;
  windowToggleFullscreen: () => Promise<boolean>;
  windowHideToTray: () => Promise<void>;
  openFileDialog: () => Promise<{ filePath: string; canceled: boolean }>;
  readBookFile: (filePath: string) => Promise<{
    title: string;
    content: string;
    encoding: string;
    format: 'txt' | 'md' | 'epub';
    chapters?: { title: string; content: string }[];
  }>;
  loadAppData: () => Promise<{
    books: BookRecord[];
    settings: Partial<ReaderSettings>;
  }>;
  saveAppData: (data: {
    books: BookRecord[];
    settings: ReaderSettings;
  }) => Promise<boolean>;
  getSystemFonts: () => Promise<string[]>;
  setBossKey: (accelerator: string) => Promise<{ ok: boolean; error?: string }>;
  getSampleBookPath: () => Promise<string>;
  onBossKeyTriggered: (callback: () => void) => () => void;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
