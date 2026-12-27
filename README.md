<div align="center">

# 解锁背单词（UnlockWord）

**每次解锁手机，背一个单词。无广告、零联网行为、纯自定义词库的 Android 背单词工具。**

![Platform](https://img.shields.io/badge/Platform-Android%208.0%2B-3DDC84?logo=android&logoColor=white)
![Version](https://img.shields.io/badge/Version-1.3.5-blue)
![Expo](https://img.shields.io/badge/Expo-SDK%2051-000020?logo=expo&logoColor=white)
![RN](https://img.shields.io/badge/React%20Native-0.74-61DAFB?logo=react&logoColor=black)
![Offline](https://img.shields.io/badge/Network-Zero%20Requests-success)
![License](https://img.shields.io/badge/License-MIT-yellow)

</div>

解锁屏幕的瞬间就是复习的最好时机。本 App 在你解锁手机时自动弹出单词卡片或高优先级通知，内置**艾宾浩斯遗忘曲线复习**、**生词本**、**自定义词库**、**抽查范围**、**多套主题**与**中英文界面切换**。

**本版本为纯自定义词库版：App 本身不内置、不提供任何教材或第三方词库，也不打包任何词库音频。** 所有词条均由用户自行录入或导入，发音使用系统 TTS 引擎离线朗读。代码不发起任何网络请求、不收集任何数据。

## 功能特性

- **解锁自动弹词**：原生 `BroadcastReceiver` 监听 `ACTION_USER_PRESENT`（另可选「亮屏时触发」），15 秒去抖。支持通知卡片与 Android 10+ 锁屏全屏卡片。
- **通知栏直接答题**：通知上直接点【记下了】【生词本】【收藏】（英文界面为 Got it / Wordbook / Star），点完立即收起，下次打开 App 自动落库，不打断当前操作。
- **中英双语切换**：底部导航栏常驻 `中 / EN` 胶囊，一键切换中文 / English。单词卡片、生词本、词库、设置、FAQ、免责声明与原生通知及按钮文案全部实时联动。
- **自定义词库**：手动添加单词与释义，或批量导入 `.txt` / `.csv` / `.json` 文件、直接粘贴文本（兼容短语、空格分隔、Tab 音标列、中英文逗号、`|`、带引号 CSV 等格式）。支持改词、删词、重命名与导出分享。
- **自定义抽查范围**：三档粒度——全部词库 / 按指定一个或多个词库组合 / 精确指定某几个单词（支持按库筛选、关键词搜索、一键全选当前筛选）。所选范围为空时自动回退全量兜底。
- **艾宾浩斯复习**：间隔 `1 / 2 / 4 / 7 / 15 / 30` 天循环，点「不认识」重置进度并 10 分钟后重学；支持「到期优先 / 没背的 / 随机抽查」三种报词模式。
- **生词本**：自动汇集「收藏」与「不认识」的单词，支持单独发音、标记掌握与移除。
- **离线发音（TTS）**：使用系统 TTS 引擎朗读（支持切换英音 en-GB / 美音 en-US 与语速 0.6–1.2），无需下载音频包。
- **主题系统**：三套预设 + 自定义主色/强调色（可选浅色/深色底）：
  - 「晴空雪雾」（默认）：`#89C2FF` + `#E6F7FF`
  - 「丁香晨雾」：`#B19CD9` + `#D3D3D3`
  - 「机甲电光」：纯黑主色 `#000000` + 电光蓝强调 `#00D4FF`
  - 页面背景、卡片、状态栏与原生通知强调色实时联动，文字对比度自动适配。
- **新手友好**：内置 18 条「常遇问题解答」（中英双语，覆盖荣耀/华为、小米/红米、OPPO/一加/realme、vivo/iQOO、三星、Pixel/原生 Android），并提供一键跳转自启动、电池优化白名单、通知渠道、全屏通知权限的系统设置入口。

## 截图

> 建议新建 `docs/screenshots/` 放入手机截图后，将此处替换为实际图片链接：
>
> ```markdown
> | 卡片页 | 主题设置 | 词库管理 |
> | :---: | :---: | :---: |
> | ![home](docs/screenshots/1.jpg) | ![theme](docs/screenshots/2.jpg) | ![lib](docs/screenshots/3.jpg) |
> ```

## 下载安装

前往 [Releases](../../releases) 页面下载最新版 APK（`解锁背单词-vX.Y.Z-arm64.apk`，适用于主流 arm64 手机，Android 8.0+）。

- **首次使用**：安装打开后需先同意《免责声明》，然后到「词库」页手动添加或批量导入你自己的词库。
- **签名与覆盖安装**：v1.3.5 起公开版使用正式 Release 钥匙签名。与旧 debug 签名测试包签名不同，**从旧测试版升级需先卸载旧 App**（卸载会清空学习记录；自定义单词请提前在「词库」页导出备份）。同签名版本可直接覆盖安装。
- **国产 ROM 必看**：安装后请在 App 设置页按引导允许**自启动**、**忽略电池优化**，并在系统「应用启动管理」里设为**手动管理（允许自启动、允许关联启动、允许后台活动）**，否则进程被杀后解锁可能收不到单词。
- **全屏通知权限**：Android 14+ 默认可能未授予「全屏通知」，未授权时自动降级为高优先级横幅通知，可在设置页一键跳转开启。

## 免责声明（Disclaimer）

1. 本软件仅为词汇学习工具，自身不内置、不提供、不销售任何教材或第三方词库内容。所有单词、释义、词库文件均由用户自行录入或导入。
2. 用户应确保其录入、导入、使用或分享的内容已获合法授权，不侵犯任何第三方的著作权、商标权或其他合法权益。因用户导入、使用或分享内容所引发的任何知识产权纠纷、行政处罚或法律责任，均由用户自行承担，与开发者无关。
3. 本软件按“现状”免费提供，不保证用户导入的词库内容、机器发音（TTS）的准确性或完整性，不对任何学习或考试成绩作出承诺。因使用或无法使用本软件导致的任何直接或间接损失，开发者概不承担责任。
4. 继续使用本软件即视为您已充分阅读、理解并同意上述全部条款。如不同意，请立即退出并卸载本软件。

App 内首次启动会弹出完整免责声明供确认，设置页底部也常驻完整中英文版本。

## 隐私说明

- **零网络行为**：代码中没有任何 `fetch` / `axios` / 第三方统计或广告 SDK，不发起任何网络请求。所有自定义词库、学习进度（SQLite `word-unlock.db`）只存在手机本地。
- **权限说明**：为兼容 Expo 开发模板，Manifest 中保留系统默认的 `INTERNET` / `ACCESS_NETWORK_STATE` 声明，但 Release 包不执行任何网络访问。已显式移除 `RECORD_AUDIO`、读写存储、`SYSTEM_ALERT_WINDOW` 等非必要权限。
- 卸载 App 会清除全部学习记录与自定义词库，卸载前请先在「词库」页导出备份自定义词条。

## 从源码构建

- 技术栈：Expo SDK 51 · React Native 0.74 · TypeScript（strict）· expo-sqlite · expo-document-picker · Kotlin 原生模块（通过 Config Plugin 注入）
- 平台：仅 Android（minSdk 23 / targetSdk 34，包名 `com.lb.wordunlock`）

### 环境要求
- Node 18+、JDK 17、Android SDK（platform 34、build-tools 34），已配置 `ANDROID_HOME`。

### 构建步骤
```bash
npm install
npx expo prebuild --platform android --clean
cd android
./gradlew assembleRelease   # Windows: gradlew.bat assembleRelease
```

- 未配置签名时，`release` 构建会回退使用 debug 签名，方便本地直接编译安装测试。
- 若构建卡在 `:expo-sqlite:downloadSQLite`（网络受限下载 sqlite-amalgamation 失败），可预先放置对应源码包并加 `-x :expo-sqlite:downloadSQLite` 参数跳过下载。
- **正式签名**：如需发布自己的正式签名包，请在 `android/app/build.gradle` 中配置 `signingConfigs.release`，并外置 `keystore.properties`（格式：`storeFile` / `storePassword` / `keyAlias` / `keyPassword`）。
- **安全提醒**：`.gitignore` 已屏蔽 `*.jks`、`*.keystore`、`key.properties`、`android/`、`*.apk`。**切勿把 `.jks` 私钥文件或含明文密码的 `keystore.properties` 提交到 GitHub。**

## 项目结构

```
word-unlock/
├── App.tsx                         # 入口：初始化、取词、状态管理、Tab、语言切换与首次免责声明
├── app.json                        # Expo 配置（包名、版本、权限、插件）
├── src/
│   ├── theme.ts                    # 主题色板、预设与 ThemeProvider
│   ├── i18n.ts                     # 中英文字典、translateText、I18nProvider
│   ├── i18nFaqEn.ts                # FAQ 英文文案
│   ├── disclaimer.ts               # 中英文免责声明全文
│   ├── types.ts                    # 数据类型定义
│   ├── data/                       # 词条解析与自定义词兼容层（内置列表为空）
│   ├── services/
│   │   ├── scheduler.ts            # 艾宾浩斯调度（纯函数）
│   │   ├── storage.ts              # SQLite 持久化、自定义词库 CRUD、抽查范围与取词策略
│   │   ├── speech.ts               # 系统 TTS 朗读（支持 en-GB / en-US 与语速）
│   │   └── nativeUnlock.ts         # 原生模块 JS 封装
│   ├── components/WordCard.tsx     # 单词卡片组件
│   └── screens/
│       ├── HomeScreen.tsx          # 卡片页（含空词库引导）
│       ├── LibrariesScreen.tsx     # 词库管理与抽查范围
│       ├── WordbookScreen.tsx      # 生词本
│       └── SettingsScreen.tsx      # 设置、主题、语言、FAQ 与免责声明
├── plugins/
│   ├── withUnlockWord.js           # Config Plugin：Manifest、Kotlin 拷贝与注册注入
│   └── android/                    # 原生 Kotlin 源码（接收器、模块、崩溃日志、Package）
├── scripts/                        # 数据自检与音频映射生成脚本
└── assets/                         # 应用图标等资源（不含词库音频）
```

### 原生解锁链路要点

1. `UnlockWordReceiver` 监听 `ACTION_USER_PRESENT` / `ACTION_SCREEN_ON`，15 秒内去抖，读取 `SharedPreferences` 中的快照与开关发出通知。
2. 通知按钮点击后由原生层立即关闭通知，并把操作追加写入 `filesDir/pending_review_actions.jsonl`；JS 侧回到前台时读取并统一通过 `expo-sqlite` 去重落库（避免双引擎同时写 SQLite 导致 WAL 冲突）。
3. 每次取词/学习后 JS 通过 `setSnapshot` 把当前单词同步到原生层；原生模块不可用时（如 Expo Go）自动降级为普通本地学习 App。
4. 修改原生行为请改 `plugins/android/*.kt` 与 `plugins/withUnlockWord.js`，然后重新 `prebuild`；`android/` 是生成目录，不纳入版本控制。

## 开源协议

[MIT](LICENSE) © 2026。仅代码部分适用 MIT 协议；用户自行导入的词库内容版权归其各自权利人所有，且受上述免责声明约束。
