/**
 * AutoCut Studio AI — Patch Phần 3 v2.0: Cinema Pro Motion Graphics Engine + Smart Storytelling Director
 * Nâng cấp toàn diện hiệu ứng & trí tuệ nội dung:
 *  1. Thay bộ thẻ phẳng cũ bằng thẻ Kính Mờ Cinema Pro (viền Gradient sáng, luồng Shimmer quét chéo, Spring Pop, 2-line Auto-Wrap)
 *  2. Tự tách khoảng trắng chuẩn ("60 NGÀY", "3 NĂM") & không bao giờ cắt cụt cụm từ ("Dị ứng không khí")
 *  3. Chỉ đạo AI biến lời thoại thành Infographic kể chuyện thông minh (Trước/Sau, Hành trình, Dấu hiệu thật — CẤM bịa chi tiết)
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_motion_cinema_v3_cfg';
  const CUES_STORE_KEY = 'autocut_motion_cinema_v3_cues';
  const V6_CACHE_KEY = 'autocut_studio_v6_cache';

  const PRESETS = {
    below_subs: { label: '🎯 Dưới Phụ Đề — Né mặt 100% (Khuyên dùng)', yPct: 79, xPct: 50, scalePct: 92 },
    top_header: { label: '⬆️ Sát Mép Trên — Trên đỉnh đầu',              yPct: 14, xPct: 50, scalePct: 86 },
    corner_tl:  { label: '📌 Góc Trên Trái Mini',                        yPct: 16, xPct: 36, scalePct: 74 }
  };

  const THEMES = {
    dark_finance:    { bg1: 'rgba(12,19,36,0.90)', bg2: 'rgba(20,30,56,0.92)', b1: '#38bdf8', b2: '#818cf8', accent: '#38bdf8', hi: '#fde047', text: '#f8fafc', muted: '#94a3b8' },
    apple_glass:     { bg1: 'rgba(18,24,42,0.84)', bg2: 'rgba(30,41,66,0.86)', b1: '#93c5fd', b2: '#c4b5fd', accent: '#60a5fa', hi: '#34d399', text: '#ffffff', muted: '#cbd5e1' },
    editorial_paper: { bg1: 'rgba(248,250,252,0.94)', bg2: 'rgba(241,245,249,0.96)', b1: '#0f172a', b2: '#3b82f6', accent: '#2563eb', hi: '#f59e0b', text: '#0f172a', muted: '#475569' },
    luxury_silver:   { bg1: 'rgba(14,17,26,0.92)', bg2: 'rgba(28,33,48,0.92)', b1: '#f8fafc', b2: '#94a3b8', accent: '#e2e8f0', hi: '#f8fafc', text: '#ffffff', muted: '#cbd5e1' },
    neon_creator:    { bg1: 'rgba(16,11,34,0.90)', bg2: 'rgba(34,15,58,0.90)', b1: '#f472b6', b2: '#38bdf8', accent: '#e879f9', hi: '#facc15', text: '#ffffff', muted: '#d8b4fe' }
  };

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') {
        return { enabled: true, cinemaV3: true, preset: 'below_subs', yPct: 79, xPct: 50, scalePct: 92, ...s };
      }
    } catch (_) {}
    return { enabled: true, cinemaV3: true, preset: 'below_subs', yPct: 79, xPct: 50, scalePct: 92 };
  }

  function loadStoredCues() {
    try {
      const s = JSON.parse(localStorage.getItem(CUES_STORE_KEY) || 'null');
      if (s && Array.isArray(s.cues)) return s;
    } catch (_) {}
    return { cues: [], theme: 'dark_finance', segments: [] };
  }

  let cfg = loadCfg();
  let stored = loadStoredCues();
  let activeCues = stored.cues || [];
  let activeTheme = stored.theme || 'dark_finance';
  let activeSegments = stored.segments || [];
  let currentSegIndex = 0;

  function saveCfg() { try { localStorage.setItem(PREF_KEY, JSON.stringify(cfg)); } catch (_) {} }
  function saveCuesStore() {
    try { localStorage.setItem(CUES_STORE_KEY, JSON.stringify({ cues: activeCues, theme: activeTheme, segments: activeSegments })); } catch (_) {}
  }

  // ================= 1. HỖ TRỢ ĐỒ HỌA, SPRING & TỰ XUỐNG DÒNG THÔNG MINH =================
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
    return 1 - Math.pow(2, -9 * x) * Math.cos(x * Math.PI * 2.2);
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
      if (ctx.measureText(cand).width <= maxW || !cur) {
        cur = cand;
      } else {
        lines.push(cur);
        cur = w;
        if (lines.length >= maxLines - 1) break;
      }
    }
    const usedCount = lines.join(' ').split(/\s+/).filter(Boolean).length;
    const rest = words.slice(usedCount).join(' ');
    if (rest) lines.push(rest);
    return lines.slice(0, maxLines);
  }

  function drawGlassShell(ctx, x, y, w, h, th, localT) {
    ctx.save();
    // Đổ bóng chiều sâu
    ctx.shadowColor = 'rgba(0, 0, 0, 0.58)';
    ctx.shadowBlur = 32;
    ctx.shadowOffsetY = 12;

    const bg = ctx.createLinearGradient(x, y, x + w, y + h);
    bg.addColorStop(0, th.bg1);
    bg.addColorStop(1, th.bg2);
    ctx.fillStyle = bg;
    rrect(ctx, x, y, w, h, 20);
    ctx.fill();
    ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;

    // Hiệu ứng mặt kính + Luồng ánh sáng Shimmer quét chéo
    ctx.save();
    rrect(ctx, x, y, w, h, 20);
    ctx.clip();

    // Đường sáng mảnh mép trên (Apple Glass top highlight)
    const topGlow = ctx.createLinearGradient(x, y, x, y + h * 0.45);
    topGlow.addColorStop(0, 'rgba(255,255,255,0.13)');
    topGlow.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = topGlow;
    ctx.fillRect(x, y, w, h * 0.45);

    // Luồng Shimmer quét ngang mỗi 2.2 giây
    const cycle = (localT % 2.2) / 2.2;
    const sx = x - w * 0.4 + cycle * (w * 1.8);
    const shim = ctx.createLinearGradient(sx, y, sx + 95, y + h);
    shim.addColorStop(0, 'rgba(255,255,255,0)');
    shim.addColorStop(0.5, 'rgba(255,255,255,0.12)');
    shim.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = shim;
    ctx.fillRect(x, y, w, h);
    ctx.restore();

    // Viền Gradient phát sáng
    const bd = ctx.createLinearGradient(x, y, x + w, y + h);
    bd.addColorStop(0, th.b1);
    bd.addColorStop(0.5, th.b2);
    bd.addColorStop(1, th.b1);
    ctx.lineWidth = 2;
    ctx.strokeStyle = bd;
    rrect(ctx, x, y, w, h, 20);
    ctx.stroke();
    ctx.restore();
  }

  function drawHeaderPill(ctx, cx, y, label, th) {
    const txt = String(label || '').toUpperCase();
    if (!txt) return;
    ctx.save();
    ctx.font = '800 16px system-ui, sans-serif';
    const pw = Math.min(460, ctx.measureText(txt).width + 30);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
    rrect(ctx, cx - pw / 2, y, pw, 28, 999);
    ctx.fill();
    ctx.lineWidth = 1;
    ctx.strokeStyle = th.b1;
    ctx.stroke();
    ctx.fillStyle = th.accent;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(txt, cx, y + 14.5, pw - 16);
    ctx.restore();
  }

  // ================= 2. BỘ VẼ CINEMA PRO V3 CHO TẤT CẢ 10 LOẠI WIDGET =================
  function renderCinemaWidget(ctx, cue, w, h, elapsed) {
    const st = Number(cue.startSec) || 0;
    const dur = Math.max(1.2, (Number(cue.endSec) || st + 3.5) - st);
    const localT = elapsed - st;
    if (localT < 0 || localT > dur) return;

    const th = THEMES[activeTheme] || THEMES.dark_finance;
    const enter = springPop(Math.min(1, localT / 0.42));
    const exit = localT > dur - 0.30 ? easeOutCubic(Math.max(0, (dur - localT) / 0.30)) : 1;
    const alpha = Math.min(1, localT / 0.18) * exit;
    const floatY = Math.sin(localT * 2.6) * 2.5;
    const scaleUser = Math.min(1.1, Math.max(0.55, (Number(cfg.scalePct) || 92) / 100));
    const sc = scaleUser * (0.86 + 0.14 * enter);

    const cardW = Math.min(580, Math.round(w * 0.82));
    const type = cue.type || 'stat_counter';
    const cardH = (type === 'compare_card' || type === 'toggle_list' || type === 'stacked_notis' || type === 'smart_visual') ? 196 : 168;

    const dstX = w * (Math.min(72, Math.max(28, Number(cfg.xPct) || 50)) / 100);
    const dstY = h * (Math.min(86, Math.max(10, Number(cfg.yPct) || 79)) / 100) + (1 - enter) * 24 + floatY;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    ctx.translate(dstX, dstY);
    ctx.scale(sc, sc);

    const x0 = -cardW / 2;
    const y0 = -cardH / 2;
    drawGlassShell(ctx, x0, y0, cardW, cardH, th, localT);

    // --- 1. STAT COUNTER (Tự tách khoảng trắng "60 NGÀY", "3 NĂM" + Số nảy sáng) ---
    if (type === 'stat_counter') {
      drawHeaderPill(ctx, 0, y0 + 16, cue.title || 'CỘT MỐC NỔI BẬT', th);
      const target = Number(cue.targetNumber) || 60;
      const curVal = Math.round(target * easeOutCubic(Math.min(1, localT / 0.95)));
      const rawSuf = String(cue.suffix || '').trim();
      const needsGap = rawSuf && !/^[%+xXkKmMđ$.,]/.test(rawSuf);
      const numStr = `${cue.prefix || ''}${curVal}${needsGap ? ' ' : ''}${rawSuf}`;

      ctx.font = '900 54px system-ui, sans-serif';
      const numGrad = ctx.createLinearGradient(-150, 0, 150, 0);
      numGrad.addColorStop(0, th.hi);
      numGrad.addColorStop(0.5, '#ffffff');
      numGrad.addColorStop(1, th.b1);
      ctx.fillStyle = numGrad;
      ctx.shadowColor = th.accent; ctx.shadowBlur = 18;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(numStr, 0, y0 + 88, cardW - 44);
      ctx.shadowBlur = 0;

      if (cue.subtitle) {
        ctx.font = '700 20px system-ui, sans-serif';
        ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 138, cardW - 48);
      }

    // --- 2. FOCUS STEPS (Tự xuống 2 dòng KHÔNG BAO GIỜ CẮT CỤT "Dị ứng không khí") ---
    } else if (type === 'focus_steps' || type === 'flow_chain') {
      drawHeaderPill(ctx, 0, y0 + 14, cue.title || 'QUY TRÌNH TRỌNG TÂM', th);
      const arr = (type === 'flow_chain' ? cue.nodes : cue.items) || [];
      const items = arr.slice(0, 3);
      const n = Math.max(1, items.length);
      const gap = 12;
      const boxW = (cardW - 36 - gap * (n - 1)) / n;
      const boxH = 98;
      const activeIdx = Math.min(n - 1, Math.floor((localT / dur) * n * 1.15));

      items.forEach((it, idx) => {
        const bx = x0 + 18 + idx * (boxW + gap);
        const by = y0 + 54;
        const isAct = idx === activeIdx;
        const isDone = idx < activeIdx;

        ctx.save();
        if (isAct) {
          const g = ctx.createLinearGradient(bx, by, bx + boxW, by + boxH);
          g.addColorStop(0, 'rgba(56,189,248,0.28)'); g.addColorStop(1, 'rgba(139,92,246,0.32)');
          ctx.fillStyle = g;
          ctx.shadowColor = th.b1; ctx.shadowBlur = 14;
        } else {
          ctx.fillStyle = 'rgba(255,255,255,0.05)';
        }
        rrect(ctx, bx, by, boxW, boxH, 13);
        ctx.fill();
        ctx.shadowBlur = 0;
        ctx.lineWidth = isAct ? 2 : 1;
        ctx.strokeStyle = isAct ? th.hi : (isDone ? '#34d399' : 'rgba(148,163,184,0.25)');
        ctx.stroke();

        // Số bước / icon tròn
        ctx.font = '900 19px system-ui, sans-serif';
        ctx.fillStyle = isAct ? th.hi : (isDone ? '#34d399' : th.accent);
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(type === 'flow_chain' ? `BƯỚC ${idx + 1}` : `0${idx + 1}`, bx + boxW / 2, by + 24);

        // Chữ tự xuống 2 dòng đầy đủ nghĩa
        ctx.font = '700 17px system-ui, sans-serif';
        ctx.fillStyle = th.text;
        const lns = wrapLines(ctx, String(it), boxW - 14, 2);
        lns.forEach((ln, li) => {
          const ly = lns.length === 1 ? by + 64 : by + 54 + li * 22;
          ctx.fillText(ln, bx + boxW / 2, ly, boxW - 12);
        });
        ctx.restore();

        // Mũi tên phát sáng nối giữa các bước
        if (type === 'flow_chain' && idx < n - 1) {
          ctx.fillStyle = th.hi;
          ctx.font = '900 18px system-ui, sans-serif';
          ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText('➔', bx + boxW + gap / 2, by + boxH / 2);
        }
      });

    // --- 3. COMPARE CARD (SO SÁNH TRƯỚC ⟷ SAU CỰC SẮC NÉT) ---
    } else if (type === 'compare_card') {
      drawHeaderPill(ctx, 0, y0 + 13, cue.title || 'SO SÁNH THỰC TẾ', th);
      const colW = (cardW - 52) / 2;
      const topY = y0 + 50;
      const colH = 130;

      // Cột Trái (Trước / Sai)
      ctx.fillStyle = 'rgba(225, 29, 72, 0.14)';
      rrect(ctx, x0 + 16, topY, colW, colH, 13); ctx.fill();
      ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(251, 113, 133, 0.55)'; ctx.stroke();
      ctx.font = '800 16px system-ui, sans-serif'; ctx.fillStyle = '#fda4af'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(`✕ ${(cue.leftTitle || 'TRƯỚC ĐÂY').toUpperCase()}`, x0 + 28, topY + 22, colW - 22);
      ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = th.text;
      (cue.leftItems || []).slice(0, 3).forEach((it, i) => {
        ctx.fillText(`• ${it}`, x0 + 26, topY + 52 + i * 28, colW - 20);
      });

      // Cột Phải (Sau / Đúng)
      const rx = x0 + 36 + colW;
      ctx.fillStyle = 'rgba(16, 185, 129, 0.15)';
      rrect(ctx, rx, topY, colW, colH, 13); ctx.fill();
      ctx.strokeStyle = 'rgba(52, 211, 153, 0.65)'; ctx.stroke();
      ctx.font = '800 16px system-ui, sans-serif'; ctx.fillStyle = '#6ee7b7';
      ctx.fillText(`✓ ${(cue.rightTitle || 'SAU KHI ĐỔI').toUpperCase()}`, rx + 12, topY + 22, colW - 22);
      ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = th.text;
      (cue.rightItems || []).slice(0, 3).forEach((it, i) => {
        ctx.fillText(`• ${it}`, rx + 10, topY + 52 + i * 28, colW - 20);
      });

      // Huy hiệu VS chính giữa
      ctx.fillStyle = th.hi;
      ctx.beginPath(); ctx.arc(0, topY + colH / 2, 16, 0, Math.PI * 2); ctx.fill();
      ctx.font = '900 13px system-ui, sans-serif'; ctx.fillStyle = '#090e1a'; ctx.textAlign = 'center';
      ctx.fillText('VS', 0, topY + colH / 2 + 1);

    // --- 4. TOGGLE LIST (Công tắc bật sáng lần lượt kèm ánh hào quang) ---
    } else if (type === 'toggle_list') {
      drawHeaderPill(ctx, 0, y0 + 14, cue.title || 'ĐIỂM NỔI BẬT', th);
      const items = (cue.items || []).slice(0, 3);
      items.forEach((it, idx) => {
        const ry = y0 + 56 + idx * 43;
        const onT = Math.min(1, Math.max(0, (localT - 0.25 - idx * 0.55) / 0.35));
        const isOn = onT > 0.1;

        ctx.fillStyle = isOn ? 'rgba(16, 185, 129, 0.14)' : 'rgba(255,255,255,0.04)';
        rrect(ctx, x0 + 20, ry, cardW - 40, 35, 10); ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = isOn ? 'rgba(52,211,153,0.55)' : 'rgba(148,163,184,0.2)'; ctx.stroke();

        ctx.font = '700 18px system-ui, sans-serif'; ctx.fillStyle = isOn ? th.text : th.muted;
        ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(String(it), x0 + 34, ry + 18, cardW - 125);

        // Nút gạt Apple Switch
        const swX = x0 + cardW - 76; const swY = ry + 6.5;
        ctx.fillStyle = isOn ? '#10b981' : '#334155';
        rrect(ctx, swX, swY, 44, 22, 999); ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath(); ctx.arc(swX + 11 + easeOutCubic(onT) * 22, swY + 11, 8.5, 0, Math.PI * 2); ctx.fill();
      });

    // --- 5. PROGRESS BAR ---
    } else if (type === 'progress_bar') {
      drawHeaderPill(ctx, 0, y0 + 16, cue.title || 'TIẾN ĐỘ THỰC TẾ', th);
      const pct = Math.min(100, Math.max(5, Number(cue.targetPercent) || 95));
      const curPct = Math.round(pct * easeOutCubic(Math.min(1, localT / 1.0)));
      const barW = cardW - 60;
      const bx = x0 + 30; const by = y0 + 78;

      ctx.fillStyle = 'rgba(255,255,255,0.10)';
      rrect(ctx, bx, by, barW, 24, 999); ctx.fill();
      const fillW = Math.max(24, barW * (curPct / 100));
      const fg = ctx.createLinearGradient(bx, by, bx + fillW, by);
      fg.addColorStop(0, th.b1); fg.addColorStop(1, '#34d399');
      ctx.fillStyle = fg; ctx.shadowColor = '#34d399'; ctx.shadowBlur = 14;
      rrect(ctx, bx, by, fillW, 24, 999); ctx.fill();
      ctx.shadowBlur = 0;

      ctx.font = '900 26px system-ui, sans-serif'; ctx.fillStyle = th.hi; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(`${curPct}%`, 0, y0 + 132);
      if (cue.subtitle) {
        ctx.font = '600 16px system-ui, sans-serif'; ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 154, cardW - 44);
      }

    // --- 6. QUOTE CALLOUT (Dạ quang quét nổi bật từ khóa) ---
    } else if (type === 'quote_callout' || type === 'profile_card') {
      const badgeTxt = type === 'profile_card' ? (cue.badge || 'CHUYÊN GIA CHIA SẺ') : (cue.badge || 'ĐIỂM ĐẮT GIÁ');
      drawHeaderPill(ctx, 0, y0 + 16, badgeTxt, th);
      const mainTxt = type === 'profile_card' ? (cue.title || '') : (cue.quote || cue.title || '');
      ctx.font = '800 24px system-ui, sans-serif';
      const lns = wrapLines(ctx, mainTxt, cardW - 56, 2);
      const sweep = easeOutCubic(Math.min(1, Math.max(0, (localT - 0.25) / 0.55)));
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

      lns.forEach((ln, i) => {
        const ly = lns.length === 1 ? y0 + 88 : y0 + 74 + i * 34;
        if (i === 0 && sweep > 0) {
          const mw = Math.min(cardW - 60, ctx.measureText(ln).width + 20);
          ctx.fillStyle = 'rgba(250, 204, 21, 0.24)';
          rrect(ctx, -mw / 2, ly - 16, mw * sweep, 32, 8); ctx.fill();
        }
        ctx.fillStyle = i === 0 ? th.hi : th.text;
        ctx.fillText(ln, 0, ly, cardW - 50);
      });
      if (type === 'profile_card' && cue.subtitle) {
        ctx.font = '600 17px system-ui, sans-serif'; ctx.fillStyle = th.muted;
        ctx.fillText(cue.subtitle, 0, y0 + 138, cardW - 50);
      }

    // --- 7. STACKED NOTIS & SMART VISUAL (Biểu đồ cột động / Thông báo) ---
    } else if (type === 'stacked_notis') {
      drawHeaderPill(ctx, 0, y0 + 12, cue.title || 'THÔNG BÁO THỰC TẾ', th);
      const notis = (cue.items || []).slice(0, 2);
      notis.forEach((n, idx) => {
        const ny = y0 + 52 + idx * 66;
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        rrect(ctx, x0 + 20, ny, cardW - 40, 56, 12); ctx.fill();
        ctx.font = '800 14px system-ui, sans-serif'; ctx.fillStyle = th.accent; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
        ctx.fillText(`${n.icon || '🔔'} ${n.app || 'Cập nhật'}`, x0 + 34, ny + 19, cardW - 140);
        ctx.font = '700 18px system-ui, sans-serif'; ctx.fillStyle = th.text;
        ctx.fillText(String(n.title || ''), x0 + 34, ny + 41, cardW - 70);
      });
    } else {
      // smart_visual: Biểu đồ tăng trưởng động
      drawHeaderPill(ctx, 0, y0 + 13, cue.title || 'MINH HỌA TRỰC QUAN', th);
      const labels = (cue.chartLabels || ['Trước', '30 Ngày', '60 Ngày']).slice(0, 4);
      const vals = (cue.chartValues || [25, 65, 98]).slice(0, labels.length);
      const maxV = Math.max(1, ...vals.map((v) => Number(v) || 1));
      const grow = easeOutCubic(Math.min(1, localT / 0.85));
      const bw = 62;
      const totalBarSpan = labels.length * bw + (labels.length - 1) * 28;
      const startX = -totalBarSpan / 2;

      labels.forEach((lb, idx) => {
        const bx = startX + idx * (bw + 28);
        const bh = Math.max(12, ((Number(vals[idx]) || 10) / maxV) * 86 * grow);
        const by = y0 + 152 - bh;
        const g = ctx.createLinearGradient(bx, by, bx, y0 + 152);
        g.addColorStop(0, idx === labels.length - 1 ? '#34d399' : th.b1);
        g.addColorStop(1, 'rgba(56,189,248,0.2)');
        ctx.fillStyle = g;
        rrect(ctx, bx, by, bw, bh, 8); ctx.fill();
        ctx.font = '700 14px system-ui, sans-serif'; ctx.fillStyle = th.text; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(String(lb), bx + bw / 2, y0 + 172, bw + 20);
      });
    }

    ctx.restore();
  }

  // ================= 3. TÍNH MỐC GIÂY KHỚP ĐÚNG TIMELINE & VẼ LÊN CANVAS =================
  function computeElapsedOut(videoEl) {
    let segs = activeSegments;
    if (!segs.length) {
      try {
        const c = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
        segs = c?.savedProjects?.[0]?.plan?.segments || [];
      } catch (_) {}
    }
    if (!segs.length) return videoEl ? (videoEl.currentTime || 0) : 0;

    const progEl = document.getElementById('ac-render-progress');
    if (progEl) {
      const m = (progEl.textContent || '').match(/cảnh\s+(\d+)\s*\/\s*(\d+)/i);
      if (m) currentSegIndex = Math.max(0, parseInt(m[1], 10) - 1);
    }

    const idx = Math.min(segs.length - 1, Math.max(0, currentSegIndex));
    let prevDur = 0;
    for (let i = 0; i < idx; i++) {
      prevDur += Math.max(0.1, (Number(segs[i].endSec) - Number(segs[i].startSec)) / (Number(segs[i].speed) || 1));
    }
    const curSeg = segs[idx];
    const segDurOut = Math.max(0.1, (Number(curSeg.endSec) - Number(curSeg.startSec)) / (Number(curSeg.speed) || 1));
    const localRaw = videoEl ? ((videoEl.currentTime || Number(curSeg.startSec)) - Number(curSeg.startSec)) / (Number(curSeg.speed) || 1) : 0;
    return prevDur + Math.min(segDurOut, Math.max(0, localRaw));
  }

  function applyLegacyTransform(ctx) {
    const w = ctx.canvas.width || 720;
    const h = ctx.canvas.height || 1280;
    const sc = Math.min(1.0, Math.max(0.48, (Number(cfg.scalePct) || 72) / 100));
    const dstX = w * (Math.min(72, Math.max(28, Number(cfg.xPct) || 50)) / 100);
    const dstY = h * (Math.min(86, Math.max(10, Number(cfg.yPct) || 79)) / 100);
    ctx.translate(dstX - w * 0.5 * sc, dstY - h * 0.235 * sc);
    ctx.scale(sc, sc);
  }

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
        if ((this.__mlfMotionLevel || 0) === 0 && cfg.enabled) {
          if (cfg.cinemaV3 && activeCues.length > 0) {
            // Ẩn sạch khung phẳng cũ của motion-director.js để Cinema Pro v3 vẽ đẹp thay thế
            this.beginPath(); this.rect(0, 0, 0, 0); this.clip();
          } else {
            applyLegacyTransform(this);
          }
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
          try {
            ret = prevRestore.apply(this, arguments);
          } finally {
            this.__mlfInMotionPass = false;
            this.__mlfMotionLevel = 0;
          }

          // Vẽ lớp Motion Graphics Cinema Pro v3 sắc nét lên Canvas
          if (cfg.enabled && cfg.cinemaV3 && activeCues.length > 0) {
            try {
              const elapsed = computeElapsedOut(this.__mlfLastVideo);
              const cue = activeCues.find((c) => elapsed >= Number(c.startSec) && elapsed <= Number(c.endSec));
              if (cue) renderCinemaWidget(this, cue, this.canvas.width, this.canvas.height, elapsed);
            } catch (_) {}
          }
          return ret;
        }
      }
      return prevRestore.apply(this, arguments);
    };
  }

  // ================= 4. CHỈ ĐẠO AI TẠO NỘI DUNG HIỆU ỨNG THÔNG MINH & TRUNG THỰC 100% =================
  function sanitizeSmartCues(cues) {
    if (!Array.isArray(cues) || !cues.length) return [];
    const delayShift = typeof window.__acGetSubDelaySec === 'function' ? Math.max(0, window.__acGetSubDelaySec() * 0.6) : 0.25;
    const sorted = cues.filter((c) => c && typeof c === 'object').map((c) => ({ ...c }))
      .sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));

    const out = [];
    let lastEnd = 0.2;
    for (const c of sorted) {
      const st = Number(Math.max(out.length === 0 ? 1.4 : lastEnd + 0.9, (Number(c.startSec) || 1.4) + delayShift).toFixed(2));
      const dur = Math.max(3.0, Math.min(5.5, (Number(c.endSec) || st + 3.8) - (Number(c.startSec) || 0)));
      const en = Number((st + dur).toFixed(2));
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
          '[CHỈ ĐẠO NỘI DUNG HIỆU ỨNG THÔNG MINH — BẮT BUỘC TUÂN THỦ]:',
          '1. CHỈ dùng thông tin, con số và dấu hiệu CÓ THẬT trong realTranscript — TUYỆT ĐỐI KHÔNG tự bịa thêm công dụng/kết quả không được nhắc tới (VD: không tự thêm "da dẻ hồng hào", "khớp khỏe mạnh" nếu người nói không nói).',
          '2. TƯ DUY INFOGRAPHIC KỂ CHUYỆN (CẤM chép nguyên câu khen chung chung vào quote_callout): Ưu tiên kết hợp đa dạng: "compare_card" (So sánh Trước khi làm vs Kết quả sau khi làm), "focus_steps" (3 tác nhân/dấu hiệu thật), "stat_counter" (con số thật kèm dấu cách ở suffix như " NGÀY", " NĂM"), "flow_chain" (Hành trình 3 bước), "toggle_list" (chỉ ghi những điều người nói thực sự khẳng định).',
          '3. CỤM TỪ TRỌN NGHĨA: Mỗi mục trong items/leftItems/rightItems dài 2-5 từ trọn nghĩa (VD: "Dị ứng không khí", "Dị ứng nước mưa", "3 năm không tái phát"), KHÔNG viết lửng chữ.',
          '4. Đặt 4-6 motionCues khớp chính xác thời điểm người nói nhắc đến chi tiết đó. Tắt titleCard và lowerThird.'
        ].join('\n');
        payload.userHint = payload.userHint ? `${payload.userHint}\n${smartRule}` : smartRule;
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await prevFetch(input, init);
      if (!res.ok) return res;

      try {
        const data = await res.clone().json();
        if (data && data.plan && Array.isArray(data.plan.segments) && data.plan.segments.length) {
          activeSegments = data.plan.segments;
        }
        if (payload?.action === 'motion_director_plan' && data && data.ok) {
          const cleanCues = sanitizeSmartCues(data.motionCues || data.plan?.motionCues || []);
          activeCues = cleanCues;
          activeTheme = data.designTheme || data.plan?.designTheme || 'dark_finance';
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

  // ================= 5. KHUNG ĐIỀU KHIỂN CINEMA PRO V3 TRONG BƯỚC 3 =================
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
          ✨ Motion Cinema Pro v3 (Kính mờ + Shimmer + Thông minh)
        </label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v3.0</span>
      </div>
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
          <input type="range" id="acmlf-sc" min="60" max="108" value="${cfg.scalePct}" style="width:100%;" />
        </div>
      </div>
    `;

    const firstSel = mdCard.querySelector('select');
    if (firstSel) firstSel.insertAdjacentElement('afterend', box);
    else mdCard.prepend(box);

    document.getElementById('acmlf-cinema').onchange = (e) => { cfg.cinemaV3 = e.target.checked; saveCfg(); };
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
