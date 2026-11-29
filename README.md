# U Campus Helper

U Campus Helper 是一个面向 U 校园网页的浏览器用户脚本项目，组合使用：

- Chrome 浏览器 + Tampermonkey
- 本地 faster-whisper 服务：听力音频转写
- DeepSeek Chat Completions API：听力文本翻译与题目分析
- 网页 DOM 自动化：读取选项、选择、提交及页面流程操作

> **重要说明**
> - 本项目为社区学习辅助工具，与 U 校园、Unipus、DeepSeek、OpenAI 均无隶属或官方合作关系。
> - 请遵守课程平台的服务条款、学校规定、版权要求及当地法律。使用者应自行确认是否允许自动化操作和 AI 辅助。
> - 本项目按特定页面 DOM 编写。网站更新后，按钮、播放器或题目结构可能变化，功能不保证永久兼容。
> - 自动播放受浏览器自动播放策略、用户手势和网站播放器实现影响。
> - 请勿将 API Key、账号密码、课程个人数据或带有个人信息的日志提交到公开仓库。

## 项目结构

```text
U-Campus-Helper/
├─ userscript/
│  └─ UCampusHelper.user.js
├─ whisper-server/
│  ├─ whisper_server.py
│  ├─ requirements.txt
│  └─ 启动Whisper服务.bat
├─ docs/
├─ .gitignore
├─ LICENSE
└─ README.md
```

## 一、安装浏览器脚本

1. 使用 Chrome 安装 Tampermonkey。
2. 打开 Tampermonkey 管理面板，选择“添加新脚本”。
3. 用文本编辑器打开 `userscript/UCampusHelper.user.js`，复制全部内容到编辑器并保存。
4. 打开支持的 U 校园课程页面并刷新。
5. 在脚本面板的 API 设置中填写自己的 DeepSeek API Key 并保存。

脚本需要通过 Tampermonkey 的 `@connect` 权限访问本地 Whisper、DeepSeek API 和课程音频 CDN。首次安装时请检查并确认权限提示。

## 二、安装本地 Whisper 服务（Windows）

建议使用 Python 3.10/3.11。也可以在已配置好的 Anaconda 环境中操作。

1. 将 `whisper-server` 文件夹放到本地合适的位置，例如 `E:\UCampusWhisper`。
2. 在该文件夹中打开终端。
3. 执行：

   ```powershell
   python -m pip install -r requirements.txt
   ```

4. 启动服务：

   ```powershell
   python -m uvicorn whisper_server:app --host 127.0.0.1 --port 8765
   ```

   或双击 `启动Whisper服务.bat`。

5. 浏览器访问 `http://127.0.0.1:8765/health`，看到 JSON 状态即表示服务启动成功。

首次启动会下载 `base.en` 模型，需要联网并等待下载完成。服务运行期间不要关闭终端窗口。

## 三、脚本默认配置

- Whisper：`http://127.0.0.1:8765/transcribe`
- DeepSeek：`https://api.deepseek.com/chat/completions`
- 默认模型：`deepseek-flash`（如服务端不支持，请在面板中改成 DeepSeek 控制台当前可用的模型）
- 音频模型：`base.en`，CPU + INT8

DeepSeek API Key 由使用者自行申请并填写，**不要写入源代码或提交到 GitHub**。如曾经把 Key 发到聊天、截图或公开仓库，请立即撤销并重新生成。

## 四、常见问题

### 1. 页面提示 GM 请求拒绝连接
检查脚本头部 `@connect` 是否包含报错中显示的音频域名。网站可能使用不同 CDN 域名；只添加确实需要的域名，不建议长期使用 `@connect *`。

### 2. 一直显示转写中
检查 Whisper 服务终端是否出现“收到音频，正在转写……”。如果没有，说明请求没有到达本地服务；如果出现但没有完成，检查模型下载、CPU 占用和终端报错。

### 3. 本地服务无法连接
确认服务监听地址为 `127.0.0.1:8765`，并在浏览器打开 `/health` 检查。不要把服务绑定到 `0.0.0.0` 后暴露到公网。

### 4. 自动提交或下一节按钮失效
课程网页可能调整 DOM 或弹窗。请提供脱敏后的按钮结构和运行日志，再针对新页面结构更新脚本。

## 隐私与安全

- 音频会发送到本机 Whisper 服务进行转写。
- 转写文本及题目上下文会发送到你配置的 DeepSeek API。
- API Key 保存在 Tampermonkey 扩展存储中，不应写入仓库。
- 本地 Whisper 服务仅绑定回环地址 `127.0.0.1`。
- 分享日志或截图前，请删除姓名、学号、课程标识、令牌及其他个人信息。

## 免责声明

本项目按“现状”提供，不提供任何明示或暗示保证。使用者需自行承担使用风险，并确保其使用方式符合平台规则、学校要求和适用法律。
