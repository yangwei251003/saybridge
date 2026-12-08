# 开口练 · SayBridge

从一句中文出发，把脑子里的意思用英语讲出来。可以用输入法听写自己的说法、键入译文，也可以先默想，再翻开参考答案。网页版和安卓 App 共用每日计划、重点库与学习记录。

**[一键开始训练](https://saybridge-yangwei.netlify.app/) · [安卓 APK 下载](https://github.com/yangwei251003/saybridge/releases/latest/download/SayBridge.apk) · [备用网页入口](https://yangwei251003.github.io/saybridge/)**

![开口练的每日训练计划](docs/desktop.png)

[查看手机界面](docs/mobile.png) · [安卓系统键盘实测](docs/android-input.png) · [查看一次真实反馈](docs/feedback.png) · [手机扫码打开网页](docs/open-on-phone.png)

## 第一次练习

1. 点「一键开始训练」。新用户从 L1 开始，通常每天 10 题，约 4 个词、6 个句子。
2. 看到中文先试着组织英文。在答案框里直接打字或粘贴，也可以切到支持英语听写的键盘。安卓可使用微信输入法等键盘的语音键，Windows 可按 Win + H。先检查听写文字，再点「查看表达反馈」。
3. 反馈会指出已经表达的意思、遗漏、自然度和目标词。用其他说法讲清了原意也会得到认可，训练器会另外记录还要巩固的词。
4. 想快速复习时切换到「默想自评」。看中文，想出英文，点「显示答案」，再选「表达不熟」「一般般」或「表达不错」。前一档立即进重点库，10 分钟后到期。隔日成功逐步拉长复习间隔。
5. 换设备时，点「关联设备」，把原设备的关联码填入新设备。两端随后使用所选档案；关联码能访问该份进度，请私下保存。

## 题库和学习规则

81 组表达从日常句、四六级题材句练到迁移句，共 **243 句**。另有 **109 道专项词汇题**，其中 98 项可在选用的真题材料中对照到中文概念，11 项是主题扩展。所有中文提示、参考英文、替代说法和判定要点均为原创编写。词句各分三级，支持按难度、主题和关键词选练。[题库与逐项选词依据](docs/corpus-sources.md)

练习采用主动提取、同一表达跨语境使用和分散复习。提醒间隔与升级阈值都是可测试的产品参数。每日计划、评分、重点库进出条件、视觉动效与验收标准详见[五模块产品方案](docs/产品方案.md)。[二语间隔练习综述](https://doi.org/10.1111/lang.12479) · [产出式词汇回想实验](https://www.jstage.jst.go.jp/article/katejournal/30/0/30_11/_article)

## 服务与数据

应用接收输入法写入的文字。听写音频由所选键盘或操作系统按自身设置处理。提交后，服务使用确认的文字评价语义与用法；发音、重音和语调不在评价范围内。已收录的词汇参考答案和等义答案可直接核对，开放答案由 Netlify AI Gateway 调用语言模型。默想自评和跨设备保存只需进度服务。

学习档案保存练习时间、题号、结果及提示使用情况，关联码经哈希定位档案。应用自身不把用户提交的原文或模型反馈写入进度库。文字评价受站点额度、联网和模型可用性影响。可通过服务端变量 `SAYBRIDGE_GEMINI_MODEL`、`SAYBRIDGE_DAILY_AI_LIMIT`、`SAYBRIDGE_ALLOWED_ORIGINS` 配置模型、额度与可信来源。[Netlify AI Gateway](https://docs.netlify.com/build/ai-gateway/overview/) · [服务商数据处理](https://docs.netlify.com/build/build-with-ai/security-and-privacy-for-ai-features/)

## 运行与构建

需要 Node.js 22 或更新版本。

```sh
npm ci
npm run check:bank
npm test
npm run build
```

`dist/` 是静态网站。用 `npx serve dist` 可打开本地页面；本地静态预览默认连接公开后端。要联调自己的服务，在开通 AI Gateway 的 Netlify 站点执行 `netlify link` 后运行 `netlify dev`，浏览器打开本机 8888 端口。生产部署可用 `netlify deploy --build --prod`；自托管其他域名时，在 `core.js` 和服务端允许列表配置对应地址。

安卓客户端需要 Android 8.0 或以上及支持现代 JavaScript 的 Android System WebView。它将同一份网页和完整题库随包安装，使用系统输入框及键盘，只申请网络权限。Windows 构建需要 JDK 17+、Android SDK Platform 35 与 Build Tools 35.0.0。首次在 PowerShell 运行 `./android/build.ps1 -CreateSigningKey`，以后运行 `./android/build.ps1`。生成的 APK 位于 `android/out/SayBridge.apk`。签名凭据默认保存在仓库外的当前 Windows 用户目录。官方构建可在 [Releases](https://github.com/yangwei251003/saybridge/releases) 下载。

| 位置 | 内容 |
| --- | --- |
| `lessons.json`、`scripts/check-bank.mjs` | 分层题库和内容一致性校验 |
| `ui.js`、`ui.css`、`index.html` | 答题、刷题、动效、重点库及设备关联 |
| `core.js`、`schedule.js` | 在线请求、学习档案、复习调度及每日计划 |
| `netlify/functions/`、`netlify/lib/` | 语义反馈、进度存储、幂等写入 |
| `android/`、`tests/` | 安卓客户端与签名构建、调度和接口回归测试 |

公开仓库保存源码、原创题库和界面截图。GitHub Pages 发布静态构建，Netlify 承载在线反馈和进度，GitHub Releases 提供安卓安装包。源码和原创题库使用 [MIT 许可证](LICENSE)。

## 更新记录

- 2.0 · 2026-12-08。改用系统与第三方输入法，扩容至 352 题，加入安卓安装包、三档默想刷题、重点库、分级每日计划和达标反馈动效。沿用首版设备关联码和旧练习记录。
- 1.0 · 2026-12-08。上线 37 组日常与四六级配对练习、语义反馈和跨设备复习。
