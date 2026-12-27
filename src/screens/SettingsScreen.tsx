import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import type { AppSettings, NativeStatus, Stats, ThemeId } from '../types';
import { THEME_PRESETS, normalizeHex, radius, useTheme, useThemedStyles, type Palette } from '../theme';
import { describeScope } from '../services/storage';
import { useI18n } from '../i18n';
import { FAQ_EN } from '../i18nFaqEn';
import { DISCLAIMER_EN, DISCLAIMER_ZH } from '../disclaimer';
import {
  openAppDetailsSettings,
  openAutostartSettings,
  openBatteryOptimizationSettings,
  openFullScreenIntentSettings,
  openNotificationSettings,
  requestIgnoreBatteryOptimization,
  requestNotificationPermission,
  sendTestNotification,
} from '../services/nativeUnlock';

function formatTime(ts: number | undefined, neverText: string): string {
  if (!ts || ts <= 0) return neverText;
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

interface Props {
  settings: AppSettings;
  status: NativeStatus;
  stats: Stats;
  audioStats: { gb: number; us: number };
  onChange: (patch: Partial<AppSettings>) => void;
  onRefreshStatus: () => void;
  onClearRecords: () => void;
}

// ---------- 通用小组件 ----------

function ToggleRow({
  label,
  hint,
  value,
  onValueChange,
  disabled,
}: {
  label: string;
  hint?: string;
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
}) {
  const c = useTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.row}>
      <View style={styles.rowText}>
        <Text style={styles.rowLabel}>{label}</Text>
        {hint ? <Text style={styles.rowHint}>{hint}</Text> : null}
      </View>
      <Switch
        value={value}
        onValueChange={onValueChange}
        disabled={disabled}
        trackColor={{ false: c.switchTrackOff, true: c.switchTrackOn }}
        thumbColor={value ? c.brand : c.switchThumbOff}
      />
    </View>
  );
}

function ActionButton({
  label,
  onPress,
  tone = 'normal',
}: {
  label: string;
  onPress: () => void;
  tone?: 'normal' | 'danger';
}) {
  const styles = useThemedStyles(createStyles);
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [styles.actionBtn, tone === 'danger' && styles.actionDanger, pressed && styles.pressed]}>
      <Text style={[styles.actionText, tone === 'danger' && styles.actionDangerText]}>{label}</Text>
    </Pressable>
  );
}

// ---------- 自定义主题：HEX 输入 + 色板 ----------

const PRIMARY_SWATCHES = [
  '#89C2FF', '#3B82F6', '#1F6FEB', '#14B8A6', '#10B981', '#84CC16', '#F59E0B',
  '#F97316', '#EF4444', '#EC4899', '#B19CD9', '#8B5CF6', '#2C2C34', '#1F3A5F',
];

const ACCENT_SWATCHES = [
  '#E6F7FF', '#DBEAFE', '#E0F2FE', '#CCFBF1', '#DCFCE7', '#FEF3C7', '#FFEDD5',
  '#FEE2E2', '#FCE7F3', '#EDE9FE', '#D3D3D3', '#E2E8F0', '#00D4FF', '#FBBF24',
];

function HexColorField({
  label,
  value,
  presets,
  onCommit,
}: {
  label: string;
  value: string;
  presets: string[];
  onCommit: (hex: string) => void;
}) {
  const styles = useThemedStyles(createStyles);
  const c = useTheme();
  const [text, setText] = useState(value);
  const focused = useRef(false);

  useEffect(() => {
    if (!focused.current) setText(value);
  }, [value]);

  const commitText = (raw: string) => {
    setText(raw);
    const n = normalizeHex(raw);
    if (n) onCommit(n);
  };

  return (
    <View style={{ marginTop: 10 }}>
      <View style={styles.hexRow}>
        <Text style={styles.rowLabel}>{label}</Text>
        <View style={styles.hexInputWrap}>
          <View style={[styles.hexPreviewDot, { backgroundColor: normalizeHex(text) || value, borderColor: c.line }]} />
          <TextInput
            value={text}
            onFocus={() => { focused.current = true; }}
            onBlur={() => {
              focused.current = false;
              const n = normalizeHex(text);
              if (n) {
                onCommit(n);
                setText(n);
              } else {
                setText(value);
              }
            }}
            onChangeText={commitText}
            placeholder="#RRGGBB"
            placeholderTextColor={c.faint}
            autoCapitalize="characters"
            autoCorrect={false}
            maxLength={9}
            style={styles.hexInput}
          />
        </View>
      </View>
      <View style={styles.swatchWrap}>
        {presets.map((hex) => {
          const on = normalizeHex(text) === hex;
          return (
            <Pressable
              key={hex}
              onPress={() => { onCommit(hex); setText(hex); }}
              style={[
                styles.swatch,
                { backgroundColor: hex, borderColor: on ? c.brandText : c.line, borderWidth: on ? 2.5 : 1 },
              ]}
            />
          );
        })}
      </View>
    </View>
  );
}

// ---------- 常遇问题解答数据 ----------

type FaqAction = 'autostart' | 'batteryList' | 'batteryIgnore' | 'notify' | 'appDetail' | 'fullscreen' | 'test';

interface FaqItem {
  cat: string;
  q: string;
  a: string;
  actions?: FaqAction[];
}

