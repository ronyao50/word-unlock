/**
 * Expo Config Plugin：解锁弹单词所需的 Android 原生配置
 * 1) AndroidManifest：声明权限、静态注册 UnlockWordReceiver（监听 ACTION_USER_PRESENT）
 * 2) 复制 Kotlin 源码到 android/app/src/main/java/com/lb/wordunlock/
 * 3) MainApplication.kt：注册 UnlockWordPackage
 *
 * 仅在 npx expo prebuild / EAS Build / expo run:android 时生效；Expo Go 不会加载。
 */
const { withAndroidManifest, withDangerousMod, withMainApplication, withMainActivity, withAppBuildGradle, AndroidConfig } = require('expo/config-plugins');
const fs = require('fs');
const path = require('path');

const PACKAGE = 'com.lb.wordunlock';
const KT_FILES = ['UnlockWordModule.kt', 'UnlockWordPackage.kt', 'UnlockWordReceiver.kt', 'UnlockWordCrashLogger.kt'];
const PERMISSIONS = [
  'android.permission.POST_NOTIFICATIONS',
  'android.permission.USE_FULL_SCREEN_INTENT',
  'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
];

function withManifest(config) {
  return withAndroidManifest(config, (cfg) => {
    const modResults = cfg.modResults;
    const manifest = modResults.manifest;

    // 权限
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const name of PERMISSIONS) {
      if (!manifest['uses-permission'].some((p) => p && p.$ && p.$['android:name'] === name)) {
        manifest['uses-permission'].push({ $: { 'android:name': name } });
      }
    }

    // 静态注册广播接收器
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(modResults);
    app.receiver = app.receiver || [];
    const receiverName = `${PACKAGE}.UnlockWordReceiver`;
    if (!app.receiver.some((r) => r && r.$ && r.$['android:name'] === receiverName)) {
      app.receiver.push({
        $: {
          'android:name': receiverName,
          'android:enabled': 'true',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': 'android.intent.action.USER_PRESENT' } }],
          },
        ],
      });
    }
    return cfg;
  });
}

function withKotlinSources(config) {
  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const projectRoot = cfg.modRequest.projectRoot;
      const androidRoot = cfg.modRequest.platformProjectRoot;
      const srcDir = path.join(projectRoot, 'plugins', 'android');
      const dstDir = path.join(androidRoot, 'app', 'src', 'main', 'java', ...PACKAGE.split('.'));
      fs.mkdirSync(dstDir, { recursive: true });
      for (const file of KT_FILES) {
        const from = path.join(srcDir, file);
        const to = path.join(dstDir, file);
        fs.copyFileSync(from, to);
      }
      return cfg;
    },
  ]);
}

function withNativePackage(config) {
  return withMainApplication(config, (cfg) => {
    let contents = cfg.modResults.contents;
    if (!contents.includes('add(UnlockWordPackage())')) {
      const marker = 'PackageList(this).packages.apply {';
      if (contents.includes(marker)) {
        contents = contents.replace(marker, `${marker}\n              add(UnlockWordPackage())`);
      } else if (contents.includes('PackageList(this).packages')) {
        contents = contents.replace(
          /PackageList\(this\)\.packages(?![\s\S]*add\(UnlockWordPackage\(\)\))/,
          'PackageList(this).packages.apply { add(UnlockWordPackage()) }'
        );
      } else {
        console.warn('[withUnlockWord] 未找到 PackageList(this).packages 注入点，请手动在 MainApplication 里 add(UnlockWordPackage())');
      }
    }
    if (!contents.includes('UnlockWordCrashLogger.install')) {
      contents = contents.replace(
        /override fun onCreate\(\)\s*\{\s*super\.onCreate\(\)/,
        'override fun onCreate() {\n    UnlockWordCrashLogger.install(this)\n    super.onCreate()'
      );
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
}

/**
 * 仅打包 arm64-v8a，APK 体积从 ~75MB 降到 ~35MB。
 * 如需兼容 32 位老机型，把 abiFilters 改为 "arm64-v8a", "armeabi-v7a"。
 */
function withArm64Only(config) {
  return withAppBuildGradle(config, (cfg) => {
    if (cfg.modResults.language !== 'groovy') return cfg;
    let contents = cfg.modResults.contents;
    if (!contents.includes('unlock-word-abi-filter')) {
      contents =
        contents.trimEnd() +
        `\n\n// unlock-word-abi-filter: 只保留 arm64-v8a（修改此处可加入 armeabi-v7a）\n` +
        `android {\n    defaultConfig {\n        ndk {\n            abiFilters "arm64-v8a"\n        }\n    }\n}\n`;
      cfg.modResults.contents = contents;
    }
    return cfg;
  });
}

function withShowOnLockScreen(config) {
  return withMainActivity(config, (cfg) => {
    if (cfg.modResults.language !== 'kt') return cfg;
    let contents = cfg.modResults.contents;
    if (!contents.includes('unlock-word-show-when-locked')) {
      const marker = 'super.onCreate(null)';
      if (contents.includes(marker)) {
        contents = contents.replace(
          marker,
          `${marker}\n\n    // unlock-word-show-when-locked\n    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {\n      setShowWhenLocked(true)\n      setTurnScreenOn(true)\n    } else {\n      @Suppress("DEPRECATION")\n      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or android.view.WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON)\n    }`
        );
      }
    }
    // 点击通知正文拉起 App 时标记 pending_open，JS 端消费后自动切到单词卡片页
    if (!contents.includes('unlock-word-pending-on-intent')) {
      const handleSnippet = '\n\n    // unlock-word-pending-on-intent\n    if (intent?.getBooleanExtra("from_unlock", false) == true) {\n      getSharedPreferences("unlock_word_prefs", 0).edit().putBoolean("pending_open", true).apply()\n    }';
      contents = contents.replace('super.onCreate(null)', 'super.onCreate(null)' + handleSnippet);
      if (!contents.includes('override fun onNewIntent(')) {
        const onNewIntentFun = `\n  override fun onNewIntent(intent: Intent?) {\n    super.onNewIntent(intent)\n    setIntent(intent)\n    if (intent?.getBooleanExtra("from_unlock", false) == true) {\n      getSharedPreferences("unlock_word_prefs", 0).edit().putBoolean("pending_open", true).apply()\n    }\n  }\n`;
        contents = contents.replace('\n  override fun getMainComponentName()', onNewIntentFun + '\n  override fun getMainComponentName()');
      }
      if (!contents.includes('import android.content.Intent')) {
        contents = contents.replace(/^(package [^\n]+\n)/m, '$1import android.content.Intent\n');
      }
    }
    cfg.modResults.contents = contents;
    return cfg;
  });
}

module.exports = function withUnlockWord(config) {
  config = withManifest(config);
  config = withKotlinSources(config);
  config = withNativePackage(config);
  config = withShowOnLockScreen(config);
  config = withArm64Only(config);
  return config;
};
