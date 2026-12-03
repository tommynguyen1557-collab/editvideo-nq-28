/**
 * AutoCut Studio AI — Patch #19: Zero-Clip Prompt-to-Video Engine
 * Khi người dùng chưa tải video thô mà chỉ gõ câu lệnh (prompt) rồi bấm "🚀 Quét Đa Clip & Tự Edit v6":
 *  1. Tự viết kịch bản phân cảnh + tạo giọng đọc AI (hỗ trợ cả Voice Cloning)
 *  2. Tự kéo ảnh minh họa miễn phí (CC0) theo từng cảnh + nền Cinema động dự phòng (có nút đổi ảnh từng cảnh)
 *  3. Tự dựng Ken Burns, chuyển cảnh, phụ đề Karaoke từng từ, SFX & xuất video MP4/WebM ngay trên trình duyệt
 * CÁCH LY 100%: Không sửa editor-ai-core.js, worker.js hay các add-on cũ.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';

  const THEMES = {
    food_rich:     { bg1: '#230b04', bg2: '#5c1807', accent: '#f97316', hi: '#fde047', pill: 'rgba(234,88,12,0.88)' },
    luxury_silver: { bg1: '#0b0f19', bg2: '#1e2638', accent: '#e2e8f0', hi: '#ffffff', pill: 'rgba(51,65,85,0.88)' },
    dark_finance:  { bg1: '#070d1f', bg2: '#14244a', accent: '#38bdf8', hi: '#fde047', pill: 'rgba(2,132,199,0.88)' },
    neon_creator:  { bg1: '#140826', bg2: '#320f4f', accent: '#e879f9', hi: '#facc15', pill: 'rgba(192,38,211,0.86)' },
    clean_studio:  { bg1: '#0f172a', bg2: '#1e293b', accent: '#34d399', hi: '#fde047', pill: 'rgba(16,185,129,0.88)' }
  };

  let currentProject = null; // { prompt, title, theme, aspectRatio, cta, subCta, scenes[], voiceBuffer, voiceBytes, voiceMime, totalDur }
  let isRunning = false;
  let isExporting = false;
  let runToken = 0;
  let rafId = null;
  let activeAudioCtx = null;
  let activeSourceNode = null;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function hasAnyRawClipLoaded() {
    const clipItems = document.querySelectorAll('#ac-clips-list [data-rm-clip]');
    if (clipItems && clipItems.length > 0) return true;
    const extVid = Array.from(document.querySelectorAll('video')).find((v) => v.src && v.readyState >= 1);
    return Boolean(extVid);
  }

  function getCanvasDims(ratio) {
    if (ratio === '16:9') return { w: 1280, h: 720 };
    if (ratio === '1:1') return { w: 720, h: 720 };
    return { w: 720, h: 1280 };
  }

  function extractJSON(raw) {
    try {
      const cleaned = String(raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
      const s = cleaned.indexOf('{');
      const e = cleaned.lastIndexOf('}');
      if (s !== -1 && e !== -1) return JSON.parse(cleaned.slice(s, e + 1));
    } catch (_) {}
    return null;
  }

  function base64ToArrayBuffer(b64) {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes.buffer;
  }

  // ================= 1. GỌI AI VIẾT KỊCH BẢN PHÂN CẢNH TỪ CÂU LỆNH =================
  async function generateStoryboardFromPrompt(prompt, brandTag) {
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    const isJewelry = /(bạc|xi bạch kim|nhẫn|lắc tay|trang sức)/i.test(`${prompt} ${brandTag}`);
    const isFood = /(gà rán|kfc|đồ ăn|ẩm thực|trà sữa|cà phê|bánh|món ngon|nhà hàng)/i.test(prompt);

    const instruction = `Bạn là Đạo Diễn Video Ngắn Thương Mại (TikTok / Reels / Shorts).
Người dùng yêu cầu tạo video hoàn chỉnh TỪ CON SỐ 0 dựa trên câu lệnh:
"${prompt}"
${brandTag ? `Thương hiệu: "${brandTag}"` : ''}

HÃY THIẾT KẾ KỊCH BẢN 5 CẢNH CUỐN HÚT (tổng khoảng 18-24 giây, an toàn chính sách quảng cáo):
- Mỗi cảnh có lời đọc tiếng Việt tự nhiên, ngắn gọn (9-15 từ/cảnh), câu đầu là Hook cực hút.
- "visualQueryEn" BẮT BUỘC là 2-4 từ khóa tiếng Anh cụ thể dễ tìm ảnh đẹp trên Wikimedia Commons (VD: "crispy fried chicken", "fast food burger fries", "silver ring jewelry").
- Chọn "theme": ${isJewelry ? '"luxury_silver"' : isFood ? '"food_rich"' : '"food_rich | luxury_silver | dark_finance | neon_creator | clean_studio"'}.

CHỈ TRẢ VỀ DUY NHẤT 1 KHỐI JSON HỢP LỆ (không giải thích ngoài JSON):
{
  "title": "Tiêu đề ngắn 3-5 từ",
  "theme": "${isJewelry ? 'luxury_silver' : isFood ? 'food_rich' : 'dark_finance'}",
  "cta": "Thử Ngay Hôm Nay",
  "subCta": "${brandTag || 'Đừng bỏ lỡ trải nghiệm tuyệt vời'}",
  "scenes": [
    {
      "narration": "Câu lời bình tiếng Việt cuốn hút 9-15 từ",
      "visualQueryEn": "english photo keyword",
      "badge": "🔥 ĐIỂM NHẤN",
      "headline": "TIÊU ĐỀ NGẮN 2-4 TỪ",
      "highlight": "từ khóa",
      "kenBurns": "zoom_in | zoom_out | pan_left | pan_right",
      "transition": "none | zoom_burst | slide_left | flash | fade"
    }
  ]
}`;

    const res = await fetch(proxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'direct', instruction })
    });
    const data = await res.json();
    if (!res.ok || data.error) throw new Error(data.error || `HTTP ${res.status}`);

    const parsed = extractJSON(data.text);
    if (!parsed || !Array.isArray(parsed.scenes) || !parsed.scenes.length) {
      throw new Error('AI chưa trả về đúng kịch bản phân cảnh, hãy bấm tạo lại.');
    }

    const scenes = parsed.scenes.slice(0, 6).map((sc, idx) => ({
      narration: String(sc.narration || '').trim() || `Cảnh nổi bật số ${idx + 1} theo yêu cầu của bạn.`,
      visualQueryEn: String(sc.visualQueryEn || 'modern cinematic studio').trim(),
      badge: String(sc.badge || `✨ PHẦN ${idx + 1}`).slice(0, 22),
      headline: String(sc.headline || '').slice(0, 26),
      highlight: String(sc.highlight || '').trim(),
      kenBurns: ['zoom_in', 'zoom_out', 'pan_left', 'pan_right'].includes(sc.kenBurns) ? sc.kenBurns : (idx % 2 === 0 ? 'zoom_in' : 'pan_right'),
      transition: idx === 0 ? 'none' : (sc.transition || 'zoom_burst'),
      image: null,
      imageUrl: ''
    }));

    return {
      prompt,
      title: String(parsed.title || prompt.slice(0, 32)).trim(),
      theme: THEMES[parsed.theme] ? parsed.theme : (isJewelry ? 'luxury_silver' : isFood ? 'food_rich' : 'dark_finance'),
      aspectRatio: '9:16',
      cta: String(parsed.cta || 'Khám Phá Ngay').slice(0, 28),
      subCta: String(parsed.subCta || brandTag || 'AutoCut Studio AI').slice(0, 42),
      scenes
    };
  }

  // ================= 2. TÌM & KIỂM DUYỆT ẢNH AN TOÀN CORS (WIKIMEDIA COMMONS CC0) =================
  function loadSafeImage(url) {
    return new Promise((resolve) => {
      if (!url) { resolve(null); return; }
      const img = new Image();
      if (/^https?:\/\//i.test(url)) img.crossOrigin = 'anonymous';
      const tm = setTimeout(() => resolve(null), 6500);
      img.onload = () => {
        clearTimeout(tm);
        if (!img.naturalWidth || !img.naturalHeight) { resolve(null); return; }
        // Kiểm tra Canvas không bị taint để MediaRecorder xuất file luôn thành công
        try {
          const test = document.createElement('canvas');
          test.width = 4; test.height = 4;
          const tctx = test.getContext('2d');
          tctx.drawImage(img, 0, 0, 4, 4);
          test.toDataURL();
          resolve(img);
        } catch (_) {
          resolve(null);
        }
      };
      img.onerror = () => { clearTimeout(tm); resolve(null); };
      img.src = url;
    });
  }

  async function fetchBestSceneImage(queryEn, usedUrls) {
    try {
      const api = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=8&gsrsearch=${encodeURIComponent(queryEn + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=960&format=json&origin=*`;
      const res = await fetch(api);
      const data = await res.json();
      const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
      for (const p of pages) {
        const info = p.imageinfo && p.imageinfo[0];
        if (!info) continue;
        const mime = String(info.mime || '').toLowerCase();
        if (!mime.startsWith('image/') || mime.includes('svg') || mime.includes('gif')) continue;
        const url = info.thumburl || info.url;
        if (!url || usedUrls.has(url)) continue;
        const img = await loadSafeImage(url);
        if (img) {
          usedUrls.add(url);
          return { img, url };
        }
      }
    } catch (_) {}
    return { img: null, url: '' };
  }

  // ================= 3. TẠO GIỌNG ĐỌC AI & ĐỒNG BỘ MỐC GIÂY TỪNG CẢNH =================
  async function generateVoiceoverForProject(project) {
    const fullScript = project.scenes.map((s) => s.narration).join('. ');
    const ttsBox = document.getElementById('ac-tts-text');
    if (ttsBox) ttsBox.value = fullScript;

    const voice = document.getElementById('ac-tts-voice')?.value || 'nova';
    const speed = parseFloat(document.getElementById('ac-tts-speed')?.value || '1.0');
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;

    let audioArrayBuf = null;
    let voiceDur = 0;
    let providerName = 'Nhịp đọc tự động';

    try {
      const res = await fetch(proxy, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'tts', text: fullScript, voice, speed })
      });
      const data = await res.json();
      if (res.ok && data.audioBase64) {
        audioArrayBuf = base64ToArrayBuffer(data.audioBase64);
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        const tmpCtx = new AudioCtx();
        try {
          const decoded = await tmpCtx.decodeAudioData(audioArrayBuf.slice(0));
          voiceDur = decoded.duration || 0;
        } finally {
          tmpCtx.close().catch(() => {});
        }
        providerName = data.provider || 'AI Studio Voice';
      }
    } catch (_) {}

    // Tính phân bổ thời gian từng cảnh theo trọng số độ dài lời đọc -> khớp tuyệt đối với giọng AI
    const weights = project.scenes.map((s) => Math.max(6, s.narration.split(/\s+/).filter(Boolean).length));
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    const targetSpeechDur = voiceDur > 2 ? voiceDur + 0.35 : Math.max(12, totalW / 2.6);

    let cursor = 0;
    project.scenes.forEach((sc, i) => {
      const dur = Math.max(2.2, targetSpeechDur * (weights[i] / totalW));
      sc.startSec = Number(cursor.toFixed(2));
      sc.endSec = Number((cursor + dur).toFixed(2));
      cursor += dur;
    });

    project.voiceArrayBuf = audioArrayBuf;
    project.voiceProvider = providerName;
    project.speechDur = Number(cursor.toFixed(2));
    project.endCardDur = 2.0;
    project.totalDur = Number((cursor + project.endCardDur).toFixed(2));
  }

  // ================= 4. HỆ VẼ CANVAS CINEMA (KEN BURNS + KARAOKE + PARTICLES + SFX) =================
  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y); ctx.lineTo(x + w - rad, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad); ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x + rad, y); ctx.closePath();
  }

  function easeOutCubic(t) {
    const x = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - x, 3);
  }

  function triggerSfx(audioCtx, dest, type) {
    try {
      const now = audioCtx.currentTime;
      const g = audioCtx.createGain();
      g.connect(dest);
      if (type === 'whoosh') {
        const len = Math.floor(audioCtx.sampleRate * 0.28);
        const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
        const src = audioCtx.createBufferSource(); src.buffer = buf;
        const flt = audioCtx.createBiquadFilter(); flt.type = 'bandpass';
        flt.frequency.setValueAtTime(320, now); flt.frequency.exponentialRampToValueAtTime(1900, now + 0.14);
        g.gain.setValueAtTime(0.001, now); g.gain.linearRampToValueAtTime(0.22, now + 0.1); g.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
        src.connect(flt); flt.connect(g); src.start(now); src.stop(now + 0.28);
      } else {
        [880, 1174, 1568].forEach((f, idx) => {
          const osc = audioCtx.createOscillator();
          const og = audioCtx.createGain();
          osc.type = 'triangle'; osc.frequency.setValueAtTime(f, now + idx * 0.05);
          og.gain.setValueAtTime(0.001, now + idx * 0.05);
          og.gain.linearRampToValueAtTime(0.14, now + idx * 0.05 + 0.02);
          og.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.05 + 0.26);
          osc.connect(og); og.connect(dest); osc.start(now + idx * 0.05); osc.stop(now + idx * 0.05 + 0.28);
        });
      }
    } catch (_) {}
  }

  function drawProceduralBg(ctx, w, h, th, elapsed, seed) {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, th.bg1);
    g.addColorStop(1, th.bg2);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);

    // Ánh sáng nổi chuyển động
    const cx = w * (0.5 + 0.2 * Math.sin(elapsed * 0.7 + seed));
    const cy = h * (0.38 + 0.1 * Math.cos(elapsed * 0.5 + seed));
    const rg = ctx.createRadialGradient(cx, cy, 20, cx, cy, Math.max(w, h) * 0.55);
    rg.addColorStop(0, th.accent + '44');
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, w, h);
  }

  function drawKaraokeBurst(ctx, w, h, scene, localT, sceneDur, th) {
    const words = String(scene.narration || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return;

    const activeIdx = Math.min(words.length - 1, Math.floor((localT / Math.max(0.2, sceneDur)) * words.length));
    const burstSize = 5;
    const sliceStart = Math.floor(activeIdx / burstSize) * burstSize;
    const burst = words.slice(sliceStart, sliceStart + burstSize);
    const activeInBurst = activeIdx - sliceStart;

    let fs = Math.round(w * 0.056);
    const maxLineW = w * 0.84;
    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';

    let lines = [[]], spaceW = 0;
    for (let k = 0; k < 4; k++) {
      ctx.font = `900 ${fs}px system-ui, -apple-system, sans-serif`;
      spaceW = Math.round(fs * 0.28);
      lines = [[]];
      let curW = 0, overflow = false;
      burst.forEach((wd, i) => {
        const up = wd.toUpperCase();
        const ww = ctx.measureText(up).width;
        if (lines[lines.length - 1].length > 0 && curW + spaceW + ww > maxLineW) {
          if (lines.length < 2) { lines.push([]); curW = 0; } else overflow = true;
        }
        lines[lines.length - 1].push({ text: up, width: ww, idx: i });
        curW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + ww;
        if (curW > maxLineW) overflow = true;
      });
      if (!overflow || fs <= 22) break;
      fs = Math.round(fs * 0.88);
    }

    const lineGap = Math.round(fs * 1.35);
    const centerY = Math.round(h * 0.72);
    lines.forEach((ln, li) => {
      const lw = ln.reduce
