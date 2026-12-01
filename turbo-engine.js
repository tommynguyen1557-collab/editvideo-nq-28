/**
 * AutoCut Studio AI — Add-on #13 v1.1: Turbo Engine + HTTP/2 Anti-Drop & Auto-Retry
 * Tối ưu chống lỗi net::ERR_HTTP2_PROTOCOL_ERROR / ERR_HTTP2_PING_FAILED:
 *  1. Nén gói thoại 8kHz – 75s/khúc (~1.2MB/khúc, nhẹ hơn 3 lần, không làm nghẽn luồng HTTP/2)
 *  2. Giới hạn tối đa 2 luồng gửi song song thay vì bắn dồn toàn bộ cùng lúc
 *  3. Tự động thử lại tối đa 2 lần (Auto-Retry) khi đứt mạng hoặc gặp lỗi 502/503/504
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js hay 12 add-on trước.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const AUDIO_SIG_CACHE = new Map();
  const FILE_SIG_CACHE = new Map();

  window.__acTurboCache = {
    audioMap: AUDIO_SIG_CACHE,
    fileMap: FILE_SIG_CACHE
  };

  function fileKey(file) {
    if (!file) return '';
    return `${file.name}:${file.size}:${file.lastModified || 0}`;
  }

  function audioFingerprint(b64) {
    const s = String(b64 || '');
    return `${s.length}:${s.slice(0, 72)}:${s.slice(-72)}`;
  }

  function uint8ToBase64Fast(bytes) {
    let bin = '';
    const step = 16384;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function encodeMonoWavFast(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buf);
    const w = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    w(36, 'data'); view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++, off += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  // Chạy tối đa `limit` tác vụ song song để tránh nghẽn luồng HTTP/2
  async function runWithConcurrency(items, limit, workerFn) {
    const results = new Array(items.length);
    let nextIdx = 0;
    async function runner() {
      while (nextIdx < items.length) {
        const idx = nextIdx++;
        results[idx] = await workerFn(items[idx], idx);
      }
    }
    const workers = Array.from({ length: Math.min(limit, items.length) }, () => runner());
    await Promise.all(workers);
    return results;
  }

  // Tự động thử lại khi gặp lỗi đứt luồng HTTP/2 hoặc lỗi cổng tạm thời (502/503/504)
  async function fetchWithRetry(fetchFn, input, init, maxRetries = 2) {
    let lastErr = null;
    for (let attempt = 0; attempt <= maxRetries; attempt++) {
      try {
        const res = await fetchFn(input, init);
        if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 900 * (attempt + 1)));
          continue;
        }
        return res;
      } catch (err) {
        lastErr = err;
        if (attempt < maxRetries) {
          await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
          continue;
        }
      }
    }
    throw lastErr || new Error('Đứt kết nối mạng tới máy chủ AI');
  }

  // Tách tiếng chuẩn thoại 8kHz – 75s/khúc (~1.2MB/khúc, tải lên ổn định không nghẽn HTTP/2)
  async function fastExtractParallelChunks(file, chunkSec = 75) {
    const targetRate = 8000;
    const rawBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    let decoded = null;
    try {
      decoded = await ctx.decodeAudioData(rawBuf.slice(0));
    } finally {
      ctx.close().catch(() => {});
    }

    const totalDur = decoded.duration || 1;
    const ch0 = decoded.getChannelData(0);
    const ratio = decoded.sampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(ch0.length / ratio));
    const mono = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) {
      mono[i] = ch0[Math.floor(i * ratio)] || 0;
    }

    const chunks = [];
    const samplesPerChunk = chunkSec * targetRate;
    for (let s = 0; s < mono.length; s += samplesPerChunk) {
      const slice = mono.subarray(s, Math.min(mono.length, s + samplesPerChunk));
      if (slice.length < targetRate * 0.35) continue;
      chunks.push({
        offsetSec: s / targetRate,
        base64: uint8ToBase64Fast(encodeMonoWavFast(slice, targetRate)),
        mime: 'audio/wav'
      });
    }
    return { durationSec: totalDur, chunks };
  }

  function updateTurboBadge(text, color = '#38bdf8') {
    let badge = document.getElementById('actb-status-pill');
    if (!badge) {
      const head = document.querySelector('#ac-pro-drawer .acp-head');
      if (!head) return;
      badge = document.createElement('div');
      badge.id = 'actb-status-pill';
      badge.style.cssText = 'font-size:10.5px; font-weight:700; margin-top:2px;';
      const titleBox = head.firstElementChild;
      if (titleBox) titleBox.appendChild(badge);
    }
    badge.textContent = text;
    badge.style.color = color;
  }

  function preTranscribeVideoFile(file) {
    if (!file || file.size > 165 * 1024 * 1024) return null;
    const key = fileKey(file);
    if (FILE_SIG_CACHE.has(key)) return FILE_SIG_CACHE.get(key);

    const job = (async () => {
      const t0 = performance.now();
      updateTurboBadge(`⚡ Turbo: Đang tách tiếng nhẹ 8kHz "${file.name.slice(0, 18)}"...`, '#38bdf8');
      const { durationSec, chunks } = await fastExtractParallelChunks(file, 75);
      const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;

      // Chỉ gửi tối đa 2 khúc song song để giữ luồng HTTP/2 ổn định
      const results = await runWithConcurrency(chunks, 2, async (ch, idx) => {
        updateTurboBadge(`⚡ Turbo: Đang bóc băng đoạn ${idx + 1}/${chunks.length}...`, '#38bdf8');
        const res = await fetch(proxy, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'transcribe',
            audioBase64: ch.base64,
            audioMime: ch.mime,
            verbatimMode: true
          })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Lỗi bóc băng ngầm');
        return (data.subtitles || []).map((s) => ({
          ...s,
          startSec: Number((ch.offsetSec + (Number(s.startSec) || 0)).toFixed(2)),
          endSec: Number(Math.min(durationSec, ch.offsetSec + (Number(s.endSec) || 1.5)).toFixed(2))
        }));
      });

      const mergedSubs = results.flat();
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      updateTurboBadge(`⚡ Turbo Sẵn Sàng: ${mergedSubs.length} câu thoại (${sec}s • Cache 0ms)`, '#4ade80');
      return { durationSec, subtitles: mergedSubs };
    })().catch((err) => {
      FILE_SIG_CACHE.delete(key);
      updateTurboBadge(`⚠️ Turbo chờ chạy thủ công (${err.message.slice(0, 36)})`, '#fbbf24');
      return null;
    });

    FILE_SIG_CACHE.set(key, job);
    return job;
  }

  function installTurboFetchInterceptor() {
    if (window.__acTurboFetchInstalled) return;
    window.__acTurboFetchInstalled = true;

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxy = url.includes('autocut-ai-proxy');
      const isFirebase = url.includes('firebasedatabase.app');

      try {
        const isProxyPost = isProxy && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
        if (isProxyPost) {
          const payload = JSON.parse(init.body);

          if (payload && payload.action === 'transcribe' && payload.audioBase64) {
            const fp = audioFingerprint(payload.audioBase64);
            if (AUDIO_SIG_CACHE.has(fp)) {
              const cachedData = await AUDIO_SIG_CACHE.get(fp);
              if (cachedData && cachedData.ok) {
                return new Response(JSON.stringify(cachedData), {
                  status: 200,
                  headers: { 'Content-Type': 'application/json; charset=utf-8' }
                });
              }
            }

            const netRes = await fetchWithRetry(prevFetch, input, init, 2);
            const json = await netRes.clone().json().catch(() => null);
            if (netRes.ok && json && json.ok) {
              AUDIO_SIG_CACHE.set(fp, Promise.resolve(json));
            }
            return netRes;
          }

          if (payload && Array.isArray(payload.rawFrames) && payload.rawFrames.length > 5) {
            payload.rawFrames = payload.rawFrames.slice(0, 5);
            if (Array.isArray(payload.frameMeta)) payload.frameMeta = payload.frameMeta.slice(0, 5);
            return fetchWithRetry(prevFetch, input, { ...init, body: JSON.stringify(payload) }, 2);
          }

          return fetchWithRetry(prevFetch, input, init, 2);
        }

        if (isProxy || isFirebase) {
          return fetchWithRetry(prevFetch, input, init, 1);
        }
      } catch (_) {}

      return prevFetch(input, init);
    };
  }

  function installAutoPreprocessListener() {
    if (window.__acTurboInputInstalled) return;
    window.__acTurboInputInstalled = true;

    document.addEventListener('change', (e) => {
      const t = e.target;
      if (!t || t.type !== 'file') return;
      if (t.id === 'ac-raw-input' || t.id === 'rawVideoInput') {
        const first = t.files && t.files[0];
        if (first) setTimeout(() => preTranscribeVideoFile(first), 200);
      }
    }, true);
  }

  installTurboFetchInterceptor();
  installAutoPreprocessListener();
})();
