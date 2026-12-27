package com.lb.wordunlock

import android.content.Context
import java.io.File
import java.io.FileOutputStream
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.system.exitProcess

/**
 * 轻量崩溃黑匣子：
 * 捕获主线程 / NativeModules 线程 / 任意原生线程的未捕获异常，同步写入私有文件后交给原默认处理器。
 * 下次启动时由 JS 读取并展示在诊断卡片中（避免 release 模式“闪一下就没了”无法定位）。
 */
object UnlockWordCrashLogger {
    private const val NATIVE_FILE = "native_crash.log"
    private const val JS_FILE = "js_error.log"
    private const val MAX_BYTES = 24 * 1024
    @Volatile private var installed = false

    @JvmStatic
    fun install(context: Context) {
        if (installed) return
        installed = true
        val appCtx = context.applicationContext ?: context
        val prev = Thread.getDefaultUncaughtExceptionHandler()
        Thread.setDefaultUncaughtExceptionHandler { thread, ex ->
            try {
                val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
                val msg = buildString {
                    append("=== 原生未捕获异常 [$time] thread=${thread.name} ===\n")
                    append(ex.stackTraceToString())
                    append("\n\n")
                }
                appendLimited(File(appCtx.filesDir, NATIVE_FILE), msg)
            } catch (_: Throwable) {
                // 崩溃处理本身绝不抛异常
            }
            try {
                if (prev != null) prev.uncaughtException(thread, ex) else exitProcess(1)
            } catch (_: Throwable) {
                exitProcess(1)
            }
        }
    }

    @JvmStatic
    fun appendJsError(context: Context, text: String?) {
        try {
            val time = SimpleDateFormat("yyyy-MM-dd HH:mm:ss", Locale.US).format(Date())
            val msg = "=== JS 未捕获异常 [$time] ===\n${(text ?: "").take(8000)}\n\n"
            appendLimited(File(context.filesDir, JS_FILE), msg)
        } catch (_: Throwable) {
        }
    }

    private fun appendLimited(file: File, msg: String) {
        synchronized(this) {
            if (file.exists() && file.length() > MAX_BYTES) {
                file.delete()
            }
            FileOutputStream(file, true).use { fos ->
                fos.write(msg.toByteArray(Charsets.UTF_8))
                fos.fd.sync()
            }
        }
    }

    @JvmStatic
    fun readLogs(context: Context): Pair<String, String> {
        return Pair(readSafe(File(context.filesDir, NATIVE_FILE)), readSafe(File(context.filesDir, JS_FILE)))
    }

    private fun readSafe(f: File): String {
        return try {
            if (f.exists()) f.readText(Charsets.UTF_8).takeLast(16000) else ""
        } catch (_: Throwable) {
            ""
        }
    }

    @JvmStatic
    fun clearLogs(context: Context) {
        try { File(context.filesDir, NATIVE_FILE).delete() } catch (_: Throwable) {}
        try { File(context.filesDir, JS_FILE).delete() } catch (_: Throwable) {}
    }
}
