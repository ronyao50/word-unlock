import React, { createContext, useContext, useMemo } from 'react';
import type { AppSettings, ThemeId } from './types';

/** 全局圆角常量（与主题无关） */
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 };

export interface Palette {
  mode: 'light' | 'dark';
  bg: string;
  card: string;
  cardSoft: string;
  ink: string;
  sub: string;
  faint: string;
  line: string;
  /** 原始主色 */
  primary: string;
  /** 原始强调色 */
  accent: string;
  /** 主按钮 / 选中胶囊填充色 */
  brand: string;
  /** brand 填充上的文字色（自动算对比度） */
  onBrand: string;
  /** 浅主色按钮底（播放按钮、普通操作按钮） */
  brandSoft: string;
  brandSoftBorder: string;
  /** 在卡片/背景上清晰可读的主色文字 */
  brandText: string;
  accentSoft: string;
  accentText: string;
  ipa: string;
  green: string;
  greenSoft: string;
  red: string;
  redSoft: string;
  redLine: string;
  amber: string;
  amberSoft: string;
  amberLine: string;
  star: string;
  segTrack: string;
  switchTrackOff: string;
  switchTrackOn: string;
  switchThumbOff: string;
  statusBarStyle: 'dark-content' | 'light-content';
  /** 原生通知着色（按钮文字/图标，需深浅通知栏都清晰） */
  notificationColor: string;
}

export interface ThemePresetMeta {
  id: Exclude<ThemeId, 'custom'>;
  name: string;
  subName: string;
  primary: string;
  accent: string;
  previewBg: string;
  previewInk: string;
}

export const THEME_PRESETS: ThemePresetMeta[] = [
  {
    id: 'sky',
    name: '晴空雪雾',
    subName: '晴空蓝 · 雪雾白（默认）',
    primary: '#89C2FF',
    accent: '#E6F7FF',
    previewBg: '#E6F7FF',
    previewInk: '#1867B8',
  },
  {
    id: 'lilac',
    name: '丁香晨雾',
    subName: '丁香紫 · 晨雾灰',
    primary: '#B19CD9',
    accent: '#D3D3D3',
    previewBg: '#D3D3D3',
    previewInk: '#6343A8',
  },
  {
    id: 'mecha',
    name: '机甲电光',
    subName: '纯黑主色 · 电光蓝强调',
    primary: '#000000',
    accent: '#00D4FF',
    previewBg: '#000000',
    previewInk: '#00D4FF',
  },
];

// ---------- 颜色计算工具 ----------

export function normalizeHex(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  let s = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(s)) {
    s = s.split('').map((ch) => ch + ch).join('');
  }
  if (!/^[0-9a-fA-F]{6}$/.test(s)) return null;
  return '#' + s.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } {
  const h = (normalizeHex(hex) || '#000000').slice(1);
  return {
    r: parseInt(h.slice(0, 2), 16),
    g: parseInt(h.slice(2, 4), 16),
    b: parseInt(h.slice(4, 6), 16),
  };
}

function rgbToHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return ('#' + c(r) + c(g) + c(b)).toUpperCase();
}

/** t 为混入 b 的比例（0 = 纯 a，1 = 纯 b） */
export function mix(a: string, b: string, t: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex(ca.r + (cb.r - ca.r) * t, ca.g + (cb.g - ca.g) * t, ca.b + (cb.b - ca.b) * t);
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const hi = Math.max(la, lb);
  const lo = Math.min(la, lb);
  return (hi + 0.05) / (lo + 0.05);
}

export function contrastText(bg: string): string {
  return contrastRatio(bg, '#111827') >= contrastRatio(bg, '#FFFFFF') ? '#111827' : '#FFFFFF';
}

/** 把颜色压暗到在浅底上可读 */
function readableOnLight(color: string, bg: string = '#FFFFFF'): string {
  let c = color;
  for (let i = 0; i < 12; i++) {
    if (contrastRatio(c, bg) >= 4.4) return c;
    c = mix(c, '#0B1524', 0.18);
  }
  return c;
}

/** 把颜色提亮到在深底上可读 */
function readableOnDark(color: string, bg: string): string {
  let c = color;
  for (let i = 0; i < 12; i++) {
    if (contrastRatio(c, bg) >= 4.5) return c;
    c = mix(c, '#FFFFFF', 0.2);
  }
  return c;
}

function commonStatusColors(dark: boolean) {
  if (dark) {
    return {
      green: '#34D399', greenSoft: '#163B31',
      red: '#FF857B', redSoft: '#462529', redLine: '#7C3E40',
      amber: '#FBBF24', amberSoft: '#433416', amberLine: '#7E6325',
      star: '#FBBF24',
      switchTrackOff: '#4A4A57', switchThumbOff: '#D7DAE0',
    };
  }
  return {
    green: '#15803D', greenSoft: '#DCFCE7',
    red: '#C62828', redSoft: '#FDECEC', redLine: '#F3B3AD',
    amber: '#B45309', amberSoft: '#FEF3C7', amberLine: '#F5CD6B',
    star: '#C2410C',
    switchTrackOff: '#CFD6E2', switchThumbOff: '#F8FAFC',
  };
}

