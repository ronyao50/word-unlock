package com.lb.wordunlock

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import org.json.JSONArray
import org.json.JSONObject
import java.io.File

/**
 * 解锁广播接收器 + 通知交互按钮接收器（同一个类同时处理两类 Intent）。
 * - 监听 ACTION_USER_PRESENT（静态注册）
 * - 处理通知按钮自定义 Action（显式 Intent，无需额外 Manifest 注册）
 * - 通知按钮点击后立即关闭通知，动作进入队列由 JS expo-sqlite 统一落库（防双引擎冲突）
 */
class UnlockWordReceiver : BroadcastReceiver() {

    data class NativeWord(val idx: Int, val word: String, val ipa: String, val meaning: String)

    companion object {
        const val PREFS = "unlock_word_prefs"
        const val KEY_ENABLED = "enabled"
        const val KEY_SCREEN_ON = "screen_on"
        const val KEY_FULLSCREEN = "fullscreen"
        const val KEY_NOTIFY_ACTIONS = "notify_actions"
        const val KEY_WORD_MODE = "word_mode"
        const val KEY_WORDS_JSON = "words_json"
        const val KEY_SNAPSHOT = "snapshot"
        const val KEY_THEME_COLOR = "theme_color"
        const val KEY_UI_LANG = "ui_lang"
        const val DEFAULT_THEME_COLOR = "#1867B8"
        const val KEY_PENDING_OPEN = "pending_open"
        const val KEY_LAST_NOTIFY = "last_notify_at"
        const val KEY_LAST_TRIGGER_AT = "last_trigger_at"
        const val KEY_LAST_RESULT = "last_result"
        const val KEY_LAST_TEST_AT = "last_test_at"
        const val KEY_LAST_TEST_RESULT = "last_test_result"
        const val CHANNEL_ID = "unlock_word"
        const val NOTIFICATION_ID = 5201
        const val MIN_INTERVAL_MS = 15_000L

        // 通知按钮 Action
        const val ACTION_KNOWN = "com.lb.wordunlock.NOTIFY_KNOWN"
        const val ACTION_UNKNOWN = "com.lb.wordunlock.NOTIFY_UNKNOWN"
        const val ACTION_FAV = "com.lb.wordunlock.NOTIFY_FAV"
        const val EXTRA_IDX = "extra_idx"

        val INTERVAL_DAYS = intArrayOf(1, 2, 4, 7, 15, 30)
        const val DAY_MS = 24L * 60 * 60 * 1000
        const val RELEARN_DELAY_MS = 10L * 60 * 1000

        @JvmStatic
        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < 26) return
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
            if (nm.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(
                CHANNEL_ID,
                "解锁背单词提醒",
                NotificationManager.IMPORTANCE_HIGH
            )
            channel.description = "手机解锁后的单词复习提醒"
            channel.lockscreenVisibility = android.app.Notification.VISIBILITY_PUBLIC
            channel.enableVibration(true)
            nm.createNotificationChannel(channel)
        }

        @JvmStatic
        @Synchronized
        fun handleUnlock(context: Context, source: String, isScreenOn: Boolean = false): String {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val now = System.currentTimeMillis()
            prefs.edit()
                .putLong(KEY_LAST_TRIGGER_AT, now)
                .putString(KEY_LAST_RESULT, "已收到触发（$source），处理中…")
                .apply()

            val switchOn = if (isScreenOn) prefs.getBoolean(KEY_SCREEN_ON, false) else prefs.getBoolean(KEY_ENABLED, true)
            val result = when {
                !switchOn -> "收到触发（$source），但对应开关已关闭，未发通知"
                now - prefs.getLong(KEY_LAST_NOTIFY, 0L) < MIN_INTERVAL_MS -> "收到触发（$source），15 秒内已弹过，去抖跳过"
                else -> {
                    try {
                        val mode = postNotification(context, isTest = false)
                        prefs.edit()
                            .putLong(KEY_LAST_NOTIFY, now)
                            .putBoolean(KEY_PENDING_OPEN, true)
                            .apply()
                        "提醒已发出（$mode，来源：$source）"
                    } catch (e: Exception) {
                        "收到触发（$source），但发通知异常：${e.javaClass.simpleName} ${e.message}"
                    }
                }
            }
            prefs.edit().putString(KEY_LAST_RESULT, result).apply()
            return result
        }

        // ---------- 词库与本地 SQLite 读写（供通知按钮使用） ----------

        private fun loadWordList(context: Context, prefs: android.content.SharedPreferences): List<NativeWord> {
            return try {
                val f = File(context.filesDir, "word_list_snapshot.json")
                val raw = if (f.exists()) f.readText(Charsets.UTF_8) else (prefs.getString(KEY_WORDS_JSON, "") ?: "")
                if (raw.isEmpty()) return emptyList()
                val arr = JSONArray(raw)
                val list = ArrayList<NativeWord>(arr.length())
                for (i in 0 until arr.length()) {
                    val o = arr.optJSONObject(i) ?: continue
                    list.add(NativeWord(o.optInt("i"), o.optString("w"), o.optString("p"), o.optString("m")))
                }
                list
            } catch (_: Throwable) {
                emptyList()
            }
        }

