/**
 * AutoCut Studio AI — Add-on #13 v2.0: Studio-Quality 16kHz STT Engine + Smart Silence Splitting
 * Khắc phục triệt để lỗi trích xuất giọng nói sang text sai chữ/lệch giây:
 *  1. Trộn đủ 2 kênh Stereo -> Mono + Lọc ù nền 80Hz + Resample 16kHz chuẩn chống méo (Anti-Aliasing)
 *  2. Tự động chuẩn hóa âm lượng (Peak Normalization) giúp giọng nói nhỏ trở nên rõ nét
 *  3. Tự dò đáy khoảng lặng quanh mốc 45 giây để cắt khúc không chém đôi từ, truyền chunkDurationSec neo thời gian
 *  4. Giữ giới hạn 2 luồng song song + Auto-Retry chống lỗi HTTP/2 và chia sẻ Cache 0ms cho Lọc Câu Lặp
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js hay các add-on trước.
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

  function encodeMonoWav16Bit(samples, sampleRate) {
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

  // Tìm điểm cắt có năng lượng âm thanh thấp nhất trong vùng ±4s quanh vị trí mục tiêu (không cắt giữa chữ)
  function findQuietCutSample(mono, sampleRate, targetSample, searchRadiusSec = 4) {
    const winSamples = Math.floor(sampleRate * 0.05); // 50ms
    const radius = Math.floor(sampleRate * searchRadiusSec);
    const start = Math.max(winSamples, targetSample - radius);
    const end = Math.min(mono.length - winSamples, targetSample + radius);

    let bestPos = targetSample;
    let lowestRms = Infinity;
    for (let pos = start; pos <= end; pos += winSamples) {
      let sum = 0;
      const stop = Math.min(mono.length, pos + winSamples);
      for (let j = pos; j < stop; j++) sum += mono[j] * mono[j];
      const rms = sum / Math.max(1, stop - pos);
      if (rms < lowestRms) {
        lowestRms = rms;
        bestPos = pos + Math.floor(winSamples / 2);
      }
    }
    return bestPos;
  }

  // Tách tiếng chuẩn 16kHz chống méo + Gộp Stereo + Lọc ù 80Hz + Chuẩn hóa âm lượng + Cắt khoảng lặng 45s
  async function extractStudioSpeechChunks(file, targetChunkSec = 45) {
    const targetRate = 16000;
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
    const numCh = decoded.numberOfChannels || 1;

    // 1. Gộp tất cả kênh Stereo thành Mono đồng đều (tránh mất giọng nếu mic cài áo chỉ vào 1 bên kênh)
    const targetLen = Math.max(1, Math.ceil(totalDur * targetRate));
    let mono = null;
    try {
      const offline = new OfflineAudioContext(1, targetLen, targetRate);
      const monoInput = offline.createBuffer(1, decoded.length, decoded.sampleRate);
      const mixOut = monoInput.getChannelData(0);
      const gainPerCh = 1 / numCh;
      for (let c = 0; c < numCh; c++) {
        const chData = decoded.getChannelData(c);
        for (let i = 0; i < decoded.length; i++) mixOut[i] += chData[i] * gainPerCh;
      }

      const src = offline.createBufferSource();
      src.buffer = monoInput;

      // Lọc thông cao 80Hz cắt tiếng ù gió/điều hòa mà giữ nguyên 100% giọng người
      const hp = offline.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 80;

      src.connect(hp);
      hp.connect(offline.destination);
      src.start(0);

      const rendered = await offline.startRendering();
      mono = new Float32Array(rendered.getChannelData(0));
    } catch (_) {
      // Dự phòng boxcar-averaging chống méo nếu OfflineAudioContext bị hạn chế
      const ch0 = decoded.getChannelData(0);
      const ch1 = numCh > 1 ? decoded.getChannelData(1) : null;
      const ratio = decoded.sampleRate / targetRate;
      const outLen = Math.max(1, Math.floor(ch0.length / ratio));
      mono = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) {
        const s0 = Math.floor(i * ratio);
        const s1 = Math.min(ch0.length, Math.max(s0 + 1, Math.floor((i + 1) * ratio)));
        let acc = 0;
        for (let j = s0; j < s1; j++) {
          acc += ch1 ? (ch0[j] + ch1[j]) * 0.5 : ch0[j];
        }
        mono[i] = acc / Math.max(1, s1 - s0);
      }
    }

    // 2. Chuẩn hóa âm lượng (Peak Normalization lên 0.92) để AI nghe rõ ngay cả đoạn nói nhỏ
    let peak = 0;
    for (let i = 0; i < mono.length; i++) {
      const a = Math.abs(mono[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.004 && peak < 0.85) {
      const boost = Math.min(10, 0.92 / peak);
      for (let i = 0; i < mono.length; i++) {
        mono[i] = Math.max(-1, Math.min(1, mono[i] * boost));
      }
    }

    // 3. Cắt khúc thông minh tại đáy khoảng lặng quanh mỗi 45 giây (~1.44MB WAV/khúc)
    const chunks = [];
    const targetSamples = targetChunkSec * targetRate;
    let cursor = 0;
    while (cursor < mono.length) {
      const remaining = mono.length - cursor;
      let endSample = mono.length;
      if (remaining > targetSamples * 1.18) {
        endSample = findQuietCutSample(mono, targetRate, cursor + targetSamples, 4);
      }
      const slice = mono.subarray(cursor, endSample);
      if (slice.length >= targetRate * 0.35) {
        chunks.push({
          offsetSec: cursor / targetRate,
          durationSec: slice.length / targetRate,
          base64: uint8ToBase64Fast(encodeMonoWav16Bit(slice, targetRate)),
          mime: 'audio/wav'
        });
      }
      if (endSample <= cursor) break;
      cursor = endSample;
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
    if (!file || file.size > 175 * 1024 * 1024) return null;
    const key = fileKey(file);
    if (FILE_SIG_CACHE.has(key)) return FILE_SIG_CACHE.get(key);

    const job = (async () => {
      const t0 = performance.now();
      updateTurboBadge(`🎙️ Đang lọc âm 16kHz & tách khoảng lặng "${file.name.slice(0, 18)}"...`, '#38bdf8');
      const { durationSec, chunks } = await extractStudioSpeechChunks(file, 45);
      const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;

      let doneCount = 0;
      const results = await runWithConcurrency(chunks, 2, async (ch) => {
        const res = await fetch(proxy, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'transcribe',
            audioBase64: ch.base64,
            audioMime: ch.mime,
            chunkDurationSec: Number(ch.durationSec.toFixed(2)),
            verbatimMode: true
          })
        });
        const data = await res.json();
        if (!res.ok || data.error) throw new Error(data.error || 'Lỗi bóc băng');
        doneCount += 1;
        updateTurboBadge(`🎙️ Đã bóc băng chuẩn 16kHz: ${doneCount}/${chunks.length} đoạn...`, '#38bdf8');

        return (data.subtitles || []).map((s) => ({
          ...s,
          startSec: Number((ch.offsetSec + (Number(s.startSec) || 0)).toFixed(2)),
          endSec: Number(Math.min(durationSec, ch.offsetSec + (Number(s.endSec) || 1.5)).toFixed(2))
        }));
      });

      const mergedSubs = results.flat().sort((a, b) => a.startSec - b.startSec);
      const sec = ((performance.now() - t0) / 1000).toFixed(1);
      updateTurboBadge(`✓ Giọng nói 16kHz sẵn sàng: ${mergedSubs.length} câu (${sec}s)`, '#4ade80');
      return { durationSec, subtitles: mergedSubs };
    })().catch((err) => {
      FILE_SIG_CACHE.delete(key);
      updateTurboBadge(`⚠️ Chờ chạy thủ công (${err.message.slice(0, 36)})`, '#fbbf24');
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
      } else if (t.id === 'acrr-ext-file') {
        const first = t.files && t.files[0];
        if (first && !/\.(srt|vtt)$/i.test(first.name)) {
          setTimeout(() => preTranscribeVideoFile(first), 200);
        }
      }
    }, true);
  }

  installTurboFetchInterceptor();
  installAutoPreprocessListener();
})();