export function buildPalette(
  settings: Pick<AppSettings, 'themeId' | 'customPrimary' | 'customAccent' | 'customDark'>
): Palette {
  const id = settings.themeId;

  if (id === 'sky') {
    return {
      mode: 'light',
      bg: '#E6F7FF',
      card: '#FFFFFF',
      cardSoft: '#F0F8FF',
      ink: '#17283D',
      sub: '#4A627D',
      faint: '#6B829B',
      line: '#CDE6FA',
      primary: '#89C2FF',
      accent: '#E6F7FF',
      brand: '#89C2FF',
      onBrand: '#10243B',
      brandSoft: '#E0F0FF',
      brandSoftBorder: '#A9D4FF',
      brandText: '#1867B8',
      accentSoft: '#F5FBFF',
      accentText: '#1867B8',
      ipa: '#0E7490',
      ...commonStatusColors(false),
      segTrack: '#D4EEFD',
      switchTrackOn: '#A8D6FF',
      statusBarStyle: 'dark-content',
      notificationColor: '#1867B8',
    };
  }

  if (id === 'lilac') {
    return {
      mode: 'light',
      bg: '#D3D3D3',
      card: '#FFFFFF',
      cardSoft: '#F5F3FA',
      ink: '#25222E',
      sub: '#575364',
      faint: '#706B7D',
      line: '#DDD9E6',
      primary: '#B19CD9',
      accent: '#D3D3D3',
      brand: '#B19CD9',
      onBrand: '#231638',
      brandSoft: '#F0EBFA',
      brandSoftBorder: '#D5C7F2',
      brandText: '#6343A8',
      accentSoft: '#EAEAEE',
      accentText: '#52525B',
      ipa: '#6D4FC4',
      ...commonStatusColors(false),
      segTrack: '#E6E3EE',
      switchTrackOn: '#CFC0EA',
      statusBarStyle: 'dark-content',
      notificationColor: '#6343A8',
    };
  }

  if (id === 'mecha') {
    return {
      mode: 'dark',
      bg: '#000000',
      card: '#121215',
      cardSoft: '#1A1A1F',
      ink: '#F4F4F6',
      sub: '#A0A0AA',
      faint: '#70707A',
      line: '#2E2E36',
      primary: '#000000',
      accent: '#00D4FF',
      brand: '#00D4FF',
      onBrand: '#000000',
      brandSoft: '#0D1F26',
      brandSoftBorder: '#1E5B6E',
      brandText: '#00D4FF',
      accentSoft: '#0D1F26',
      accentText: '#00D4FF',
      ipa: '#00D4FF',
      ...commonStatusColors(true),
      segTrack: '#1A1A1F',
      switchTrackOn: '#155E70',
      statusBarStyle: 'light-content',
      notificationColor: '#00A8CC',
    };
  }

  // 自定义主题
  const primary = normalizeHex(settings.customPrimary) || '#3B82F6';
  const accent = normalizeHex(settings.customAccent) || '#E0F2FE';
  if (!settings.customDark) {
    const bg = relativeLuminance(accent) > 0.8 ? accent : mix(accent, '#FFFFFF', 0.62);
    const brandSoft = mix(primary, '#FFFFFF', 0.84);
    return {
      mode: 'light',
      bg,
      card: '#FFFFFF',
      cardSoft: mix(primary, '#FFFFFF', 0.94),
      ink: '#182230',
      sub: '#4B586B',
      faint: '#6E7B8E',
      line: mix(primary, '#FFFFFF', 0.76),
      primary,
      accent,
      brand: primary,
      onBrand: contrastText(primary),
      brandSoft,
      brandSoftBorder: mix(primary, '#FFFFFF', 0.56),
      brandText: readableOnLight(primary, '#FFFFFF'),
      accentSoft: mix(accent, '#FFFFFF', 0.72),
      accentText: readableOnLight(accent, '#FFFFFF'),
      ipa: readableOnLight(primary, '#FFFFFF'),
      ...commonStatusColors(false),
      segTrack: mix(primary, '#FFFFFF', 0.9),
      switchTrackOn: mix(primary, '#FFFFFF', 0.55),
      statusBarStyle: 'dark-content',
      notificationColor: readableOnLight(primary, '#FFFFFF'),
    };
  }

  const bg = mix(primary, '#12141A', relativeLuminance(primary) > 0.12 ? 0.82 : 0.45);
  const card = mix(bg, '#FFFFFF', 0.09);
  const brand = relativeLuminance(primary) >= 0.3 ? primary : relativeLuminance(accent) >= 0.3 ? accent : '#60A5FA';
  return {
    mode: 'dark',
    bg,
    card,
    cardSoft: mix(bg, '#FFFFFF', 0.05),
    ink: '#F2F5FA',
    sub: '#BAC2D1',
    faint: '#9099AA',
    line: mix(card, '#FFFFFF', 0.14),
    primary,
    accent,
    brand,
    onBrand: contrastText(brand),
    brandSoft: mix(brand, card, 0.78),
    brandSoftBorder: mix(brand, card, 0.5),
    brandText: readableOnDark(brand, card),
    accentSoft: mix(accent, card, 0.8),
    accentText: readableOnDark(accent, card),
    ipa: readableOnDark(primary, card),
    ...commonStatusColors(true),
    segTrack: mix(bg, '#000000', 0.2),
    switchTrackOn: mix(brand, card, 0.55),
    statusBarStyle: 'light-content',
    notificationColor: readableOnDark(brand, '#1B1D24'),
  };
}

export function getThemeName(themeId: ThemeId): string {
  const found = THEME_PRESETS.find((p) => p.id === themeId);
  return found ? found.name : '自定义主题';
}

const ThemeContext = createContext<Palette>(buildPalette({ themeId: 'sky', customPrimary: '#3B82F6', customAccent: '#E0F2FE', customDark: false }));

export const ThemeProvider = ThemeContext.Provider;

export function useTheme(): Palette {
  return useContext(ThemeContext);
}

/** 让 StyleSheet 随主题色刷新 */
export function useThemedStyles<T>(factory: (c: Palette) => T): T {
  const c = useTheme();
  return useMemo(() => factory(c), [c, factory]);
}
