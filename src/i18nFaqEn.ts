/** FAQ 英文翻译：顺序与 SettingsScreen.tsx 中 FAQ_LIST 严格一一对应（共 18 条） */
export interface FaqEnItem {
  cat: string;
  q: string;
  a: string;
}

export const FAQ_EN: FaqEnItem[] = [
  {
    cat: 'Basics',
    q: 'Nothing pops up after unlocking. Where do I start?',
    a: 'Check three things in order:\n① Is "Word reminder on unlock" ON in Settings and notification permission granted?\n② Tap "Send test notification": if the test notification does NOT arrive, it is a permission/channel issue — open "Notification settings", find the reminder channel and enable banners, sound and lock-screen visibility, and make sure Do Not Disturb is off.\n③ If the test arrives but unlock does not, watch "Last unlock broadcast" and "Last result": if timestamps never change, the system blocked the unlock broadcast (see your brand\'s autostart steps below); if they change but say skipped by cooldown, you unlocked within 15s — that is the normal anti-spam guard.',
  },
  {
    cat: 'Honor / Huawei',
    q: 'What is the most reliable setup for Honor X50 (MagicOS) / Huawei (HarmonyOS, EMUI)?',
    a: '1) System Manager → App launch → UnlockWord → turn OFF Auto-manage, and manually tick all three: Allow autostart, Allow secondary launch, Allow running in background (most critical on Honor).\n2) Settings → Apps → Apps → UnlockWord → Battery/Power usage: allow background activity, and set battery optimization to "Don\'t optimize" (ignore battery optimization).\n3) In Notification management allow lock-screen and banner notifications.\n4) NEVER tap Force stop on the system App info page! Force stopping freezes all static broadcasts on Android; you must manually open the app again to restore them. Swiping the app card away from Recents usually is NOT Force stop, though some battery saver modes still kill background tasks.',
  },
  {
    cat: 'Xiaomi / Redmi',
    q: 'How to fix missing unlock broadcasts on Xiaomi / Redmi (MIUI, HyperOS)?',
    a: '1) Settings → Apps → Manage apps → UnlockWord → Autostart: turn ON.\n2) On the same page set Battery saver / Power saving to Unrestricted (default "Smart" throttling can freeze broadcasts after ~10 min in background).\n3) Under Permissions allow Show on lock screen and Display pop-up windows while running in the background (without background pop-ups some MIUI devices stay silent or only show full-screen cards).\n4) Notification management: enable Allow notifications, Floating notifications and Lock screen notifications.\n5) Still failing? Check Autostart again in Security/Mobile Manager, and lock the app card in Recents (long-press the card, works on some models). After changing system permissions, manually reopen this app once.',
  },
  {
    cat: 'OPPO / OnePlus',
    q: 'How to stop OPPO / OnePlus / realme (ColorOS, OxygenOS) from killing background reminders?',
    a: '1) Phone Manager → Privacy & permissions / Autostart → allow UnlockWord to autostart.\n2) Settings → Battery → More settings (or Power saving for apps) → UnlockWord → turn off Sleep standby optimization, Background freeze and Abnormal power consumption optimization; choose Allow background activity / Don\'t restrict.\n3) Notifications & status bar → Notification management → UnlockWord: enable banners and lock-screen notifications; choose Default/Native notification style so action buttons aren\'t collapsed.\n4) ColorOS Fluid Cloud / capsule alerts are NOT notification banners — enable the banner switch separately. Avoid one-tap "Clean all" in Recents.',
  },
  {
    cat: 'vivo / iQOO',
    q: 'How to fix no pop-up or delayed pop-up on vivo / iQOO (OriginOS, FuntouchOS)?',
    a: '1) Settings → Apps & permissions → Permission management → Autostart → enable UnlockWord.\n2) Settings → Battery → Background power consumption management (or High power-consuming apps) → UnlockWord → choose Allow background high power usage / Unrestricted.\n3) Enable lock-screen and floating notifications. In i Manager → Cleanup whitelist, add UnlockWord so phone cleanup does not kill it.\n4) If notifications stop after you manually cleared background apps, simply reopen the app once to resume listening.',
  },
  {
    cat: 'Samsung',
    q: 'Samsung (One UI): unlock not popping, odd button colors, or no banner?',
    a: '1) Settings → Battery → Background usage limits: remove UnlockWord from Sleeping apps / Deep sleeping apps, and in App battery management set UnlockWord to Unrestricted.\n2) Classic One UI pitfall — Notification categories: Settings → Notifications → UnlockWord → Notification categories → tap the reminder category → make sure Importance is Urgent/High, NOT Silent/Minimized. Samsung often keeps the main switch on while muting the child channel banner.\n3) If "display pop-up windows while running in background" is restricted, allow it in Permissions.',
  },
  {
    cat: 'Pixel / Stock',
    q: 'What to know for Google Pixel / stock Android (8–15)?',
    a: '1) Android 13 (API 33)+: notification permission is a runtime permission requested on first launch. If you denied it, enable it manually in Notification settings.\n2) Android 14+: Full-screen intent permission is restricted by default. Open "Full-screen settings" to grant it before enabling full-screen card mode; otherwise Android shows a regular heads-up banner.\n3) Battery optimization: Settings → Apps → UnlockWord → Battery → Unrestricted. Stock Android treats ACTION_USER_PRESENT static broadcasts relatively kindly and rarely needs extra keep-alive tricks.',
  },
  {
    cat: 'Screen-on vs Unlock',
    q: 'How do "Also on screen-on" and "Word reminder on unlock" differ? Why does screen-on sometimes stop working?',
    a: 'This is an Android platform limit: ACTION_SCREEN_ON (the instant the screen lights up) cannot be statically registered in the manifest — it can only be received dynamically by a running app process. As soon as the system kills or freezes the app process, screen-on listening stops. By contrast, "on unlock" (ACTION_USER_PRESENT) uses both a manifest-declared receiver and an in-process dynamic receiver, so unlock broadcasts can still wake the receiver even after process death. Keep both switches ON; they share a 15-second cooldown so you won\'t get one alert on screen-on and another on unlock.',
  },
  {
    cat: 'Action buttons',
    q: 'Why don\'t I see changes in the app right after tapping "Got it / Wordbook / Favorite" on a notification?',
    a: 'Tapping a button closes the popup immediately and writes the action into a native queue file. Two cases:\n① App process is still alive in the background: native code notifies JS to write SQLite immediately (~0.1–0.3s). Switch back to the app and you will see updated stats.\n② App process was killed by the system: the JS engine is not running and cannot write SQLite. The queue file is safely stored on disk and will be applied automatically (deduplicated by unique ID) the next time you open or foreground the app. "Last result" on the Settings page records the button click time and word index as proof of the tap.',
  },
  {
    cat: 'Action buttons',
    q: 'I only see text on the notification — where are the three buttons?',
    a: 'Three common causes: ① The "Action buttons on notification" toggle in Settings is off — turn it back on and trigger again. ② The notification is collapsed, which hides action buttons at the bottom of the card — swipe down on that single notification (or pinch-to-zoom on it) to reveal [Got it] [Wordbook] [Favorite]. ③ OEM ROMs using a "classic notification style" hide third-party action buttons — go into Notification settings and switch style to Native / Default.',
  },
  {
    cat: 'Full-screen',
    q: 'Full-screen card mode is ON, but unlock only shows a normal banner?',
    a: 'Starting with Android 14, Android revokes full-screen intent permission from most apps by default. Without it, the system automatically downgrades to a high-priority banner. Open "Full-screen settings" below and allow full-screen intents for UnlockWord. Also, Honor/Xiaomi restrict launching activities over the lock screen; if it only appears as a banner at the bottom of the lock screen, tap the notification body to open the word card. Note: the full-screen intent points to the app\'s main activity, so it shows the word card inside the app.',
  },
  {
    cat: 'Rate limit',
    q: 'Why did repeated lock/unlock cycles only pop up once?',
    a: 'The app enforces a 15-second minimum interval (debounce): if less than 15 seconds have passed since the last reminder, new screen-on/unlock events are skipped. This prevents getting bombarded when you unlock your phone and repeatedly glance at the lock screen. It is an intentional anti-spam design, not a bug.',
  },
  {
    cat: 'Audio',
    q: 'No sound, slow audio, or strange pronunciation?',
    a: 'This pure custom-library build pronounces words using your system TTS engine (en-GB British or en-US American, following the Accent setting above). No audio pack download is required.\nTroubleshooting silence: ① Check "Enable audio" is ON in Settings; ② Press a volume key and verify it is adjusting MEDIA volume (not ringtone volume); ③ Check whether audio is routed to connected Bluetooth earphones/speakers.\nIf TTS is silent or sounds odd, Android TTS depends on your phone\'s installed speech engine (e.g. Google Speech Services). Check engine and voice data downloads under system Settings → System → Languages & input → Text-to-speech output.',
  },
  {
    cat: 'Data safety',
    q: 'Will updating or reinstalling erase my learning data?',
    a: 'With the SAME signing certificate, installing a new APK over the old one preserves the SQLite database (word-unlock.db), learning progress, wordbook, favorites, settings, and any queued notification-button actions. However, UNINSTALLING the app or tapping Clear data / Clear storage in system settings permanently deletes all learning records and settings. Note: if you install an APK built by someone else from GitHub with a different signing key, Android will refuse an in-place update — you must uninstall first, which wipes progress.',
  },
  {
    cat: 'Crash / Errors',
    q: 'App closes instantly, flashes "Loading word library…" and exits, or shows a yellow banner at the top?',
    a: 'This build includes both native and JS error interception: most JS errors are caught into an "error diagnostics screen" instead of crashing; native startup crashes are written to local log files (native_crash.log). If you reach the main screen next time and see a yellow "An error was recorded last run" banner at the top, tap it to view the full stack trace, then long-press the text to copy it to the developer. If it mentions corrupted data, try rebooting the phone first; avoid tapping system "Clear data" (which wipes progress).',
  },
  {
    cat: 'Custom libraries',
    q: 'How do I import a custom library, add my own words, and quiz only specific words?',
    a: 'Open the Libraries tab at the bottom:\n① Manual add: in "Add Custom Word" enter a word and meaning, choosing an existing library or creating a new one. Duplicate words in the same library update their meaning.\n② Batch import: tap "Import Words" and pick a .txt/.csv/.json file or paste text directly. Formats like "apple,苹果", "junk food 垃圾食品", Tab-separated columns and JSON are supported. Preview the parsed entries before confirming; for Excel, save as CSV (UTF-8) or copy-paste cells directly. All entries in this app come from your own custom libraries and use system TTS for pronunciation.\n③ Scope: at the top of Libraries choose All libraries / By library (tick multiple libraries) / Specific words (tick any individual words, with search and select-filtered helpers). If your selected scope becomes empty after deletions, it safely falls back to all libraries so cards never go blank.',
  },
  {
    cat: 'Privacy',
    q: 'Does the app connect to the internet or upload my study records?',
    a: 'No. The app is built offline-first with no network calls, analytics SDKs or accounts, and bundles zero vocabulary lists — every entry is entered or imported by you. Persisted data consists only of local SQLite (word-unlock.db), native SharedPreferences toggles, and word-list/action-queue files in the app\'s private folder. Declared permissions are only notifications, full-screen intents and battery-optimization exemption (recording, contacts, storage and overlay permissions are explicitly blocked).',
  },
  {
    cat: 'GitHub Build',
    q: 'What should I watch out for when pushing source to GitHub or building it myself?',
    a: '1) Native Kotlin lives in plugins/android/*.kt and is injected into android/ during prebuild by the Expo Config Plugin (plugins/withUnlockWord.js) — do not edit only the generated copies under android/.\n2) .gitignore already excludes node_modules/, android/, .expo/, *.keystore and *.apk — never upload your private signing key to a public repo.\n3) Only arm64-v8a is built by default (abiFilters in the plugin; modern phones are all arm64; add armeabi-v7a back for legacy 32-bit devices).\n4) For offline builds with a pre-seeded expo-sqlite sqlite-amalgamation archive, pass -x :expo-sqlite:downloadSQLite to Gradle to skip network downloads; use Aliyun Maven mirrors if Maven Central is slow.\n5) Changing your signing keystore prevents installing over an older build signed with another key (see Data safety above).',
  },
];
