import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, BackHandler, Modal, NativeEventEmitter, NativeModules, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, View } from 'react-native';
import { ThemeProvider, buildPalette, type Palette } from './src/theme';
import { I18nProvider, setGlobalLang, translateText, type I18nValue } from './src/i18n';
import { DISCLAIMER_EN, DISCLAIMER_ZH } from './src/disclaimer';
import type { AppSettings, NativeStatus, Stats, WordPick } from './src/types';
import HomeScreen from './src/screens/HomeScreen';
import LibrariesScreen from './src/screens/LibrariesScreen';
import ErrorBoundary from './src/components/ErrorBoundary';
import WordbookScreen from './src/screens/WordbookScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import {
  DEFAULT_SETTINGS,
  clearLearningRecords,
  getProgress,
  getSettings,
  getStats,
  getWordbook,
  getScopedWordPool,
  initStorage,
  applyPendingReviewActions,
  pickNextWord,
  removeFromWordbook,
  reviewKnown,
  reviewUnknown,
  saveSettings,
  toggleFavorite,
} from './src/services/storage';
import {
  consumePendingOpen,
  getNativeStatus,
  isNativeUnlockAvailable,
  requestNotificationPermission,
  syncNativeState,
  syncNativeWordList,
  syncNativeNotificationColor,
  syncUiLanguage,
  getCrashLogs,
  clearCrashLogs,
  saveJsCrash,
  consumePendingActions,
} from './src/services/nativeUnlock';
import { getLocalAudioStats } from './src/services/speech';

type Tab = 'home' | 'libraries' | 'wordbook' | 'settings';
type WbKind = 'all' | 'favorite' | 'struggling';

const EMPTY_STATS: Stats = { total: 0, newCount: 0, dueCount: 0, learnedCount: 0, favoriteCount: 0, strugglingCount: 0 };

const TABS: { key: Tab; label: string }[] = [
  { key: 'home', label: '卡片' },
  { key: 'libraries', label: '词库' },
  { key: 'wordbook', label: '生词本' },
  { key: 'settings', label: '设置' },
];

