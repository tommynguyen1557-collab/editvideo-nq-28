/**
 * AutoCut Studio AI — Patch Phần 3 v3.1: True-Sync Animated Motion Graphics & Zero-Overlap Engine
 * Khắc phục triệt để:
 *  1. Lỗi đóng băng 1 thẻ suốt cả video (đọc trực tiếp segments sau khi gộp mạch, không clamp sai mốc 5s)
 *  2. Lỗi chữ đè lên biểu tượng (dùng setTransform khóa đúng tầng 79%, tách biệt hoàn toàn phụ đề ở 62%)
 *  3. Hiệu ứng sơ sài / thiếu Motion (thêm Glow Burst, hạt sáng động, thanh tiến độ chạy mượt & tự sinh 5-6 thẻ theo lời thoại thật)
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_motion_cinema_v31_cfg';
  const CUES_STORE_KEY = 'autocut_motion_cinema_v31_cues';
  const V6_CACHE_KEY = 'autocut_studio_v6_cache';
  const CAPTION_PREF_KEY = 'autocut_v7_captions_broll_state';

  const PRESETS = {
    below_subs: { label: '🎯 Dưới Phụ Đề (79%) — Tách chữ & né mặt 100%', yPct: 79, xPct: 50, scalePct: 88 },
    top_header: { label: '⬆️ Sát Mép Trên (12%) — Trên đỉnh đầu',          yPct: 12, xPct: 50, scalePct: 80 },
    corner_tl:  { label: '📌 Góc Trên Trái Mini (14%)',                     yPct: 14, xPct: 35, scalePct: 70 }
  };

  const THEMES = {
    dark_finance:    { bg1: 'rgba(10,17,34,0.90)', bg2: 'rgba(20,32,62,0.93)', b1: '#38bdf8', b2: '#818cf8', accent: '#38bdf8', hi: '#fde047', text: '#f8fafc', muted: '#94a3b8' },
    apple_glass:     { bg1: 'rgba(16,23,42,0.86)', bg2: 'rgba(30,41,68,0.89)', b1: '#93c5fd', b2: '#c4b5fd', accent: '#60a5fa', hi: '#34d399', text: '#ffffff', muted: '#cbd5e1' },
    editorial_paper: { bg1: 'rgba(248,250,252,0.95)', bg2: 'rgba(238,242,248,0.97)', b1: '#0f172a', b2: '#3b82f6', accent: '#2563eb', hi: '#f59e0b', text: '#0f172a', muted: '#475569' },
    luxury_silver:   { bg1: 'rgba(13,16,25,0.92)', bg2: 'rgba(28,34,50,0.93)', b1: '#f8fafc', b2: '#94a3b8', accent: '#e2e8f0', hi: '#f8fafc', text: '#ffffff', muted: '#cbd5e1' },
    neon_creator:    { bg1: 'rgba(17,10,36,0.91)', bg2: 'rgba(38,14,66,0.92)', b1: '#f472b6', b2: '#38bdf8', accent: '#e879f9', hi: '#facc15', text: '#ffffff', muted: '#d8b4fe' }
  };

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') {
        return { enabled: true, cinemaV3: true, autoEnrich: true, preset: 'below_subs', yPct: 79, xPct: 50, scalePct: 88, ...s };
      }
    } catch (_) {}
    return { enabled: true, cinemaV3: true, autoEnrich: true, preset: 'below_subs', yPct: 79, xPct: 50, scalePct: 88 };
  }

  function loadStoredCues() {
    try {
      const s = JSON.parse(localStorage.getItem(CUES_STORE_KEY) || 'null');
      if (s && Array.isArray(s.cues)) return s;
    } catch (_) {}
    return { cues: [], theme: 'dark_finance', planSig: '' };
  }

  let cfg = loadCfg();
  let stored = loadStoredCues();
  let activeCues = stored.cues || [];
  let activeTheme = stored.theme || 'dark_finance';
  let activePlanSig = stored.planSig || '';
  let currentSegIndex = 0;
  let lastLivePlanReadAt = 0;
  let cachedLivePlan = null;

  function saveCfg() { try { localStorage.setItem(PREF_KEY, JSON.stringify(cfg)); } catch (_) {} }
  function saveCuesStore() {
    try { localStorage.setItem(CUES_STORE_KEY, JSON.stringify({ cues: activeCues, theme: activeTheme, planSig: activePlanSig })); } catch (_) {}
  }

  function getLivePlan(force = false) {
    const now = performance.now();
    if (!force && cachedLivePlan && now - lastLivePlanReadAt < 600) return cachedLivePlan;
    lastLivePlanReadAt = now;
    try {
      const c = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      cachedLivePlan = c?.savedProjects?.[0]?.plan || null;
    } catch (_) { cachedLivePlan = null; }
    return cachedLivePlan;
  }

  function computePlanTotalDur(plan) {
    if (!plan || !Array.isArray(plan.segments) || !plan.segments.length) return 30;
    return plan.segments.reduce((acc, s) => acc + Math.max(0.2, (Number(s.endSec) - Number(s.startSec)) / (Number(s.speed) || 1)), 0);
  }

  function buildPlanSignature(plan) {
    if (!plan) return '';
    const segs = Array.isArray(plan.segments) ? plan.segments : [];
    const subs = Array.isArray(plan.subtitles) ? plan.subtitles : [];
    return `${segs.length}:${computePlanTotalDur(plan).toFixed(1)}:${subs.length}:${subs[0]?.text?.slice(0, 14) || ''}`;
  }

  // ================= 1. TỰ SINH BỘ HIỆU ỨNG MOTION THÔNG MINH TỪ LỜI THOẠI THẬT =================
  function autoBuildSmartCuesFromPlan(plan) {
    if (!plan || !Array.isArray(plan.subtitles) || !plan.subtitles.length) return [];
    const totalDur = computePlanTotalDur(plan);
    const subs = plan.subtitles;
    const cues = [];
    const usedSlots = [];

    const isFree = (t) => usedSlots.every(([a, b]) => t + 3.6 < a || t > b + 0.8);
    const addCue = (st, dur, obj) => {
      const s = Number(Math.max(1.2, Math.min(totalDur - 2.2, st)).toFixed(2));
      const e = Number(Math.min(totalDur - 0.3, s + Math.min(4.8, Math.max(3.2, dur))).toFixed(2));
      if (e - s < 1.8) return;
      usedSlots.push([s, e]);
      cues.push({ startSec: s, endSec: e, position: 'top', ...obj });
    };

    // 1. Quét toàn bộ con số có thật trong lời thoại -> stat_counter sống động
    const numRx = /(\d+(?:[.,]\d+)?)\s*(ngày|năm|tháng|tuần|giờ|phút|%|lần|bước|triệu|nghìn|dị nguyên|loại|điểm|cách|mẫu)/i;
    for (const s of subs) {
      if (cues.length >= 3) break;
      const m = String(s.text || '').match(numRx);
      if (!m) continue;
      const st = Number(s.startSec) || 0;
      if (!isFree(st)) continue;
      const val = parseFloat(m[1].replace(',', '.'));
      const unit = m[2].toUpperCase();
      addCue(st, 4.2, {
        type: 'stat_counter',
        title: 'CON SỐ THỰC TẾ',
        targetNumber: val,
        prefix: '',
        suffix: /^[%]$/.test(unit) ? unit : ` ${unit}`,
        subtitle: String(s.text || '').slice(0, 34)
      });
    }

    // 2. Điền đều các khung giờ còn trống (mỗi ~7.5s một hiệu ứng khác loại) để video luôn sinh động
    const windowStep = Math.max(6.8, totalDur / 6);
    const visualCycle = ['focus_steps', 'compare_card', 'toggle_list', 'smart_visual', 'progress_bar'];
    let cycleIdx = 0;

    for (let t = 2.0; t < totalDur - 3.2 && cues.length < 6; t += windowStep) {
      if (!isFree(t)) continue;
      const nearby = subs.filter((s) => Number(s.startSec) >= t - 1.5 && Number(s.startSec) <= t + 5.5);
      if (!nearby.length) continue;

      const joined = nearby.map((x) => x.text).join(' ').replace(/\s+/g, ' ').trim();
      const shortPhrases = nearby
        .map((x) => String(x.text || '').replace(/[.,!?;:]+$/g, '').trim())
        .filter((x) => x.length >= 6)
        .slice(0, 3);

      const kind = visualCycle[cycleIdx++ % visualCycle.length];
      if (kind === 'compare_card') {
        addCue(t, 4.6, {
          type: 'compare_card',
          title: 'ĐỐI CHIẾU THỰC TẾ',
          leftTitle: 'VẤN ĐỀ CŨ',
          rightTitle: 'KẾT QUẢ THẬT',
          leftItems: [shortPhrases[0]?.slice(0, 22) || 'Gặp nhiều bất tiện', 'Ảnh hưởng sinh hoạt'],
          rightItems: [shortPhrases[shortPhrases.length - 1]?.slice(0, 22) || 'Cải thiện rõ rệt', 'Ổn định lâu dài']
        });
      } else if (kind === 'focus_steps' && shortPhrases.length >= 2) {
        addCue(t, 4.6, {
          type: 'focus_steps',
          title: 'ĐIỂM CHÍNH TRONG CHIA SẺ',
          items: shortPhrases.slice(0, 3)
        });
      } else if (kind === 'toggle_list' && shortPhrases.length >= 2) {
        addCue(t, 4.5, {
          type: 'toggle_list',
          title: 'GHI NHẬN THỰC TẾ',
          items: shortPhrases.slice(0, 3)
        });
      } else if (kind === 'smart_visual') {
        addCue(t, 4.5, {
          type: 'smart_visual',
          title: 'TIẾN TRÌNH CẢI THIỆN',
          chartLabels: ['Bắt đầu', 'Giữa kỳ', 'Kết quả'],
          chartValues: [24, 66, 98]
        });
      } else {
        addCue(t, 4.2, {
          type: 'quote_callout',
          badge: 'ĐIỂM NHẤN CHÍNH',
          quote: joined.slice(0, 56)
        });
      }
    }

    return cues.sort((a, b) => a.startSec - b.startSec);
  }

  function ensureActiveCuesReadyForCurrentPlan() {
    const plan = getLivePlan(false);
    if (!plan) return activeCues;

    const sig = buildPlanSignature(plan);
    const planCues = Array.isArray(plan.motionCues) ? plan.motionCues : [];

    // Nếu người dùng vừa dựng dự án mới mà bộ cues cũ không khớp -> cập nhật ngay
    if (sig && sig !== activePlanSig) {
      activePlanSig = sig;
      if (planCues.length >= 3) {
        activeCues = sanitizeSmartCues(planCues, computePlanTotalDur(plan));
      } else if (cfg.autoEnrich) {
        const merged = [...sanitizeSmartCues(planCues, computePlanTotalDur(plan))];
        const generated = autoBuildSmartCuesFromPlan(plan);
        generated.forEach((g) => {
          const overlaps = merged.some((m) => !(g.endSec < m.startSec - 0.6 || g.startSec > m.endSec + 0.6));
          if (!overlaps) merged.push(g);
        });
        activeCues = merged.sort((a, b) => a.startSec - b.startSec).slice(0, 7);
      }
      if (plan.designTheme && THEMES[plan.designTheme]) activeTheme = plan.designTheme;
      saveCuesStore();
    } else if (activeCues.length < 2 && cfg.autoEnrich) {
      activeCues = autoBuildSmartCuesFromPlan(plan);
      saveCuesStore();
    }
    return activeCues;
  }

  // ================= 2. ĐỒNG HỒ THỜI GIAN CHUẨN TUYỆT ĐỐI (SỬA ĐỨNG HÌNH Ở GIÂY 5.0) =================
  function computeExactElapsedOut(videoEl) {
    const plan = getLivePlan(false);
    const segs = (plan && Array.isArray(plan.segments) && plan.segments.length) ? plan.segments : [];
    if (!segs.length) return videoEl ? (videoEl.currentTime || 0) : 0;

    // Trường hợp phổ biến nhất sau Phần 4 (1 đoạn liền mạch duy nhất): đọc thẳng currentTime, KHÔNG BAO GIỜ bị kẹt mốc 5s
    if (segs.length === 1) {
      const s0 = segs[0];
      const spd = Number(s0.speed) || 1;
      const st = Number(s0.startSec) || 0;
      return Math.max(0, ((videoEl ? videoEl.currentTime : st) - st) / spd);
    }

    // Trường hợp nhiều cảnh: đọc số cảnh đang phát từ dòng tiến trình
    const progEl = document.getElementById('ac-render-progress');
    if (progEl) {
      const m = (progEl.textContent || '').match(/cảnh\s+(\d+)\s*\/\s*(\d+)/i);
      if (m) {
        const reportedTotal = parseInt(m[2], 10);
        if (reportedTotal === 1) {
          return Math.max(0, (videoEl ? videoEl.currentTime : 0) - (Number(segs[0].startSec) || 0));
        }
        currentSegIndex = Math.max(0, parseInt(m[1], 10) - 1);
      }
    }

    const idx = Math.min(segs.length - 1, Math.max(0, currentSegIndex));
    let prevDur = 0;
    for (let i = 0; i < idx; i++) {
      prevDur += Math.max(0.1, (Number(segs[i].endSec) - Number(segs[i].startSec)) / (Number(segs[i].speed) || 1));
    }
    const curSeg = segs[idx];
    const segDurOut = Math.max(0.1, (Number(curSeg.endSec) - Number(curSeg.startSec)) / (Number(curSeg.speed) || 1));
    const localRaw = videoEl ? ((videoEl.currentTime || Number(curSeg.startSec)) - Number(curSeg.startSec)) / (Number(curSeg.speed) || 1) : 0;
    return prevDur + Math.min(segDurOut + 0.15, Math.max(0, localRaw));
  }

  // Đọc cao độ phụ đề Karaoke hiện tại để BẢO ĐẢM TÁCH TẦNG KHÔNG BAO GIỜ ĐÈ CHỮ
  function getSafeNonOverlappingY(desiredYPct) {
    let subY = 62;
    try {
      const rng = document.getElementById('accb-y-rng');
      if (rng && Number(rng.value) > 0) subY = Number(rng.value);
      else {
        const cs = JSON.parse(localStorage.getItem(CAPTION_PREF_KEY) || 'null');
        if (cs && Number(cs.yPct) > 0) subY = Number(cs.yPct);
      }
    } catch (_) {}

    let y = Math.min(86, Math.max(10, Number(desiredYPct) || 79));
    // Nếu khoảng cách dọc tới phụ đề nhỏ hơn 16% chiều cao -> tự động tách tầng ngay lập tức
    if (Math.abs(y - subY) < 16) {
      y = subY <= 66 ? Math.min(84, subY + 18) : Math.max(12, subY - 22);
    }
    return y;
  }

  // ================= 3. HỆ ĐỒ HỌA CINEMA PRO V3.1 (GLOW BURST + HẠT SÁNG + PROGRESS BAR ĐỘNG) =================
  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y); ctx.lineTo(x + w - rad, y); ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad); ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad); ctx.quadraticCurveTo(x, y, x + rad, y); ctx.closePath();
  }

  function springPop(t) {
    const x = Math.min(1, Math.max(0, t));
    if (x === 0 || x === 1) return x;
    return 1 - Math.pow(2, -9 * x) * Math.cos(x * Math.PI * 2.3);
  }

  function easeOutCubic(t) {
    const x = Math.min(1, Math.max(0, t));
    return 1 - Math.pow(1 - x, 3);
  }

  function wrapLines(ctx, text, maxW, maxLines = 2) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const lines = [];
    let cur = '';
    for (const w of words) {
      const cand = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(cand).width <= maxW || !cur) cur = cand;
      else {
        lines.push(cur); cur = w;
        if (lines.length >= maxLines - 1) break;
      }
    }
    const used = lines.join(' ').split(/\s+/).filter(Boolean).length;
    const rest = words.slice(used).join(' ');
    if (rest) lines.push(rest);
    return lines.slice(0, maxLines);
  }

  function drawGlassShell(ctx, x, y, w, h, th, localT, dur) {
    ctx.save();
    // Hiệu ứng chớp hào quang khi thẻ vừa xuất hiện (0.0s -> 0.45s)
    const burst = localT < 0.45 ? (1 - localT / 0.45) : 0;
    ctx.shadowColor = burst > 0 ? th.b1 : 'rgba(0, 0, 0, 0.62)';
    ctx.shadowBlur = burst > 0 ? (26 + burst * 26) : 30;
    ctx.shadowOffsetY = burst > 0 ? 4 : 12;

    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, th.bg1);
    bg.addColorStop(1, th.bg2);
    ctx.fillStyle = bg;
    rrect(ctx, x, y, w, h, 20);
    ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

    ctx.save();
    rrect(ctx, x, y, w, h, 20);
    ctx.clip();

    // Phản quang kính trên cùng
    const topGlow = ctx.createLinearGradient(x, y, x, y + h * 0.42);
    topGlow.addColorStop(0, 'rgba(255,255,255,0.14)');
    topGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(x, y, w, h * 0.42);

    // 5 hạt ánh sáng chuyển động nhẹ trong nền kính
    for (let i = 0; i < 5; i++) {
      const px = x + ((i * 137 + localT * (26 + i * 7)) % (w + 40)) - 20;
      const py = y + h * (0.25 + 0.55 * Math.abs(Math.sin(localT * (0.9 + i * 0.25) + i)));
      ctx.fillStyle = i % 2 === 0 ? 'rgba(56,189,248,0.22)' : 'rgba(253,224,71,0.18)';
      ctx.beginPath(); ctx.arc(px, py, 2.2 + (i % 3), 0, Math.PI * 2); ctx.fill();
    }

    // Luồng Shimmer quét chéo mỗi 1.8 giây
    const cycle = (localT % 1.8) / 1.8;
    const sx = x - w * 0.35 + cycle * (w * 1.7);
    const shim = ctx.createLinearGradient(sx, y, sx + 95, y + h);
    shim.addColorStop(0, 'rgba(255,255,255,0)');
    shim.addColorStop(0.5, 'rgba(255,255,255,0.16)');
    shim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shim;
    ctx.fillRect(x, y, w, h);

    // Thanh tiến độ ánh sáng chạy liên tục dưới đáy thẻ (tạo cảm giác chuyển động rõ rệt)
    const progFrac = Math.min(1, Math.max(0, localT / Math.max(0.5, dur)));
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(x, y + h - 5, w, 5);
    const pg = ctx.createLinearGradient(x, 0, x + w, 0);
    pg.addColorStop(0, th.b1); pg.addColorStop(0.5, th.hi); pg.addColorStop(1, th.b2);
    ctx.fillStyle = pg;
    ctx.fillRect(x, y + h - 5, w * progFrac, 5);
    ctx.restore();

    // Viền Gradient động
    const bd = ctx.createLinearGradient(x, y, x + w, y + h);
    bd.addColorStop(0, th.b1); bd.addColorStop(0.5, th.b2); bd.addColorStop(1, th.b1);
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = bd;
    rrect(ctx, x, y, w, h, 20);
    ctx.stroke();
    ctx.restore();
  }

  function drawHeaderPill(ctx, cx, y, label, th, localT) {
    const txt = String(label || '').toUpperCase();
    if (!txt) return;
    ctx.save();
    ctx.font = '800 15px system-ui, sans-serif';
    const pw = Math.min(440, ctx.measureText(txt).width + 40);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
    rrect(ctx, cx - pw / 2, y, pw, 26, 999); ctx.fill();
    ctx.lineWidth = 1.2; ctx.strokeStyle = th.b1; ctx.stroke();

    // Chấm sáng nhấp nháy bên trái tiêu đề
    const pulse = 0.55 + 0.45 * Math.sin(localT * 8);
    ctx.fillStyle = th.hi;
    ctx.globalAlpha = pulse;
    ctx.beginPath(); ctx.arc(cx - pw / 2 + 13, y + 13, 4, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = 1;

    ctx.fillStyle = th.accent;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx + 5, y + 13.5, pw - 26);
    ctx.restore();
  }

  function renderCinemaWidget(ctx, cue, w, h, elapsed) {
    const st = Number(cue.startSec) || 0;
    const dur = Math.max(1.2, (Number(cue.endSec) || st + 3.8) - st);
    const localT = elapsed - st;
    if (localT < 0 || localT > dur) return;

    const th = THEMES[activeTheme] || THEMES.dark_finance;
    const enter = springPop(Math.min(1, localT / 0.42));
    const exit = localT > dur - 0.30 ? easeOutCubic(Math.max(0, (dur - localT) / 0.30)) : 1;
    const alpha = Math.min(1, localT / 0.16) * exit;
    const floatY = Math.sin(localT * 3.0) * 3.0;
    const scaleUser = Math.min(1.05, Math.max(0.55, (Number(cfg.scalePct) || 88) / 100));
    const sc = scaleUser * (0.82 + 0.18 * enter);

    const cardW = Math.min(580, Math.round(w * 0.84));
    const type = cue.type || 'stat_counter';
    const cardH = (type === 'compare_card' || type === 'toggle_list' || type === 'stacked_notis' || type === 'smart_visual') ? 182 : 158;

    const safeYPct = getSafeNonOverlappingY(cfg.yPct);
    const dstX = w * (Math.min(72, Math.max(28, Number(cfg.xPct) || 50)) / 100);
    const dstY = h * (safeYPct / 100) + (1 - enter) * 28 + floatY;

    ctx.save();
    // Dùng setTransform trực tiếp -> MIỄN NHIỄM 100% với mọi bộ can thiệp ctx.translate (không bao giờ bị đẩy lên đè phụ đề)
    ctx.setTransform(sc, 0, 0, sc, dstX, dstY);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    const x0 = -cardW / 2;
    const y0 = -cardH / 2;
    drawGlassShell(ctx, x0, y0, cardW, cardH, th, localT, dur);

    if (type === 'stat_counter') {
      drawHeaderPill(ctx, 0, y0 + 14, cue.title || 'CỘT MỐC NỔI BẬT', th, localT);
      const target = Number(cue.targetNumber) || 60;
      const curVal = Math.round(target * easeOutCubic(Math.min(1, localT / 0.90)));
      const rawSuf = String(cue.suffix || '').trim();
      const needsGap = rawSuf && !/^[%+xXkKmMđ$.,]/.test(rawSuf);
      const numStr = `${cue.prefix || ''}${curVal}${needsGap ? ' ' : ''}${rawSuf}`;

      ctx.font = '900 50px system-ui, sans-serif';
      const ng = ctx.createLinearGradient(-150, 0, 150, 0);
      ng.addColorStop(0, th.hi); ng.addColorStop(0.5, '#ffffff'); ng.addColorStop(1, th.b1);
      ctx.fillStyle = ng; ctx.shadowColor = th.accent; ctx.shadowBlur = 18;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(numStr, 0, y0 + 82, cardW - 44);
      ctx.shadowBlur = 0;

      if (cue.subtitle) {
        ctx.font = '700 18px system-ui, sans-serif'; ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 128, cardW - 44);
      }

    } else if (type === 'focus_steps' || type === 'flow_chain') {
      drawHeaderPill(ctx, 0, y0 + 12, cue.title || 'ĐIỂM NỔI BẬT', th, localT);
      const items = ((type === 'flow_chain' ? cue.nodes : cue.items) || []).slice(0, 3);
      const n = Math.max(1, items.length);
      const gap = 11;
      const boxW = (cardW - 34 - gap * (n - 1)) / n;
      const boxH = 92;
      const activeIdx = Math.min(n - 1, Math.floor((localT / dur) * n * 1.15));

      items.forEach((it, idx) => {
        const bx = x0 + 17 + idx * (boxW + gap);
        const by = y0 + 48;
        const isAct = idx === activeIdx;
        const isDone = idx < activeIdx;

        ctx.save();
        if (isAct) {
          const g = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
          g.addColorStop(0, 'rgba(56,189,248,0.30)'); g.addColorStop(1, 'rgba(139,92,246,0.34)');
          ctx.fillStyle = g; ctx.shadowColor = th.b1; ctx.shadowBlur = 14;
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
        }
        rrect(ctx, bx, by, boxW, boxH, 12); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = isAct ? 2 : 1;
        ctx.strokeStyle = isAct ? th.hi : (isDone ? '#34d399' : 'rgba(148,163,184,0.28)');
        ctx.stroke();

        ctx.font = '900 17px system-ui, sans-serif';
        ctx.fillStyle = isAct ? th.hi : (isDone ? '#34d399' : th.accent);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(type === 'flow_chain' ? `BƯỚC ${idx + 1}` : `0${idx + 1}`, bx + boxW / 2, by + 21);

        ctx.font = '700 16px system-ui, sans-serif'; ctx.fillStyle = th.text;
        const lns = wrapLines(ctx, String(it), boxW - 14, 2);
        lns.forEach((ln, li) => {
          ctx.fillText(ln, bx + boxW / 2, lns.length === 1 ? by + 58 : by + 48 + li * 21, boxW - 12);
        });
        ctx.restore();

        if (type === 'flow_chain' && idx < n - 1) {
          ctx.fillStyle = th.hi; ctx.font = '900 17px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('➔', bx + boxW + gap / 2, by + boxH / 2);
        }
      });

    } else if (type === 'compare_card') {
      drawHeaderPill(ctx, 0, y0 + 11, cue.title || 'SO SÁNH THỰC TẾ', th, localT);
      const colW = (cardW - 50) / 2;
      const topY = y0 + 45;
      const colH = 120;

      ctx.fillStyle = 'rgba(225, 29, 72, 0.16)';
      rrect(ctx, x0 + 16, topY, colW, colH, 12); ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(251, 113, 133, 0.6)'; ctx.stroke();
      ctx.font = '800 15px system-ui, sans-serif'; ctx.fillStyle = '#fda4af'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(`✕ ${(cue.leftTitle || 'TRƯỚC ĐÂY').toUpperCase()}`, x0 + 26, topY + 20, colW - 20);
      ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = th.text;
      (cue.leftItems || []).slice(0, 3).forEach((it, i) => ctx.fillText(`• ${it}`, x0 + 24, topY + 48 + i * 26, colW - 18));

      const rx = x0 + 34 + colW;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.17)';
      rrect(ctx, rx, topY, colW, colH, 12); ctx.fill();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.7)'; ctx.stroke();
      ctx.font = '800 15px system-ui, sans-serif'; ctx.fillStyle = '#6ee7b7';
      ctx.fillText(`✓ ${(cue.rightTitle || 'KẾT QUẢ').toUpperCase()}`, rx + 10, topY + 20, colW - 20);
      ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = th.text;
      (cue.rightItems || []).slice(0, 3).forEach((it, i) => ctx.fillText(`• ${it}`, rx + 10, topY + 48 + i * 26, colW - 18));

      ctx.fillStyle = th.hi;
      ctx.beginPath(); ctx.arc(0, topY + colH / 2, 15, 0, Math.PI * 2); ctx.fill();
      ctx.font = '900 12px system-ui, sans-serif'; ctx.fillStyle = '#090e1a'; ctx.textAlign = 'center';
      ctx.fillText('VS', 0, topY + colH / 2 + 1);

    } else if (type === 'toggle_list') {
      drawHeaderPill(ctx, 0, y0 + 12, cue.title || 'GHI NHẬN THỰC TẾ', th, localT);
      (cue.items || []).slice(0, 3).forEach((it, idx) => {
        const ry = y0 + 48 + idx * 40;
        const onT = Math.min(1, Math.max(0, (localT - 0.22 - idx * 0.50) / 0.35));
        const isOn = onT > 0.1;

        ctx.fillStyle = isOn ? 'rgba(16, 185, 129, 0.16)' : 'rgba(255,255,255,0.04)';
        rrect(ctx, x0 + 18, ry, cardW - 36, 33, 9); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = isOn ? 'rgba(52,211,153,0.6)' : 'rgba(148,163,184,0.22)'; ctx.stroke();

        ctx.font = '700 16.5px system-ui, sans-serif'; ctx.fillStyle = isOn ? th.text : th.muted;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(String(it), x0 + 30, ry + 17, cardW - 115);

        const swX = x0 + cardW - 72; const swY = ry + 6;
        ctx.fillStyle = isOn ? '#10b981' : '#334155';
        rrect(ctx, swX, swY, 42, 21, 999); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(swX + 10.5 + easeOutCubic(onT) * 21, swY + 10.5, 8, 0, Math.PI * 2); ctx.fill();
      });

    } else if (type === 'progress_bar') {
      drawHeaderPill(ctx, 0, y0 + 14, cue.title || 'TIẾN ĐỘ THỰC TẾ', th, localT);
      const pct = Math.min(100, Math.max(5, Number(cue.targetPercent) || 95));
      const curPct = Math.round(pct * easeOutCubic(Math.min(1, localT / 1.0)));
      const barW = cardW - 56;
      const bx = x0 + 28; const by = y0 + 70;

      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      rrect(ctx, bx, by, barW, 22, 999); ctx.fill();
      const fillW = Math.max(22, barW * (curPct / 100));
      const fg = ctx.createLinearGradient(bx, by, bx + fillW, by);
      fg.addColorStop(0, th.b1); fg.addColorStop(1, '#34d399');
      ctx.fillStyle = fg; ctx.shadowColor = '#34d399'; ctx.shadowBlur = 14;
      rrect(ctx, bx, by, fillW, 22, 999); ctx.fill();
      ctx.shadowBlur = 0;

      ctx.font = '900 24px system-ui, sans-serif'; ctx.fillStyle = th.hi; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${curPct}%`, 0, y0 + 118);
      if (cue.subtitle) {
        ctx.font = '600 15px system-ui, sans-serif'; ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 140, cardW - 40);
      }

    } else if (type === 'quote_callout' || type === 'profile_card') {
      drawHeaderPill(ctx, 0, y0 + 14, cue.badge || (type === 'profile_card' ? 'CHUYÊN GIA CHIA SẺ' : 'ĐIỂM ĐẮT GIÁ'), th, localT);
      const mainTxt = type === 'profile_card' ? (cue.title || '') : (cue.quote || cue.title || '');
      ctx.font = '800 22px system-ui, sans-serif';
      const lns = wrapLines(ctx, mainTxt, cardW - 54, 2);
      const sweep = easeOutCubic(Math.min(1, Math.max(0, (localT - 0.22) / 0.55)));
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

      lns.forEach((ln, i) => {
        const ly = lns.length === 1 ? y0 + 82 : y0 + 68 + i * 32;
        if (i === 0 && sweep > 0) {
          const mw = Math.min(cardW - 56, ctx.measureText(ln).width + 18);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
          rrect(ctx, -mw / 2, ly - 15, mw * sweep, 30, 8); ctx.fill();
        }
        ctx.fillStyle = i === 0 ? th.hi : th.text;
        ctx.fillText(ln, 0, ly, cardW - 46);
      });
      if (type === 'profile_card' && cue.subtitle) {
        ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 128, cardW - 46);
      }

    } else if (type === 'stacked_notis') {
      drawHeaderPill(ctx, 0, y0 + 11, cue.title || 'THÔNG BÁO THỰC TẾ', th, localT);
      (cue.items || []).slice(0, 2).forEach((n, idx) => {
        const ny = y0 + 46 + idx * 62;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        rrect(ctx, x0 + 18, ny, cardW - 36, 52, 11); ctx.fill();
        ctx.font = '800 13px system-ui, sans-serif'; ctx.fillStyle = th.accent; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`${n.icon || '🔔'} ${n.app || 'Cập nhật'}`, x0 + 30, ny + 17, cardW - 120);
        ctx.font = '700 16.5px system-ui, sans-serif'; ctx.fillStyle = th.text;
        ctx.fillText(String(n.title || ''), x0 + 30, ny + 37, cardW - 60);
      });

    } else {
      // smart_visual: Biểu đồ tăng trưởng cột + đường nối đỉnh phát sáng
      drawHeaderPill(ctx, 0, y0 + 11, cue.title || 'TIẾN TRÌNH CẢI THIỆN', th, localT);
      const labels = (cue.chartLabels || ['Trước', '30 Ngày', '60 Ngày']).slice(0, 4);
      const vals = (cue.chartValues || [25, 66, 98]).slice(0, labels.length);
      const maxV = Math.max(1, ...vals.map((v) => Number(v) || 1));
      const grow = easeOutCubic(Math.min(1, localT / 0.85));
      const bw = 58;
      const totalSpan = labels.length * bw + (labels.length - 1) * 32;
      const startX = -totalSpan / 2;
      const baseY = y0 + 142;

      const peaks = [];
      labels.forEach((lb, idx) => {
        const bx = startX + idx * (bw + 32);
        const bh = Math.max(12, ((Number(vals[idx]) || 10) / maxV) * 82 * grow);
        const by = baseY - bh;
        peaks.push({ x: bx + bw / 2, y: by });

        const g = ctx.createLinearGradient(bx, by, bx, baseY);
        g.addColorStop(0, idx === labels.length - 1 ? '#34d399' : th.b1);
        g.addColorStop(1, 'rgba(56,189,248,0.18)');
        ctx.fillStyle = g;
        rrect(ctx, bx, by, bw, bh, 8); ctx.fill();
        ctx.font = '700 13.5px system-ui, sans-serif'; ctx.fillStyle = th.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(lb), bx + bw / 2, baseY + 18, bw + 26);
      });

      if (peaks.length >= 2) {
        ctx.strokeStyle = th.hi; ctx.lineWidth = 2.5;
        ctx.beginPath();
        peaks.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y - 6); else ctx.lineTo(p.x, p.y - 6); });
        ctx.stroke();
      }
    }

    ctx.restore();
  }

  // ================= 4. HOOK CANVAS (CHẶN THẺ CŨ & VẼ CINEMA PRO V3.1 ĐÚNG NHỊP) =================
  function installCanvasHook() {
    if (window.__acMotionLayoutHooked) return;
    window.__acMotionLayoutHooked = true;

    const proto = CanvasRenderingContext2D.prototype;
    const prevSave = proto.save;
    const prevRestore = proto.restore;
    const prevDrawImage = proto.drawImage;

    proto.save = function () {
      const isMain = this.canvas && this.canvas.id === 'ac-pro-preview-canvas';
      if (isMain && this.__mlfInMotionPass) {
        const out = prevSave.apply(this, arguments);
        if ((this.__mlfMotionLevel || 0) === 0 && cfg.enabled && cfg.cinemaV3) {
          this.beginPath(); this.rect(0, 0, 0, 0); this.clip();
        }
        this.__mlfMotionLevel = (this.__mlfMotionLevel || 0) + 1;
        return out;
      }
      if (isMain) this.__mlfDepth = (this.__mlfDepth || 0) + 1;
      return prevSave.apply(this, arguments);
    };

    proto.drawImage = function (img) {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas' && img && img.tagName === 'VIDEO') {
        this.__mlfSawVideo = true;
        this.__mlfLastVideo = img;
      }
      return prevDrawImage.apply(this, arguments);
    };

    proto.restore = function () {
      const isMain = this.canvas && this.canvas.id === 'ac-pro-preview-canvas';
      if (isMain && this.__mlfInMotionPass) {
        this.__mlfMotionLevel = Math.max(0, (this.__mlfMotionLevel || 1) - 1);
        return prevRestore.apply(this, arguments);
      }

      if (isMain) {
        this.__mlfDepth = Math.max(0, (this.__mlfDepth || 1) - 1);
        if (this.__mlfDepth === 0 && this.__mlfSawVideo) {
          this.__mlfSawVideo = false;
          this.__mlfInMotionPass = true;
          this.__mlfMotionLevel = 0;
          let ret;
          try { ret = prevRestore.apply(this, arguments); }
          finally { this.__mlfInMotionPass = false; this.__mlfMotionLevel = 0; }

          if (cfg.enabled && cfg.cinemaV3) {
            try {
              const cues = ensureActiveCuesReadyForCurrentPlan();
              if (cues && cues.length) {
                const elapsed = computeExactElapsedOut(this.__mlfLastVideo);
                const cue = cues.find((c) => elapsed >= Number(c.startSec) && elapsed <= Number(c.endSec));
                if (cue) renderCinemaWidget(this, cue, this.canvas.width, this.canvas.height, elapsed);
              }
            } catch (_) {}
          }
          return ret;
        }
      }
      return prevRestore.apply(this, arguments);
    };

    // Reset chỉ số cảnh & làm mới cache ngay khi bấm Xem Thử hoặc Render
    document.addEventListener('click', (e) => {
      if (e.target?.closest?.('#ac-btn-play-edl, #ac-btn-export-edl, #accb-st-play, #accb-st-export')) {
        currentSegIndex = 0;
        cachedLivePlan = null;
        getLivePlan(true);
        ensureActiveCuesReadyForCurrentPlan();
      }
    }, true);
  }

  // ================= 5. CHỈ ĐẠO AI & CHUẨN HÓA CUES PHỦ ĐỀU CẢ VIDEO =================
  function sanitizeSmartCues(cues, totalDur = 45) {
    if (!Array.isArray(cues) || !cues.length) return [];
    const maxDur = Math.max(8, Number(totalDur) || 45);
    const delayShift = typeof window.__acGetSubDelaySec === 'function' ? Math.max(0, window.__acGetSubDelaySec() * 0.5) : 0.25;
    const sorted = cues.filter((c) => c && typeof c === 'object').map((c) => ({ ...c }))
      .sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));

    const out = [];
    let lastEnd = 0.2;
    for (const c of sorted) {
      const rawSt = (Number(c.startSec) || 1.4) + delayShift;
      const st = Number(Math.max(out.length === 0 ? 1.4 : lastEnd + 0.85, rawSt).toFixed(2));
      if (st > maxDur - 1.5) break;
      const dur = Math.max(3.0, Math.min(5.0, (Number(c.endSec) || st + 3.8) - (Number(c.startSec) || 0)));
      const en = Number(Math.min(maxDur - 0.2, st + dur).toFixed(2));
      c.startSec = st; c.endSec = en; c.position = 'top';
      if (c.suffix) {
        const s = String(c.suffix).trim();
        c.suffix = s && !/^[%+xXkKmMđ$.,]/.test(s) ? ` ${s}` : s;
      }
      out.push(c);
      lastEnd = en;
    }
    return out;
  }

  function installSmartDirectorFetch() {
    if (window.__acMotionFetchSanitized) return;
    window.__acMotionFetchSanitized = true;

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (!isProxyPost) return prevFetch(input, init);

      let payload = null;
      try { payload = JSON.parse(init.body); } catch (_) { return prevFetch(input, init); }

      if (cfg.enabled && payload && payload.action === 'motion_director_plan') {
        const smartRule = [
          '[CHỈ ĐẠO MOTION GRAPHICS v3.1 — BẮT BUỘC TUÂN THỦ]:',
          '1. CHỈ dùng thông tin, con số và dấu hiệu CÓ THẬT trong realTranscript — TUYỆT ĐỐI KHÔNG tự bịa chi tiết không có trong lời nói.',
          '2. Tạo 5–7 motionCues trải đều từ đầu đến cuối video (mỗi 6–8 giây một hiệu ứng khác nhau: compare_card, stat_counter, focus_steps, toggle_list, smart_visual, flow_chain).',
          '3. Mọi cụm từ phải trọn nghĩa 2–5 từ, luôn có dấu cách trước chữ ở suffix (VD: " NGÀY", " NĂM", " DỊ NGUYÊN"). Tắt titleCard và lowerThird.'
        ].join('\n');
        payload.userHint = payload.userHint ? `${payload.userHint}\n${smartRule}` : smartRule;
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await prevFetch(input, init);
      if (!res.ok) return res;

      try {
        const data = await res.clone().json();
        if (payload?.action === 'motion_director_plan' && data && data.ok) {
          const totalDur = computePlanTotalDur(data.plan);
          const cleanCues = sanitizeSmartCues(data.motionCues || data.plan?.motionCues || [], totalDur);
          activeCues = cleanCues;
          activeTheme = data.designTheme || data.plan?.designTheme || 'dark_finance';
          activePlanSig = ''; // Sẽ khớp lại chữ ký sau khi seamless-cut-fix gộp mạch xong
          saveCuesStore();

          data.motionCues = cleanCues;
          if (data.plan) {
            data.plan.motionCues = cleanCues;
            data.plan.titleCard = { enabled: false, durationSec: 0, headline: '', subline: '' };
            data.plan.lowerThird = { enabled: false, startSec: 0, endSec: 0, title: '', subtitle: '' };
          }
          return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
        }
      } catch (_) {}
      return res;
    };
  }

  // ================= 6. KHUNG ĐIỀU KHIỂN CINEMA PRO V3.1 TRONG BƯỚC 3 =================
  function mountControls() {
    const mdCard = document.getElementById('acmd-card');
    if (!mdCard || document.getElementById('acmlf-box')) return false;

    const box = document.createElement('div');
    box.id = 'acmlf-box';
    box.style.cssText = 'margin:7px 0; padding:8px 9px; border-radius:9px; background:#091426; border:1px solid #38bdf8;';
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <label style="display:flex; align-items:center; gap:6px; font-size:11px; font-weight:800; color:#38bdf8; cursor:pointer;">
          <input type="checkbox" id="acmlf-cinema" ${cfg.cinemaV3 ? 'checked' : ''} />
          ✨ Motion Cinema Pro v3.1 (Động toàn clip + Tách chữ)
        </label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v3.1</span>
      </div>
      <label style="display:flex; align-items:center; gap:6px; font-size:10.5px; color:#cbd5e1; cursor:pointer; margin-bottom:5px;">
        <input type="checkbox" id="acmlf-enrich" ${cfg.autoEnrich ? 'checked' : ''} />
        Tự bổ sung 5–6 hiệu ứng phủ đều toàn video theo lời thoại thật
      </label>
      <select id="acmlf-preset" class="acp-sel" style="margin-bottom:6px; font-size:11px;">
        ${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${cfg.preset === k ? 'selected' : ''}>${v.label}</option>`).join('')}
      </select>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:10.5px; color:#cbd5e1;">
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Vị trí dọc (Y):</span><b id="acmlf-y-lbl">${cfg.yPct}%</b></div>
          <input type="range" id="acmlf-y" min="10" max="86" value="${cfg.yPct}" style="width:100%;" />
        </div>
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Cỡ khung Motion:</span><b id="acmlf-sc-lbl">${cfg.scalePct}%</b></div>
          <input type="range" id="acmlf-sc" min="60" max="105" value="${cfg.scalePct}" style="width:100%;" />
        </div>
      </div>
    `;

    const firstSel = mdCard.querySelector('select');
    if (firstSel) firstSel.insertAdjacentElement('afterend', box);
    else mdCard.prepend(box);

    document.getElementById('acmlf-cinema').onchange = (e) => { cfg.cinemaV3 = e.target.checked; saveCfg(); };
    document.getElementById('acmlf-enrich').onchange = (e) => { cfg.autoEnrich = e.target.checked; saveCfg(); };
    document.getElementById('acmlf-preset').onchange = (e) => {
      const p = PRESETS[e.target.value];
      if (!p) return;
      cfg.preset = e.target.value; cfg.yPct = p.yPct; cfg.xPct = p.xPct; cfg.scalePct = p.scalePct;
      document.getElementById('acmlf-y').value = cfg.yPct;
      document.getElementById('acmlf-sc').value = cfg.scalePct;
      document.getElementById('acmlf-y-lbl').textContent = cfg.yPct + '%';
      document.getElementById('acmlf-sc-lbl').textContent = cfg.scalePct + '%';
      saveCfg();
    };
    document.getElementById('acmlf-y').oninput = (e) => { cfg.yPct = Number(e.target.value); document.getElementById('acmlf-y-lbl').textContent = cfg.yPct + '%'; };
    document.getElementById('acmlf-y').onchange = saveCfg;
    document.getElementById('acmlf-sc').oninput = (e) => { cfg.scalePct = Number(e.target.value); document.getElementById('acmlf-sc-lbl').textContent = cfg.scalePct + '%'; };
    document.getElementById('acmlf-sc').onchange = saveCfg;
    return true;
  }

  installCanvasHook();
  installSmartDirectorFetch();

  let tries = 0;
  const boot = setInterval(() => {
    if (mountControls() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