const FAQ_LIST: FaqItem[] = [
  {
    cat: '通用排查',
    q: '解锁后完全不弹提醒，第一步怎么排查？',
    a: '按顺序看三处：① 设置页“解锁后弹出单词提醒”是否打开、“通知权限”是否已开启；② 点下方“测试发一条解锁通知”：若连测试通知都收不到，说明是通知权限或通知渠道被静音，点“通知设置”找到“解锁背单词提醒”渠道开启横幅/声音/锁屏可见，并确认手机没开勿扰模式；③ 若测试能收到但解锁收不到，看“上次收到解锁广播”和“处理结果”的时间戳有没有变化：完全没变 = 系统把解锁广播拦了（看下面各品牌自启动说明）；有变化但提示去抖跳过 = 15 秒内刚弹过，属于正常防连刷。',
    actions: ['test', 'notify'],
  },
  {
    cat: '荣耀 / 华为',
    q: '荣耀 X50（MagicOS）/ 华为（HarmonyOS、EMUI）怎么设置最稳？',
    a: '1) 手机管家 → 应用启动管理 → 找到“解锁背单词”→ 关闭“自动管理”，手动把【允许自启动】【允许关联启动】【允许后台活动】三项全勾上（荣耀最关键的一步）。\n2) 系统设置 → 应用 → 应用管理 → 解锁背单词 → 耗电详情：允许后台运行 / 高耗电提醒，电池优化设为“不允许”（即忽略电池优化）。\n3) 通知管理里允许“锁屏通知”和“横幅通知”。\n4) 千万不要在系统应用详情页点【强行停止】！强行停止后安卓系统会冻结该 App 的所有静态广播，必须手动再点开一次 App 才能恢复。最近任务里划掉卡片通常不等于强行停止，但部分系统省电模式下也会清后台。',
    actions: ['autostart', 'batteryIgnore', 'appDetail'],
  },
  {
    cat: '小米 / 红米',
    q: '小米 / 红米（MIUI、澎湃 HyperOS）收不到解锁广播怎么办？',
    a: '1) 设置 → 应用设置 → 应用管理 → 解锁背单词 → 自启动：打开。\n2) 同页“省电策略”改为【无限制】（默认“智能限制”后台 10 分钟就可能冻结广播）。\n3) 权限管理里额外允许【锁屏显示】【后台弹出界面】（部分 MIUI 机型不授予“后台弹出界面”会导致全屏卡片只响不弹）。\n4) 通知管理：开启“允许通知”“悬浮通知”“锁屏通知”。\n5) 若仍收不到：在手机管家 → 应用管理 → 自启动里再确认一次，并从最近任务长按 App 卡片加锁（部分机型有效）。改完任何系统权限后，手动重开一次本 App。',
    actions: ['autostart', 'notify', 'appDetail'],
  },
  {
    cat: 'OPPO / 一加',
    q: 'OPPO / 一加 / realme（ColorOS、OxygenOS）后台被杀不弹怎么调？',
    a: '1) 手机管家 → 权限隐私 / 自启动管理 → 允许“解锁背单词”自启动。\n2) 设置 → 电池 → 更多设置（或耗电保护）→ 找到本 App → 关闭“睡眠待机优化 / 后台冻结 / 耗电异常优化”，选择【允许后台运行 / 不限制】。\n3) 通知与状态栏 → 通知管理 → 解锁背单词：开启横幅、锁屏通知，通知样式选“原生/默认”以免折叠掉操作按钮。\n4) ColorOS 的“流体云/胶囊提醒”不等于通知栏横幅，横幅开关也要单独打开。避免在最近任务一键清理后台。',
    actions: ['autostart', 'batteryList', 'notify'],
  },
  {
    cat: 'vivo / iQOO',
    q: 'vivo / iQOO（OriginOS、FuntouchOS）不弹或延迟弹怎么调？',
    a: '1) 设置 → 应用与权限 → 权限管理 → 自启动 → 打开“解锁背单词”。\n2) 设置 → 电池 → 后台耗电管理（或高耗电应用名单）→ 找到本 App → 选择【允许后台高耗电 / 不限制】。\n3) 通知设置里允许锁屏通知、悬浮通知；i 管家 → 手机清理白名单中加上本 App，防止清理加速时被连带杀掉。\n4) 若手动清理过后台导致不弹，重新点开一次 App 即可恢复监听。',
    actions: ['autostart', 'batteryList', 'notify'],
  },
  {
    cat: '三星',
    q: '三星（One UI）解锁不弹、通知按钮颜色不对或无横幅？',
    a: '1) 设置 → 电池 → 后台使用限制：把本 App 从“睡眠应用 / 深度睡眠应用”里移除，并在“应用省电”里把本 App 设为【不受限制】。\n2) 三星特有的大坑——通知类别：设置 → 通知 → 解锁背单词 → 通知类别（Notification categories，老版本叫“通知类型”）→ 点进“解锁背单词提醒”→ 确认重要程度为“紧急/高”，不要选“无声/最小化”。三星经常主开关开着但子类别被设成静音横幅，就会不弹顶部横幅。\n3) 若提示“后台弹出界面”受限，在权限里允许。',
    actions: ['batteryList', 'notify', 'appDetail'],
  },
  {
    cat: 'Pixel / 原生',
    q: 'Google Pixel / 类原生 Android（8~15）需要注意什么？',
    a: '1) Android 13（API 33）及以上：通知权限是运行时权限，首次打开 App 会弹授权框；如果当时点了拒绝，去“通知设置”手动开启。\n2) Android 14+：全屏通知（Full-screen intent）权限默认仅对少数应用开放，开启“全屏卡片模式”前需点“全屏通知设置”手动授予；未授予时系统只会显示普通横幅。\n3) 电池优化：设置 → 应用 → 解锁背单词 → 电池 → 选“无限制”。原生 Android 对 ACTION_USER_PRESENT 静态广播相对友好，一般不需要额外保活手段。',
    actions: ['notify', 'fullscreen', 'batteryIgnore'],
  },
  {
    cat: '亮屏 / 解锁',
    q: '“在亮屏时启动”和“解锁后弹出单词提醒”有什么区别？为什么亮屏模式有时会失效？',
    a: '这是安卓系统本身的限制：ACTION_SCREEN_ON（亮屏瞬间）系统禁止静态注册，只能由正在运行的 App 进程动态监听。只要 App 进程被系统清理或冻结，“亮屏时启动”就会失效。而“解锁后弹出”（ACTION_USER_PRESENT）做了静态注册 + 进程内动态监听双保险，即使进程被杀，解锁广播仍有机会拉起接收器。建议两个开关一起打开；两者共用 15 秒去抖，不会亮屏弹一次、解锁又弹一次。',
  },
  {
    cat: '通知按钮',
    q: '在通知弹窗点“记下了 / 生词本 / 收藏”后，为什么软件里没立刻看到变化？',
    a: '点击按钮后弹窗会立即关闭，学习动作先写入原生队列文件。分两种情况：\n① App 还在后台存活：原生层会实时通知 JS 落库（约 0.1~0.3 秒内完成），此时切回 App 就能看到进度和统计已更新。\n② App 进程已被系统彻底杀掉：JS 引擎此时不在运行，无法写 SQLite；队列文件会妥善保存在本地，下次你打开 App（或切回前台）时自动补记，且按唯一 ID 去重，绝不会重复计次。设置页的“处理结果”会显示按钮点击时间与词序号，可作为点击成功的凭据。',
  },
  {
    cat: '通知按钮',
    q: '通知上看不到三个交互按钮，只有文字？',
    a: '三种常见原因：① 设置页“通知弹窗交互按钮”开关被关了，重新打开后再触发一次。② 系统通知处于折叠态，按钮默认折叠在卡片底部——单指下拉展开这一条通知（或双指在通知上放大）就能看到【记下了】【生词本】【收藏】。③ 国产 ROM 的“经典通知样式”会隐藏第三方操作按钮，进入“通知设置”把样式改为“原生/默认样式”。',
    actions: ['notify'],
  },
  {
    cat: '全屏模式',
    q: '开了“全屏卡片模式”，解锁时却只出普通通知或横幅？',
    a: '从 Android 14 开始，系统默认收回普通应用的全屏通知权限（fullScreenIntent），未授权时系统会自动降级成普通高优先级横幅。请点下方“全屏通知设置”把“解锁背单词”的全屏通知权限打开。另外荣耀/小米等系统对锁屏直接弹 Activity 有额外限制，若只弹在锁屏界面底部横幅上，点一下通知正文就会打开单词卡片。还有：全屏 Intent 指向的就是 App 主页面，所以锁屏弹出后看到的是 App 内的单词卡片。',
    actions: ['fullscreen', 'notify'],
  },
  {
    cat: '频率限制',
    q: '连续锁屏解锁好几次，为什么只弹了一次？',
    a: 'App 内置了 15 秒最小间隔去抖（MIN_INTERVAL_MS = 15000）：距离上一次成功发出提醒不足 15 秒时，新的亮屏/解锁触发会被跳过，防止刚解锁玩几分钟手机、中途反复亮屏被连续轰炸。这是有意设计的防骚扰机制，不是故障。',
  },
  {
    cat: '发音问题',
    q: '单词没声音、发音慢、或者发音听起来不对？',
    a: '本版为纯自定义词库版，发音统一使用系统 TTS 语音引擎朗读（跟随上方“口音”选择 en-GB 英音或 en-US 美音），无需下载任何音频包。\n排查没声音：① 确认设置页“发音开关”已开；② 按音量键时看一下调节的是不是【媒体音量】（不是铃声音量）；③ 检查是否连了蓝牙耳机/音箱而声音输出到了别的设备。\n若 TTS 不发声或发音奇怪：安卓 TTS 取决于手机内置语音引擎（如 Google 语音服务引擎），请在系统“文字转语音(TTS)输出”设置里检查引擎是否安装、语音数据是否下载完整。',
  },
  {
    cat: '数据安全',
    q: '覆盖安装新版本会丢学习记录吗？卸载重装呢？',
    a: '只要【签名证书相同】，覆盖安装（直接安装新版 APK 覆盖旧版）会完整保留 SQLite 数据库（word-unlock.db）、学习进度、生词本、收藏和全部设置，通知按钮暂存的队列文件也会保留。但一旦【卸载 App】或在系统设置里【清除数据/清除存储】，所有学习记录与设置都会永久删除。注意：如果以后从 GitHub 下载别人打包的 APK，签名和本机调试签名不同，系统会拒绝直接覆盖安装，必须先卸载旧版才能装，请先确认是否需要保留进度！',
  },
  {
    cat: '闪退 / 异常',
    q: '打开 App 闪退、只闪一下“正在加载词库”就退出，或顶部出现黄色横幅？',
    a: '本版本内置了原生与 JS 双层异常拦截：大部分 JS 报错会被拦截成“运行异常诊断页”而不是直接闪退；原生启动崩溃会写入本地黑匣子日志（native_crash.log）。若下次能进入主界面但顶部有黄色“检测到上次运行有异常记录”横幅，点它即可查看完整错误堆栈，长按文字复制发给开发者定位。如果提示词表/数据库损坏，可先尝试重启手机后再打开；尽量不要直接点系统“清除数据”（会丢学习记录）。',
  },
  {
    cat: '自定义词库',
    q: '自定义词库怎么导入、手动加词，以及怎么只抽查某几个单词？',
    a: '打开底部「词库」Tab：\n① 手动加词：在“自定义单词和意思”里填单词和中文意思，可放进已有词库或新建词库。同库重名会自动更新意思。\n② 批量导入：点“批量导入词库”选 .txt/.csv/.json 文件或直接粘贴文本。支持“apple,苹果”“junk food 垃圾食品”“Tab 分隔”以及 JSON。解析后先看预览再确认导入；Excel 请先另存为 CSV(UTF-8) 或直接复制单元格粘贴。本 App 的所有词条均来自你的自定义词库，发音走系统 TTS。\n③ 抽查范围：词库页顶部可选“全部词库 / 按词库（多选几个库）/ 指定单词（手动勾选任意几个词，可配合搜索和全选筛选）”。所选范围若被删空会自动退回全部词库兜底，不会让卡片空白。',
  },
  {
    cat: '隐私与离线',
    q: 'App 会联网、上传我的学习数据或背单词记录吗？',
    a: '完全不会。App 为离线架构，没有任何网络请求、统计 SDK 或账号体系；本软件不内置任何词库，所有词条都由你自行录入或导入。持久化数据只有本机 SQLite（word-unlock.db）、原生 SharedPreferences 开关和私有目录下的词表/动作队列文件。申请的权限仅有：通知、全屏通知、请求忽略电池优化（均已明确屏蔽录音、通讯录、存储、悬浮窗等无关权限）。',
  },
  {
    cat: 'GitHub 自编译',
    q: '准备把源码传到 GitHub，或者自己重新打包，要注意什么？',
    a: '1) 原生代码在 plugins/android/*.kt，由 Expo Config Plugin（plugins/withUnlockWord.js）在 prebuild 时自动注入 android/ 目录，不要只手改 android/ 下的副本。\n2) .gitignore 已忽略 node_modules/、android/、.expo/ 和 *.keystore——个人签名私钥不要传到公开仓库。\n3) 只打 arm64-v8a（插件里 abiFilters 已限定，现代手机均兼容；老 32 位手机需自行加回 armeabi-v7a）。\n4) 离线构建若本地已预置 expo-sqlite 的 sqlite-amalgamation 压缩包，Gradle 需加 -x :expo-sqlite:downloadSQLite 跳过外网下载；国内网络构建慢可配阿里云 Maven 镜像。\n5) 若改了签名 keystore，APK 就无法覆盖安装 debug 签名旧版（见“数据安全”条目）。',
  },
];

