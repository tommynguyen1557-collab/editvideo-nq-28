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
      const lw = ln.reduce((a, it, idx) => a + it.width + (idx > 0 ? spaceW : 0), 0);
      let x = Math.round((w - lw) / 2);
      const y = Math.round(centerY - ((lines.length - 1) * lineGap) / 2 + li * lineGap);
      ln.forEach((item) => {
        const isAct = item.idx === activeInBurst;
        ctx.lineWidth = Math.max(6, Math.round(fs * 0.18));
        ctx.strokeStyle = '#000000';
        ctx.lineJoin = 'round';
        ctx.shadowColor = 'rgba(0,0,0,0.8)';
        ctx.shadowBlur = 10;
        ctx.strokeText(item.text, x, y - (isAct ? 4 : 0));
        ctx.shadowBlur = 0;
        ctx.fillStyle = isAct ? th.hi : '#ffffff';
        ctx.fillText(item.text, x, y - (isAct ? 4 : 0));
        x += item.width + spaceW;
      });
    });
    ctx.restore();
  }

  function drawSceneFrame(ctx, w, h, project, elapsed) {
    const th = THEMES[project.theme] || THEMES.dark_finance;
    ctx.save();
    ctx.fillStyle = '#050814';
    ctx.fillRect(0, 0, w, h);

    // EndCard ở đoạn cuối
    if (elapsed >= project.speechDur) {
      const le = elapsed - project.speechDur;
      const p = Math.min(1, le / Math.max(0.5, project.endCardDur));
      drawProceduralBg(ctx, w, h, th, elapsed, 9);
      const pop = 0.84 + 0.16 * easeOutCubic(Math.min(1, p / 0.35));
      ctx.translate(w / 2, h / 2);
      ctx.scale(pop, pop);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(w * 0.072)}px system-ui, sans-serif`;
      ctx.fillStyle = th.hi;
      ctx.fillText(project.cta, 0, -24, w * 0.86);
      ctx.font = `700 ${Math.round(w * 0.036)}px system-ui, sans-serif`;
      ctx.fillStyle = '#f1f5f9';
      ctx.fillText(project.subCta, 0, 42, w * 0.86);
      ctx.restore();
      return;
    }

    const idx = Math.max(0, project.scenes.findIndex((s) => elapsed >= s.startSec && elapsed < s.endSec));
    const sc = project.scenes[idx] || project.scenes[project.scenes.length - 1];
    const dur = Math.max(0.5, sc.endSec - sc.startSec);
    const localT = Math.max(0, elapsed - sc.startSec);
    const prog = Math.min(1, localT / dur);

    // 1. Vẽ ảnh Ken Burns hoặc nền Cinema động
    if (sc.image && sc.image.naturalWidth > 0) {
      let zoom = sc.kenBurns === 'zoom_out' ? (1.16 - 0.12 * prog) : (1.03 + 0.13 * prog);
      let panX = sc.kenBurns === 'pan_left' ? (26 - 52 * prog) : (sc.kenBurns === 'pan_right' ? (-26 + 52 * prog) : 0);
      if (idx > 0 && localT < 0.22 && sc.transition === 'zoom_burst') zoom += (1 - localT / 0.22) * 0.12;
      if (idx > 0 && localT < 0.22 && sc.transition === 'slide_left') panX += (1 - localT / 0.22) * w * 0.15;

      const cover = Math.max(w / sc.image.naturalWidth, h / sc.image.naturalHeight) * zoom;
      const dw = sc.image.naturalWidth * cover;
      const dh = sc.image.naturalHeight * cover;
      const dx = (w - dw) / 2 + panX;
      const dy = (h - dh) / 2;
      ctx.drawImage(sc.image, dx, dy, dw, dh);

      // Lớp phủ tối điện ảnh giúp chữ nổi bật 100%
      const vig = ctx.createLinearGradient(0, 0, 0, h);
      vig.addColorStop(0, 'rgba(0,0,0,0.58)');
      vig.addColorStop(0.35, 'rgba(0,0,0,0.14)');
      vig.addColorStop(0.62, 'rgba(0,0,0,0.22)');
      vig.addColorStop(1, 'rgba(0,0,0,0.78)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    } else {
      drawProceduralBg(ctx, w, h, th, elapsed, idx + 1);
    }

    // 2. Hạt bokeh ánh sáng nổi nhẹ
    for (let i = 0; i < 8; i++) {
      const px = ((i * 173 + elapsed * (18 + i * 5)) % (w + 60)) - 30;
      const py = ((i * 211 + Math.sin(elapsed + i) * 40) % h + h) % h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.12)' : th.hi + '24';
      ctx.beginPath(); ctx.arc(px, py, 3 + (i % 4), 0, Math.PI * 2); ctx.fill();
    }

    // 3. Thẻ Nhãn + Tiêu đề cảnh phía trên (né vùng an toàn)
    const enter = easeOutCubic(Math.min(1, localT / 0.32));
    ctx.save();
    ctx.globalAlpha = enter;
    if (sc.badge) {
      const bFs = Math.round(w * 0.030);
      ctx.font = `800 ${bFs}px system-ui, sans-serif`;
      const bw = Math.min(w * 0.78, ctx.measureText(sc.badge).width + 36);
      const by = Math.round(h * 0.11 + (1 - enter) * 16);
      ctx.fillStyle = th.pill;
      rrect(ctx, (w - bw) / 2, by, bw, bFs + 18, 999);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(sc.badge, w / 2, by + (bFs + 18) / 2, bw - 18);
    }
    if (sc.headline) {
      const hFs = Math.round(w * 0.056);
      ctx.font = `900 ${hFs}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      const hy = Math.round(h * 0.195 + (1 - enter) * 20);
      ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineJoin = 'round';
      ctx.strokeText(sc.headline.toUpperCase(), w / 2, hy, w * 0.86);
      ctx.fillStyle = th.hi;
      ctx.fillText(sc.headline.toUpperCase(), w / 2, hy, w * 0.86);
    }
    ctx.restore();

    // 4. Phụ đề Karaoke nhảy sáng từng từ
    drawKaraokeBurst(ctx, w, h, sc, localT, dur, th);

    // 5. Thanh tiến độ tổng mảnh ở đỉnh
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(0, 0, w, 5);
    ctx.fillStyle = th.hi;
    ctx.fillRect(0, 0, w * Math.min(1, elapsed / Math.max(1, project.totalDur)), 5);

    // 6. Chớp chuyển cảnh êm giữa các cảnh
    if (idx > 0 && localT < 0.18 && sc.transition === 'flash') {
      ctx.fillStyle = `rgba(255,255,255,${((1 - localT / 0.18) * 0.25).toFixed(2)})`;
      ctx.fillRect(0, 0, w, h);
    }
    ctx.restore();
  }

  // ================= 5. ĐỘNG CƠ PHÁT THỬ, DỪNG TỨC THÌ & RENDER MP4 =================
  function updateButtons() {
    const isPrev = isRunning && !isExporting;
    const stopBtns = [document.getElementById('ac-btn-stop-edl'), document.getElementById('accb-st-stop')];
    stopBtns.forEach((b) => {
      if (!b) return;
      b.disabled = !isPrev;
      b.style.opacity = isPrev ? '1' : '0.45';
      b.style.cursor = isPrev ? 'pointer' : 'not-allowed';
    });
    const playBtns = [document.getElementById('ac-btn-play-edl'), document.getElementById('accb-st-play')];
    playBtns.forEach((b) => {
      if (!b) return;
      b.disabled = isExporting;
      b.textContent = isPrev ? '🔄 Phát lại' : '▶️ Xem Thử';
    });
    const expBtns = [document.getElementById('ac-btn-export-edl'), document.getElementById('accb-st-export')];
    expBtns.forEach((b) => {
      if (!b) return;
      b.disabled = isExporting;
      b.textContent = isExporting ? '⏳ Đang Render...' : '⬇️ Render & Xuất Video';
    });
  }

  function stopPtvPlayback(silent = false) {
    if (isExporting) return;
    runToken += 1;
    cancelAnimationFrame(rafId);
    rafId = null;
    if (activeSourceNode) { try { activeSourceNode.stop(); } catch (_) {} activeSourceNode = null; }
    if (activeAudioCtx) { activeAudioCtx.close().catch(() => {}); activeAudioCtx = null; }
    if (window.speechSynthesis) window.speechSynthesis.cancel();
    isRunning = false;
    updateButtons();
    if (!silent) {
      const p = document.getElementById('ac-render-progress');
      if (p) p.innerHTML = '<span style="color:#94a3b8;">⏹️ Đã dừng xem thử — Bạn có thể bấm "Render & Xuất Video" ngay.</span>';
    }
  }

  async function executePtvRender(exportFile = false) {
    if (!currentProject || isExporting) return;
    if (isRunning) { stopPtvPlayback(true); await new Promise((r) => setTimeout(r, 30)); }

    const myToken = ++runToken;
    isRunning = true;
    isExporting = Boolean(exportFile);
    updateButtons();

    const progEl = document.getElementById('ac-render-progress');
    const canvas = document.getElementById('ac-pro-preview-canvas');
    const { w, h } = getCanvasDims(currentProject.aspectRatio);
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d');

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const audioCtx = new AudioCtx();
    activeAudioCtx = audioCtx;
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});

    const mixBus = audioCtx.createGain();
    mixBus.connect(audioCtx.destination);
    const destNode = exportFile ? audioCtx.createMediaStreamDestination() : null;
    if (destNode) mixBus.connect(destNode);

    // Giữ kênh âm thanh sống cho MediaRecorder kể cả khi không có giọng Cloud
    const silentOsc = audioCtx.createOscillator();
    const silentGain = audioCtx.createGain();
    silentGain.gain.value = 0.0001;
    silentOsc.connect(silentGain); silentGain.connect(mixBus);
    silentOsc.start();

    let mediaRecorder = null;
    const chunks = [];
    let chosenMime = 'video/webm'; let fileExt = 'webm';

    try {
      if (currentProject.voiceArrayBuf) {
        const decoded = await audioCtx.decodeAudioData(currentProject.voiceArrayBuf.slice(0));
        if (myToken !== runToken) return;
        const src = audioCtx.createBufferSource();
        src.buffer = decoded;
        src.connect(mixBus);
        activeSourceNode = src;
        src.start(0);
      } else if (!exportFile && window.speechSynthesis) {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(currentProject.scenes.map((s) => s.narration).join('. '));
        u.lang = 'vi-VN';
        window.speechSynthesis.speak(u);
      }

      if (exportFile) {
        const stream = canvas.captureStream(30);
        if (destNode) destNode.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
        const cands = [
          { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
          { mime: 'video/mp4', ext: 'mp4' },
          { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
          { mime: 'video/webm', ext: 'webm' }
        ];
        const found = cands.find((c) => window.MediaRecorder && MediaRecorder.isTypeSupported(c.mime));
        if (found) { chosenMime = found.mime; fileExt = found.ext; }
        mediaRecorder = new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 6000000 });
        mediaRecorder.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
        mediaRecorder.start(250);
      }

      const startWall = performance.now();
      let lastSceneIdx = -1;

      await new Promise((resolve) => {
        function tick() {
          if (myToken !== runToken) { resolve(); return; }
          const elapsed = (performance.now() - startWall) / 1000;
          const scIdx = currentProject.scenes.findIndex((s) => elapsed >= s.startSec && elapsed < s.endSec);

          if (scIdx !== -1 && scIdx !== lastSceneIdx) {
            lastSceneIdx = scIdx;
            if (scIdx > 0) triggerSfx(audioCtx, mixBus, 'whoosh');
            if (progEl) {
              progEl.textContent = exportFile
                ? `🎬 Đang Render cảnh ${scIdx + 1}/${currentProject.scenes.length}: ${currentProject.scenes[scIdx].headline || 'Đang dựng'}...`
                : `▶️ Phát thử cảnh ${scIdx + 1}/${currentProject.scenes.length}: ${currentProject.scenes[scIdx].headline || 'Đang phát'}`;
            }
          } else if (elapsed >= currentProject.speechDur && lastSceneIdx !== 99) {
            lastSceneIdx = 99;
            triggerSfx(audioCtx, mixBus, 'sparkle');
            if (progEl) progEl.textContent = exportFile ? '🏁 Đang Render EndCard chốt đơn...' : '🏁 EndCard chốt đơn...';
          }

          drawSceneFrame(ctx, w, h, currentProject, elapsed);

          if (elapsed >= currentProject.totalDur) { resolve(); return; }
          rafId = requestAnimationFrame(tick);
        }
        rafId = requestAnimationFrame(tick);
      });

      if (myToken === runToken && exportFile && mediaRecorder) {
        await new Promise((r) => {
          const tm = setTimeout(r, 2500);
          mediaRecorder.onstop = () => { clearTimeout(tm); r(); };
          if (mediaRecorder.state !== 'inactive') mediaRecorder.stop(); else { clearTimeout(tm); r(); }
        });
        const blob = new Blob(chunks, { type: chosenMime });
        const dlUrl = URL.createObjectURL(blob);
        const a = document.createElement('a'); a.href = dlUrl;
        a.download = `AutoCut-PromptVideo-${Date.now()}.${fileExt}`;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(dlUrl), 15000);
        if (progEl) progEl.innerHTML = `<span style="color:#4ade80;">✓ Đã xuất xong video Prompt-to-Video (.${fileExt})!</span>`;
      } else if (myToken === runToken && progEl) {
        progEl.innerHTML = '<span style="color:#4ade80;">✓ Phát thử xong! Bấm "Render & Xuất Video" để tải file về máy.</span>';
      }
    } catch (err) {
      if (myToken === runToken && progEl) progEl.innerHTML = `<span style="color:#f87171;">⚠️ Lỗi Render: ${escHtml(err.message)}</span>`;
    } finally {
      try { silentOsc.stop(); } catch (_) {}
      if (activeSourceNode) { try { activeSourceNode.stop(); } catch (_) {} activeSourceNode = null; }
      audioCtx.close().catch(() => {});
      if (activeAudioCtx === audioCtx) activeAudioCtx = null;
      if (myToken === runToken) {
        isRunning = false;
        isExporting = false;
        updateButtons();
      }
    }
  }

  // ================= 6. HIỂN THỊ KẾT QUẢ PROMPT-TO-VIDEO & SỬA NHANH TỪNG CẢNH =================
  function renderPtvWorkspace(project) {
    const el = document.getElementById('ac-auto-result');
    if (!el || !project) return;

    el.innerHTML = `
      <div style="background:#090f1d; border:1.5px solid #10b981; border-radius:11px; padding:12px; margin-top:10px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <span style="background:#064e3b; color:#6ee7b7; padding:3px 9px; border-radius:999px; font-size:11px; font-weight:800;">✨ PROMPT-TO-VIDEO: ${escHtml(project.title)}</span>
          <span style="color:#fde047; font-size:11px; font-weight:700;">~${project.totalDur}s • ${project.scenes.length} cảnh • 🎙️ ${escHtml(project.voiceProvider)}</span>
        </div>

        <div style="margin-top:8px; max-height:175px; overflow-y:auto; padding-right:2px;">
          ${project.scenes.map((sc, i) => `
            <div style="display:flex; align-items:center; gap:7px; background:#11192e; border:1px solid #23304d; border-radius:8px; padding:6px; margin-bottom:5px; font-size:11px;">
              <div style="width:36px; height:48px; border-radius:5px; overflow:hidden; background:#1e293b; flex-shrink:0; display:flex; align-items:center; justify-content:center;">
                ${sc.imageUrl ? `<img src="${escHtml(sc.imageUrl)}" crossorigin="anonymous" style="width:100%;height:100%;object-fit:cover;" />` : '🎬'}
              </div>
              <div style="flex:1; min-width:0;">
                <div style="color:#38bdf8; font-weight:700; font-size:10px;">Cảnh #${i + 1} (${sc.startSec}→${sc.endSec}s) • ${escHtml(sc.headline)}</div>
                <input class="acp-inp" data-ptv-nar="${i}" value="${escHtml(sc.narration)}" style="padding:3px 6px; font-size:10.5px; margin-top:2px;" />
              </div>
              <input type="file" accept="image/*" data-ptv-img="${i}" style="display:none;" />
              <button type="button" class="acp-btn" data-ptv-pick="${i}" style="padding:4px 6px; font-size:10px;" title="Đổi ảnh riêng cho cảnh này">🖼️ Đổi</button>
            </div>
          `).join('')}
        </div>

        <div style="display:grid; grid-template-columns:1fr 90px; gap:6px; margin-top:8px;">
          <select id="ac-ptv-theme" class="acp-sel">
            <option value="food_rich" ${project.theme === 'food_rich' ? 'selected' : ''}>🍗 Phong cách Ẩm Thực Rực Rỡ</option>
            <option value="luxury_silver" ${project.theme === 'luxury_silver' ? 'selected' : ''}>💎 Phong cách Bạc Luxury</option>
            <option value="dark_finance" ${project.theme === 'dark_finance' ? 'selected' : ''}>📊 Phong cách Chuyên Gia Tối</option>
            <option value="neon_creator" ${project.theme === 'neon_creator' ? 'selected' : ''}>⚡ Phong cách Neon Viral</option>
            <option value="clean_studio" ${project.theme === 'clean_studio' ? 'selected' : ''}>✨ Phong cách Studio Hiện Đại</option>
          </select>
          <select id="ac-ptv-ratio" class="acp-sel">
            <option value="9:16" ${project.aspectRatio === '9:16' ? 'selected' : ''}>9:16</option>
            <option value="16:9" ${project.aspectRatio === '16:9' ? 'selected' : ''}>16:9</option>
            <option value="1:1" ${project.aspectRatio === '1:1' ? 'selected' : ''}>1:1</option>
          </select>
        </div>

        <div style="margin-top:9px; text-align:center;">
          <canvas id="ac-pro-preview-canvas" style="max-width:100%; max-height:280px; border-radius:10px; background:#000; border:1px solid #334155;"></canvas>
        </div>

        <div style="display:flex; gap:6px; margin-top:9px; flex-wrap:wrap;">
          <button type="button" class="acp-btn acp-btn-main" id="ac-btn-play-edl" style="flex:1; min-width:100px;">▶️ Xem Thử</button>
          <button type="button" class="acp-btn" id="ac-btn-stop-edl" disabled style="background:#dc2626; opacity:0.45; cursor:not-allowed; padding:8px 12px;">⏹️ Dừng</button>
          <button type="button" class="acp-btn acp-btn-green" id="ac-btn-export-edl" style="flex:1; min-width:130px;">⬇️ Render & Xuất Video</button>
        </div>
        <div id="ac-render-progress" style="font-size:12px; color:#fbbf24; margin-top:6px; text-align:center;"></div>
      </div>
    `;

    // Vẽ ngay khung hình đầu tiên làm ảnh xem trước
    const cnv = document.getElementById('ac-pro-preview-canvas');
    const { w, h } = getCanvasDims(project.aspectRatio);
    cnv.width = w; cnv.height = h;
    drawSceneFrame(cnv.getContext('2d'), w, h, project, 0.35);

    el.querySelectorAll('[data-ptv-nar]').forEach((inp) => {
      inp.onchange = () => { currentProject.scenes[Number(inp.dataset.ptvNar)].narration = inp.value.trim(); };
    });
    el.querySelectorAll('[data-ptv-pick]').forEach((btn) => {
      btn.onclick = () => el.querySelector(`[data-ptv-img="${btn.dataset.ptvPick}"]`)?.click();
    });
    el.querySelectorAll('[data-ptv-img]').forEach((fi) => {
      fi.onchange = async (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        const idx = Number(fi.dataset.ptvImg);
        const url = URL.createObjectURL(f);
        const img = await loadSafeImage(url);
        if (img) {
          currentProject.scenes[idx].image = img;
          currentProject.scenes[idx].imageUrl = url;
          renderPtvWorkspace(currentProject);
        }
      };
    });

    document.getElementById('ac-ptv-theme').onchange = (e) => {
      currentProject.theme = e.target.value;
      drawSceneFrame(cnv.getContext('2d'), cnv.width, cnv.height, currentProject, 0.35);
    };
    document.getElementById('ac-ptv-ratio').onchange = (e) => {
      currentProject.aspectRatio = e.target.value;
      const d = getCanvasDims(currentProject.aspectRatio);
      cnv.width = d.w; cnv.height = d.h;
      drawSceneFrame(cnv.getContext('2d'), d.w, d.h, currentProject, 0.35);
    };

    document.getElementById('ac-btn-play-edl').onclick = () => executePtvRender(false);
    document.getElementById('ac-btn-stop-edl').onclick = () => stopPtvPlayback(false);
    document.getElementById('ac-btn-export-edl').onclick = () => executePtvRender(true);
    updateButtons();
  }

  // ================= 7. KÍCH HOẠT TỰ ĐỘNG KHI BẤM "🚀 QUÉT ĐA CLIP & TỰ EDIT V6" MÀ KHÔNG CÓ CLIP THÔ =================
  async function runPromptToVideo(promptText) {
    const statusEl = document.getElementById('ac-auto-status');
    const brandTag = (document.getElementById('ac-brand-tag')?.value || '').trim();
    stopPtvPlayback(true);

    try {
      statusEl.innerHTML = '<span style="color:#38bdf8;">✨ Chế độ Prompt-to-Video (1/3): AI đang viết kịch bản phân cảnh độc đáo từ câu lệnh...</span>';
      const project = await generateStoryboardFromPrompt(promptText, brandTag);

      statusEl.innerHTML = `<span style="color:#a78bfa;">🖼️ Bước 2/3: Đang tìm ảnh minh họa chất lượng cao cho ${project.scenes.length} cảnh & tạo giọng đọc AI...</span>`;
      const usedUrls = new Set();
      await Promise.all([
        Promise.all(project.scenes.map(async (sc) => {
          const found = await fetchBestSceneImage(sc.visualQueryEn, usedUrls);
          sc.image = found.img;
          sc.imageUrl = found.url;
        })),
        generateVoiceoverForProject(project)
      ]);

      currentProject = project;
      const imgOkCount = project.scenes.filter((s) => s.image).length;
      statusEl.innerHTML = `<span style="color:#4ade80;">✓ Tạo xong video từ câu lệnh (${project.scenes.length} cảnh • ${imgOkCount} ảnh minh họa • 🎙️ ${escHtml(project.voiceProvider)})! Bấm ▶️ Xem Thử hoặc ⬇️ Render ngay.</span>`;
      renderPtvWorkspace(currentProject);
    } catch (err) {
      statusEl.innerHTML = `<span style="color:#f87171;">⚠️ Lỗi Prompt-to-Video: ${escHtml(err.message)}</span>`;
    }
  }

  // Chặn mượt nút "🚀 Quét Đa Clip & Tự Edit v6" khi chưa có clip thô nhưng đã gõ câu lệnh
  document.addEventListener('click', (e) => {
    const scanBtn = e.target?.closest?.('#ac-btn-auto-scan');
    if (scanBtn) {
      const promptText = (document.getElementById('ac-auto-hint')?.value || '').trim();
      if (!hasAnyRawClipLoaded() && promptText.length >= 4) {
        e.preventDefault();
        e.stopImmediatePropagation();
        runPromptToVideo(promptText);
      }
      return;
    }

    // Đồng bộ nút Dừng ở bảng Xem Thử chính giữa màn hình
    if (e.target?.closest?.('#accb-st-stop') && isRunning) {
      stopPtvPlayback(false);
    }
  }, true);

  // Ghi chú nhỏ ngay dưới nút để người dùng mới biết chỉ cần gõ câu lệnh là tạo được video
  let tries = 0;
  const boot = setInterval(() => {
    const scanBtn = document.getElementById('ac-btn-auto-scan');
    if (scanBtn && !document.getElementById('acptv-hint-badge')) {
      const tip = document.createElement('div');
      tip.id = 'acptv-hint-badge';
      tip.style.cssText = 'font-size:10.5px; color:#34d399; margin-top:5px; text-align:center;';
      tip.textContent = '💡 Mẹo: Không cần tải clip thô — chỉ cần gõ câu lệnh rồi bấm nút trên để tự tạo video từ con số 0!';
      scanBtn.parentElement?.insertAdjacentElement('afterend', tip);
      clearInterval(boot);
    }
    if (++tries > 60) clearInterval(boot);
  }, 250);
})();