        /** 通知底部交互按钮入口 */
        /**
         * 通知按钮处理（v1.3.2 起）：
         * 1) 立即取消当前通知（弹窗直接消失，不再原地翻下一词、也不强拉全屏）
         * 2) 动作写入私有队列文件 pending_review_actions.jsonl（原生独占写）
         * 3) 若 App 进程内 JS 引擎存活则发事件唤醒 JS 立即消费队列
         *    实际数据库写入统一由 JS 的 expo-sqlite 执行（避免 Java SQLite 与 expo-sqlite 双引擎 WAL 冲突导致读不到）
         */
        private fun handleNotifyAction(context: Context, intent: Intent) {
            val action = intent.action ?: return
            val idx = intent.getIntExtra(EXTRA_IDX, -1)
            if (idx < 0) return
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            try {
                // 立即撤掉通知（含全屏 intent 关联的通知），让用户看到弹窗直接消失
                try { NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID) } catch (_: Throwable) {}

                val enUi = prefs.getString(KEY_UI_LANG, "zh") == "en"
                val desc = when (action) {
                    ACTION_KNOWN -> if (enUi) "Got it" else "记下了"
                    ACTION_UNKNOWN -> if (enUi) "Added to wordbook" else "已加入生词本"
                    ACTION_FAV -> if (enUi) "Starred" else "已收藏"
                    else -> if (enUi) "Processed" else "已处理"
                }
                val id = "${System.currentTimeMillis()}_${(100000..999999).random()}"
                val kind = when (action) {
                    ACTION_KNOWN -> "known"
                    ACTION_UNKNOWN -> "unknown"
                    ACTION_FAV -> "favorite"
                    else -> "known"
                }
                val obj = JSONObject()
                obj.put("id", id)
                obj.put("kind", kind)
                obj.put("idx", idx)
                synchronized(actionFileLock) {
                    appendActionLine(File(context.filesDir, ACTION_QUEUE_FILE), obj.toString())
                }
                prefs.edit().putString(KEY_LAST_RESULT, if (enUi) "Action button: tapped $desc (#$idx), popup closed; record syncs on next app sync" else "通知按钮：已点击“$desc”（第 $idx 词），弹窗已关闭，学习记录同步到软件后生效").apply()

                // 尝试实时通知 App 内 JS 立即消费队列
                try { UnlockWordModule.emitReviewActionToJs() } catch (_: Throwable) {}
            } catch (t: Throwable) {
                try { prefs.edit().putString(KEY_LAST_RESULT, "通知按钮处理异常：${t.message}").apply() } catch (_: Throwable) {}
            }
        }

        private val actionFileLock = Any()
        const val ACTION_QUEUE_FILE = "pending_review_actions.jsonl"

        private fun appendActionLine(file: File, line: String) {
            try {
                if (file.exists() && file.length() > 200 * 1024) file.delete()
                java.io.FileOutputStream(file, true).use { fos ->
                    fos.write((line + "\n").toByteArray(Charsets.UTF_8))
                    fos.fd.sync()
                }
            } catch (_: Throwable) {
            }
        }

        /** 读取并清空待处理动作队列（由 UnlockWordModule 暴露给 JS 消费） */
        fun drainActionQueue(context: Context): List<String> {
            synchronized(actionFileLock) {
                val f = File(context.filesDir, ACTION_QUEUE_FILE)
                if (!f.exists()) return emptyList()
                return try {
                    val lines = f.readLines(Charsets.UTF_8).map { it.trim() }.filter { it.isNotEmpty() }
                    f.delete()
                    lines
                } catch (_: Throwable) {
                    emptyList()
                }
            }
        }

        private fun resolveThemeColor(prefs: android.content.SharedPreferences): Int {
            val fallback = android.graphics.Color.parseColor(DEFAULT_THEME_COLOR)
            return try {
                val raw = prefs.getString(KEY_THEME_COLOR, DEFAULT_THEME_COLOR) ?: DEFAULT_THEME_COLOR
                android.graphics.Color.parseColor(raw)
            } catch (_: Throwable) {
                fallback
            }
        }

        /** 构建并发送单词通知；overrideWord / overrideWordIdx 用于按钮作答后原地更新为下一词。 */
        @JvmStatic
        fun postNotification(
            context: Context,
            isTest: Boolean,
            overrideWord: NativeWord? = null,
            overrideWordIdx: Int? = null,
            note: String? = null,
            onlyAlertOnce: Boolean = false,
            hideActions: Boolean = false
        ): String {
            val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val fullscreen = prefs.getBoolean(KEY_FULLSCREEN, false)
            val enUi = prefs.getString(KEY_UI_LANG, "zh") == "en"

            var idx = -1
            var title = if (enUi) "Time for a word" else "该复习单词了"
            var wordLine = if (enUi) "Unlocked! Tap to learn a word" else "解锁成功，点开背一个词"
            var extra = ""

            if (overrideWord != null) {
                idx = overrideWord.idx
                title = overrideWord.word
                wordLine = listOf(overrideWord.ipa, overrideWord.meaning).filter { it.isNotEmpty() }.joinToString("  ")
                extra = if (enUi) "Answer from notification · tap to open" else "通知按钮直接作答 · 或点卡片看详情"
            } else if (overrideWordIdx != null) {
                idx = overrideWordIdx
                val found = loadWordList(context, prefs).firstOrNull { it.idx == overrideWordIdx }
                if (found != null) {
                    title = found.word
                    wordLine = listOf(found.ipa, found.meaning).filter { it.isNotEmpty() }.joinToString("  ")
                }
            } else {
                val snapshotRaw = prefs.getString(KEY_SNAPSHOT, "") ?: ""
                try {
                    if (snapshotRaw.isNotEmpty()) {
                        val o = JSONObject(snapshotRaw)
                        val word = o.optString("word", "")
                        val ipa = o.optString("ipa", "")
                        val meaning = o.optString("meaning", "")
                        val due = o.optInt("dueCount", 0)
                        val newCount = o.optInt("newCount", 0)
                        idx = o.optInt("idx", -1)
                        if (word.isNotEmpty()) {
                            title = word
                            wordLine = listOf(ipa, meaning).filter { it.isNotEmpty() }.joinToString("  ")
                            extra = when {
                                due > 0 -> if (enUi) "$due words to review" else "待复习 ${due} 词"
                                newCount > 0 -> if (enUi) "$newCount new words" else "新词 ${newCount} 词"
                                else -> if (enUi) "Review practice" else "巩固练习"
                            }
                        }
                    }
                } catch (_: Exception) {
                }
            }

            if (isTest) title = (if (enUi) "[Test] " else "【测试】") + title

            ensureChannel(context)

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("from_unlock", true)
            }
            val contentIntent = PendingIntent.getActivity(
                context,
                if (isTest) 1002 else 1001,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
            )

            val bigLines = ArrayList<String>()
            if (!note.isNullOrEmpty()) bigLines.add(note)
            if (wordLine.isNotEmpty()) bigLines.add(wordLine)
            if (extra.isNotEmpty() && note == null) bigLines.add("$extra · " + (if (enUi) "Tap to start" else "点击开始"))
            val bigText = bigLines.joinToString("\n")

            val builder = NotificationCompat.Builder(context, CHANNEL_ID)
                .setSmallIcon(context.applicationInfo.icon)
                .setColor(resolveThemeColor(prefs))
                .setColorized(false)
                .setContentTitle(title)
                .setContentText(if (note != null) "$note · $title" else wordLine.replace("\n", " "))
                .setStyle(NotificationCompat.BigTextStyle().bigText(bigText))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_REMINDER)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setAutoCancel(true)
                .setOnlyAlertOnce(onlyAlertOnce)
                .setContentIntent(contentIntent)

            if (prefs.getBoolean(KEY_NOTIFY_ACTIONS, true) && !hideActions && idx >= 0) {
                val knownPi = PendingIntent.getBroadcast(
                    context, 2001,
                    Intent(context, UnlockWordReceiver::class.java).setAction(ACTION_KNOWN).putExtra(EXTRA_IDX, idx),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val unknownPi = PendingIntent.getBroadcast(
                    context, 2002,
                    Intent(context, UnlockWordReceiver::class.java).setAction(ACTION_UNKNOWN).putExtra(EXTRA_IDX, idx),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                val favPi = PendingIntent.getBroadcast(
                    context, 2003,
                    Intent(context, UnlockWordReceiver::class.java).setAction(ACTION_FAV).putExtra(EXTRA_IDX, idx),
                    PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
                )
                builder.addAction(0, if (enUi) "Got it" else "记下了", knownPi)
                    .addAction(0, if (enUi) "Wordbook" else "生词本", unknownPi)
                    .addAction(0, if (enUi) "Star" else "收藏", favPi)
            }

            // 仅在系统解锁/亮屏触发时带全屏 intent；按钮作答后原地更新不重新强弹全屏
            if (fullscreen && overrideWord == null && overrideWordIdx == null) {
                builder.setFullScreenIntent(contentIntent, true)
            }

            if (!NotificationManagerCompat.from(context).areNotificationsEnabled()) {
                throw SecurityException("系统通知权限未授予")
            }
            NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
            return if (fullscreen) (if (enUi) "full-screen" else "全屏模式") else (if (enUi) "notification" else "普通通知")
        }
    }

    override fun onReceive(context: Context, intent: Intent?) {
        val action = intent?.action ?: return
        if (action == Intent.ACTION_USER_PRESENT) {
            handleUnlock(context, "解锁系统广播")
        } else if (action == ACTION_KNOWN || action == ACTION_UNKNOWN || action == ACTION_FAV) {
            // 按钮点击后要做 DB 写入 + 下一词计算，放工作线程并在 10 秒窗口内 finish
            val pendingResult = goAsync()
            Thread {
                try {
                    handleNotifyAction(context, intent)
                } finally {
                    pendingResult.finish()
                }
            }.start()
        }
    }
}