function runFaqAction(a: FaqAction, onTest: () => void) {
  switch (a) {
    case 'autostart': return openAutostartSettings();
    case 'batteryList': return openBatteryOptimizationSettings();
    case 'batteryIgnore': return requestIgnoreBatteryOptimization();
    case 'notify': return openNotificationSettings();
    case 'appDetail': return openAppDetailsSettings();
    case 'fullscreen': return openFullScreenIntentSettings();
    case 'test': return onTest();
  }
}

const FAQ_ACTION_LABEL: Record<FaqAction, string> = {
  autostart: '去自启动管理',
  batteryList: '电池优化列表',
  batteryIgnore: '关闭电池优化',
  notify: '通知设置',
  appDetail: '应用详情页',
  fullscreen: '全屏通知设置',
  test: '发一条测试通知',
};

// ---------- 主设置页 ----------

export default function SettingsScreen({ settings, status, stats, audioStats, onChange, onRefreshStatus, onClearRecords }: Props) {
  const c = useTheme();
  const styles = useThemedStyles(createStyles);
  const { t, lang } = useI18n();
  const [openFaq, setOpenFaq] = useState<Record<number, boolean>>({});
  const openCount = FAQ_LIST.filter((_, i) => openFaq[i]).length;
  const toggleAllFaq = () => {
    if (openCount === FAQ_LIST.length) setOpenFaq({});
    else {
      const next: Record<number, boolean> = {};
      FAQ_LIST.forEach((_, i) => { next[i] = true; });
      setOpenFaq(next);
    }
  };

  useEffect(() => {
    onRefreshStatus();
  }, [onRefreshStatus]);

  const runTest = async () => {
    const res = await sendTestNotification();
    onRefreshStatus();
    Alert.alert(t('测试发送结果'), res.message);
  };

  const speed = settings.speechRate;
  const stepSpeed = (delta: number) => {
    const next = Math.round(Math.min(1.2, Math.max(0.6, speed + delta)) * 10) / 10;
    onChange({ speechRate: next });
  };

  const askNotificationPermission = async () => {
    if (!status.available) {
      Alert.alert(t('原生模块不可用'), t('当前不是 development build / APK 环境，无法请求通知权限。'));
      return;
    }
    await requestNotificationPermission();
    setTimeout(onRefreshStatus, 900);
  };

  const confirmClear = () => {
    Alert.alert(t('清空学习记录'), t('将删除所有学习进度、复习计划、收藏和“不认识”标记，设置项会保留。此操作不可恢复。'), [
      { text: t('取消'), style: 'cancel' },
      { text: t('清空'), style: 'destructive', onPress: () => onClearRecords() },
    ]);
  };

  const selectTheme = (id: ThemeId) => {
    onChange({ themeId: id });
  };

  return (
    <ScrollView style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Text style={styles.pageTitle}>{t('设置')}</Text>
      {!status.available ? (
        <View style={styles.warnBox}>
          <Text style={styles.warnTitle}>{t('原生解锁模块不可用（Expo Go 不支持）')}</Text>
          <Text style={styles.warnText}>
{t('解锁监听依赖 Android 原生广播接收器（ACTION_USER_PRESENT），Expo Go 无法加载自定义原生代码。请执行 npx expo prebuild 后运行 development build 或打包 APK；卡片、发音、生词本、复习调度在 Expo Go 中仍可使用。')}
          </Text>
        </View>
      ) : null}

      {/* ==================== 语言 ==================== */}
      <Text style={styles.sectionTitle}>{t('界面语言')}</Text>
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={[styles.rowLabel, { flex: 1 }]}>{t('界面语言')}</Text>
          <View style={styles.segment}>
            <Pressable onPress={() => onChange({ language: 'zh' })} style={[styles.segBtn, settings.language !== 'en' && styles.segOn]}>
              <Text style={[styles.segText, settings.language !== 'en' && styles.segTextOn]}>简体中文</Text>
            </Pressable>
            <Pressable onPress={() => onChange({ language: 'en' })} style={[styles.segBtn, settings.language === 'en' && styles.segOn]}>
              <Text style={[styles.segText, settings.language === 'en' && styles.segTextOn]}>English</Text>
            </Pressable>
          </View>
        </View>
        <Text style={styles.rowHint}>{t('切换后立即生效，同时改变解锁通知与按钮语言。')}</Text>
      </View>

      {/* ==================== 主题系统 ==================== */}
      <Text style={styles.sectionTitle}>{t('主题配色')}</Text>
      <View style={styles.card}>
        <View style={styles.presetGrid}>
          {THEME_PRESETS.map((p) => {
            const on = settings.themeId === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => selectTheme(p.id)}
                style={[styles.presetCard, on && styles.presetCardOn]}
              >
                <View style={[styles.presetSwatchRow, { borderColor: c.line }]}>
                  <View style={[styles.presetHalf, { backgroundColor: p.primary }]} />
                  <View style={[styles.presetHalf, { backgroundColor: p.accent }]} />
                </View>
                <Text style={styles.presetName}>{t(p.name)}</Text>
                <Text style={styles.presetSub}>{t(p.subName)}</Text>
                {on ? <Text style={styles.presetCheck}>{t('当前使用 ✓')}</Text> : null}
              </Pressable>
            );
          })}
        </View>

        <Pressable
          onPress={() => selectTheme('custom')}
          style={[styles.customThemeRow, settings.themeId === 'custom' && styles.presetCardOn]}
        >
          <View style={styles.customSwatchPair}>
            <View style={[styles.customSwatch, { backgroundColor: settings.customPrimary, borderColor: c.line }]} />
            <View style={[styles.customSwatchSmall, { backgroundColor: settings.customAccent, borderColor: c.line }]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.presetName}>{t('自定义主题')}</Text>
            <Text style={styles.presetSub}>{t('自由指定主色 {a} 与强调色 {b}', { a: settings.customPrimary, b: settings.customAccent })}</Text>
          </View>
          <Text style={styles.radioText}>{settings.themeId === 'custom' ? '●' : '○'}</Text>
        </Pressable>

        {settings.themeId === 'custom' ? (
          <View style={styles.customEditor}>
            <HexColorField
              label={t("主色（按钮 / 强调填充）")}
              value={settings.customPrimary}
              presets={PRIMARY_SWATCHES}
              onCommit={(hex) => onChange({ customPrimary: hex })}
            />
            <View style={styles.divider} />
            <HexColorField
              label={t("强调色（页面底色 / 辅助色）")}
              value={settings.customAccent}
              presets={ACCENT_SWATCHES}
              onCommit={(hex) => onChange({ customAccent: hex })}
            />
            <View style={styles.divider} />
            <ToggleRow
              label={t("深色底模式")}
              hint={t("关闭：强调色作浅色背景；开启：以主色压暗作深色背景，文字与按钮自动适配高对比度")}
              value={settings.customDark}
              onValueChange={(v) => onChange({ customDark: v })}
            />
            <View style={styles.btnRow}>
              <ActionButton
                label={t("恢复默认自定义色")}
                onPress={() => onChange({ customPrimary: '#3B82F6', customAccent: '#E0F2FE', customDark: false })}
              />
            </View>
          </View>
        ) : null}

        <Text style={styles.rowHint}>
          {t('提示：主题立即应用到 App 卡片、按钮、状态栏以及解锁通知的按钮/图标着色。若文字与主色太接近，App 会自动加深或提亮文字以保证可读性。')}
        </Text>
      </View>

      {/* ==================== 解锁提醒 ==================== */}
      <Text style={styles.sectionTitle}>{t('解锁提醒')}</Text>
      <View style={styles.card}>
        <ToggleRow
          label={t("解锁后弹出单词提醒")}
          hint={t("监听系统解锁广播，弹出通知或全屏卡片")}
          value={settings.unlockEnabled}
          onValueChange={(v) => onChange({ unlockEnabled: v })}
        />
        <View style={styles.divider} />
        <ToggleRow
          label={t("在亮屏时启动")}
          hint={t("点亮屏幕（还没解锁时）就弹出提醒，亮屏与解锁共用 15 秒去重不重复弹。注意：安卓只允许进程内监听亮屏广播，App 进程被系统杀掉后此项失效，需靠上面的解锁提醒兜底（建议两个都开）。")}
          value={settings.screenOnEnabled}
          onValueChange={(v) => onChange({ screenOnEnabled: v })}
        />
        <View style={styles.divider} />
        <ToggleRow
          label={t("全屏卡片模式")}
          hint={t("关闭 = 高优先级通知；开启 = 解锁时直接弹出全屏卡片（Android 14+ 需授予全屏通知权限）")}
          value={settings.fullscreen}
          onValueChange={(v) => onChange({ fullscreen: v })}
        />
        <View style={styles.divider} />
        <ToggleRow
          label={t("通知弹窗交互按钮")}
          hint={t("开启后通知底部显示【记下了】【生词本】【收藏】按钮。点一下弹窗立即关闭、不弹新词；学习记录会自动同步到 App（后台存活时实时落库，进程被杀时下次打开 App 自动补记）。")}
          value={settings.notifyActions}
          onValueChange={(v) => onChange({ notifyActions: v })}
        />
        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <Text style={styles.rowLabel}>{t('通知权限')}</Text>
          <Text style={[styles.statusValue, status.notificationsEnabled ? styles.ok : styles.bad]}>
            {status.notificationsEnabled ? t('已开启') : t('未开启')}
          </Text>
        </View>
        <View style={styles.btnRow}>
          <ActionButton label={t("请求通知权限")} onPress={askNotificationPermission} />
          <ActionButton label={t("通知设置")} onPress={openNotificationSettings} />
        </View>

        <View style={styles.divider} />
        <Text style={styles.rowLabel}>{t('解锁广播诊断')}</Text>
        <Text style={[styles.rowHint, { marginTop: 8 }]}>
          {t('上次收到解锁广播：{t}', { t: formatTime(status.lastTriggerAt, t('从未收到')) })}
        </Text>
        <Text style={styles.rowHint}>{t('处理结果：{r}', { r: status.lastResult || t('暂无记录（解锁过一次后会显示在这里）') })}</Text>
        <View style={styles.btnRow}>
          <ActionButton label={t("测试发一条解锁通知")} onPress={runTest} />
          <ActionButton label={t("刷新状态")} onPress={onRefreshStatus} />
        </View>
        <Text style={styles.rowHint}>
          {t('测试能收到但解锁收不到 → 系统没把解锁广播送进 App，需开自启动/后台活动并避免“强行停止”；测试也收不到 → 通知渠道或权限问题，请点“通知设置”检查“解锁背单词提醒”渠道。')}
        </Text>

        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <Text style={styles.rowLabel}>{t('电池优化')}</Text>
          <Text style={[styles.statusValue, status.ignoringBatteryOptimizations ? styles.ok : styles.bad]}>
            {status.ignoringBatteryOptimizations ? t('已忽略（推荐）') : t('仍受限制')}
          </Text>
        </View>
        <Text style={styles.rowHint}>
          {t('国产系统（MIUI/HyperOS、EMUI/HarmonyOS、MagicOS、ColorOS、OriginOS 等）会限制后台广播，建议关闭电池优化并允许自启动。')}
        </Text>
        <View style={styles.btnRow}>
          <ActionButton label={t("关闭电池优化")} onPress={requestIgnoreBatteryOptimization} />
          <ActionButton label={t("电池优化列表")} onPress={openBatteryOptimizationSettings} />
        </View>

        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <Text style={styles.rowLabel}>{t('全屏通知权限（Android 14+）')}</Text>
          <Text style={[styles.statusValue, status.fullScreenAllowed ? styles.ok : styles.bad]}>
            {status.fullScreenAllowed ? t('可用') : t('未授权')}
          </Text>
        </View>
        <View style={styles.btnRow}>
          <ActionButton label={t("全屏通知设置")} onPress={openFullScreenIntentSettings} />
        </View>

        <View style={styles.divider} />
        <Text style={styles.rowLabel}>{t('自启动 / 后台运行')}</Text>
        <Text style={styles.rowHint}>
          {t('荣耀 MagicOS：手机管家 → 应用启动管理 → 解锁背单词 → 关闭自动管理，把自启动、关联启动、后台活动三项全勾；耗电详情里允许后台运行。切勿在系统设置里点“强行停止”（停止后所有广播不再送达，需手动重开 App 恢复）。其他机型点下方按钮尝试跳转。')}
        </Text>
        <View style={styles.btnRow}>
          <ActionButton label={t("自启动管理")} onPress={openAutostartSettings} />
          <ActionButton label={t("应用详情页")} onPress={openAppDetailsSettings} />
        </View>
      </View>

      {/* ==================== 报词方式 ==================== */}
      <Text style={styles.sectionTitle}>{t('报词方式')}</Text>
      <View style={styles.card}>
        <Text style={styles.rowLabel}>{t('报词方式')}</Text>
        <View style={[styles.segment, styles.modeSegment]}>
          <Pressable
            onPress={() => onChange({ wordMode: 'due' })}
            style={[styles.segBtn, styles.modeBtn, settings.wordMode === 'due' && styles.segOn]}
          >
            <Text style={[styles.segText, settings.wordMode === 'due' && styles.segTextOn]}>{t('到期优先')}</Text>
          </Pressable>
          <Pressable
            onPress={() => onChange({ wordMode: 'new' })}
            style={[styles.segBtn, styles.modeBtn, settings.wordMode === 'new' && styles.segOn]}
          >
            <Text style={[styles.segText, settings.wordMode === 'new' && styles.segTextOn]}>{t('没背的')}</Text>
          </Pressable>
          <Pressable
            onPress={() => onChange({ wordMode: 'random' })}
            style={[styles.segBtn, styles.modeBtn, settings.wordMode === 'random' && styles.segOn]}
          >
            <Text style={[styles.segText, settings.wordMode === 'random' && styles.segTextOn]}>{t('随机抽查')}</Text>
          </Pressable>
        </View>
        <Text style={styles.rowHint}>
          {settings.wordMode === 'new'
            ? t('没背的：只抽还没背过的新词（尽量避开当前词）；抽查范围内全背过后自动转为随机抽查。')
            : settings.wordMode === 'random'
            ? t('随机抽查：从抽查范围内的全部词条里纯随机抽（不管背没背过、到没到期），自动避开刚出的词。')
            : t('到期优先（默认）：先出到期的复习词，没有到期词再出新词，都学完转随机。')}
        </Text>
        <Text style={styles.rowHint}>{t('App 内“认识 / 不认识 / 下一个”按这个方式取词；改动后立即生效。')}</Text>
        <Text style={styles.rowHint}>
          {t('当前抽查范围：{scope}（在底部「词库」Tab 可设置按词库或指定某几个单词抽查，也可导入自定义词库）。', { scope: describeScope(settings) })}
        </Text>
      </View>

      {/* ==================== 发音 ==================== */}
      <Text style={styles.sectionTitle}>{t('发音')}</Text>
      <View style={styles.card}>
        <ToggleRow label={t("发音开关")} hint={t("关闭后卡片与生词本都不再发音")} value={settings.speechEnabled} onValueChange={(v) => onChange({ speechEnabled: v })} />
        <View style={styles.divider} />
        <ToggleRow label={t("进入卡片自动发音")} hint={t("切换单词后自动读一遍（使用系统 TTS）")} value={settings.autoSpeak} onValueChange={(v) => onChange({ autoSpeak: v })} />
        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <Text style={styles.rowLabel}>{t('口音')}</Text>
          <View style={styles.segment}>
            <Pressable
              onPress={() => onChange({ accent: 'gb' })}
              style={[styles.segBtn, settings.accent === 'gb' && styles.segOn]}
            >
              <Text style={[styles.segText, settings.accent === 'gb' && styles.segTextOn]}>{t('英音')}</Text>
            </Pressable>
            <Pressable
              onPress={() => onChange({ accent: 'us' })}
              style={[styles.segBtn, settings.accent === 'us' && styles.segOn]}
            >
              <Text style={[styles.segText, settings.accent === 'us' && styles.segTextOn]}>{t('美音')}</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.divider} />
        <View style={styles.statusRow}>
          <View style={styles.rowText}>
            <Text style={styles.rowLabel}>{t('语速')}</Text>
            <Text style={styles.rowHint}>{t('当前 {r}x（0.6 ~ 1.2）', { r: speed.toFixed(1) })}</Text>
          </View>
          <View style={styles.stepper}>
            <Pressable onPress={() => stepSpeed(-0.1)} style={styles.stepBtn} disabled={speed <= 0.6}>
              <Text style={[styles.stepText, speed <= 0.6 && styles.disabledText]}>−</Text>
            </Pressable>
            <Text style={styles.stepValue}>{speed.toFixed(1)}</Text>
            <Pressable onPress={() => stepSpeed(0.1)} style={styles.stepBtn} disabled={speed >= 1.2}>
              <Text style={[styles.stepText, speed >= 1.2 && styles.disabledText]}>＋</Text>
            </Pressable>
          </View>
        </View>
        <View style={styles.divider} />
        <Text style={styles.rowHint}>
          {t('发音方式：系统 TTS 语音引擎（跟随上方口音选择英音 en-GB / 美音 en-US），离线可用，无需音频包。')}
        </Text>
      </View>

      {/* ==================== 常遇问题解答 ==================== */}
      <View style={styles.faqHeaderRow}>
        <Text style={[styles.sectionTitle, { marginTop: 12, marginBottom: 8 }]}>{t('常遇问题解答')}</Text>
        <Pressable onPress={toggleAllFaq} style={styles.faqToggleAll}>
          <Text style={styles.faqToggleAllText}>{openCount === FAQ_LIST.length ? t('全部收起') : t('全部展开')}</Text>
        </Pressable>
      </View>
      <View style={styles.card}>
        <Text style={[styles.rowHint, { marginTop: 0, marginBottom: 10 }]}>
          {t('覆盖荣耀/华为、小米/红米、OPPO/一加、vivo/iQOO、三星、Pixel/原生以及通知按钮、发音、数据与自编译等常见问题。点问题展开答案。')}
        </Text>
        {FAQ_LIST.map((item, i) => {
          const open = !!openFaq[i];
          const enItem = lang === 'en' ? FAQ_EN[i] : undefined;
          const vCat = enItem ? enItem.cat : item.cat;
          const vQ = enItem ? enItem.q : item.q;
          const vA = enItem ? enItem.a : item.a;
          return (
            <View key={i} style={[styles.faqItem, i > 0 && styles.faqItemBorder]}>
              <Pressable onPress={() => setOpenFaq((prev) => ({ ...prev, [i]: !prev[i] }))} style={styles.faqQRow}>
                <View style={styles.faqCatBadge}>
                  <Text style={styles.faqCatText}>{vCat}</Text>
                </View>
                <Text style={styles.faqQ}>{vQ}</Text>
                <Text style={styles.faqArrow}>{open ? '−' : '+'}</Text>
              </Pressable>
              {open ? (
                <View style={styles.faqABox}>
                  <Text selectable style={styles.faqA}>{vA}</Text>
                  {item.actions ? (
                    <View style={styles.btnRow}>
                      {item.actions.map((act) => (
                        <ActionButton key={act} label={t(FAQ_ACTION_LABEL[act])} onPress={() => runFaqAction(act, runTest)} />
                      ))}
                    </View>
                  ) : null}
                </View>
              ) : null}
            </View>
          );
        })}
      </View>

      {/* ==================== 免责声明 ==================== */}
      <Text style={styles.sectionTitle}>{t('免责声明')}</Text>
      <View style={styles.card}>
        <Text selectable style={styles.rowHint}>
          {lang === 'en' ? DISCLAIMER_EN : DISCLAIMER_ZH}
        </Text>
      </View>

      {/* ==================== 数据 ==================== */}
      <Text style={styles.sectionTitle}>{t('数据')}</Text>
      <View style={styles.card}>
        <Text style={styles.rowHint}>
{t('共 {total} 词 · 已学 {learned} · 待复习 {due} · 新词 {newCount} · 收藏 {fav} · 不认识 {strug}', { total: stats.total, learned: stats.learnedCount, due: stats.dueCount, newCount: stats.newCount, fav: stats.favoriteCount, strug: stats.strugglingCount })}
        </Text>
        <View style={styles.btnRow}>
          <ActionButton label={t("清空学习记录")} tone="danger" onPress={confirmClear} />
        </View>
        <Text style={styles.rowHint}>
          {t('所有数据只保存在本机 SQLite（word-unlock.db），App 不联网、不上传。当前版本 v1.3.5（纯自定义词库版，无内置词库与音频）。')}
        </Text>
      </View>
    </ScrollView>
  );
}

