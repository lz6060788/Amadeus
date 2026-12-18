# Amadeus

Amadeus 将 3D 角色、双语文字对话和日语语音播放放进同一个 Next.js 应用。本阶段沿用已确认的 V16 A 版模型，以实际播放时间驱动表情、姿态和六个嘴型。

## 本地启动

需要 Node.js 22.17 或更高版本、npm 和支持 WebGL 2 的浏览器。所有资源随项目提供，运行时无需博客目录、数据库或桌面 AI 工具。

```sh
npm ci
npm run dev
```

打开 [本地页面](http://127.0.0.1:3000/)。未配置文字模型时，点「体验录制示例」即可回放此前录制的问答。点「换一条」切换开场音频。示例和试听不请求模型服务。

## 配置实时对话

将 [.env.example](./.env.example) 复制为 `.env.local`，或直接提供服务端环境变量。不要把密钥加到 `NEXT_PUBLIC_` 变量中。修改后重启 Next.js。

| 变量 | 用途 |
| --- | --- |
| `LLM_BASE_URL` | 服务商的 OpenAI 兼容 API 根地址，例如 `https://api.openai.com/v1`。应用在其后追加 `/chat/completions`。远端需 HTTPS，回环地址可用 HTTP。 |
| `LLM_MODEL` | 服务商实际提供的模型 ID |
| `LLM_API_KEY` | 文字服务的 Bearer 密钥 |
| `LLM_FORMAT` | 默认 `json_object`。不支持 `response_format` 的服务使用 `prompt`，返回内容仍须通过双语 JSON 校验。 |
| `ELEVEN_LABS_TOKEN` | 可选。已有系统变量时无需复制。缺少时可正常文字对话。 |
| `ELEVENLABS_VOICE_ID` | 默认 `8e19xtAd0zA1JACSYDSd` |
| `ELEVENLABS_MODEL_ID` | 示例使用 `eleven_v3`，留空时回退到 `eleven_flash_v2_5` |

文字模型的三项配置需要同时提供。页面右上角可以查看服务配置状态。已配置只代表参数齐全，实际权限与额度以服务商返回为准。

## 使用

输入中文或日语后按 Enter 发送，Shift + Enter 换行。选择自动朗读时，双语回复先显示，合成完成后开始说话。关闭朗读可按条生成。点击播放键暂停、继续或重播，拖动波形定位。拖动角色旋转视角，双击复位，放大镜切换镜头。刷新或开启新对话会清空页面会话。

## 情绪与语音

新对话的开场语音下方有「惊喜」「害羞」两个试听按钮。两条语音使用已有音色和 Eleven v3 生成，保留了逐字时间和表演数据，切换、重播无需重新合成。

| 试听 | 台词转折 | 已有动作 |
| --- | --- | --- |
| 惊喜 | えっ、本当に？ → ふふっ、やったじゃない。 | C2 抬眉后仰 → B2 闭眼轻笑 → B1 睁眼浅笑 |
| 害羞 | 今日もお疲れさま。 → べ、別に… | B1 关心 → E1 转头回看、红晕与反驳 |

- 实时对话由配置的语言模型一次性返回 `segments` 数组。每轮 1 至 4 段，各段带日语 `ja`、中文 `zh`、语气 `emotion`、强度 `intensity`、姿态 `gesture` 和可选红晕 `blush`。强度与红晕范围为 0 至 1。服务端拼接双语台词，并用清理后的日语字符偏移记录分段。未知动作按自然站立处理，保留旧格式和本地试听兼容。聊天时不调用本地 Codex。
- 每条实时语音下的「表演分段」可展开查看各段起始时间、语气、强度和实际采用的动作，播放时标出当前段。使用 `eleven_v3` 时会显示实际随台词提交的语音标签。相邻段语气相同会沿用上一标签。标签仅表示合成请求中的语气提示，实际发声效果以听感为准。托腮和抱臂需要完成抬手与收手，时长不足或强度过低时退为轻微头部动作。
- 眉眼和身体分别混合，段间保留上一个姿势，让目光稍早过渡。暂停或跳转时用骨骼插值和表情缓动吸收变化，口型直接跟随音频。启用系统「减少动态效果」时保留口型，关闭姿势动画。
- 实时语音遵循 `ELEVENLABS_MODEL_ID`。Flash v2.5 保留台词、标点，按各段长度与表现强度轻调整句语速。示例配置使用 `eleven_v3`，支持与试听相同的[情绪标签](https://elevenlabs.io/docs/help-center/product/core-capabilities/text-to-speech/how-do-audio-tags-work-with-eleven-v3-and-v4)。代码也识别 `eleven_v4` 与 `eleven_v4_turbo`，未使用这两种模型实测。实际可用性、音色表现和额度消耗依账号和模型而定。
- 服务端对日语及表演参数一起签名，仅从固定映射生成标签，一条回复只发一次合成请求。返回的标签不会进入字幕和嘴型时间轴。
- `src/lib/performance.ts` 在逐字时间附近寻找停顿后的首个有效声音，减少笑声或结巴早于文字标注的错位。没有可信时间戳时，用句内位置和邻近停顿估计。重播、拖动均按同一时钟重新采样。情绪来自台词意图，音频用于校时，无法保证合成器每次都演出相同的情绪。
- `src/lib/acting.ts` 保留 V16 动画中的眉眼、颈部、红晕、头发及肢体。说话时以音频嘴型替换预制开口，仅保留部分笑意。短句避开来不及完成的托腮、抱臂。系统启用「减少动态效果」时只驱动口型。

## 代码和数据流

- `src/app/page.tsx` 在请求时读取配置，只把展示所需的状态和模型标识传给 React 客户端。
- `src/components/useDialogue.ts` 负责发言、取消、失败恢复及会话内回放。聊天记录只保存在当前页面。
- `POST /api/reply` 接收一条最多 500 字符的消息和最近六轮用户输入、日语回复。通过 [Chat Completions](https://developers.openai.com/api/reference/resources/chat/subresources/completions/methods/create) 获取 `ja` 和 `zh`。失败时保留输入，不自动重试付费请求。
- `POST /api/speech` 验证日语台词和表演参数及一小时有效的签名，用 [ElevenLabs 带时间戳的语音合成接口](https://elevenlabs.io/docs/api-reference/text-to-speech/convert-with-timestamps) 合成日语。中文翻译和用户原文不会发送给语音服务。签名用于限制可朗读的内容，不提供用户身份验证或防重放保证。
- `src/lib/playback.ts`、`lips.ts` 和 `stage.ts` 使用 Web Audio 输出时钟、字符时间戳与音频能量估算嘴型。Three.js 按需加载。播放结束或中断时复位。
- `public/` 包含角色 GLB、实验室背景、头像、开场语音、录制示例和原有三条日语试听。试听来自先前整理的[语音资料](https://huggingface.co/datasets/starrydark/Makise_Kurisu_Voice)和[角色页](https://steinsgate.jp/sgflash.html)。素材和音色仅沿用作本地验证，公开分发前须自行确认使用授权。

## 验证与运行边界

```sh
npm run check
npm run build
npm start
```

`check` 包括 ESLint、类型检查、回环 HTTP 服务集成测试和嘴型回归，测试不需要真实密钥。生产构建也可用 `npm start -- -p 4180` 指定端口。

本阶段仅供本机单用户使用。启动脚本绑定 `127.0.0.1`，付费接口检查本机 Host、Origin 和请求体。请勿直接代理至公网。若后续上线，需要先接入用户鉴权、用量限制和部署域名校验。新生成的对话和语音可能消耗服务商额度，取消本地等待无法撤回已经受理的费用。
