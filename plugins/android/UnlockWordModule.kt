package com.lb.wordunlock

import android.Manifest
import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.modules.core.DeviceEventManagerModule
import java.lang.ref.WeakReference
import java.io.File

/**
 * 原生模块 UnlockWord：
 *  - 给 JS 提供：同步快照/开关、消费“从解锁通知进入”标记、查询权限状态、跳转各类系统设置页
 */
class UnlockWordModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {

    override fun getName(): String = "UnlockWord"

    private val prefs
        get() = ctx.getSharedPreferences(UnlockWordReceiver.PREFS, Context.MODE_PRIVATE)

    private var dynReceiver: BroadcastReceiver? = null

    init {
        activeInstance = WeakReference(this)
        try { UnlockWordCrashLogger.install(ctx) } catch (_: Throwable) {}
        try { UnlockWordReceiver.ensureChannel(ctx) } catch (_: Throwable) {}
        try { registerDynamicReceiver() } catch (_: Throwable) {}
    }

    /** 进程存活期间的动态接收器双保险（静态接收器被国产 ROM 拦截时兜底） */
    private fun registerDynamicReceiver() {
        if (dynReceiver != null) return
        try {
            val br = object : BroadcastReceiver() {
                override fun onReceive(context: Context, intent: Intent?) {
                    val action = intent?.action ?: return
                    val p = context.getSharedPreferences(UnlockWordReceiver.PREFS, Context.MODE_PRIVATE)
                    if (action == Intent.ACTION_SCREEN_ON) {
                        // 亮屏触发由独立开关控制，且只能进程内动态接收（系统不允许 Manifest 注册 SCREEN_ON）
                        if (p.getBoolean(UnlockWordReceiver.KEY_SCREEN_ON, false)) {
                            UnlockWordReceiver.handleUnlock(context, "亮屏瞬间", true)
                        }
                    } else if (action == Intent.ACTION_USER_PRESENT) {
                        UnlockWordReceiver.handleUnlock(context, "进程内解锁监听")
                    }
                }
            }
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_USER_PRESENT)
                addAction(Intent.ACTION_SCREEN_ON)
            }
            ContextCompat.registerReceiver(
                ctx,
                br,
                filter,
                ContextCompat.RECEIVER_EXPORTED
            )
            dynReceiver = br
        } catch (_: Exception) {
        }
    }

    override fun invalidate() {
        if (activeInstance?.get() === this) activeInstance = null
        try {
            dynReceiver?.let { ctx.unregisterReceiver(it) }
        } catch (_: Exception) {
        }
        dynReceiver = null
        super.invalidate()
    }

    @ReactMethod
    fun setSnapshot(json: String?) {
        prefs.edit().putString(UnlockWordReceiver.KEY_SNAPSHOT, json ?: "").apply()
    }

    @ReactMethod
    fun setNotificationColor(hex: String?) {
        try {
            val clean = hex?.trim().orEmpty()
            android.graphics.Color.parseColor(clean)
            prefs.edit().putString(UnlockWordReceiver.KEY_THEME_COLOR, clean).apply()
        } catch (_: Throwable) {
        }
    }

    @ReactMethod
    fun setEnabled(enabled: Boolean?, fullscreen: Boolean?, screenOn: Boolean?, notifyActions: Boolean?, wordMode: String?) {
        try {
            prefs.edit()
                .putBoolean(UnlockWordReceiver.KEY_ENABLED, enabled ?: true)
                .putBoolean(UnlockWordReceiver.KEY_FULLSCREEN, fullscreen ?: false)
                .putBoolean(UnlockWordReceiver.KEY_SCREEN_ON, screenOn ?: false)
                .putBoolean(UnlockWordReceiver.KEY_NOTIFY_ACTIONS, notifyActions ?: true)
                .putString(UnlockWordReceiver.KEY_WORD_MODE, wordMode ?: "due")
                .apply()
        } catch (_: Throwable) {
        }
    }

    /**
     * 词表快照写入独立文件（filesDir/word_list_snapshot.json），不再塞进 SharedPreferences，
     * 避免超大字符串撑大 XML 导致每次 apply() 全量序列化阻塞。
     */
    @ReactMethod
    fun setWordList(json: String?) {
        try {
            val f = File(ctx.filesDir, "word_list_snapshot.json")
            val tmp = File(ctx.filesDir, "word_list_snapshot.json.tmp")
            tmp.writeText(json ?: "[]", Charsets.UTF_8)
            if (f.exists()) f.delete()
            tmp.renameTo(f)
            // 清掉历史版本存在 SharedPreferences 里的大字符串
            if (prefs.contains(UnlockWordReceiver.KEY_WORDS_JSON)) {
                prefs.edit().remove(UnlockWordReceiver.KEY_WORDS_JSON).apply()
            }
        } catch (_: Throwable) {
        }
    }

    @ReactMethod
    fun getCrashLogs(promise: Promise) {
        try {
            val (nativeLog, jsLog) = UnlockWordCrashLogger.readLogs(ctx)
            val m = Arguments.createMap()
            m.putString("nativeLog", nativeLog)
            m.putString("jsLog", jsLog)
            promise.resolve(m)
        } catch (e: Throwable) {
            promise.reject("crash_log_read", e)
        }
    }

    @ReactMethod
    fun clearCrashLogs() {
        try { UnlockWordCrashLogger.clearLogs(ctx) } catch (_: Throwable) {}
    }

    @ReactMethod
    fun saveJsCrash(text: String?) {
        try { UnlockWordCrashLogger.appendJsError(ctx, text) } catch (_: Throwable) {}
    }

    @ReactMethod
    fun consumePendingOpen(promise: Promise) {
        try {
            val pending = prefs.getBoolean(UnlockWordReceiver.KEY_PENDING_OPEN, false)
            if (pending) {
                prefs.edit().putBoolean(UnlockWordReceiver.KEY_PENDING_OPEN, false).apply()
            }
            promise.resolve(pending)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        try {
            val nm = ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            val pm = ctx.getSystemService(Context.POWER_SERVICE) as PowerManager
            val result = Arguments.createMap()
            result.putBoolean("notificationsEnabled", NotificationManagerCompat.from(ctx).areNotificationsEnabled())
            result.putBoolean("ignoringBatteryOptimizations", pm.isIgnoringBatteryOptimizations(ctx.packageName))
            result.putBoolean(
                "fullScreenAllowed",
                if (Build.VERSION.SDK_INT >= 34) nm.canUseFullScreenIntent() else true
            )
            result.putDouble("lastTriggerAt", prefs.getLong(UnlockWordReceiver.KEY_LAST_TRIGGER_AT, 0L).toDouble())
            result.putString("lastResult", prefs.getString(UnlockWordReceiver.KEY_LAST_RESULT, "") ?: "")
            result.putDouble("lastTestAt", prefs.getLong(UnlockWordReceiver.KEY_LAST_TEST_AT, 0L).toDouble())
            result.putString("lastTestResult", prefs.getString(UnlockWordReceiver.KEY_LAST_TEST_RESULT, "") ?: "")
            promise.resolve(result)
        } catch (e: Exception) {
            promise.reject("status_error", e)
        }
    }

    @ReactMethod
    fun requestNotificationPermission(promise: Promise) {
        try {
            if (Build.VERSION.SDK_INT < 33) {
                promise.resolve(true)
                return
            }
            val activity = currentActivity
            if (activity == null) {
                promise.resolve(false)
                return
            }
            val granted = ContextCompat.checkSelfPermission(
                ctx,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (granted) {
                promise.resolve(true)
                return
            }
            ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 4211)
            // 系统弹窗为异步结果，JS 侧稍后通过 getStatus() 重新查询
            promise.resolve(false)
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    private fun startSafely(intent: Intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
        } catch (_: Exception) {
            openAppDetails()
        }
    }

    @ReactMethod
    fun openAppDetailsSettings() {
        openAppDetails()
    }

    private fun openAppDetails() {
        try {
            val intent = Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", ctx.packageName, null)
            ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            ctx.startActivity(intent)
        } catch (_: Exception) {
        }
    }

    @ReactMethod
    fun openNotificationSettings() {
        try {
            val intent = Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                putExtra(Settings.EXTRA_APP_PACKAGE, ctx.packageName)
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            ctx.startActivity(intent)
        } catch (_: Exception) {
            openAppDetails()
        }
    }

    @ReactMethod
    fun openBatteryOptimizationSettings() {
        startSafely(Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS))
    }

    @ReactMethod
    fun requestIgnoreBatteryOptimization() {
        try {
            val intent = Intent(
                Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:${ctx.packageName}")
            )
            ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        } catch (_: Exception) {
            openBatteryOptimizationSettings()
        }
    }

    @ReactMethod
    fun openFullScreenIntentSettings() {
        if (Build.VERSION.SDK_INT >= 34) {
            try {
                val intent = Intent(
                    Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT,
                    Uri.parse("package:${ctx.packageName}")
                )
                ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                return
            } catch (_: Exception) {
            }
        }
        openNotificationSettings()
    }

    @ReactMethod
    fun openAutostartSettings() {
        // 常见国产 ROM 的自启动管理页；逐个尝试，命中即打开，全部失败则退回应用详情
        val candidates = listOf(
            "com.hihonor.systemmanager" to "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.hihonor.systemmanager" to "com.hihonor.systemmanager.optimize.process.ProtectActivity",
            "com.miui.securitycenter" to "com.miui.permcenter.autostart.AutoStartManagementActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.huawei.systemmanager" to "com.huawei.systemmanager.optimize.process.ProtectActivity",
            "com.honor.systemmanager" to "com.honor.systemmanager.startupmgr.ui.StartupNormalAppListActivity",
            "com.vivo.permissionmanager" to "com.vivo.permissionmanager.activity.BgStartUpManagerActivity",
            "com.iqoo.secure" to "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager",
            "com.oppo.safe" to "com.oppo.safe.permission.startup.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.StartupAppListActivity",
            "com.coloros.safecenter" to "com.coloros.safecenter.permission.startup.FakeActivityStartup",
            "com.oneplus.security" to "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity",
            "com.samsung.android.lool" to "com.samsung.android.sm.ui.battery.BatteryActivity",
            "com.meizu.safe" to "com.meizu.safe.security.SHOW_APPSEC",
        )
        for ((pkg, cls) in candidates) {
            try {
                val intent = Intent().setClassName(pkg, cls)
                if (intent.resolveActivity(ctx.packageManager) != null) {
                    ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
                    return
                }
            } catch (_: Exception) {
            }
        }
        openAppDetails()
    }

    @ReactMethod
    fun ensureChannel() {
        UnlockWordReceiver.ensureChannel(ctx)
    }

    /** 立即发一条测试通知（不受开关与去抖限制），用于区分“通知链路坏了”还是“解锁广播没收到” */
    @ReactMethod
    fun sendTestNotification(promise: Promise) {
        val now = System.currentTimeMillis()
        try {
            val mode = UnlockWordReceiver.postNotification(ctx, isTest = true)
            val msg = "测试通知发送成功（$mode）。若当前亮屏且未看到横幅，请下拉通知栏查看“解锁背单词提醒”。"
            prefs.edit()
                .putLong(UnlockWordReceiver.KEY_LAST_TEST_AT, now)
                .putString(UnlockWordReceiver.KEY_LAST_TEST_RESULT, msg)
                .apply()
            val map = Arguments.createMap()
            map.putBoolean("ok", true)
            map.putString("message", msg)
            promise.resolve(map)
        } catch (e: Exception) {
            val msg = "测试通知发送失败：${e.javaClass.simpleName} ${e.message}"
            prefs.edit()
                .putLong(UnlockWordReceiver.KEY_LAST_TEST_AT, now)
                .putString(UnlockWordReceiver.KEY_LAST_TEST_RESULT, msg)
                .apply()
            val map = Arguments.createMap()
            map.putBoolean("ok", false)
            map.putString("message", msg)
            promise.resolve(map)
        }
    }

    @ReactMethod
    fun setUiLanguage(lang: String?) {
        try {
            val v = if (lang == "en") "en" else "zh"
            prefs.edit().putString(UnlockWordReceiver.KEY_UI_LANG, v).apply()
        } catch (_: Throwable) {
        }
    }

    companion object {
        private var activeInstance: WeakReference<UnlockWordModule>? = null

        /** 通知按钮点击后调用：若 JS 引擎存活则发事件触发 JS 消费动作队列 */
        fun emitReviewActionToJs() {
            val inst = activeInstance?.get() ?: return
            try {
                if (inst.ctx.hasActiveCatalystInstance()) {
                    inst.ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                        .emit("UnlockWordReviewAction", Arguments.createMap())
                }
            } catch (_: Throwable) {
            }
        }
    }

    /** 读取并清空通知按钮产生的待处理动作队列（返回 JSON 字符串数组，由 JS 统一解析去重落库） */
    @ReactMethod
    fun consumePendingActions(promise: Promise) {
        try {
            val lines = UnlockWordReceiver.drainActionQueue(ctx)
            val arr = Arguments.createArray()
            for (line in lines) arr.pushString(line)
            promise.resolve(arr)
        } catch (e: Throwable) {
            promise.reject("drain_actions_error", e)
        }
    }
}