const createStyles = (c: Palette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    content: { padding: 16, paddingBottom: 40 },
    pageTitle: { fontSize: 22, fontWeight: '800', color: c.brandText, marginBottom: 10 },
    warnBox: {
      padding: 12,
      borderRadius: radius.md,
      backgroundColor: c.amberSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.amberLine,
      marginBottom: 14,
    },
    warnTitle: { fontSize: 13, fontWeight: '700', color: c.amber },
    warnText: { fontSize: 12, color: c.sub, marginTop: 5, lineHeight: 18 },
    sectionTitle: { fontSize: 13, fontWeight: '700', color: c.sub, marginTop: 12, marginBottom: 8, marginLeft: 2, letterSpacing: 0.5 },
    card: {
      backgroundColor: c.card,
      borderRadius: radius.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.line,
      padding: 14,
    },
    row: { flexDirection: 'row', alignItems: 'center' },
    rowText: { flex: 1, paddingRight: 10 },
    rowLabel: { fontSize: 15, color: c.ink, fontWeight: '600' },
    rowHint: { fontSize: 12, color: c.faint, marginTop: 8, lineHeight: 18 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: c.line, marginVertical: 12 },
    statusRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    statusValue: { fontSize: 13, fontWeight: '700' },
    ok: { color: c.green },
    bad: { color: c.red },
    btnRow: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, marginHorizontal: -4 },
    actionBtn: {
      paddingHorizontal: 14,
      paddingVertical: 9,
      borderRadius: radius.md,
      backgroundColor: c.brandSoft,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.brandSoftBorder,
      marginHorizontal: 4,
      marginBottom: 6,
    },
    actionText: { fontSize: 13, fontWeight: '700', color: c.brandText },
    actionDanger: { backgroundColor: c.redSoft, borderColor: c.redLine },
    actionDangerText: { color: c.red },
    pressed: { opacity: 0.7 },
    segment: { flexDirection: 'row', backgroundColor: c.segTrack, borderRadius: radius.pill, padding: 2 },
    modeSegment: { alignSelf: 'stretch', marginTop: 10 },
    modeBtn: { flex: 1, alignItems: 'center' },
    segBtn: { paddingHorizontal: 14, paddingVertical: 6, borderRadius: radius.pill },
    segOn: { backgroundColor: c.brand },
    segText: { fontSize: 13, color: c.sub, fontWeight: '600' },
    segTextOn: { color: c.onBrand },
    stepper: { flexDirection: 'row', alignItems: 'center' },
    stepBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: c.brandSoft,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepText: { fontSize: 18, fontWeight: '800', color: c.brandText, lineHeight: 20 },
    disabledText: { opacity: 0.35 },
    stepValue: { width: 44, textAlign: 'center', fontSize: 15, fontWeight: '700', color: c.ink },

    // 主题选择器样式
    presetGrid: { flexDirection: 'row', marginHorizontal: -4, marginBottom: 4 },
    presetCard: {
      flex: 1,
      marginHorizontal: 4,
      padding: 8,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: c.line,
      backgroundColor: c.cardSoft,
    },
    presetCardOn: { borderColor: c.brand, backgroundColor: c.brandSoft },
    presetSwatchRow: { flexDirection: 'row', height: 42, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 1 },
    presetHalf: { flex: 1 },
    presetName: { fontSize: 13, fontWeight: '800', color: c.ink, marginTop: 8 },
    presetSub: { fontSize: 10, color: c.sub, marginTop: 2, lineHeight: 14 },
    presetCheck: { fontSize: 10, fontWeight: '700', color: c.brandText, marginTop: 5 },
    customThemeRow: {
      flexDirection: 'row',
      alignItems: 'center',
      marginTop: 8,
      padding: 10,
      borderRadius: radius.md,
      borderWidth: 1.5,
      borderColor: c.line,
      backgroundColor: c.cardSoft,
    },
    customSwatchPair: { width: 40, height: 34, marginRight: 12 },
    customSwatch: { position: 'absolute', left: 0, top: 0, width: 28, height: 28, borderRadius: 14, borderWidth: 1 },
    customSwatchSmall: { position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, borderWidth: 1 },
    radioText: { fontSize: 20, color: c.brandText, marginLeft: 8 },
    customEditor: { marginTop: 10, paddingTop: 2 },
    hexRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    hexInputWrap: {
      flexDirection: 'row',
      alignItems: 'center',
      borderWidth: 1,
      borderColor: c.line,
      borderRadius: radius.sm,
      backgroundColor: c.cardSoft,
      paddingHorizontal: 8,
    },
    hexPreviewDot: { width: 18, height: 18, borderRadius: 9, borderWidth: 1, marginRight: 6 },
    hexInput: { width: 96, paddingVertical: 7, fontSize: 14, fontWeight: '700', color: c.ink, fontFamily: 'monospace' },
    swatchWrap: { flexDirection: 'row', flexWrap: 'wrap', marginTop: 10, marginLeft: -3 },
    swatch: { width: 26, height: 26, borderRadius: 13, marginHorizontal: 3, marginBottom: 6 },

    // FAQ 样式
    faqHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
    faqToggleAll: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.pill, backgroundColor: c.brandSoft },
    faqToggleAllText: { fontSize: 12, fontWeight: '700', color: c.brandText },
    faqItem: { paddingVertical: 10 },
    faqItemBorder: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: c.line },
    faqQRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' },
    faqCatBadge: {
      backgroundColor: c.brandSoft,
      borderRadius: radius.sm,
      paddingHorizontal: 6,
      paddingVertical: 3,
      marginRight: 8,
      marginBottom: 2,
    },
    faqCatText: { fontSize: 10, fontWeight: '700', color: c.brandText },
    faqQ: { flex: 1, fontSize: 14, fontWeight: '700', color: c.ink, lineHeight: 20 },
    faqArrow: { fontSize: 20, fontWeight: '700', color: c.brandText, marginLeft: 8 },
    faqABox: { marginTop: 8, backgroundColor: c.cardSoft, borderRadius: radius.sm, padding: 10 },
    faqA: { fontSize: 12.5, color: c.ink, lineHeight: 20 },
  });
