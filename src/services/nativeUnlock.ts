/**
 * 原生解锁模块封装（Android）
 * 原生模块名：UnlockWord（Kotlin：UnlockWordModule.kt）
 * 在 Expo Go / 未执行 prebuild 的环境里 NativeModules.UnlockWord 不存在，
 * 这里全部做安全降级：读取返回默认值、调用直接忽略，界面显示“原生模块不可用”。
 */
import { NativeModules, Platform } from 'react-native';
import type { AppSettings, NativeStatus, UnlockSnapshot } from '../types';
import { getAllWords } from './storage';

interface NativeUnlockModule {
  setSnapshot(json: string): void;
  setNotificationColor?(hex: string): void;
  setUiLanguage?(lang: string): void;
  setWordList(json: string): void;
  consumePendingActions?(): Promise<string[]>;
  getCrashLogs?(): Promise<{ nativeLog?: string; jsLog?: string }>;
  clearCrashLogs?(): void;
  saveJsCrash?(text: string): void;
  setEnabled(enabled: boolean, fullscreen: boolean, screenOn: boolean, notifyActions: boolean, wordMode: string): void;
  consumePendingOpen(): Promise<boolean>;
  getStatus(): Promise<{
    notificationsEnabled: boolean;
    ignoringBatteryOptimizations: boolean;
    fullScreenAllowed: boolean;
    lastTriggerAt?: number;
    lastResult?: string;
    lastTestAt?: number;
    lastTestResult?: string;
  }>;
  sendTestNotification(): Promise<{ ok: boolean; message: string }>;
  ensureChannel(): void;
  requestNotificationPermission(): Promise<boolean>;
  openNotificationSettings(): void;
  openAppDetailsSettings(): void;
  openBatteryOptimizationSettings(): void;
  requestIgnoreBatteryOptimization(): void;
  openFullScreenIntentSettings(): void;
  openAutostartSettings(): void;
}

const native: NativeUnlockModule | undefined =
  Platform.OS === 'android' ? (NativeModules.UnlockWord as NativeUnlockModule | undefined) : undefined;

export const isNativeUnlockAvailable: boolean = !!native && typeof native.setSnapshot === 'function';

/** 把当前取词快照与开关同步给原生层（通知/全屏卡片显示用） */
export function syncNativeState(
  snapshot: UnlockSnapshot | null,
  settings: Pick<AppSettings, 'unlockEnabled' | 'fullscreen' | 'screenOnEnabled' | 'notifyActions' | 'wordMode'>
): void {
  if (!native) return;
  try {
    native.setEnabled(settings.unlockEnabled, settings.fullscreen, settings.screenOnEnabled, settings.notifyActions, settings.wordMode);
    native.setSnapshot(snapshot ? JSON.stringify(snapshot) : '');
  } catch (e) {
    console.warn('[nativeUnlock] syncNativeState 失败', e);
  }
}

/** 同步主题色给原生通知（用于通知小图标/操作按钮着色） */
export function syncNativeNotificationColor(hex: string): void {
  if (!native || typeof native.setNotificationColor !== 'function') return;
  try {
    native.setNotificationColor(hex);
  } catch (e) {
    console.warn('[nativeUnlock] setNotificationColor 失败', e);
  }
}

/** 同步界面语言给原生通知（按钮/提示文案跟随中文或英文） */
export function syncUiLanguage(lang: string): void {
  if (!native || typeof native.setUiLanguage !== 'function') return;
  try {
    native.setUiLanguage(lang);
  } catch (e) {
    console.warn('[nativeUnlock] setUiLanguage 失败', e);
  }
}

/** 把词库清单同步给原生（用于测试或后续扩展） */
export function syncNativeWordList(): void {
  if (!native || typeof native.setWordList !== 'function') return;
  try {
    const compact = getAllWords().map((w) => ({
      i: w.idx,
      w: w.clean,
      p: w.ipa === '—' ? '' : w.ipa,
      m: w.meaning,
    }));
    native.setWordList(JSON.stringify(compact));
  } catch (e) {
    console.warn('[nativeUnlock] syncNativeWordList 失败', e);
  }
}

