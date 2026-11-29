<div align="center">

# U Campus Helper

### U 校园英语听力辅助工具 · Local Whisper + DeepSeek

**本地语音转写 · AI 听力理解 · 题目辅助 · 学习流程自动化**

[![Chrome](https://img.shields.io/badge/Browser-Chrome-4285F4?logo=googlechrome&logoColor=white)](https://www.google.com/chrome/)
[![Tampermonkey](https://img.shields.io/badge/Userscript-Tampermonkey-00485B?logo=tampermonkey&logoColor=white)](https://www.tampermonkey.net/)
[![Python](https://img.shields.io/badge/Python-3.x-3776AB?logo=python&logoColor=white)](https://www.python.org/)
[![Whisper](https://img.shields.io/badge/Speech--to--Text-Whisper-412991)](https://github.com/SYSTRAN/faster-whisper)
[![AI](https://img.shields.io/badge/AI-DeepSeek-1E6FFF)](https://www.deepseek.com/)
[![License](https://img.shields.io/badge/License-MIT-green.svg)](LICENSE)

**中文** · [English](#english)

</div>

---

## 项目简介 | Introduction

**U Campus Helper** 是一个面向 U 校园英语学习页面的浏览器用户脚本。项目采用 **Chrome + Tampermonkey + 本地 faster-whisper + DeepSeek API** 的组合，帮助用户转写英语听力音频、理解听力内容，并提供题目辅助与学习流程自动化功能。

它由浏览器脚本和本地 Whisper 服务两部分组成。音频可以在本机完成语音转写；听力文本及必要的题目上下文会按功能需要发送给 DeepSeek API 进行 AI 分析。

> 本项目为独立的学习辅助工具，与 U 校园、Unipus、DeepSeek 均无官方合作或隶属关系。

## 功能展示 | Features

```mermaid
flowchart LR
    A["U 校园听力页面"] --> B["U Campus Helper"]
    B --> C["获取页面音频"]
    C --> D["本地 Whisper 转写"]
    D --> E["生成英语听力文本"]
    E --> F["DeepSeek AI 分析"]
    F --> G["翻译 / 内容理解 / 题目辅助"]
    G --> H["用户检查与确认"]
    H --> I["提交与继续学习辅助"]
```

| 功能 | 说明 |
|---|---|
| 🎧 音频辅助 | 检测学习页面中的听力音频 |
| 📝 英语转写 | 调用本机 faster-whisper，将音频转为英文文本 |
| 🌏 内容理解 | 通过 DeepSeek API 辅助翻译、分析听力内容 |
| 📚 题目辅助 | 结合听力文本，为题目理解和作答提供辅助 |
| 🔁 流程辅助 | 根据脚本版本支持提交、继续学习及相关弹窗操作 |
| ⚙️ 参数配置 | 可配置本地 Whisper 地址、DeepSeek API 地址、模型和 API Key |

> 具体功能以仓库中发布的脚本版本和实际页面兼容情况为准。自动化操作前请检查答案，并遵守课程及学校的使用规定。

## 项目结构 | Project Structure

```text
U-Campus-Helper/
├── userscript/
│   └── UCampusHelper.user.js       # Chrome 油猴脚本
├── whisper-server/
│   ├── whisper_server.py           # 本地 Whisper API 服务
│   ├── requirements.txt             # Python 依赖
│   └── 启动Whisper服务.bat          # Windows 启动脚本
├── docs/
│   └── 发布前检查清单.md
├── .gitignore
├── LICENSE
└── README.md
```

## 安装与配置 | Installation

### 1. 安装 Chrome 和 Tampermonkey

1. 安装 [Google Chrome](https://www.google.com/chrome/)。
2. 在 Chrome 中安装 [Tampermonkey（篡改猴）](https://www.tampermonkey.net/) 扩展。
3. 确认浏览器工具栏中出现 Tampermonkey 图标。

### 2. 安装 U Campus Helper 用户脚本

1. 打开本仓库的 `userscript` 文件夹。
2. 点击 `UCampusHelper.user.js` 文件。
3. 点击 GitHub 页面上的 **Raw** 按钮，浏览器通常会自动唤起 Tampermonkey 安装页面。
4. 在 Tampermonkey 页面中检查脚本信息，点击 **安装**。
5. 返回 U 校园页面并刷新，确认脚本面板正常出现。

如果点击 Raw 后没有出现安装页面，请先确认 Tampermonkey 已启用，再尝试将 `.user.js` 文件下载到本机并用 Chrome 打开。

### 3. 配置本地 Whisper 服务

本项目使用本地 faster-whisper 服务进行语音转写。请先安装 Python；如果使用 Anaconda，也可以在 Anaconda Prompt 中操作。

**Windows 快速启动：**

1. 下载或克隆本仓库。
2. 进入 `whisper-server` 文件夹。
3. 双击运行 `启动Whisper服务.bat`。
4. 首次启动时会安装依赖，并下载 Whisper 模型；请保持网络连接并耐心等待。
5. 服务启动后，保持终端窗口开启。

默认服务地址：

| 用途 | 地址 |
|---|---|
| 健康检查 | `http://127.0.0.1:8765/health` |
| 音频转写接口 | `http://127.0.0.1:8765/transcribe` |
| API 文档 | `http://127.0.0.1:8765/docs` |

看到健康检查返回类似 `{"status":"ok","model":"base.en"}`，说明服务已启动。

**手动启动（可选）：**

在 `whisper-server` 文件夹打开终端，执行：

```bash
python -m pip install -r requirements.txt
python -m uvicorn whisper_server:app --host 127.0.0.1 --port 8765
```

默认使用 CPU + INT8 运行 `base.en` 模型。首次运行需要下载模型文件，实际速度取决于电脑性能。

### 4. 配置 DeepSeek API Key

1. 打开 [DeepSeek 开放平台](https://platform.deepseek.com/) 并登录。
2. 在平台创建自己的 API Key。
3. 回到 U 校园页面，打开 U Campus Helper 的设置面板。
4. 在对应输入框填写 DeepSeek API Key。
5. 检查 API 地址和模型名称是否与当前账号可用配置一致，然后保存设置。

常用 API 地址：

```text
https://api.deepseek.com/chat/completions
```

脚本默认模型配置可能会随版本调整；如果接口提示模型不存在或不可用，请以 DeepSeek 开放平台当前支持的模型名称为准。

**安全提醒：API Key 只填写在本机脚本设置中，不要写进源代码、README、截图或公开仓库。不要把自己的 API Key 发给他人。**

### 5. 检查完整工作流程

```mermaid
flowchart TD
    A["安装 Chrome"] --> B["安装 Tampermonkey"]
    B --> C["安装 U Campus Helper 脚本"]
    C --> D["安装 Python 依赖并启动 Whisper"]
    D --> E["访问 /health 检查服务"]
    E --> F["在脚本设置中填写 DeepSeek API Key"]
    F --> G["打开 U 校园听力页面"]
    G --> H["按页面提示使用听力辅助功能"]
```

## 配置说明 | Configuration

| 配置项 | 默认值 / 说明 |
|---|---|
| Whisper 服务地址 | `http://127.0.0.1:8765/transcribe` |
| Whisper 健康检查 | `http://127.0.0.1:8765/health` |
| DeepSeek API 地址 | `https://api.deepseek.com/chat/completions` |
| DeepSeek API Key | 由用户在脚本设置面板自行填写 |
| Whisper 模型 | `base.en`（默认配置） |

请以当前发布脚本的设置面板为准。不要将本地服务地址改成公网地址，也不要把本地服务直接暴露到互联网。

## 常见问题 | FAQ

**Q1：打开 U 校园页面后没有看到脚本面板？**

- 检查 Tampermonkey 是否已启用。
- 检查 U Campus Helper 脚本是否已启用。
- 刷新页面，确认当前页面域名与脚本匹配范围一致。

**Q2：提示无法连接 Whisper 服务？**

- 确认启动 Whisper 的终端窗口没有关闭。
- 在浏览器打开 `http://127.0.0.1:8765/health` 检查服务状态。
- 确认端口为 `8765`，且脚本设置中的地址正确。
- 如果浏览器或系统代理影响本地连接，请检查代理软件对 `127.0.0.1` / `localhost` 的处理规则。

**Q3：第一次启动 Whisper 很慢？**

首次运行需要下载模型文件。模型加载也会占用内存和 CPU，请等待终端显示模型加载成功。

**Q4：DeepSeek API 调用失败？**

- 检查 API Key 是否填写正确、是否仍有效。
- 检查账号 API 服务状态和余额/额度。
- 检查 API 地址与模型名称是否正确。
- 查看脚本面板或浏览器控制台中的错误信息。

**Q5：能否在其他浏览器或移动设备使用？**

当前项目主要面向桌面 Chrome + Tampermonkey + Windows 本地 Whisper 服务环境。其他浏览器、移动设备及不同页面版本尚需自行验证。

## 隐私与安全 | Privacy & Security

- Whisper 服务默认绑定 `127.0.0.1`，仅供本机访问。请勿随意改为 `0.0.0.0` 或暴露到公网。
- 音频由本地 Whisper 服务处理；为使用 AI 分析功能，听力文本及必要的题目上下文会发送至 DeepSeek API。
- 请阅读并遵守 DeepSeek 平台的隐私政策及相关服务条款。
- 不要在 GitHub 上传 API Key、Cookie、账号密码、个人信息、课程记录或未经授权的音频。
- 使用前请确认符合所在学校、课程平台及相关服务的规则。

## 免责声明 | Disclaimer

本项目仅用于编程学习、英语学习辅助及技术交流。用户应自行判断 AI 输出内容，并对自己的操作负责。项目不保证适配所有课程、页面版本或浏览器环境。请勿将本工具用于违反学校规定、课程要求或平台服务条款的用途。

## 参与贡献 | Contributing

欢迎提交 Issue 反馈问题，也欢迎通过 Pull Request 改进代码、文档和兼容性。提交前请移除所有个人 API Key、Cookie、账号信息和课程数据。

## License

本项目采用 [MIT License](LICENSE) 开源协议。使用、修改和分发时请保留原始版权与许可声明。

---

<a id="english"></a>

## English

**U Campus Helper** is a browser userscript designed to assist with English listening activities on U Campus pages. It combines **Chrome, Tampermonkey, local faster-whisper, and the DeepSeek API**.

### Highlights

- Detects listening audio on supported course pages.
- Transcribes English audio locally with faster-whisper.
- Uses DeepSeek API to assist with translation and listening comprehension.
- Provides question assistance and supported learning-workflow automation.
- Lets users configure the local Whisper endpoint, DeepSeek endpoint, model, and API key.

### Quick Setup

1. Install [Google Chrome](https://www.google.com/chrome/) and the [Tampermonkey extension](https://www.tampermonkey.net/).
2. Open `userscript/UCampusHelper.user.js` in this repository and click **Raw** to install it in Tampermonkey.
3. Install Python dependencies from the `whisper-server` directory:

   ```bash
   python -m pip install -r requirements.txt
   ```

4. Start the local service:

   ```bash
   python -m uvicorn whisper_server:app --host 127.0.0.1 --port 8765
   ```

5. Verify the service at `http://127.0.0.1:8765/health`.
6. Create an API key on the [DeepSeek Open Platform](https://platform.deepseek.com/).
7. Open the userscript settings on a supported U Campus page and enter your API key. Keep the key private and never commit it to Git.

### Default Endpoints

- Whisper transcription: `http://127.0.0.1:8765/transcribe`
- Whisper health check: `http://127.0.0.1:8765/health`
- DeepSeek Chat Completions: `https://api.deepseek.com/chat/completions`

The model name may need to be changed to one currently supported by your DeepSeek account.

### Privacy

Audio is processed by the local Whisper service by default. Listening transcripts and relevant question context may be sent to DeepSeek when AI features are used. Do not expose the local service to the public internet, and never publish API keys, cookies, credentials, or personal course data.

### Disclaimer

This is an independent community project and is not affiliated with or endorsed by U Campus, Unipus, or DeepSeek. Use it responsibly and comply with your institution's and the platform's rules.

---

<div align="center">

**如果这个项目对你有帮助，欢迎点亮 Star ⭐，也欢迎提交 Issue 和改进建议。**

**If you find this project useful, consider giving it a ⭐ and contributing!**

</div>