function AppInner() {
  const [ready, setReady] = useState(false);
  const [tab, setTab] = useState<Tab>('home');
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [pick, setPick] = useState<WordPick | null>(null);
  const [stats, setStats] = useState<Stats>(EMPTY_STATS);
  const [status, setStatus] = useState<NativeStatus>({
    available: isNativeUnlockAvailable,
    notificationsEnabled: false,
    ignoringBatteryOptimizations: false,
    fullScreenAllowed: false,
  });
  const [wbKind, setWbKind] = useState<WbKind>('all');
  const [tick, setTick] = useState(0);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [prevCrash, setPrevCrash] = useState<{ nativeLog: string; jsLog: string }>({ nativeLog: '', jsLog: '' });
  const [showCrashModal, setShowCrashModal] = useState(false);
  const [disclaimerShown, setDisclaimerShown] = useState(false);
  const notifPermAsked = useRef(false);
  const palette = useMemo(
    () => buildPalette(settings),
    [settings.themeId, settings.customPrimary, settings.customAccent, settings.customDark]
  );
  const lang = settings.language === 'en' ? 'en' : 'zh';
  const t = useCallback(
    (zh: string, params?: Record<string, string | number>) => translateText(zh, params, lang),
    [lang]
  );
  const i18nValue = useMemo<I18nValue>(() => ({ lang, t }), [lang, t]);

  setGlobalLang(lang);
  useEffect(() => {
    syncUiLanguage(lang);
  }, [lang]);
  // 注意：AppInner 位于 ThemeProvider 之外，这里必须直接用本地 palette 生成样式，
  // 不能用 useThemedStyles（否则会读到 Context 默认的 sky 浅蓝背景，导致外层底色不随主题变化）。
  const styles = useMemo(() => createStyles(palette), [palette]);

  // 主题色同步给原生通知（小图标/操作按钮着色）
  useEffect(() => {
    syncNativeNotificationColor(palette.notificationColor);
  }, [palette.notificationColor]);

  // 全局兜底：拦截未捕获 JS 异常，不闪退，落盘并显示诊断页
  useEffect(() => {
    const errUtils = (global as unknown as { ErrorUtils?: { setGlobalHandler?: (fn: (e: unknown, isFatal?: boolean) => void) => void } }).ErrorUtils;
    if (errUtils && typeof errUtils.setGlobalHandler === 'function') {
      errUtils.setGlobalHandler((e: unknown) => {
        const msg = e instanceof Error ? `${e.message}\n${e.stack || ''}` : String(e);
        saveJsCrash(msg);
        setFatalError(msg);
      });
    }
    getCrashLogs().then((logs) => {
      if (logs.nativeLog || logs.jsLog) setPrevCrash(logs);
    }).catch(() => undefined);
  }, []);

  const refreshStatus = useCallback(async () => {
    const st = await getNativeStatus();
    setStatus(st);
  }, []);

  // 消费原生通知按钮队列：用 expo-sqlite 统一落库并刷新界面进度
  const drainReviewActions = useCallback(async () => {
    try {
      const lines = await consumePendingActions();
      if (lines.length === 0) return;
      const applied = applyPendingReviewActions(lines);
      if (applied > 0) {
        setPick((cur) => (cur ? { ...cur, progress: getProgress(cur.word.idx) ?? cur.progress } : cur));
        setStats(getStats());
        setTick((t) => t + 1);
      }
    } catch (e) {
      console.warn('[app] 消费通知按钮队列失败', e);
    }
  }, []);

  // 订阅原生按钮点击事件：App 在后台/前台存活时实时落库
  useEffect(() => {
    const mod = NativeModules.UnlockWord;
    if (!mod) return;
    try {
      const emitter = new NativeEventEmitter(mod);
      const sub = emitter.addListener('UnlockWordReviewAction', () => {
        setTimeout(() => { drainReviewActions(); }, 120);
      });
      return () => sub.remove();
    } catch (e) {
      console.warn('[app] 订阅按钮事件失败', e);
    }
  }, [drainReviewActions]);

  // 初始化：打开数据库、读设置、取第一张卡
  useEffect(() => {
    try {
      initStorage();
      const s = getSettings();
      setSettings(s);
      setPick(pickNextWord(Date.now(), undefined, s.wordMode));
      setStats(getStats());
      // 词表快照写独立文件放到启动完成后延迟执行，避开启动高峰
      setTimeout(() => {
        try { syncNativeWordList(); } catch (err) { console.warn('[app] 词表快照同步失败', err); }
      }, 1500);
      setTimeout(() => { drainReviewActions(); }, 300);
    } catch (e) {
      console.warn('[app] 初始化失败', e);
    }
    setReady(true);
    let cancelled = false;
    (async () => {
      const st = await getNativeStatus();
      if (cancelled) return;
      setStatus(st);
    })().catch(() => undefined);

    const handleAppState = (next: string) => {
      if (next !== 'active') return;
      refreshStatus();
      drainReviewActions();
      consumePendingOpen()
        .then((pending) => {
          // 每次回到前台都重算统计并刷新当前卡片进度（通知按钮可能已在原生层改过数据库）
          if (pending) {
            setTab('home');
            setPick(pickNextWord(Date.now(), undefined, getSettings().wordMode));
          } else {
            setPick((cur) => (cur ? { ...cur, progress: getProgress(cur.word.idx) ?? cur.progress } : cur));
          }
          setStats(getStats());
          setTick((t) => t + 1);
        })
        .catch(() => undefined);
    };
    const sub = AppState.addEventListener('change', handleAppState);
    // 冷启动：如果是由解锁通知点开的，直接停在卡片页
    consumePendingOpen()
      .then((pending) => {
        if (pending) setTab('home');
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
      if (sub && typeof sub.remove === 'function') sub.remove();
    };
  }, [refreshStatus, drainReviewActions]);

  // 把当前卡片快照与开关同步给原生层（解锁时通知/全屏卡片显示）
  useEffect(() => {
    const snap = pick
      ? {
          idx: pick.word.idx,
          word: pick.word.clean,
          ipa: pick.word.ipa === '—' ? '' : pick.word.ipa,
          meaning: pick.word.meaning,
          dueCount: stats.dueCount,
          newCount: stats.newCount,
        }
      : null;
    syncNativeState(snap, {
      unlockEnabled: settings.unlockEnabled,
      fullscreen: settings.fullscreen,
      screenOnEnabled: settings.screenOnEnabled,
      notifyActions: settings.notifyActions,
      wordMode: settings.wordMode,
    });
  }, [
    pick,
    settings.unlockEnabled,
    settings.fullscreen,
    settings.screenOnEnabled,
    settings.notifyActions,
    settings.wordMode,
    stats.dueCount,
    stats.newCount,
  ]);

  const refreshAfterMutation = useCallback(() => {
    setStats(getStats());
    setTick((t) => t + 1);
  }, []);

  const handleKnown = useCallback(() => {
    if (!pick) return;
    reviewKnown(pick.word.idx);
    setPick(pickNextWord(Date.now(), pick.word.idx, settings.wordMode));
    refreshAfterMutation();
  }, [pick, settings.wordMode, refreshAfterMutation]);

  const handleUnknown = useCallback(() => {
    if (!pick) return;
    reviewUnknown(pick.word.idx);
    setPick(pickNextWord(Date.now(), pick.word.idx, settings.wordMode));
    refreshAfterMutation();
  }, [pick, settings.wordMode, refreshAfterMutation]);

  const handleToggleFavorite = useCallback(() => {
    if (!pick) return;
    const next = toggleFavorite(pick.word.idx);
    setPick({ ...pick, progress: next });
    refreshAfterMutation();
  }, [pick, refreshAfterMutation]);

  const handleNext = useCallback(() => {
    if (!pick) return;
    setPick(pickNextWord(Date.now(), pick.word.idx, settings.wordMode));
  }, [pick, settings.wordMode]);

  const handleRemoveFromWordbook = useCallback(
    (idx: number) => {
      const next = removeFromWordbook(idx);
      if (pick && pick.word.idx === idx) setPick({ ...pick, progress: next });
      refreshAfterMutation();
    },
    [pick, refreshAfterMutation]
  );

  const handleChangeSettings = useCallback((patch: Partial<AppSettings>) => {
    const next = saveSettings({ ...getSettings(), ...patch });
    setSettings(next);
    if ('scopeMode' in patch || 'scopeLibIds' in patch || 'scopeWordIdxs' in patch || 'wordMode' in patch) {
      setPick(pickNextWord(Date.now(), undefined, next.wordMode));
    }
    setStats(getStats());
  }, []);

  // 首次启动（或升级到此版后首次启动）：弹免责声明，不同意则退出
  useEffect(() => {
    if (!ready || settings.disclaimerAccepted || disclaimerShown) return;
    setDisclaimerShown(true);
    Alert.alert(
      t('免责声明'),
      lang === 'en' ? DISCLAIMER_EN : DISCLAIMER_ZH,
      [
        { text: t('不同意并退出'), style: 'cancel', onPress: () => BackHandler.exitApp() },
        { text: t('已阅读并同意'), onPress: () => handleChangeSettings({ disclaimerAccepted: true }) },
      ],
      { cancelable: false }
    );
  }, [ready, settings.disclaimerAccepted, disclaimerShown, lang, t, handleChangeSettings]);

  // 免责声明同意后再请求通知权限，避免两个系统弹窗叠在一起
  useEffect(() => {
    if (!ready || !settings.disclaimerAccepted || notifPermAsked.current) return;
    notifPermAsked.current = true;
    let cancelled = false;
    (async () => {
      const st = await getNativeStatus();
      if (cancelled) return;
      setStatus(st);
      if (st.available && !st.notificationsEnabled) {
        await requestNotificationPermission();
        setTimeout(() => {
          if (!cancelled) {
            getNativeStatus().then(setStatus).catch(() => undefined);
          }
        }, 1200);
      }
    })().catch(() => undefined);
    return () => { cancelled = true; };
  }, [ready, settings.disclaimerAccepted]);

  const handleLibrariesChanged = useCallback(() => {
    const s = getSettings();
    const poolIds = new Set(getScopedWordPool(s).map((w) => w.idx));
    if (pick && poolIds.has(pick.word.idx)) {
      setPick({ ...pick, progress: getProgress(pick.word.idx) ?? pick.progress });
    } else {
      setPick(pickNextWord(Date.now(), undefined, s.wordMode));
    }
    setStats(getStats());
    setTick((t) => t + 1);
  }, [pick]);

  const handleClearRecords = useCallback(() => {
    clearLearningRecords();
    setPick(pickNextWord(Date.now(), undefined, settings.wordMode));
    refreshAfterMutation();
  }, [settings.wordMode, refreshAfterMutation]);

  const wordbookItems = useMemo(() => getWordbook(wbKind), [wbKind, tick]);
  const audioStats = useMemo(() => getLocalAudioStats(), []);

  if (fatalError) {
    return (
      <ThemeProvider value={palette}>
        <I18nProvider value={i18nValue}>
        <View style={[styles.root, { padding: 20, paddingTop: 56 }]}>
          <StatusBar barStyle={palette.statusBarStyle} backgroundColor={palette.bg} />
          <Text style={{ fontSize: 18, fontWeight: '800', color: palette.red, marginBottom: 10 }}>{t('捕获到运行异常（已拦截，未闪退）')}</Text>
          <ScrollView style={{ flex: 1, backgroundColor: palette.card, borderRadius: 10, padding: 12, borderWidth: 1, borderColor: palette.redLine }}>
            <Text selectable style={{ fontSize: 12, color: palette.ink, fontFamily: 'monospace', lineHeight: 18 }}>{fatalError}</Text>
          </ScrollView>
          <Text style={{ fontSize: 12, color: palette.sub, marginTop: 10 }}>{t('请截图或长按复制这段错误信息发给开发者。也可以尝试忽略错误回到主界面。')}</Text>
          <Pressable onPress={() => setFatalError(null)} style={[styles.retryBtn, { marginTop: 12 }]}>
            <Text style={styles.retryBtnText}>{t('忽略并回到主界面')}</Text>
          </Pressable>
        </View>
        </I18nProvider>
      </ThemeProvider>
    );
  }

  if (!ready) {
    return (
      <I18nProvider value={i18nValue}>
        <View style={[styles.root, styles.center]}>
          <StatusBar barStyle={palette.statusBarStyle} backgroundColor={palette.bg} />
          <Text style={styles.loadingText}>{t('正在加载词库…')}</Text>
        </View>
      </I18nProvider>
    );
  }

  return (
    <ThemeProvider value={palette}>
    <I18nProvider value={i18nValue}>
    <View style={styles.root}>
      <StatusBar barStyle={palette.statusBarStyle} backgroundColor={palette.bg} />
      {(prevCrash.nativeLog || prevCrash.jsLog) ? (
        <Pressable onPress={() => setShowCrashModal(true)} style={styles.crashBanner}>
          <Text style={styles.crashBannerText}>{t('检测到上次运行有异常记录，点这里查看原因发给开发者 ›')}</Text>
        </Pressable>
      ) : null}
      <Modal visible={showCrashModal} animationType="slide" transparent onRequestClose={() => setShowCrashModal(false)}>
        <View style={styles.modalMask}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t('上次运行异常日志')}</Text>
            <ScrollView style={{ flex: 1 }}>
              <Text selectable style={styles.monoText}>
                {(prevCrash.nativeLog || prevCrash.jsLog) || t('无内容')}
                {prevCrash.nativeLog && prevCrash.jsLog ? '\n\n--- JS 错误 ---\n' + prevCrash.jsLog : ''}
              </Text>
            </ScrollView>
            <View style={styles.modalBtns}>
              <Pressable onPress={() => { clearCrashLogs(); setPrevCrash({ nativeLog: '', jsLog: '' }); setShowCrashModal(false); }} style={[styles.retryBtn, { flex: 1, marginRight: 8 }]}>
                <Text style={styles.retryBtnText}>{t('清除日志')}</Text>
              </Pressable>
              <Pressable onPress={() => setShowCrashModal(false)} style={[styles.retryBtn, { flex: 1, backgroundColor: palette.sub }]}>
                <Text style={styles.retryBtnText}>{t('关闭')}</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <View style={styles.body}>
        {tab === 'home' ? (
          <HomeScreen
            pick={pick}
            settings={settings}
            stats={stats}
            nativeAvailable={status.available}
            onKnown={handleKnown}
            onUnknown={handleUnknown}
            onToggleFavorite={handleToggleFavorite}
            onNext={handleNext}
            onGoSettings={() => setTab('settings')}
            onGoLibraries={() => setTab('libraries')}
          />
        ) : null}
        {tab === 'libraries' ? (
          <LibrariesScreen
            settings={settings}
            onChangeSettings={handleChangeSettings}
            onDataChanged={handleLibrariesChanged}
          />
        ) : null}
        {tab === 'wordbook' ? (
          <WordbookScreen
            kind={wbKind}
            items={wordbookItems}
            settings={settings}
            onChangeKind={setWbKind}
            onRemove={handleRemoveFromWordbook}
          />
        ) : null}
        {tab === 'settings' ? (
          <SettingsScreen
            settings={settings}
            status={status}
            stats={stats}
            audioStats={audioStats}
            onChange={handleChangeSettings}
            onRefreshStatus={refreshStatus}
            onClearRecords={handleClearRecords}
          />
        ) : null}
      </View>

      <View style={styles.tabbar}>
        <View style={styles.tabGroup}>
          {TABS.map((tabDef) => {
            const on = tab === tabDef.key;
            return (
              <Pressable key={tabDef.key} style={styles.tabBtn} onPress={() => setTab(tabDef.key)}>
                <Text numberOfLines={1} style={[styles.tabLabel, lang === 'en' && { fontSize: 12 }, on && styles.tabLabelOn]}>{t(tabDef.label)}</Text>
                <View style={[styles.tabDot, on && styles.tabDotOn]} />
              </Pressable>
            );
          })}
        </View>
        <View style={styles.langSwitch}>
          <Pressable
            onPress={() => handleChangeSettings({ language: 'zh' })}
            style={[styles.langHalf, lang === 'zh' && styles.langHalfOn]}
            accessibilityLabel="切换到中文"
          >
            <Text style={[styles.langHalfText, lang === 'zh' && styles.langHalfTextOn]}>中</Text>
          </Pressable>
          <Pressable
            onPress={() => handleChangeSettings({ language: 'en' })}
            style={[styles.langHalf, lang === 'en' && styles.langHalfOn]}
            accessibilityLabel="Switch to English"
          >
            <Text style={[styles.langHalfText, lang === 'en' && styles.langHalfTextOn]}>EN</Text>
          </Pressable>
        </View>
      </View>
    </View>
    </I18nProvider>
    </ThemeProvider>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    root: {
      flex: 1,
      backgroundColor: c.bg,
      paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0,
    },
    center: { alignItems: 'center', justifyContent: 'center' },
    retryBtn: { backgroundColor: c.brand, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
    retryBtnText: { color: c.onBrand, fontWeight: '700', fontSize: 14 },
    crashBanner: { marginHorizontal: 16, marginTop: 8, backgroundColor: c.amberSoft, borderWidth: 1, borderColor: c.amberLine, borderRadius: 10, padding: 10 },
    crashBannerText: { color: c.amber, fontSize: 12, fontWeight: '700', textAlign: 'center' },
    modalMask: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 18 },
    modalCard: { backgroundColor: c.card, borderRadius: 14, padding: 16, height: '78%' },
    modalTitle: { fontSize: 16, fontWeight: '800', color: c.ink, marginBottom: 10 },
    monoText: { fontSize: 11, color: c.ink, fontFamily: 'monospace', lineHeight: 16 },
    modalBtns: { flexDirection: 'row', marginTop: 12 },
    loadingText: { color: c.sub, fontSize: 14 },
    body: { flex: 1 },
    tabbar: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: c.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.line,
      paddingBottom: 6,
      paddingTop: 4,
    },
    tabGroup: { flex: 1, flexDirection: 'row' },
    langSwitch: {
      flexDirection: 'row',
      marginRight: 10,
      marginLeft: 2,
      borderRadius: 999,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      backgroundColor: c.cardSoft,
      overflow: 'hidden',
    },
    langHalf: { paddingHorizontal: 8, paddingVertical: 5 },
    langHalfOn: { backgroundColor: c.brand },
    langHalfText: { fontSize: 12, fontWeight: '700', color: c.sub },
    langHalfTextOn: { color: c.onBrand },
    tabBtn: { flex: 1, alignItems: 'center', paddingVertical: 6 },
    tabLabel: { fontSize: 14, color: c.sub, fontWeight: '600' },
    tabLabelOn: { color: c.brandText, fontWeight: '800' },
    tabDot: { width: 18, height: 3, borderRadius: 2, marginTop: 5, backgroundColor: 'transparent' },
    tabDotOn: { backgroundColor: c.brand },
  });

export default function App() {
  return (
    <ErrorBoundary>
      <AppInner />
    </ErrorBoundary>
  );
}
