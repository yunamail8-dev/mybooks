import { ReaderTheme, ReaderSettings } from '../types/reader';

// 內建 5 款精心調校的護眼紙質與深色主題
// 預設第一款「炭灰護眼」高度還原使用者手機截圖的溫潤質感
export const READER_THEMES: ReaderTheme[] = [
  {
    id: 'charcoal',
    name: '炭灰護眼',
    background: '#2C2C2C',
    text: '#DCDCDC',
    mutedText: '#9A9A9A',
    accent: '#D4A373',
    panelBg: 'rgba(30, 30, 30, 0.92)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
    isDark: true,
    badgeBg: '#F4F4F4',
    badgeText: '#1A1A1A',
  },
  {
    id: 'rice-paper',
    name: '宣紙米白',
    background: '#F6F1E7',
    text: '#2B2620',
    mutedText: '#7D7366',
    accent: '#8C4A32',
    panelBg: 'rgba(246, 241, 231, 0.94)',
    borderColor: 'rgba(43, 38, 32, 0.12)',
    isDark: false,
    badgeBg: '#2B2620',
    badgeText: '#F6F1E7',
  },
  {
    id: 'parchment',
    name: '古籍暖黃',
    background: '#E8DEC8',
    text: '#33291E',
    mutedText: '#7A6A56',
    accent: '#9A4B26',
    panelBg: 'rgba(232, 222, 200, 0.94)',
    borderColor: 'rgba(51, 41, 30, 0.14)',
    isDark: false,
    badgeBg: '#3D3022',
    badgeText: '#F2E9D8',
  },
  {
    id: 'bamboo',
    name: '竹韻護眼',
    background: '#CCE0CE',
    text: '#1F2E22',
    mutedText: '#556B59',
    accent: '#2D6A4F',
    panelBg: 'rgba(204, 224, 206, 0.94)',
    borderColor: 'rgba(31, 46, 34, 0.14)',
    isDark: false,
    badgeBg: '#1F2E22',
    badgeText: '#E6F2E7',
  },
  {
    id: 'oled-night',
    name: '深夜純黑',
    background: '#111113',
    text: '#C8C8CE',
    mutedText: '#70707A',
    accent: '#A78BFA',
    panelBg: 'rgba(18, 18, 22, 0.94)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
    isDark: true,
    badgeBg: '#27272A',
    badgeText: '#E4E4E7',
  },
];

// 精選中文字型推薦清單（會與本機系統字體合併）
export const RECOMMENDED_FONTS: { label: string; value: string }[] = [
  { label: '明體 / 宋體（經典直排）', value: '"Noto Serif TC", "Source Han Serif TC", "PMingLiU", "MingLiU", serif' },
  { label: '微軟正黑體', value: '"Microsoft JhengHei", "Noto Sans TC", sans-serif' },
  { label: '標楷體（書法韻味）', value: '"DFKai-SB", "BiauKai", "Kaiti TC", serif' },
  { label: '細明體', value: '"MingLiU", "PMingLiU", serif' },
  { label: '新細明體', value: '"PMingLiU", "MingLiU", serif' },
  { label: '仿宋體', value: '"FangSong", "STFangsong", serif' },
];

export const DEFAULT_SETTINGS: ReaderSettings = {
  themeId: 'charcoal',
  writingDirection: 'vertical',
  textBrightness: 1.0,
  fontFamily: RECOMMENDED_FONTS[0].value,
  fontSize: 24,
  lineHeight: 2.15,
  letterSpacing: 0.1,
  paddingY: 46,
  paddingX: 56,
  textIndent: 2,
  tateChuYoko: true,
  verticalPunctuation: true,
  readingMode: 'paginated',
  convertMode: 'original',
  showProgressBadge: true,
  ttsRate: 1.0,
  ttsVoiceURI: '',
  bossKey: 'Alt+Q',
};

export function getThemeById(id: string): ReaderTheme {
  return READER_THEMES.find((t) => t.id === id) ?? READER_THEMES[0];
}
