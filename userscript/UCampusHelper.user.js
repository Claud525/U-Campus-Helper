// ==UserScript==
// @name         U Campus Helper V2.0.9
// @namespace    https://ucontent.unipus.cn/
// @version      2.0.9
// @description  V2.0.9：继续学习后自动点击“我知道了”，等待3秒再播放下一节
// @match        *://*.unipus.cn/*
// @match        *://unipus.cn/*
// @run-at       document-idle
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @connect      127.0.0.1
// @connect      localhost
// @connect      api.deepseek.com
// @connect      *.unipus.cn
// @connect      ucontent.cdn.unipus.cn
// ==/UserScript==

(() => {
    'use strict';

    // 与 V1.5 一样，只在顶层页面运行，避免同源 iframe 重复注入多个助手实例。
    if (window.top !== window.self) return;

    // ====== 默认设置 ======
    const DEFAULTS = {
        whisperUrl: 'http://127.0.0.1:8765/transcribe',
        deepseekUrl: 'https://api.deepseek.com/chat/completions',
        deepseekModel: 'deepseek-flash',
        apiKey: ''
    };

    const config = {
        whisperUrl: GM_getValue('uch_v20_whisper_url', DEFAULTS.whisperUrl),
        deepseekUrl: GM_getValue('uch_v20_deepseek_url', DEFAULTS.deepseekUrl),
        deepseekModel: GM_getValue('uch_v20_deepseek_model', DEFAULTS.deepseekModel),
        apiKey: GM_getValue('uch_v20_deepseek_key', DEFAULTS.apiKey)
    };

    const state = {
        enabled: false,
        busy: false,
        currentMedia: null,
        mediaStates: new WeakMap(),
        attachedMedia: new WeakSet(),
        documents: new Set(),
        observer: null,
        scanTimer: null,
        logs: []
    };

    const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
    const normalizeText = value => String(value || '').replace(/\s+/g, ' ').trim();

    // ====== 面板 ======
    const host = document.createElement('div');
    host.id = 'uc-campus-helper-v20-host';
    host.style.cssText = 'position:fixed;right:18px;bottom:18px;z-index:2147483647;';
    (document.documentElement || document.body).appendChild(host);
    const shadow = host.attachShadow({ mode: 'open' });

    shadow.innerHTML = `
      <style>
        *{box-sizing:border-box;font-family:Arial,"Microsoft YaHei",sans-serif}
        .panel{width:360px;background:#fff;color:#20242b;border:1px solid #d9dee8;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.2);overflow:hidden;font-size:13px}
        .head{display:flex;align-items:center;justify-content:space-between;padding:11px 13px;background:#2458d3;color:white;font-weight:700;font-size:14px}
        .head button{border:0;background:transparent;color:#fff;font-size:18px;cursor:pointer}
        .body{padding:12px}
        .status{padding:9px 10px;background:#f2f5fb;border-radius:7px;line-height:1.55;min-height:42px;word-break:break-word;margin-bottom:9px}
        .buttons{display:grid;grid-template-columns:1fr 1fr;gap:7px;margin-bottom:10px}
        button.action{border:0;border-radius:7px;padding:9px 8px;cursor:pointer;font-weight:600;background:#e9eef8;color:#1f376d}
        button.primary{background:#2458d3;color:white}
        button.danger{background:#fff0f0;color:#b42318}
        button:disabled{opacity:.55;cursor:not-allowed}
        details{border-top:1px solid #e7eaf0;padding-top:9px;margin-top:7px}
        summary{cursor:pointer;font-weight:700;margin-bottom:8px}
        label{display:block;font-size:12px;color:#4e5665;margin:8px 0 4px}
        input{width:100%;border:1px solid #ccd3df;border-radius:6px;padding:7px 8px;font-size:12px;outline:none}
        input:focus{border-color:#2458d3}
        .save{width:100%;margin-top:9px;background:#e8f3ec!important;color:#176b38!important}
        .logs{max-height:105px;overflow:auto;background:#f8f9fb;border-radius:6px;padding:7px 8px;margin-top:8px;font-size:11px;line-height:1.5;color:#596273;white-space:pre-wrap;word-break:break-word}
        .hint{font-size:11px;color:#6b7280;line-height:1.5;margin-top:7px}
        .collapsed .body{display:none}
      </style>
      <div class="panel" id="panel">
        <div class="head">
          <span>U Campus Helper V2.0.9</span>
          <button id="fold" title="收起/展开">−</button>
        </div>
        <div class="body">
          <div class="status" id="status">待启动。请先启动本地 Whisper 服务，再点击“开始自动学习”。</div>
          <div class="buttons">
            <button class="action primary" id="start">开始自动学习</button>
            <button class="action danger" id="stop">停止自动学习</button>
            <button class="action" id="retry">手动重试当前音频</button>
            <button class="action" id="health">测试 Whisper 服务</button>
          </div>
          <details>
            <summary>API 与服务设置</summary>
            <label>本地 Whisper 地址</label>
            <input id="whisperUrl" spellcheck="false">
            <label>DeepSeek API 地址</label>
            <input id="deepseekUrl" spellcheck="false">
            <label>DeepSeek 模型</label>
            <input id="deepseekModel" spellcheck="false" placeholder="deepseek-flash">
            <label>DeepSeek API Key（仅保存在 Tampermonkey）</label>
            <input id="apiKey" type="password" autocomplete="off" spellcheck="false" placeholder="在这里输入新生成的 API Key">
            <button class="action save" id="save">保存设置</button>
            <div class="hint">API Key 不要发到聊天或截图中。默认使用本地 Whisper：127.0.0.1:8765。</div>
          </details>
          <div class="logs" id="logs">运行日志：\n等待操作。</div>
          <div class="hint">流程：播放听力 → Whisper 转写 → DeepSeek 分析 → 自动答题提交 → 继续学习 → 点击“我知道了” → 等待3秒播放下一节。</div>
        </div>
      </div>
    `;

    const $ = selector => shadow.querySelector(selector);
    const statusEl = $('#status');
    const logsEl = $('#logs');

    $('#whisperUrl').value = config.whisperUrl;
    $('#deepseekUrl').value = config.deepseekUrl;
    $('#deepseekModel').value = config.deepseekModel;
    $('#apiKey').value = config.apiKey;

    function setStatus(message) {
        statusEl.textContent = message;
        addLog(message);
    }

    function addLog(message) {
        const stamp = new Date().toLocaleTimeString();
        state.logs.unshift(`[${stamp}] ${message}`);
        state.logs = state.logs.slice(0, 12);
        logsEl.textContent = state.logs.join('\n');
    }

    $('#fold').addEventListener('click', () => {
        const panel = $('#panel');
        panel.classList.toggle('collapsed');
        $('#fold').textContent = panel.classList.contains('collapsed') ? '+' : '−';
    });

    $('#save').addEventListener('click', () => {
        config.whisperUrl = $('#whisperUrl').value.trim() || DEFAULTS.whisperUrl;
        config.deepseekUrl = $('#deepseekUrl').value.trim() || DEFAULTS.deepseekUrl;
        config.deepseekModel = $('#deepseekModel').value.trim() || DEFAULTS.deepseekModel;
        config.apiKey = $('#apiKey').value.trim();
        GM_setValue('uch_v20_whisper_url', config.whisperUrl);
        GM_setValue('uch_v20_deepseek_url', config.deepseekUrl);
        GM_setValue('uch_v20_deepseek_model', config.deepseekModel);
        GM_setValue('uch_v20_deepseek_key', config.apiKey);
        setStatus('设置已保存。');
    });

    // ====== 跨同源 iframe 查找 ======
    function collectDocuments() {
        const found = [];
        const seen = new Set();
        const visit = doc => {
            if (!doc || seen.has(doc)) return;
            seen.add(doc);
            found.push(doc);
            let frames = [];
            try { frames = [...doc.querySelectorAll('iframe, frame')]; } catch (_) {}
            for (const frame of frames) {
                try {
                    const child = frame.contentDocument;
                    if (child) visit(child);
                } catch (_) {
                    // 跨域 iframe 无法由当前脚本读取。
                }
            }
        };
        visit(document);
        state.documents = new Set(found);
        return found;
    }

    function isVisible(element) {
        if (!element || !element.isConnected) return false;
        try {
            const style = element.ownerDocument.defaultView.getComputedStyle(element);
            return style.display !== 'none' && style.visibility !== 'hidden' && element.getClientRects().length > 0;
        } catch (_) {
            return false;
        }
    }

    function getMediaSignature(media) {
        // 只用媒体地址作标识，不能把 duration 纳入签名：播放刚开始时 duration 可能仍是 NaN，
        // loadedmetadata 到来后变化会错误地清空正在录制的缓存。
        return media.currentSrc || media.src || media.querySelector('source')?.src || '';
    }

    function getMediaNetworkUrl(media) {
        if (!media) return '';
        const candidates = [
            media.currentSrc,
            media.src,
            media.querySelector('source')?.src,
            media.getAttribute('src')
        ].filter(Boolean);
        return candidates.find(url => /^https?:\/\//i.test(url)) || candidates[0] || '';
    }

    function getMediaState(media) {
        let item = state.mediaStates.get(media);
        const signature = getMediaSignature(media);
        if (!item) {
            item = { signature, sourceUrl: getMediaNetworkUrl(media) || signature, handledSignature: null, recorder: null, chunks: [], recorderType: '' };
            state.mediaStates.set(media, item);
        } else if (signature && item.signature !== signature) {
            item.signature = signature;
            item.sourceUrl = getMediaNetworkUrl(media) || signature;
            item.handledSignature = null;
            item.recorder = null;
            item.chunks = [];
            item.recorderType = '';
        }
        return item;
    }

    function getMediaElements() {
        const docs = collectDocuments();
        const all = [];
        for (const doc of docs) {
            try { all.push(...doc.querySelectorAll('audio, video')); } catch (_) {}
        }
        return [...new Set(all)];
    }

    // ====== MSE/流媒体录音备用：播放时捕获媒体元素音轨 ======
    function startCapture(media) {
        const info = getMediaState(media);
        if (info.recorder && info.recorder.state === 'recording') return true;
        try {
            const capture = media.captureStream || media.mozCaptureStream;
            const mediaWindow = media.ownerDocument?.defaultView || window;
            const Recorder = mediaWindow.MediaRecorder || window.MediaRecorder;
            const Stream = mediaWindow.MediaStream || window.MediaStream;
            if (!capture || !Recorder || !Stream) return false;
            const stream = capture.call(media);
            const audioTracks = stream.getAudioTracks();
            if (!audioTracks.length) return false;
            const audioOnly = new Stream(audioTracks);
            const mimeCandidates = [
                'audio/webm;codecs=opus',
                'audio/ogg;codecs=opus',
                'audio/webm'
            ];
            const mimeType = mimeCandidates.find(type => Recorder.isTypeSupported(type));
            const recorder = mimeType ? new Recorder(audioOnly, { mimeType }) : new Recorder(audioOnly);
            info.chunks = [];
            info.recorderType = recorder.mimeType || mimeType || 'audio/webm';
            recorder.addEventListener('dataavailable', event => {
                if (event.data && event.data.size > 0) info.chunks.push(event.data);
            });
            recorder.addEventListener('error', event => {
                addLog(`媒体录音出现问题：${event.error?.message || '未知错误'}`);
            });
            info.recorder = recorder;
            recorder.start(1000);
            return true;
        } catch (error) {
            addLog(`无法启动流媒体录音备用方案：${error.message}`);
            return false;
        }
    }

    async function stopCaptureAndGetBlob(media) {
        const info = getMediaState(media);
        const recorder = info.recorder;
        if (!recorder) return null;
        try {
            if (recorder.state === 'recording') {
                await new Promise(resolve => {
                    recorder.addEventListener('stop', resolve, { once: true });
                    recorder.stop();
                });
            }
            const blob = new Blob(info.chunks, { type: info.recorderType || 'audio/webm' });
            info.recorder = null;
            info.chunks = [];
            return blob.size > 1000 ? blob : null;
        } catch (error) {
            addLog(`读取录音缓存失败：${error.message}`);
            info.recorder = null;
            return null;
        }
    }

    // ====== 监听音频/视频 ======
    function attachMedia(media) {
        if (state.attachedMedia.has(media)) return;
        state.attachedMedia.add(media);
        getMediaState(media);

        media.addEventListener('play', () => {
            state.currentMedia = media;
            const info = getMediaState(media);
            info.sourceUrl = getMediaNetworkUrl(media) || info.sourceUrl || getMediaSignature(media);
            if (state.enabled) startCapture(media);
            addLog('检测到听力开始播放。');
        });
        media.addEventListener('loadstart', () => {
            const info = getMediaState(media);
            info.sourceUrl = getMediaNetworkUrl(media) || info.sourceUrl;
        });
        media.addEventListener('loadedmetadata', () => {
            const info = getMediaState(media);
            info.sourceUrl = getMediaNetworkUrl(media) || info.sourceUrl;
        });
        media.addEventListener('emptied', () => {
            const info = getMediaState(media);
            info.handledSignature = null;
        });
        media.addEventListener('ended', () => {
            state.currentMedia = media;
            if (state.enabled) {
                setStatus('听力播放结束，开始转写音频……');
                processEndedMedia(media);
            }
        });
    }

    function scanMedia() {
        const mediaList = getMediaElements();
        mediaList.forEach(attachMedia);
        if (!state.currentMedia || !state.currentMedia.isConnected) {
            state.currentMedia = mediaList.find(media => !media.paused && !media.ended) ||
                mediaList.find(media => (media.currentSrc || media.src || media.querySelector('source')?.src));
        }
        return mediaList;
    }

    function chooseCurrentMedia() {
        const list = scanMedia();
        const playing = list.find(media => !media.paused && !media.ended);
        if (playing) return playing;
        if (state.currentMedia && state.currentMedia.isConnected) return state.currentMedia;
        const usable = list.filter(media => media.currentSrc || media.src || media.querySelector('source')?.src);
        usable.sort((a, b) => Number(isVisible(b)) - Number(isVisible(a)) || b.readyState - a.readyState);
        return usable[0] || null;
    }

    async function playMedia(media) {
        if (!media) throw new Error('没有找到当前页面的 audio/video 播放器。');
        attachMedia(media);
        state.currentMedia = media;
        startCapture(media);
        if (!media.ended && media.paused) {
            try {
                await media.play();
            } catch (error) {
                throw new Error(`浏览器没有允许脚本自动播放：${error.message}。请手动点击网页播放器的播放按钮，播放结束后脚本会继续处理。`);
            }
        }
        if (media.ended && state.enabled) processEndedMedia(media);
        else setStatus('已接管当前听力。播放结束后会自动转写并答题。');
    }

    // ====== 通用 GM 请求 ======
    function gmRequest(options) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                timeout: options.timeout || 120000,
                ...options,
                onload: response => {
                    if (response.status >= 200 && response.status < 300) resolve(response);
                    else reject(new Error(`HTTP ${response.status}: ${response.responseText || '请求失败'}`));
                },
                onerror: () => reject(new Error('网络请求失败，请检查服务地址、网络或 Tampermonkey @connect 权限。')),
                ontimeout: () => reject(new Error('请求超时。'))
            });
        });
    }

    // 与已成功工作的 V1.5 保持一致：音频 GET 请求直接通过 GM_xmlhttpRequest，
    // onload 先返回原始响应，再由调用处检查 HTTP 状态和 Blob，避免双层包装改变下载行为。
    function gmAudioRequestV15(options) {
        return new Promise((resolve, reject) => {
            GM_xmlhttpRequest({
                ...options,
                onload: resolve,
                onerror: response => {
                    const detail = response?.error || response?.statusText || '网络请求被浏览器或 Tampermonkey 拦截';
                    reject(new Error(detail));
                },
                ontimeout: () => reject(new Error('音频下载请求超时。')),
                onabort: () => reject(new Error('音频下载请求被中止。')),
                timeout: options.timeout || 180000
            });
        });
    }

    // ====== 获取音频文件 ======

    async function getAudioBlob(media) {
        const info = getMediaState(media);
        // 在 ended 事件之后，部分播放器会清空 currentSrc；优先使用播放期间缓存的源地址。
        const url = getMediaNetworkUrl(media) || info.sourceUrl || getMediaSignature(media);
        let gmError = null;

        // 第一优先级：完全复用 V1.5 已验证成功的下载路径。
        // 不先执行 fetch，也不先停止 MediaRecorder，避免改变原来成功的请求时序。
        if (url && /^https?:\/\//i.test(url)) {
            try {
                setStatus('正在通过 V1.5 兼容方式下载网页音频……');
                const response = await gmAudioRequestV15({
                    method: 'GET',
                    url,
                    responseType: 'blob',
                    timeout: 180000
                });

                if (response.status < 200 || response.status >= 300) {
                    throw new Error(`音频下载失败，HTTP ${response.status}`);
                }

                const blob = response.response;
                if (!(blob instanceof Blob) || blob.size < 1000) {
                    throw new Error(`服务器返回的音频为空或过小（${blob?.size || 0} 字节）`);
                }
                addLog(`通过 V1.5 兼容下载方式获取音频成功（${Math.round(blob.size / 1024)} KB）。`);
                return blob;
            } catch (error) {
                gmError = error;
                const hostName = (() => { try { return new URL(url).host; } catch (_) { return '未知域名'; } })();
                addLog(`GM 音频下载未成功（${hostName}）：${error.message}。尝试播放器录音备用方案。`);
            }
        }

        // 第二优先级：从播放时捕获的音轨生成音频文件，适用于 MSE/部分 CDN 播放器。
        const captured = await stopCaptureAndGetBlob(media);
        if (captured && captured.size > 3000) {
            addLog(`已从播放器捕获音轨（${Math.round(captured.size / 1024)} KB）。`);
            return captured;
        }

        // 第三优先级：尝试页面自身的 fetch（例如 blob: URL 或允许 CORS 的 CDN）。
        if (url) {
            try {
                const response = await fetch(url, { credentials: 'include' });
                if (!response.ok) throw new Error(`fetch HTTP ${response.status}`);
                const blob = await response.blob();
                if (blob.size > 1000) {
                    addLog(`通过网页 fetch 获取音频成功（${Math.round(blob.size / 1024)} KB）。`);
                    return blob;
                }
                throw new Error(`fetch 返回的音频过小（${blob.size} 字节）`);
            } catch (error) {
                addLog(`网页 fetch 备用方式也失败：${error.message}`);
            }
        }

        const detail = gmError ? `GM 下载错误：${gmError.message}。` : '';
        throw new Error(`${detail}无法取得音频文件。请确认音频地址仍有效，且 Tampermonkey 已允许访问音频域名。`);
    }

    // ====== 本地 Whisper 转写 ======
    async function transcribeAudio(blob) {
        const form = new FormData();
        let ext = 'webm';
        if (blob.type.includes('ogg')) ext = 'ogg';
        else if (blob.type.includes('mp4') || blob.type.includes('m4a')) ext = 'm4a';
        else if (blob.type.includes('mpeg') || blob.type.includes('mp3')) ext = 'mp3';
        else if (blob.type.includes('wav')) ext = 'wav';
        form.append('file', blob, `ucampus-audio-${Date.now()}.${ext}`);

        const response = await gmRequest({
            method: 'POST',
            url: config.whisperUrl,
            data: form,
            timeout: 300000
        });
        let data;
        try { data = JSON.parse(response.responseText); }
        catch (_) { throw new Error(`Whisper 返回内容无法解析：${response.responseText?.slice(0, 300)}`); }
        if (!data.success || !normalizeText(data.text)) {
            throw new Error(data.detail || 'Whisper 没有识别出有效的听力文本。');
        }
        return normalizeText(data.text);
    }

    // ====== 读取动态题目及选项 ======
    function readQuestions() {
        const docs = collectDocuments();
        const result = [];
        for (const doc of docs) {
            let nodes = [...doc.querySelectorAll('.reply-wrap > .question-common-abs-reply')];
            if (!nodes.length) nodes = [...doc.querySelectorAll('.reply-wrap .question-common-abs-reply')];
            for (const question of nodes) {
                if (!isVisible(question)) continue;
                const title = normalizeText(question.querySelector('.ques-title')?.innerText || '');
                const optionNodes = [...question.querySelectorAll('.option-wrap > .option')];
                const options = optionNodes.map((option, index) => {
                    const letter = normalizeText(option.querySelector('.caption')?.innerText || String.fromCharCode(65 + index)).toUpperCase();
                    const text = normalizeText(option.querySelector('.content')?.innerText || option.querySelector('.content')?.textContent || '');
                    return { letter, text, node: option, selected: option.classList.contains('selected') };
                }).filter(option => option.letter && option.text);
                if (options.length >= 2) {
                    result.push({
                        id: result.length + 1,
                        title: title || String(result.length + 1),
                        options,
                        node: question
                    });
                }
            }
        }
        return result;
    }

    // ====== DeepSeek 分析答案 ======
    function parseJsonContent(text) {
        let content = String(text || '').trim();
        content = content.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '').trim();
        try { return JSON.parse(content); } catch (_) {}
        const start = content.indexOf('{');
        const end = content.lastIndexOf('}');
        if (start >= 0 && end > start) return JSON.parse(content.slice(start, end + 1));
        throw new Error(`DeepSeek 返回的不是有效 JSON：${content.slice(0, 300)}`);
    }

    async function askDeepSeek(transcript, questions) {
        if (!config.apiKey) throw new Error('请先在面板的“API 与服务设置”中填写 DeepSeek API Key，并点击保存设置。');

        const questionPayload = questions.map(question => ({
            id: question.id,
            questionNumber: question.title,
            options: question.options.map(option => ({ letter: option.letter, text: option.text }))
        }));

        const systemPrompt = [
            '你是英语听力选择题解题助手。用户会提供英语听力转写文本以及对应的选择题选项。',
            '题干可能没有显示在网页上，题目所问内容需要结合听力原文和选项推断。',
            '请逐题理解听力内容，找出最有证据支持的选项。不要仅凭常识猜测。',
            '必须为每一道题返回一个答案，答案字母必须来自该题实际提供的选项。',
            '只输出 JSON，不要输出 Markdown 或其他解释。格式：{"answers":[{"id":1,"letter":"A","reason":"简短依据","confidence":0.85}]}。',
            'id 必须对应输入中的题目 id；letter 只能是该题提供的选项字母。'
        ].join('\n');

        const userPrompt = `听力原文：\n${transcript}\n\n网页选择题及选项：\n${JSON.stringify(questionPayload, null, 2)}\n\n请按要求返回全部题目的 JSON 答案。`;

        const response = await gmRequest({
            method: 'POST',
            url: config.deepseekUrl,
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${config.apiKey}`
            },
            data: JSON.stringify({
                model: config.deepseekModel,
                messages: [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: userPrompt }
                ],
                thinking: { type: 'disabled' },
                response_format: { type: 'json_object' },
                temperature: 0.1,
                max_tokens: 3000,
                stream: false
            }),
            timeout: 180000
        });

        let data;
        try { data = JSON.parse(response.responseText); }
        catch (_) { throw new Error(`DeepSeek 返回无法解析：${response.responseText?.slice(0, 500)}`); }
        if (data.error) throw new Error(data.error.message || JSON.stringify(data.error));
        const content = data.choices?.[0]?.message?.content;
        if (!content) throw new Error('DeepSeek 没有返回答案内容。');
        const parsed = parseJsonContent(content);
        if (!Array.isArray(parsed.answers)) throw new Error('DeepSeek 返回格式缺少 answers 数组。');
        return parsed.answers;
    }

    // ====== 选择答案 ======
    async function applyAnswers(questions, answers) {
        const used = new Set();
        const normalizedAnswers = [];
        for (const answer of answers) {
            const id = Number(answer.id ?? answer.question ?? answer.number);
            const question = questions.find(item => item.id === id) || questions[normalizedAnswers.length];
            if (!question) continue;
            const rawLetter = normalizeText(answer.letter || answer.answer || '').toUpperCase();
            const letter = rawLetter.match(/\b([A-D])\b/)?.[1] || rawLetter.match(/^([A-D])/)?.[1];
            const option = question.options.find(item => item.letter.toUpperCase() === letter);
            if (!option) throw new Error(`第 ${question.title} 题：DeepSeek 返回的选项 ${letter || '(空)'} 不存在。`);
            if (used.has(question.id)) continue;
            used.add(question.id);
            normalizedAnswers.push({ question, option, reason: answer.reason || '' });
        }

        if (normalizedAnswers.length !== questions.length) {
            const got = normalizedAnswers.map(item => item.question.id);
            const missing = questions.filter(item => !got.includes(item.id)).map(item => item.title);
            throw new Error(`答案数量不完整，缺少题目：${missing.join('、') || '未知'}。为避免错交，已停止自动提交。`);
        }

        for (const item of normalizedAnswers) {
            if (!state.enabled) throw new Error('自动学习已停止。');
            const { question, option } = item;
            if (!option.node.classList.contains('selected')) {
                option.node.click();
                await sleep(350);
            }
            if (!option.node.classList.contains('selected')) {
                throw new Error(`第 ${question.title} 题选择 ${option.letter} 后，页面没有出现 selected 状态，已停止提交。`);
            }
            addLog(`第 ${question.title} 题已选择 ${option.letter}。`);
        }
        return true;
    }

    // ====== 提交与继续学习 ======
    // U校园当前提交按钮的实际结构：
    // <footer id="pc-foot"><div class="question-common-course-page"><a class="btn">提交</a></div></footer>
    // 因此优先使用 #pc-foot 下的精确选择器，再使用 a.btn + 文本作为兼容回退。
    function normalizeActionLabel(value) {
        // U校园的可访问名称/innerText 可能把中文字符拆成带空格的形式，
        // 例如“确定”会读取为“确 定”，“提交”会读取为“提 交”。
        // 按钮名称比较时移除所有空白，避免误判为不同文字。
        return String(value || '')
            .replace(/[\u200B-\u200D\uFEFF]/g, '')
            .replace(/[\u00A0\u3000]/g, '')
            .replace(/\s+/g, '')
            .trim();
    }

    function getActionText(element) {
        if (!element) return '';
        // 有些 React/Ant Design 页面 innerText 与 textContent 的可读性不同，
        // 逐项尝试，避免一个仅含空白的 textContent 阻断 innerText/aria-label。
        const values = [
            element.innerText,
            element.textContent,
            element.getAttribute?.('aria-label'),
            element.getAttribute?.('title')
        ];
        for (const value of values) {
            const label = normalizeActionLabel(value);
            if (label) return label;
        }
        return '';
    }

    function isActionAvailable(element) {
        if (!element || !element.isConnected) return false;
        if (element.disabled || element.getAttribute?.('aria-disabled') === 'true') return false;
        // 不依赖 getClientRects()：某些页面在过渡动画/滚动容器中会暂时返回空。
        // 只排除明确 display:none 或 visibility:hidden 的元素。
        try {
            let node = element;
            const view = element.ownerDocument?.defaultView || window;
            while (node && node.nodeType === 1) {
                const style = view.getComputedStyle(node);
                if (style.display === 'none' || style.visibility === 'hidden' || style.visibility === 'collapse') {
                    return false;
                }
                node = node.parentElement;
            }
        } catch (_) {
            // 样式读取失败时，以节点仍连接在文档中为准。
        }
        return element.isConnected;
    }

    function findContinueLearningButton() {
        // 用户确认的实际元素：<a class="btn">继续学习</a>
        // Accessibility Name 为“继续学习”，Role 为 link；不可键盘聚焦不影响 element.click()。
        for (const doc of collectDocuments()) {
            let links = [];
            try { links = [...doc.querySelectorAll('a.btn')]; } catch (_) {}
            links = links.filter(isActionAvailable);

            // 首选从真实链接的可读名称中精确匹配。
            const exact = links.filter(link => {
                const label = getActionText(link);
                return label === '继续学习' || label.includes('继续学习');
            });
            if (exact.length) {
                const footerExact = exact.find(link =>
                    link.matches?.('#pc-foot .question-common-course-page a.btn, #pc-foot a.btn')
                );
                return footerExact || exact[0];
            }

            // 已完成提交确认后的兜底：此前确认过课程页脚的操作位就是 a.btn。
            // 若页脚只剩一个可用链接，且它已不再显示“提交”，就把它视为下一步链接。
            let footerLinks = [];
            try {
                footerLinks = [...doc.querySelectorAll('#pc-foot .question-common-course-page a.btn')]
                    .filter(isActionAvailable);
            } catch (_) {}
            if (footerLinks.length === 1) {
                const label = getActionText(footerLinks[0]);
                if (label && label !== '提交' && label.includes('继续')) return footerLinks[0];
                if (!label && footerLinks[0].isConnected) return footerLinks[0];
            }
        }
        return null;
    }

    function findLinkByText(text) {
        if (text === '继续学习') return findContinueLearningButton();

        for (const doc of collectDocuments()) {
            const candidates = [];
            if (text === '提交') {
                let exact = [];
                let footerButtons = [];
                try { exact = [...doc.querySelectorAll('#pc-foot .question-common-course-page a.btn')]; } catch (_) {}
                try { footerButtons = [...doc.querySelectorAll('#pc-foot a.btn')]; } catch (_) {}

                for (const link of [...exact, ...footerButtons]) {
                    if (link.isConnected && getActionText(link) === '提交' && isActionAvailable(link)) return link;
                }
                const uniqueExact = exact.filter(link => isActionAvailable(link));
                if (uniqueExact.length === 1 && getActionText(uniqueExact[0]) !== '继续学习') return uniqueExact[0];
                const uniqueFooter = footerButtons.filter(link => isActionAvailable(link));
                if (uniqueFooter.length === 1 && getActionText(uniqueFooter[0]) !== '继续学习') return uniqueFooter[0];
            }

            try { candidates.push(...doc.querySelectorAll('a.btn')); } catch (_) {}
            try { candidates.push(...doc.querySelectorAll('button')); } catch (_) {}
            try { candidates.push(...doc.querySelectorAll('[role="button"]')); } catch (_) {}

            const seen = new Set();
            for (const element of candidates) {
                if (seen.has(element)) continue;
                seen.add(element);
                const actual = getActionText(element);
                if ((actual === text || actual.replace(/[：:。！!？?]/g, '') === text) && isActionAvailable(element)) {
                    return element;
                }
            }
        }
        return null;
    }

    function clickActionLink(link) {
        if (!link || !link.isConnected) throw new Error('按钮在点击前已从页面移除。');
        try { link.scrollIntoView({ block: 'center', inline: 'nearest' }); } catch (_) {}
        link.click();
    }

    async function waitForLink(text, timeoutMs = 25000) {
        const deadline = Date.now() + timeoutMs;
        while (state.enabled && Date.now() < deadline) {
            const link = text === '继续学习'
                ? findContinueLearningButton()
                : findLinkByText(text);
            if (link) return link;
            await sleep(350);
        }
        return null;
    }


    // ====== 下一节提示弹窗：“我知道了” ======
    // 用户在真实页面中观察到：点击“继续学习”后，会出现包含
    // “本单元学习时间：无限制 / 是否必修：必修”的提示弹窗，
    // 其中按钮文字由 span 显示为“我知道了”（Role 为 generic）。
    // 因为 span 本身不一定是按钮，所以优先点击它最近的可交互祖先；
    // 找不到标准按钮祖先时，点击 span 本身，让 click 事件向上冒泡。
    function findGotItAction() {
        for (const doc of collectDocuments()) {
            let spans = [];
            try { spans = [...doc.querySelectorAll('span')]; } catch (_) {}

            const matches = spans.filter(span =>
                normalizeActionLabel(span.textContent) === '我知道了' && isActionAvailable(span)
            );

            for (const span of matches) {
                let node = span;
                let depth = 0;
                while (node && node !== doc.body && depth < 8) {
                    if (node.matches?.('button, a, [role="button"], [tabindex], .ant-btn, .btn')) {
                        if (isActionAvailable(node) && !node.disabled && node.getAttribute?.('aria-disabled') !== 'true') {
                            return node;
                        }
                    }
                    // 有些课程弹窗使用 div 绑定点击事件而不是 button；
                    // 若祖先呈现 pointer 光标，也可作为点击目标。
                    try {
                        const view = node.ownerDocument?.defaultView || window;
                        if (view.getComputedStyle(node).cursor === 'pointer' && isActionAvailable(node)) {
                            return node;
                        }
                    } catch (_) {}
                    node = node.parentElement;
                    depth++;
                }
                // span 的 click 会冒泡到外层 React/DOM 点击处理器。
                return span;
            }
        }
        return null;
    }

    function getGotItDiagnostics() {
        return collectDocuments().map((doc, index) => {
            let labels = [];
            try {
                labels = [...doc.querySelectorAll('span')]
                    .filter(span => normalizeActionLabel(span.textContent).includes('我知道了'))
                    .slice(0, 5)
                    .map(span => {
                        const parent = span.parentElement;
                        const target = parent ? `${parent.tagName.toLowerCase()}${parent.id ? '#' + parent.id : ''}${parent.className && typeof parent.className === 'string' ? '.' + parent.className.trim().replace(/\s+/g, '.') : ''}` : '无父元素';
                        return `${JSON.stringify(normalizeActionLabel(span.textContent))} -> ${target}`;
                    });
            } catch (_) {}
            return `文档${index + 1}: “我知道了”候选=${labels.join(' | ') || '无'}`;
        }).join('；');
    }

    async function waitForGotItAction(timeoutMs = 30000) {
        const deadline = Date.now() + timeoutMs;
        while (state.enabled && Date.now() < deadline) {
            const action = findGotItAction();
            if (action) return action;
            await sleep(300);
        }
        return null;
    }

    function getContinueDiagnostics() {
        return collectDocuments().map((doc, index) => {
            let footerCount = 0;
            let footerLabels = [];
            let allBtnLabels = [];
            let btnHtml = [];
            try {
                const footer = [...doc.querySelectorAll('#pc-foot .question-common-course-page a.btn')];
                footerCount = footer.length;
                footerLabels = footer.map(element => JSON.stringify(getActionText(element)));
                const allLinks = [...doc.querySelectorAll('a.btn')].slice(0, 20);
                allBtnLabels = allLinks.map(element => JSON.stringify(getActionText(element)));
                btnHtml = allLinks.slice(0, 3).map(element =>
                    String(element.outerHTML || '').replace(/\s+/g, ' ').slice(0, 260)
                );
            } catch (_) {}
            return `文档${index + 1}: 页脚 a.btn=${footerCount}(${footerLabels.join(',')}), 全部 a.btn 名称=${allBtnLabels.join(',')}, HTML=${btnHtml.join(' | ')}`;
        }).join('；');
    }

    // U校园提交确认弹窗：
    // 已确认的按钮：button.ant-btn.ant-btn-primary.system-info-cloud-ok-button
    // 取消按钮：button.system-info-cloud-cancel-button（绝不点击）
    // V2.0.5：不再强制要求按钮祖先节点必须包含整段提示文字；Ant Design 弹窗可能
    // 通过 Portal 渲染，祖先层级/文本结构会变化。优先按专用 ok class 和“确定”文字定位。
    function findSubmitConfirmButton() {
        // 这是用户从真实确认弹窗中检查得到的专用确定按钮：
        // button.ant-btn.ant-btn-primary.system-info-cloud-ok-button
        // 取消按钮使用另一个 class：.system-info-cloud-cancel-button。
        // 专用 ok class 比 innerText / 可访问名称更可靠；页面有时会把“确定”读成“确 定”。
        for (const doc of collectDocuments()) {
            let buttons = [];
            try {
                buttons = [...doc.querySelectorAll('button.system-info-cloud-ok-button, .system-info-cloud-ok-button')];
            } catch (_) {}

            const candidates = buttons.filter(button =>
                button.isConnected &&
                !button.disabled &&
                button.getAttribute?.('aria-disabled') !== 'true'
            );

            // 通常弹窗中只有一个带专用 ok class 的按钮，直接使用它，
            // 不再要求读取到的按钮文字必须恰好等于“确定”。
            if (candidates.length === 1) return candidates[0];

            // 如果 DOM 中同时存在多个同类按钮，再用去除空白后的名称消歧。
            const exact = candidates.filter(button =>
                normalizeActionLabel(getActionText(button)) === '确定'
            );
            if (exact.length === 1) return exact[0];

            // 多个候选时，尝试确认按钮祖先中是否包含本单元提示语。
            const markerA = '本单元仅记录第一次作答的得分';
            const markerB = '确定提交吗';
            for (const button of candidates) {
                let node = button;
                let depth = 0;
                while (node && node !== doc.body && depth < 24) {
                    const dialogText = normalizeActionLabel(node.textContent);
                    if (dialogText.includes(markerA) && dialogText.includes(markerB)) {
                        return button;
                    }
                    node = node.parentElement;
                    depth++;
                }
            }
        }
        return null;
    }

    function getSubmitConfirmDiagnostics() {
        return collectDocuments().map((doc, index) => {
            let okCount = 0, cancelCount = 0, okText = [];
            try {
                const ok = [...doc.querySelectorAll('.system-info-cloud-ok-button')];
                okCount = ok.length;
                okText = ok.map(button => JSON.stringify(getActionText(button)));
                cancelCount = doc.querySelectorAll('.system-info-cloud-cancel-button').length;
            } catch (_) {}
            return `文档${index + 1}: 确定按钮=${okCount}(${okText.join(',')}), 取消按钮=${cancelCount}`;
        }).join('；');
    }

    async function waitForPostSubmitAction(timeoutMs = 60000) {
        const deadline = Date.now() + timeoutMs;
        while (state.enabled && Date.now() < deadline) {
            // 如果确认弹窗仍在，先完成确认；否则只要继续学习按钮已出现，
            // 就说明页面已经进入提交后的阶段，不再等待一个已经消失的弹窗。
            const confirmButton = findSubmitConfirmButton();
            if (confirmButton) return { type: 'confirm', button: confirmButton };

            const nextButton = findContinueLearningButton();
            if (nextButton) return { type: 'continue', button: nextButton };

            await sleep(300);
        }
        return null;
    }

    async function submitAndContinue() {
        const submit = findLinkByText('提交');
        if (!submit) {
            const diagnostics = collectDocuments().map((doc, index) => {
                let footers = 0, buttons = 0, exact = 0, actualText = '无';
                try { footers = doc.querySelectorAll('#pc-foot').length; } catch (_) {}
                try { buttons = doc.querySelectorAll('a.btn').length; } catch (_) {}
                try {
                    const nodes = [...doc.querySelectorAll('#pc-foot .question-common-course-page a.btn')];
                    exact = nodes.length;
                    if (nodes[0]) actualText = JSON.stringify(getActionText(nodes[0]));
                } catch (_) {}
                return `文档${index + 1}: #pc-foot=${footers}, a.btn=${buttons}, 精确提交选择器=${exact}, 读取文字=${actualText}`;
            }).join('；');
            throw new Error(`仍未能定位提交按钮。${diagnostics}`);
        }

        setStatus('答案已全部选中，正在提交……');
        clickActionLink(submit);
        if (!state.enabled) return;

        setStatus('已点击提交，正在等待确认弹窗或“继续学习”链接……');
        const result = await waitForPostSubmitAction(60000);
        if (!state.enabled) return;
        if (!result) {
            throw new Error(`已点击提交，但 60 秒内没有检测到确认弹窗或“继续学习”链接。${getSubmitConfirmDiagnostics()}；${getContinueDiagnostics()}`);
        }

        if (result.type === 'confirm') {
            setStatus('已检测到提交确认弹窗，正在点击“确定”……');
            clickActionLink(result.button);
            await sleep(800);
            if (!state.enabled) return;
        } else {
            setStatus('已确认进入提交后的页面，正在定位“继续学习”链接……');
        }

        // 确认弹窗可能导致页面重新渲染，故重新获取当前 a.btn，避免点击旧 DOM 节点。
        setStatus('正在查找 a.btn（名称：继续学习）……');
        let next = await waitForLink('继续学习', 60000);
        if (!next && result.type === 'continue' && result.button?.isConnected) {
            next = result.button;
        }
        if (!next) {
            throw new Error(`提交确认已完成，但 60 秒内没有找到 a.btn（名称：继续学习）。${getContinueDiagnostics()}`);
        }
        if (!state.enabled) return;

        setStatus('已找到“继续学习”链接，正在点击……');
        clickActionLink(next);
        await sleep(500);
        if (!state.enabled) return;

        // 进入下一节后先处理课程说明弹窗，再等待音频并播放。
        setStatus('已点击“继续学习”，正在等待下一节的“我知道了”提示……');
        const gotIt = await waitForGotItAction(30000);
        if (!state.enabled) return;
        if (!gotIt) {
            throw new Error(`进入下一节后，30秒内没有检测到“我知道了”按钮。${getGotItDiagnostics()}`);
        }

        setStatus('已检测到“我知道了”，正在关闭提示弹窗……');
        clickActionLink(gotIt);
        await sleep(3000);
        if (!state.enabled) return;
        setStatus('已点击“我知道了”，并等待3秒，正在检测下一节听力……');
    }

    async function waitForNextMedia(previousMedia, previousSignature, timeoutMs = 60000) {
        const deadline = Date.now() + timeoutMs;
        while (state.enabled && Date.now() < deadline) {
            const list = scanMedia();
            const candidates = list.filter(media => {
                const signature = getMediaSignature(media);
                const hasSource = Boolean(media.currentSrc || media.src || media.querySelector('source')?.src);
                return hasSource && (media !== previousMedia || signature !== previousSignature);
            });
            if (candidates.length) {
                candidates.sort((a, b) => Number(isVisible(b)) - Number(isVisible(a)) || b.readyState - a.readyState);
                return candidates[0];
            }
            // 某些页面复用同一个 media 节点，但会重新加载同一地址。
            if (previousMedia?.isConnected && !previousMedia.ended && previousMedia.paused && previousMedia.currentTime < 1 && previousMedia.readyState >= 2) {
                return previousMedia;
            }
            await sleep(700);
        }
        return null;
    }

    // ====== 单节完整处理流程 ======
    async function processEndedMedia(media) {
        if (!state.enabled || state.busy) return;
        const info = getMediaState(media);
        const signature = getMediaSignature(media) || info.sourceUrl || '';
        if (info.handledSignature === signature) return;
        info.handledSignature = signature;
        state.busy = true;

        try {
            setStatus('听力结束，正在取得音频……');
            const audioBlob = await getAudioBlob(media);
            if (!state.enabled) return;

            setStatus('音频已取得，正在调用本地 Whisper 转写……');
            const transcript = await transcribeAudio(audioBlob);
            addLog(`Whisper 转写完成，约 ${transcript.length} 个字符。`);
            if (!state.enabled) return;

            const questions = readQuestions();
            if (!questions.length) throw new Error('没有找到可见的听力选择题。请确认题目页面已经加载完成。');
            const totalOptions = questions.reduce((sum, question) => sum + question.options.length, 0);
            setStatus(`识别到 ${questions.length} 道题、${totalOptions} 个选项，正在请求 DeepSeek 分析……`);

            const answers = await askDeepSeek(transcript, questions);
            if (!state.enabled) return;
            await applyAnswers(questions, answers);
            if (!state.enabled) return;

            await submitAndContinue();
            if (!state.enabled) return;

            const nextMedia = await waitForNextMedia(media, signature, 60000);
            if (!state.enabled) return;
            if (!nextMedia) throw new Error('点击“继续学习”后，60 秒内没有检测到下一节音频。页面可能需要手动进入下一节。');

            state.busy = false;
            const nextInfo = getMediaState(nextMedia);
            nextInfo.handledSignature = null;
            nextInfo.sourceUrl = getMediaNetworkUrl(nextMedia) || nextInfo.sourceUrl || getMediaSignature(nextMedia);
            addLog('已关闭“我知道了”提示并等待3秒；检测到下一节音频，准备自动播放。');
            await playMedia(nextMedia);
            return;
        } catch (error) {
            setStatus(`处理失败：${error.message}`);
        } finally {
            state.busy = false;
        }
    }

    // ====== 启动/停止 ======
    async function waitForInitialMedia(timeoutMs = 30000) {
        const deadline = Date.now() + timeoutMs;
        while (state.enabled && Date.now() < deadline) {
            const media = chooseCurrentMedia();
            if (media) return media;
            await sleep(500);
        }
        return null;
    }

    async function startAutoLearning() {
        if (state.enabled) {
            setStatus('自动学习已经启动。');
            return;
        }
        state.enabled = true;
        setStatus('自动学习已启动，正在查找当前听力播放器……');
        const media = chooseCurrentMedia();
        if (media) {
            try {
                await playMedia(media);
            } catch (error) {
                setStatus(error.message);
            }
            return;
        }
        const waitingMedia = await waitForInitialMedia(30000);
        if (!state.enabled) return;
        if (!waitingMedia) {
            setStatus('30 秒内没有找到 audio/video。请先打开包含听力播放器的页面，再点击开始。');
            return;
        }
        try { await playMedia(waitingMedia); }
        catch (error) { setStatus(error.message); }
    }

    function stopAutoLearning() {
        state.enabled = false;
        setStatus('自动学习已停止。当前不会自动选择、提交或进入下一节。');
        const media = state.currentMedia;
        if (media) {
            const info = getMediaState(media);
            if (info.recorder?.state === 'recording') {
                try { info.recorder.stop(); } catch (_) {}
            }
        }
    }

    async function retryCurrentAudio() {
        if (!state.currentMedia) state.currentMedia = chooseCurrentMedia();
        const media = state.currentMedia;
        if (!media) {
            setStatus('没有找到当前音频。');
            return;
        }
        if (!state.enabled) state.enabled = true;
        const info = getMediaState(media);
        info.handledSignature = null;
        if (!media.ended && !media.paused) {
            setStatus('当前音频仍在播放，请等它结束后自动处理；或先让音频播放完毕。');
            return;
        }
        if (!media.ended && media.paused) {
            try { await playMedia(media); }
            catch (error) { setStatus(error.message); }
            return;
        }
        processEndedMedia(media);
    }

    $('#start').addEventListener('click', startAutoLearning);
    $('#stop').addEventListener('click', stopAutoLearning);
    $('#retry').addEventListener('click', retryCurrentAudio);

    $('#health').addEventListener('click', async () => {
        try {
            const url = config.whisperUrl.replace(/\/transcribe\/?$/, '/health');
            const response = await gmRequest({ method: 'GET', url, timeout: 10000 });
            setStatus(`Whisper 服务正常：${response.responseText}`);
        } catch (error) {
            setStatus(`Whisper 服务连接失败：${error.message}。请确认 PowerShell 中的 uvicorn 服务仍在运行。`);
        }
    });

    // ====== 监听页面动态变化 ======
    function observeDocument(doc) {
        try {
            if (!doc.documentElement || doc.__uchV20Observed) return;
            doc.__uchV20Observed = true;
            const observer = new MutationObserver(() => scanMedia());
            observer.observe(doc.documentElement, { childList: true, subtree: true });
        } catch (_) {}
    }

    scanMedia();
    collectDocuments().forEach(observeDocument);
    state.scanTimer = setInterval(() => {
        scanMedia();
        collectDocuments().forEach(observeDocument);
    }, 2000);

    addLog('U Campus Helper V2.0.5 已加载。');
})();
