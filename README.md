# 开口练 · SayBridge

看到英文认识，想说时却想不起来？开口练给你一个中文意思，让你先试着说，再用提示、反馈和下一次复习把表达练熟。

**[开始训练](https://saybridge-yangwei.netlify.app/) · [GitHub Pages 网页入口](https://yangwei251003.github.io/saybridge/)**

![开口练桌面训练界面](docs/desktop.png)

[查看手机界面](docs/mobile.png) · [查看一次真实反馈](docs/feedback.png) · [手机扫码入口](docs/open-on-phone.png)

## 第一次练习

1. 用安卓手机或 Windows 电脑打开网站，看到中文后点「开始录音」。允许网页使用麦克风，说完点「结束录音」。每段最长 35 秒。
2. 检查「工具听到的原话」。如果听错了，可以直接改字，再点「查看反馈」。工具分别说明原意、遗漏、自然度和本次是否用出了目标表达。
3. 点「完成并继续」保存这次练习。先说日常句，再用同一个表达说四六级题材的句子。复习时会换一句中文。想不起词时，可以依次看线索、目标表达和完整参考。
4. 想换设备时，在已经练过的设备上点「关联设备」并复制关联码，另一台设备打开同一网页，粘贴关联码即可。这个码能访问对应进度，适合本人私下保存。两台设备最初各有一份进度；关联后使用所选那份进度。不同网站入口也可用同一方式关联。

## 题库和学习依据

首版含 37 组、111 道原创练习，覆盖交通与出行、节日与文化、校园与社区、城乡与环境、工艺与传承、日常与消费。每组含日常句、四六级题材句和迁移复习句，每道题附参考译文、另一种自然表达及中文要点。选材采用大纲主题，词条未按历年真题频率排序。[教育部教育考试院考试大纲](https://cet.neea.edu.cn/res/Home/1704/55b02330ac17274664f06d9d3db8249d.pdf)

反馈把“能否传达原意”和“能否独立用出目标表达”分别记录。例如“坐地铁上学能省时间”说成 *I get to school faster by subway*，意思完整，*save time* 仍可留待复习。先练主动回想的设计参考了词汇产出实验，分散练习参考了 48 项二语实验的综述。要判断个人是否进步，可以比较自己隔几天面对新句子时的独立表达情况。[主动回想实验](https://www.jstage.jst.go.jp/article/katejournal/30/0/30_11/_article) · [间隔练习综述](https://doi.org/10.1111/lang.12479)

## 在线服务、额度与隐私

网页将当前英语录音转换成 16 kHz 单声道 WAV，提交给 Netlify Functions，经 Netlify AI Gateway 交给 Google Gemini 转写。用户确认的文字、题目和语义要点用于生成反馈。应用自身不把录音、转写或反馈原文写进学习档案。设备使用随机生成的关联码；服务器以关联码的哈希作为档案地址，只保存题号、时间、是否使用提示和两个学习结果。

服务使用 Netlify Free 套餐的共享额度。公开站点默认按 UTC 自然日限制 240 次在线转写/反馈请求，团队当期可用额度和平台限流也会影响可用性。Netlify 说明 AI Gateway 通常只记录请求元数据，不存储输入和输出；如账户主动开启增强诊断，规则会有变化。供应商按其条款处理数据。[AI Gateway 说明](https://docs.netlify.com/build/ai-gateway/overview/) · [隐私与留存](https://docs.netlify.com/build/build-with-ai/security-and-privacy-for-ai-features/)

## 本地运行与部署

需要 Node.js 22 或更新版本。

```sh
npm ci
npm test
npm run build
```

`dist/` 是静态网页。运行 `npx serve dist` 可在 localhost 打开网页；静态开发预览默认使用已发布的后端。要运行自己的后端，在自己的 Netlify 账户新建支持 AI Gateway 的站点，使用 Netlify CLI 的 `netlify link` 关联项目，执行 `netlify deploy --build --prod`。开启平台 AI 功能，并完成一次生产部署。之后用 `netlify dev` 在默认 8888 端口进行联调。部署在 Netlify 域名时，前端使用同源函数。另行自托管静态页时，将 `core.js` 中的服务地址改为自己的后端，设置允许的网页来源。

| 位置 | 用途 |
| --- | --- |
| `lessons.json` | 原创题目、目标表达、语义要点和等义例句 |
| `ui.js`、`ui.css`、`index.html` | 录音交互、题库、复习、设备关联与响应式布局 |
| `core.js`、`schedule.js` | 音频转换、在线接口、配对与间隔复习 |
| `netlify/functions/`、`netlify/lib/` | 在线转写、反馈、强一致进度存储、重试去重 |
| `tests/` | 配对顺序、独立回想、跨设备迟到记录的回归测试 |

可在服务端设置 `SAYBRIDGE_GEMINI_MODEL` 更换可用模型、`SAYBRIDGE_DAILY_AI_LIMIT` 调整每日请求上限，通过 `SAYBRIDGE_ALLOWED_ORIGINS` 添加可信网页来源。AI Gateway 密钥由 Netlify 在函数环境中提供。公开仓库保存源码、原创题库及界面截图；GitHub Pages 发布构建出的静态文件，动态功能运行在 Netlify。

## 更新记录

- 2026-12-08 · 首版上线，支持安卓与桌面布局、在线转写校正、同义回答反馈、配对练习和跨设备复习。

源码与原创题库使用 [MIT 许可证](LICENSE)。