/** 消费“从解锁通知进入卡片页”的待处理标记 */
export async function consumePendingOpen(): Promise<boolean> {
  if (!native) return false;
  try {
    return !!(await native.consumePendingOpen());
  } catch {
    return false;
  }
}

export async function getNativeStatus(): Promise<NativeStatus> {
  if (!native) {
    return { available: false, notificationsEnabled: false, ignoringBatteryOptimizations: false, fullScreenAllowed: false };
  }
  try {
    const st = await native.getStatus();
    return {
      available: true,
      notificationsEnabled: !!st.notificationsEnabled,
      ignoringBatteryOptimizations: !!st.ignoringBatteryOptimizations,
      fullScreenAllowed: !!st.fullScreenAllowed,
      lastTriggerAt: typeof st.lastTriggerAt === 'number' ? st.lastTriggerAt : 0,
      lastResult: st.lastResult || '',
      lastTestAt: typeof st.lastTestAt === 'number' ? st.lastTestAt : 0,
      lastTestResult: st.lastTestResult || '',
    };
  } catch {
    return { available: true, notificationsEnabled: false, ignoringBatteryOptimizations: false, fullScreenAllowed: false };
  }
}

export async function requestNotificationPermission(): Promise<void> {
  if (!native) return;
  try {
    await native.requestNotificationPermission();
  } catch (e) {
    console.warn('[nativeUnlock] requestNotificationPermission 失败', e);
  }
}

function launch(fn: 'openNotificationSettings' | 'openAppDetailsSettings' | 'openBatteryOptimizationSettings' | 'requestIgnoreBatteryOptimization' | 'openFullScreenIntentSettings' | 'openAutostartSettings'): void {
  if (!native) return;
  try {
    native[fn]();
  } catch (e) {
    console.warn('[nativeUnlock]', fn, '失败', e);
  }
}

export const openNotificationSettings = (): void => launch('openNotificationSettings');
export const openAppDetailsSettings = (): void => launch('openAppDetailsSettings');
export const openBatteryOptimizationSettings = (): void => launch('openBatteryOptimizationSettings');
export const requestIgnoreBatteryOptimization = (): void => launch('requestIgnoreBatteryOptimization');
export const openFullScreenIntentSettings = (): void => launch('openFullScreenIntentSettings');
export const openAutostartSettings = (): void => launch('openAutostartSettings');

export async function sendTestNotification(): Promise<{ ok: boolean; message: string }> {
  if (!native || typeof native.sendTestNotification !== 'function') {
    return { ok: false, message: '当前环境不支持原生测试通知，请使用打包后的 APK。' };
  }
  try {
    return await native.sendTestNotification();
  } catch (e) {
    return { ok: false, message: '调用原生测试接口异常：' + String(e) };
  }
}

/** 读取原生与 JS 崩溃日志（上次运行遗留的） */
export async function getCrashLogs(): Promise<{ nativeLog: string; jsLog: string }> {
  if (!native || typeof native.getCrashLogs !== 'function') return { nativeLog: '', jsLog: '' };
  try {
    const r = await native.getCrashLogs();
    return { nativeLog: r?.nativeLog || '', jsLog: r?.jsLog || '' };
  } catch {
    return { nativeLog: '', jsLog: '' };
  }
}

export function clearCrashLogs(): void {
  if (!native || typeof native.clearCrashLogs !== 'function') return;
  try { native.clearCrashLogs(); } catch { /* ignore */ }
}

export function saveJsCrash(text: string): void {
  if (!native || typeof native.saveJsCrash !== 'function') return;
  try { native.saveJsCrash(text); } catch { /* ignore */ }
}

/** 消费原生通知按钮队列（返回未消费的动作 JSON 字符串列表并清空队列文件） */
export async function consumePendingActions(): Promise<string[]> {
  if (!native || typeof native.consumePendingActions !== 'function') return [];
  try {
    const r = await native.consumePendingActions();
    return Array.isArray(r) ? r : [];
  } catch {
    return [];
  }
}
