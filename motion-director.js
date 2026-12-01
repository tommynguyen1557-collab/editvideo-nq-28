/**
 * AutoCut Studio AI — Add-on #10 v2.0: Claude Motion Graphics Skills Suite
 * Tích hợp trọn bộ 5 lõi Claude Open-Source Motion Skills:
 *  1. Remotion Spring Physics (lò xo giảm chấn thật + Stagger + Choreography chống đè nhau)
 *  2. 10 Motion Graphics Thông Minh (Toggle List, Focus Steps 01-04, Progress %, Profile Card, Stacked Notis,
 *     Smart Visual 5 Biểu Đồ Động + B-Roll, Stat Counter Nhảy Số, Compare Trái/Phải, Flow Chain Mũi Tên, Quote Dạ Quang)
 *  3. 5 Hệ Thiết Kế Tự Thích Ứng (Dark Finance, Apple Glass, Editorial Paper, Luxury Silver, Neon Creator)
 *  4. Đồng bộ 100% lời thoại thật (bóc băng trước khi dựng) + 6 Micro-SFX sự kiện êm
 *  5. Khung Xem Thử Trực Tiếp 30fps từng khối hiệu ứng ngay trong bảng chỉnh sửa
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js hay 9 add-on trước.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_motion_director';
  const LOCAL_KEY = 'autocut_v7_motion_director_state';

  const WIDGET_TYPES = [
    { id: 'profile_card',  icon: '🪪', label: 'Thẻ hồ sơ' },
    { id: 'stat_counter',  icon: '🔢', label: 'Nhảy số lớn' },
    { id: 'focus_steps',   icon: '🎯', label: 'Khung số lấy nét' },
    { id: 'toggle_list',   icon: '🎚️', label: 'Công tắc bật dần' },
    { id: 'compare_card',  icon: '⚖️', label: 'So sánh Sai/Đúng' },
    { id: 'flow_chain',    icon: '➡️', label: 'Sơ đồ mũi tên' },
    { id: 'progress_bar',  icon: '📊', label: 'Thanh % tiến độ' },
    { id: 'stacked_notis', icon: '🔔', label: 'Thông báo chồng' },
    { id: 'quote_callout', icon: '🖍️', label: 'Trích dẫn dạ quang' },
    { id: 'smart_visual',  icon: '📈', label: 'Biểu đồ / B-Roll' }
  ];

  const DESIGN_THEMES = {
    auto: {
      label: '🤖 AI tự chọn phong cách theo nội dung'
    },
    dark_finance: {
      label: '🌌 Dark Finance (Chuyên gia / Tài chính)',
      cardBg1: 'rgba(10, 17, 34, 0.93)', cardBg2: 'rgba(20, 31, 58, 0.94)',
      surface: 'rgba(15, 23, 42, 0.72)', surfaceAlt: 'rgba(30, 41, 59, 0.78)',
      text: '#f8fafc', subtext: '#94a3b8', muted: '#64748b',
      border: 'rgba(56, 189, 248, 0.75)', accent: '#38bdf8', highlight: '#fde047',
      highlightText: '#0f172a', positive: '#10b981', negative: '#ef4444'
    },
    apple_glass: {
      label: '🍎 Apple Keynote Glass (Sáng tinh gọn)',
      cardBg1: 'rgba(248, 250, 252, 0.94)', cardBg2: 'rgba(226, 232, 240, 0.94)',
      surface: 'rgba(255, 255, 255, 0.85)', surfaceAlt: 'rgba(203, 213, 225, 0.55)',
      text: '#0f172a', subtext: '#475569', muted: '#64748b',
      border: 'rgba(14, 165, 233, 0.72)', accent: '#0284c7', highlight: '#f59e0b',
      highlightText: '#0f172a', positive: '#059669', negative: '#dc2626'
    },
    editorial_paper: {
      label: '📰 Editorial Paper (Ali Abdaal / Bút dạ quang)',
      cardBg1: 'rgba(253, 250, 243, 0.96)', cardBg2: 'rgba(246, 240, 226, 0.96)',
      surface: 'rgba(255, 255, 255, 0.90)', surfaceAlt: 'rgba(231, 223, 206, 0.75)',
      text: '#18181b', subtext: '#52525b', muted: '#71717a',
      border: '#18181b', accent: '#d97706', highlight: '#fde047',
      highlightText: '#18181b', positive: '#15803d', negative: '#b91c1c'
    },
    luxury_silver: {
      label: '💎 Luxury Silver (Bạc Xi Bạch Kim / Cao cấp)',
      cardBg1: 'rgba(12, 13, 18, 0.94)', cardBg2: 'rgba(28, 30, 38, 0.94)',
      surface: 'rgba(255, 255, 255, 0.08)', surfaceAlt: 'rgba(255, 255, 255, 0.14)',
      text: '#f8fafc', subtext: '#cbd5e1', muted: '#94a3b8',
      border: 'rgba(226, 232, 240, 0.78)', accent: '#e2e8f0', highlight: '#f1f5f9',
      highlightText: '#0f172a', positive: '#34d399', negative: '#f87171'
    },
    neon_creator: {
      label: '⚡ Neon Creator (TikTok Viral / Nổi bật)',
      cardBg1: 'rgba(18, 8, 38, 0.93)', cardBg2: 'rgba(38, 12, 68, 0.93)',
      surface: 'rgba(15, 23, 42, 0.65)', surfaceAlt: 'rgba(88, 28, 135, 0.45)',
      text: '#ffffff', subtext: '#ddd6fe', muted: '#a78bfa',
      border: 'rgba(232, 121, 249, 0.85)', accent: '#e879f9', highlight: '#38bdf8',
      highlightText: '#090e1a', positive: '#4ade80', negative: '#fb7185'
    }
  };

  function defaultState() {
    return {
      enabled: true,
      eventMicroSfx: true,
      muteRandomCutSfx: true,
      designTheme: 'auto',
      activeResolvedTheme: 'dark_finance',
      profileName: '',
      profileRole: '',
      enabledWidgets: WIDGET_TYPES.map((w) => w.id),
      cues: [],
      updatedAt: 0
    };
  }

  function loadLocalState() {
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (s && typeof s === 'object') {
        const d = defaultState();
        return {
          ...d,
          ...s,
          enabledWidgets: Array.isArray(s.enabledWidgets) ? s.enabledWidgets : d.enabledWidgets,
          cues: Array.isArray(s.cues) ? s.cues : []
        };
      }
    } catch (_) {}
    return defaultState();
  }

  let state = loadLocalState();
  let trackedClips = [];
  let refVideoFile = null;
  let avatarImg = null;
  let avatarName = '';
  let brollImages = [];
  let activePlanRef = null;

  let currentSegIndex = 0;
  let lastRenderClickAt = 0;
  let activeRenderCtx = null;
  let activeRenderMixBus = null;
  let firedSfxKeys = new Set();
  let progressObs = null;
  let isBuilding = false;
  let syncTimer = null;

  // Live 30fps mini-previewer cho từng widget
  let miniPreviewRaf = null;
  let miniPreviewCueIdx = -1;

  let pendingAutoScanPlan = null;
  let pendingCopilotPlan = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getTheme() {
    const key = state.designTheme === 'auto' ? (state.activeResolvedTheme || 'dark_finance') : state.designTheme;
    return DESIGN_THEMES[key] && DESIGN_THEMES[key].cardBg1 ? DESIGN_THEMES[key] : DESIGN_THEMES.dark_finance;
  }

  function saveState(syncCloud = true) {
    state.updatedAt = Date.now();
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
    renderCuesListUI();
    if (syncCloud) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state)
        }).catch(() => {});
      }, 650);
    }
  }

  async function pullStateFromCloud() {
    try {
      const res = await fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`);
      if (!res.ok) return;
      const remote = await res.json();
      if (remote && Number(remote.updatedAt || 0) > Number(state.updatedAt || 0)) {
        const d = defaultState();
        state = {
          ...d,
          ...remote,
          enabledWidgets: Array.isArray(remote.enabledWidgets) ? remote.enabledWidgets : d.enabledWidgets,
          cues: Array.isArray(remote.cues) ? remote.cues : []
        };
        localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
        syncUIWithState();
      }
    } catch (_) {}
  }

  // ================= 1. SKILL #1: REMOTION DAMPED HARMONIC SPRING PHYSICS =================
  // Công thức lò xo giảm chấn thật tương đương spring() trong Remotion
  function remotionSpring(tSec, { stiffness = 190, damping = 16, mass = 1 } = {}) {
    if (tSec <= 0) return 0;
    if (tSec > 2.2) return 1;
    const w0 = Math.sqrt(stiffness / mass);
    const zeta = damping / (2 * Math.sqrt(stiffness * mass));
    if (zeta < 1) {
      const wd = w0 * Math.sqrt(1 - zeta * zeta);
      const env = Math.exp(-zeta * w0 * tSec);
      return 1 - env * (Math.cos(wd * tSec) + ((zeta * w0) / wd) * Math.sin(wd * tSec));
    }
    const env = Math.exp(-w0 * tSec);
    return 1 - env * (1 + w0 * tSec);
  }

  function easeOutExpo(t) {
    const x = Math.min(1, Math.max(0, t));
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.lineTo(x + w - rad, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
    ctx.lineTo(x + w, y + h - rad);
    ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
    ctx.lineTo(x + rad, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
    ctx.lineTo(x, y + rad);
    ctx.quadraticCurveTo(x, y, x + rad, y);
    ctx.closePath();
  }

  function drawThemedCard(ctx, x, y, w, h, r, theme, accentOverride) {
    const accent = accentOverride || theme.accent;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.48)';
    ctx.shadowBlur = 26;
    ctx.shadowOffsetY = 10;
    const g = ctx.createLinearGradient(x, y, x + w, y + h);
    g.addColorStop(0, theme.cardBg1);
    g.addColorStop(1, theme.cardBg2);
    ctx.fillStyle = g;
    rrect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;

    // Viền sáng mảnh ở mép trên tạo cảm giác kính cao cấp
    ctx.lineWidth = theme === DESIGN_THEMES.editorial_paper ? 2.5 : 1.8;
    ctx.strokeStyle = theme === DESIGN_THEMES.editorial_paper ? theme.border : accent;
    ctx.stroke();

    // Thanh nhấn màu tinh tế trên đỉnh thẻ
    ctx.fillStyle = accent;
    rrect(ctx, x + r, y, Math.max(24, w * 0.24), 4, 2);
    ctx.fill();
    ctx.restore();
  }

  function wrapLines(ctx, text, maxW, maxLines = 3) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    const lines = [];
    let cur = '';
    for (const wd of words) {
      const test = cur ? cur + ' ' + wd : wd;
      if (ctx.measureText(test).width > maxW && cur) {
        lines.push(cur);
        cur = wd;
        if (lines.length >= maxLines - 1) break;
      } else {
        cur = test;
      }
    }
    if (cur && lines.length < maxLines) lines.push(cur);
    return lines;
  }

  // ================= 2. SKILL #5: 6 MICRO-SFX TINH TẾ THEO SỰ KIỆN =================
  function playMicroSfx(type, key, isMiniPreview = false) {
    if (isMiniPreview || !state.eventMicroSfx || !activeRenderCtx || !activeRenderMixBus) return;
    if (key && firedSfxKeys.has(key)) return;
    if (key) firedSfxKeys.add(key);

    try {
      const ctx = activeRenderCtx;
      const now = ctx.currentTime;
      const master = ctx.createGain();
      master.gain.setValueAtTime(0.20, now);
      master.connect(activeRenderMixBus);

      const tone = (oscType, f1, f2, dur, peak = 0.7, delay = 0) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const st = now + delay;
        o.type = oscType;
        o.frequency.setValueAtTime(f1, st);
        if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(Math.max(40, f2), st + dur);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(peak, st + Math.min(0.012, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.001, st + dur);
        o.connect(g); g.connect(master);
        o.start(st); o.stop(st + dur + 0.02);
      };

      if (type === 'switch_click') {
        tone('triangle', 1050, 1560, 0.045, 0.75, 0);
        tone('sine', 1760, 2100, 0.04, 0.42, 0.025);
      } else if (type === 'focus_tick') {
        tone('sine', 780, 1220, 0.065, 0.60, 0);
      } else if (type === 'noti_ding') {
        tone('sine', 1046, 1046, 0.13, 0.50, 0);
        tone('sine', 1568, 1568, 0.22, 0.48, 0.085);
      } else if (type === 'counter_tick') {
        tone('triangle', 620, 960, 0.035, 0.45, 0);
      } else if (type === 'marker_swoosh') {
        tone('sine', 320, 740, 0.16, 0.40, 0);
      } else if (type === 'progress_rise') {
        tone('sine', 420, 880, 0.22, 0.42, 0);
      } else {
        tone('sine', 340, 620, 0.10, 0.40, 0);
      }
    } catch (_) {}
  }

  // ================= 3. ĐỘNG CƠ VẼ 10 HIỆU ỨNG MOTION GRAPHICS (SPRING + SAFE-ZONE) =================
  function getWidgetTopY(pos, h, boxH, isMini) {
    if (isMini) return Math.max(10, Math.round((h - boxH) / 2));
    if (pos === 'lower_mid') return Math.round(h * 0.56 - boxH * 0.5);
    if (pos === 'mid') return Math.round(h * 0.47 - boxH * 0.5);
    return Math.round(h * 0.105);
  }

  function applyCardTransform(ctx, x, y, w, h, springVal, fadeOut) {
    const scale = 0.84 + 0.16 * springVal;
    const dy = (1 - Math.min(1.1, springVal)) * 22;
    ctx.globalAlpha = Math.min(1, Math.max(0, springVal * 1.4)) * fadeOut;
    ctx.translate(x + w / 2, y + h / 2 + dy);
    ctx.scale(scale, scale);
    ctx.translate(-(x + w / 2), -(y + h / 2));
  }

  // 1. DANH SÁCH BẬT CÔNG TẮC LẦN LƯỢT (toggle_list)
  function drawToggleList(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const items = (Array.isArray(cue.items) && cue.items.length ? cue.items : ['Tiêu chí 1', 'Tiêu chí 2', 'Tiêu chí 3']).slice(0, 4);
    const sp = remotionSpring(localT, { stiffness: 185, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.positive;

    const cardW = Math.round(w * (isMini ? 0.90 : 0.80));
    const rowH = Math.round(cardW * 0.115);
    const headH = Math.round(cardW * 0.105);
    const cardH = headH + items.length * rowH + 18;
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, accent);

    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardW * 0.038)}px system-ui, sans-serif`;
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`⚡ ${(cue.title || 'DANH SÁCH KÍCH HOẠT').toUpperCase().slice(0, 28)}`, x + 18, y + headH * 0.56);

    const interval = Math.min(0.85, Math.max(0.45, (dur - 0.85) / Math.max(1, items.length)));
    items.forEach((txt, i) => {
      const ry = y + headH + i * rowH + 4;
      const triggerAt = 0.28 + i * interval;
      const isOn = localT >= triggerAt;
      const swSp = isOn ? Math.min(1, Math.max(0, remotionSpring(localT - triggerAt, { stiffness: 260, damping: 18 }))) : 0;
      if (isOn) playMicroSfx('switch_click', `tg_${idx}_${i}`, isMini);

      ctx.fillStyle = isOn ? (theme === DESIGN_THEMES.dark_finance || theme === DESIGN_THEMES.neon_creator ? 'rgba(16,185,129,0.16)' : 'rgba(16,185,129,0.12)') : theme.surface;
      rrect(ctx, x + 14, ry, cardW - 28, rowH - 7, 11);
      ctx.fill();

      const swW = Math.round(cardW * 0.145);
      const swH = Math.round((rowH - 7) * 0.58);
      const swX = x + cardW - 24 - swW;
      const swY = ry + (rowH - 7 - swH) / 2;

      ctx.fillStyle = isOn ? accent : theme.muted;
      rrect(ctx, swX, swY, swW, swH, swH / 2);
      ctx.fill();

      const knobR = swH * 0.39;
      const knobX = swX + swH / 2 + swSp * (swW - swH);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(knobX, swY + swH / 2, knobR, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = isOn ? theme.text : theme.subtext;
      ctx.font = `${isOn ? '800' : '600'} ${Math.round(cardW * 0.038)}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(String(txt || '').slice(0, 25), x + 26, ry + (rowH - 7) / 2);
    });
    ctx.restore();
  }

  // 2. KHUNG ĐÁNH SỐ LẤY NÉT THEO THỨ TỰ (focus_steps)
  function drawFocusSteps(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const items = (Array.isArray(cue.items) && cue.items.length ? cue.items : ['Tích lũy', 'Tăng trưởng', 'Phân phối', 'Suy thoái']).slice(0, 4);
    const sp = remotionSpring(localT, { stiffness: 190, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.accent;

    const cardW = Math.round(w * (isMini ? 0.92 : 0.85));
    const cardH = Math.round(cardW * 0.30);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    const stepSpan = Math.max(0.55, (dur - 0.4) / items.length);
    const activeIdx = Math.min(items.length - 1, Math.floor(Math.max(0, localT - 0.12) / stepSpan));
    const stepLocalT = Math.max(0, localT - 0.12 - activeIdx * stepSpan);
    const focusSp = remotionSpring(stepLocalT, { stiffness: 250, damping: 15 });
    playMicroSfx('focus_tick', `fs_${idx}_${activeIdx}`, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, accent);

    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardW * 0.036)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`🎯 ${(cue.title || 'LỘ TRÌNH THEO THỨ TỰ').toUpperCase().slice(0, 32)}`, x + cardW / 2, y + cardH * 0.16);

    const gap = 8;
    const innerW = cardW - 24;
    const itemW = (innerW - gap * (items.length - 1)) / items.length;
    const itemH = cardH * 0.64;
    const iy = y + cardH * 0.29;

    items.forEach((lbl, i) => {
      const ix = x + 12 + i * (itemW + gap);
      const isFocused = i === activeIdx;
      const isPassed = i < activeIdx;

      ctx.save();
      if (isFocused) {
        const sc = 1 + 0.075 * focusSp;
        ctx.translate(ix + itemW / 2, iy + itemH / 2);
        ctx.scale(sc, sc);
        ctx.translate(-(ix + itemW / 2), -(iy + itemH / 2));
        ctx.shadowColor = accent;
        ctx.shadowBlur = 18;
      }

      ctx.fillStyle = isFocused ? accent : (isPassed ? 'rgba(16,185,129,0.22)' : theme.surface);
      rrect(ctx, ix, iy, itemW, itemH, 11);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = isFocused ? 2.2 : 1;
      ctx.strokeStyle = isFocused ? '#ffffff' : (isPassed ? theme.positive : theme.muted);
      ctx.stroke();

      ctx.fillStyle = isFocused ? theme.highlightText : (isPassed ? theme.positive : theme.subtext);
      ctx.font = `900 ${Math.round(cardW * 0.052)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`0${i + 1}`, ix + itemW / 2, iy + itemH * 0.35);

      ctx.fillStyle = isFocused ? theme.highlightText : theme.text;
      ctx.font = `${isFocused ? '800' : '600'} ${Math.round(cardW * 0.028)}px system-ui, sans-serif`;
      ctx.fillText(String(lbl || '').slice(0, 12), ix + itemW / 2, iy + itemH * 0.72);
      ctx.restore();
    });
    ctx.restore();
  }

  // 3. NHẢY SỐ THỐNG KÊ LỚN (stat_counter — MỚI)
  function drawStatCounter(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 180, damping: 14 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.accent;
    const targetNum = Number(cue.targetNumber ?? 4);
    const countProg = easeOutExpo(Math.min(1, Math.max(0, (localT - 0.12) / Math.min(1.4, dur * 0.45))));
    const displayNum = Number.isInteger(targetNum) ? Math.round(targetNum * countProg) : (targetNum * countProg).toFixed(1);

    const tickStep = Math.floor(countProg * 5);
    if (tickStep > 0 && tickStep < 5) playMicroSfx('counter_tick', `sc_${idx}_${tickStep}`, isMini);

    const cardW = Math.round(w * (isMini ? 0.88 : 0.74));
    const cardH = Math.round(cardW * 0.36);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 20, theme, accent);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.subtext;
    ctx.font = `800 ${Math.round(cardW * 0.036)}px system-ui, sans-serif`;
    ctx.fillText((cue.title || 'CON SỐ NỔI BẬT').toUpperCase().slice(0, 28), x + cardW / 2, y + cardH * 0.21);

    const bigStr = `${cue.prefix || ''}${displayNum}${cue.suffix || ''}`;
    ctx.fillStyle = accent;
    ctx.font = `900 ${Math.round(cardW * 0.115)}px system-ui, sans-serif`;
    ctx.fillText(bigStr.slice(0, 14), x + cardW / 2, y + cardH * 0.54);

    if (cue.subtitle) {
      ctx.fillStyle = theme.text;
      ctx.font = `600 ${Math.round(cardW * 0.034)}px system-ui, sans-serif`;
      ctx.fillText(String(cue.subtitle).slice(0, 36), x + cardW / 2, y + cardH * 0.84);
    }
    ctx.restore();
  }

  // 4. SO SÁNH ĐỐI LẬP TRÁI / PHẢI (compare_card — MỚI)
  function drawCompareCard(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 185, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const leftItems = (Array.isArray(cue.leftItems) && cue.leftItems.length ? cue.leftItems : ['Mua theo cảm tính', 'Hoảng loạn bán đáy']).slice(0, 3);
    const rightItems = (Array.isArray(cue.rightItems) && cue.rightItems.length ? cue.rightItems : ['Đọc đúng chu kỳ', 'Kỷ luật tích lũy']).slice(0, 3);

    const cardW = Math.round(w * (isMini ? 0.92 : 0.84));
    const maxRows = Math.max(leftItems.length, rightItems.length);
    const cardH = Math.round(cardW * (0.24 + maxRows * 0.085));
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    playMicroSfx('card_slide', `cmp_l_${idx}`, isMini);
    const rightReveal = localT >= 0.65 ? remotionSpring(localT - 0.65, { stiffness: 200, damping: 16 }) : 0;
    if (localT >= 0.65) playMicroSfx('switch_click', `cmp_r_${idx}`, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, cue.accent || theme.accent);

    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = theme.text;
    ctx.font = `800 ${Math.round(cardW * 0.036)}px system-ui, sans-serif`;
    ctx.fillText(`⚖️ ${(cue.title || 'SO SÁNH TRỰC QUAN').toUpperCase().slice(0, 30)}`, x + cardW / 2, y + 22);

    const colW = (cardW - 30) / 2;
    const colY = y + 40;
    const colH = cardH - 52;

    // Cột trái (Sai lầm / Trước)
    const lx = x + 12;
    ctx.fillStyle = 'rgba(239, 68, 68, 0.14)';
    rrect(ctx, lx, colY, colW, colH, 12); ctx.fill();
    ctx.strokeStyle = theme.negative; ctx.lineWidth = 1.4; ctx.stroke();

    ctx.fillStyle = theme.negative;
    ctx.font = `800 ${Math.round(cardW * 0.032)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.fillText(`✕ ${(cue.leftTitle || 'SAI LẦM').slice(0, 14)}`, lx + 10, colY + 18);

    ctx.fillStyle = theme.text;
    ctx.font = `600 ${Math.round(cardW * 0.028)}px system-ui, sans-serif`;
    leftItems.forEach((it, i) => {
      ctx.fillText(`• ${String(it).slice(0, 18)}`, lx + 10, colY + 42 + i * Math.round(cardW * 0.075));
    });

    // Cột phải (Cách đúng / Sau) — trượt bật sau 0.65s
    const rx = lx + colW + 6;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, rightReveal * 1.4);
    ctx.translate(0, (1 - Math.min(1.05, rightReveal)) * 18);
    ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
    rrect(ctx, rx, colY, colW, colH, 12); ctx.fill();
    ctx.strokeStyle = theme.positive; ctx.lineWidth = 1.6; ctx.stroke();

    ctx.fillStyle = theme.positive;
    ctx.font = `800 ${Math.round(cardW * 0.032)}px system-ui, sans-serif`;
    ctx.fillText(`✓ ${(cue.rightTitle || 'CÁCH ĐÚNG').slice(0, 14)}`, rx + 10, colY + 18);

    ctx.fillStyle = theme.text;
    ctx.font = `700 ${Math.round(cardW * 0.028)}px system-ui, sans-serif`;
    rightItems.forEach((it, i) => {
      ctx.fillText(`• ${String(it).slice(0, 18)}`, rx + 10, colY + 42 + i * Math.round(cardW * 0.075));
    });
    ctx.restore();
    ctx.restore();
  }

  // 5. SƠ ĐỒ LUỒNG MŨI TÊN NHÂN QUẢ (flow_chain — MỚI)
  function drawFlowChain(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const nodes = (Array.isArray(cue.nodes) && cue.nodes.length ? cue.nodes : ['Giảm mạnh', 'Tích lũy', 'Bứt phá']).slice(0, 3);
    const sp = remotionSpring(localT, { stiffness: 185, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.accent;

    const cardW = Math.round(w * (isMini ? 0.92 : 0.85));
    const cardH = Math.round(cardW * 0.27);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, accent);

    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardW * 0.035)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(`🔗 ${(cue.title || 'QUY TRÌNH CHUYỂN BIẾN').toUpperCase().slice(0, 30)}`, x + cardW / 2, y + cardH * 0.20);

    const arrowGap = Math.round(cardW * 0.07);
    const padX = 14;
    const nodeW = (cardW - padX * 2 - arrowGap * (nodes.length - 1)) / nodes.length;
    const nodeH = cardH * 0.50;
    const ny = y + cardH * 0.38;
    const interval = Math.min(0.95, Math.max(0.45, (dur - 0.8) / Math.max(1, nodes.length)));

    nodes.forEach((lbl, i) => {
      const startAt = 0.2 + i * interval;
      const nSp = localT >= startAt ? remotionSpring(localT - startAt, { stiffness: 240, damping: 15 }) : 0;
      if (localT >= startAt) playMicroSfx('focus_tick', `fl_${idx}_${i}`, isMini);

      const nx = x + padX + i * (nodeW + arrowGap);
      ctx.save();
      ctx.globalAlpha *= Math.max(0.22, Math.min(1, nSp * 1.4));
      if (nSp > 0) {
        const sc = 0.86 + 0.14 * nSp;
        ctx.translate(nx + nodeW / 2, ny + nodeH / 2);
        ctx.scale(sc, sc);
        ctx.translate(-(nx + nodeW / 2), -(ny + nodeH / 2));
      }

      const isLatest = localT >= startAt && (i === nodes.length - 1 || localT < 0.2 + (i + 1) * interval);
      ctx.fillStyle = isLatest ? accent : theme.surfaceAlt;
      rrect(ctx, nx, ny, nodeW, nodeH, 11); ctx.fill();
      ctx.strokeStyle = isLatest ? '#ffffff' : accent; ctx.lineWidth = isLatest ? 2 : 1.2; ctx.stroke();

      ctx.fillStyle = isLatest ? theme.highlightText : theme.text;
      ctx.font = `800 ${Math.round(cardW * 0.032)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(lbl || '').slice(0, 14), nx + nodeW / 2, ny + nodeH / 2);
      ctx.restore();

      // Mũi tên nối giữa 2 nút
      if (i < nodes.length - 1) {
        const ax1 = nx + nodeW + 4;
        const ax2 = nx + nodeW + arrowGap - 4;
        const ay = ny + nodeH / 2;
        ctx.save();
        ctx.strokeStyle = accent;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([5, 3]);
        ctx.lineDashOffset = -localT * 28;
        ctx.beginPath(); ctx.moveTo(ax1, ay); ctx.lineTo(ax2 - 4, ay); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = accent;
        ctx.beginPath();
        ctx.moveTo(ax2, ay); ctx.lineTo(ax2 - 7, ay - 5); ctx.lineTo(ax2 - 7, ay + 5); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    });
    ctx.restore();
  }

  // 6. TRÍCH DẪN QUÉT BÚT DẠ QUANG (quote_callout — MỚI, CHUẨN ALI ABDAAL)
  function drawQuoteCallout(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 180, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.highlight;
    const sweepProg = easeOutExpo(Math.min(1, Math.max(0, (localT - 0.35) / 0.65)));
    if (localT >= 0.35) playMicroSfx('marker_swoosh', `qc_${idx}`, isMini);

    const cardW = Math.round(w * (isMini ? 0.90 : 0.80));
    const fs = Math.round(cardW * 0.048);
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    const lines = wrapLines(ctx, cue.quote || cue.title || 'Kỷ luật tạo nên kết quả bền vững', cardW - 44, 3);
    const cardH = Math.round(48 + lines.length * (fs * 1.42) + 18);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, accent);

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardW * 0.030)}px system-ui, sans-serif`;
    ctx.fillText(`🖍️ ${(cue.badge || 'ĐIỂM ĐẮT GIÁ').toUpperCase().slice(0, 26)}`, x + 22, y + 24);

    const hlKey = String(cue.highlight || '').toLowerCase().trim();
    ctx.font = `800 ${fs}px system-ui, sans-serif`;
    lines.forEach((ln, i) => {
      const ly = y + 52 + i * (fs * 1.42);
      const lnLower = ln.toLowerCase();
      // Quét vệt bút dạ quang dưới cụm từ khóa (hoặc dòng cuối nếu không khớp)
      const hitIdx = hlKey ? lnLower.indexOf(hlKey) : (i === lines.length - 1 ? 0 : -1);
      if (hitIdx !== -1 && sweepProg > 0.02) {
        const prefixW = ctx.measureText(ln.slice(0, hitIdx)).width;
        const targetStr = hlKey ? ln.slice(hitIdx, hitIdx + hlKey.length) : ln;
        const targetW = ctx.measureText(targetStr).width + 10;
        ctx.fillStyle = 'rgba(250, 204, 21, 0.42)';
        rrect(ctx, x + 18 + prefixW, ly - fs * 0.56, targetW * sweepProg, fs * 1.12, 6);
        ctx.fill();
      }
      ctx.fillStyle = theme.text;
      ctx.fillText(ln, x + 22, ly);
    });
    ctx.restore();
  }

  // 7. THANH TẢI PHẦN TRĂM TIẾN ĐỘ (progress_bar)
  function drawProgressBar(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 185, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.accent;
    const targetPct = Math.min(100, Math.max(5, Number(cue.targetPercent) || 85));
    const fillRatio = easeOutExpo(Math.min(1, Math.max(0, (localT - 0.14) / Math.min(1.5, dur * 0.5))));
    const curPct = Math.round(targetPct * fillRatio);
    playMicroSfx('progress_rise', `pb_${idx}`, isMini);

    const cardW = Math.round(w * (isMini ? 0.90 : 0.80));
    const cardH = Math.round(cardW * 0.27);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 18, theme, accent);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left'; ctx.fillStyle = theme.text;
    ctx.font = `800 ${Math.round(cardW * 0.038)}px system-ui, sans-serif`;
    ctx.fillText((cue.title || 'TIẾN ĐỘ PHÂN TÍCH').toUpperCase().slice(0, 24), x + 20, y + cardH * 0.27);

    ctx.textAlign = 'right'; ctx.fillStyle = accent;
    ctx.font = `900 ${Math.round(cardW * 0.062)}px system-ui, sans-serif`;
    ctx.fillText(`${curPct}%`, x + cardW - 20, y + cardH * 0.29);

    const barX = x + 20; const barY = y + cardH * 0.56; const barW = cardW - 40; const barH = Math.round(cardW * 0.044);
    ctx.fillStyle = theme.surfaceAlt;
    rrect(ctx, barX, barY, barW, barH, barH / 2); ctx.fill();

    const fw = Math.max(barH, (barW * curPct) / 100);
    const g = ctx.createLinearGradient(barX, barY, barX + fw, barY);
    g.addColorStop(0, accent); g.addColorStop(1, theme.highlight);
    ctx.fillStyle = g;
    rrect(ctx, barX, barY, fw, barH, barH / 2); ctx.fill();

    // Vệt sáng chạy qua thanh tiến độ
    ctx.save();
    rrect(ctx, barX, barY, fw, barH, barH / 2); ctx.clip();
    const shimmerX = barX + ((localT * 180) % (barW + 80)) - 40;
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.fillRect(shimmerX, barY, 26, barH);
    ctx.restore();

    if (cue.subtitle) {
      ctx.textAlign = 'left'; ctx.fillStyle = theme.subtext;
      ctx.font = `600 ${Math.round(cardW * 0.030)}px system-ui, sans-serif`;
      ctx.fillText(String(cue.subtitle).slice(0, 40), x + 20, y + cardH * 0.85);
    }
    ctx.restore();
  }

  // 8. THẺ HỒ SƠ ĐẠI DIỆN (profile_card)
  function drawProfileCard(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 170, damping: 16 });
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || theme.accent;
    playMicroSfx('card_slide', `pc_${idx}`, isMini);

    const cardW = Math.round(w * (isMini ? 0.90 : 0.78));
    const cardH = Math.round(cardW * 0.28);
    const x = Math.round((isMini ? (w - cardW) / 2 : w * 0.06) - (1 - Math.min(1.05, sp)) * 120);
    const y = getWidgetTopY(cue.position || 'lower_mid', h, cardH, isMini);

    ctx.save();
    ctx.globalAlpha = Math.min(1, Math.max(0, sp * 1.4)) * fadeOut;
    drawThemedCard(ctx, x, y, cardW, cardH, 20, theme, accent);

    const avR = Math.round(cardH * 0.34);
    const avCx = x + 18 + avR;
    const avCy = y + cardH / 2;

    ctx.save();
    ctx.beginPath(); ctx.arc(avCx, avCy, avR, 0, Math.PI * 2); ctx.closePath(); ctx.clip();
    if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
      const sc = Math.max((avR * 2) / avatarImg.naturalWidth, (avR * 2) / avatarImg.naturalHeight);
      const dw = avatarImg.naturalWidth * sc; const dh = avatarImg.naturalHeight * sc;
      ctx.drawImage(avatarImg, avCx - dw / 2, avCy - dh / 2, dw, dh);
    } else {
      const ag = ctx.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
      ag.addColorStop(0, accent); ag.addColorStop(1, '#7c3aed');
      ctx.fillStyle = ag; ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
      ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(avR * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText((state.profileName || cue.title || 'A').trim().charAt(0).toUpperCase(), avCx, avCy + 2);
    }
    ctx.restore();

    ctx.lineWidth = 2.8; ctx.strokeStyle = accent;
    ctx.beginPath(); ctx.arc(avCx, avCy, avR, 0, Math.PI * 2); ctx.stroke();

    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath(); ctx.arc(avCx + avR * 0.72, avCy + avR * 0.68, avR * 0.28, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = `900 ${Math.round(avR * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText('✓', avCx + avR * 0.72, avCy + avR * 0.70);

    const tx = avCx + avR + 16;
    ctx.textAlign = 'left';
    ctx.fillStyle = theme.text;
    ctx.font = `900 ${Math.round(cardW * 0.046)}px system-ui, sans-serif`;
    ctx.fillText((state.profileName || cue.title || 'CHUYÊN GIA TƯ VẤN').slice(0, 24), tx, y + cardH * 0.30);

    ctx.fillStyle = accent;
    ctx.font = `600 ${Math.round(cardW * 0.032)}px system-ui, sans-serif`;
    ctx.fillText((state.profileRole || cue.subtitle || 'Phân tích thực chiến').slice(0, 30), tx, y + cardH * 0.54);

    const tags = (Array.isArray(cue.tags) && cue.tags.length ? cue.tags : ['Xác minh', 'Thực chiến']).slice(0, 2);
    let tagX = tx;
    ctx.font = `700 ${Math.round(cardW * 0.026)}px system-ui, sans-serif`;
    tags.forEach((tg) => {
      const s = String(tg).slice(0, 14);
      const tw = ctx.measureText(s).width + 16;
      ctx.fillStyle = theme.surfaceAlt;
      rrect(ctx, tagX, y + cardH * 0.69, tw, Math.round(cardH * 0.19), 999); ctx.fill();
      ctx.fillStyle = theme.text;
      ctx.fillText(s, tagX + 8, y + cardH * 0.785);
      tagX += tw + 6;
    });
    ctx.restore();
  }

  // 9. THÔNG BÁO XẾP CHỒNG LẦN LƯỢT (stacked_notis)
  function drawStackedNotis(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const items = (Array.isArray(cue.items) && cue.items.length ? cue.items : [
      { icon: '🔔', app: 'THÔNG BÁO', title: 'Tín hiệu thị trường mới', time: 'Vừa xong' },
      { icon: '⚠️', app: 'CẢNH BÁO', title: 'Biến động mạnh xuất hiện', time: '1p trước' }
    ]).slice(0, 3);
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.negative;

    const cardW = Math.round(w * (isMini ? 0.90 : 0.80));
    const cardH = Math.round(cardW * 0.17);
    const x = Math.round((w - cardW) / 2);
    const baseY = isMini ? 14 : Math.round(h * 0.105);
    const interval = Math.min(0.95, Math.max(0.5, (dur - 0.75) / Math.max(1, items.length)));

    items.forEach((nt, i) => {
      const startAt = i * interval;
      if (localT < startAt) return;
      const sp = remotionSpring(localT - startAt, { stiffness: 210, damping: 16 });
      playMicroSfx('noti_ding', `nt_${idx}_${i}`, isMini);

      const ny = baseY + i * (cardH + 8) - (1 - Math.min(1.06, sp)) * 28;
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, sp * 1.4)) * fadeOut;
      drawThemedCard(ctx, x, ny, cardW, cardH, 16, theme, accent);

      const icS = Math.round(cardH * 0.62);
      const icX = x + 14; const icY = ny + (cardH - icS) / 2;
      ctx.fillStyle = theme.surfaceAlt;
      rrect(ctx, icX, icY, icS, icS, 12); ctx.fill();
      ctx.font = `${Math.round(icS * 0.56)}px system-ui, sans-serif`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(nt.icon || '🔔', icX + icS / 2, icY + icS / 2 + 1);

      const tx = icX + icS + 12;
      ctx.textAlign = 'left'; ctx.fillStyle = accent;
      ctx.font = `800 ${Math.round(cardW * 0.028)}px system-ui, sans-serif`;
      ctx.fillText(String(nt.app || 'CẢNH BÁO').toUpperCase().slice(0, 18), tx, ny + cardH * 0.30);

      ctx.textAlign = 'right'; ctx.fillStyle = theme.muted;
      ctx.font = `600 ${Math.round(cardW * 0.025)}px system-ui, sans-serif`;
      ctx.fillText(nt.time || 'Vừa xong', x + cardW - 14, ny + cardH * 0.30);

      ctx.textAlign = 'left'; ctx.fillStyle = theme.text;
      ctx.font = `700 ${Math.round(cardW * 0.036)}px system-ui, sans-serif`;
      ctx.fillText(String(nt.title || nt || '').slice(0, 30), tx, ny + cardH * 0.68);
      ctx.restore();
    });
  }

  // 10. BIỂU ĐỒ VECTOR ĐỘNG (5 DẠNG CÓ SỐ LIỆU THẬT) + ẢNH MINH HỌA B-ROLL (smart_visual)
  function drawSmartVisual(ctx, w, h, cue, localT, dur, idx, theme, isMini) {
    const sp = remotionSpring(localT, { stiffness: 180, damping: 16 });
    const fadeOut = localT > dur - 0.28 ? Math.max(0, (dur - localT) / 0.28) : 1;
    const accent = cue.accent || theme.accent;
    playMicroSfx('card_slide', `sv_${idx}`, isMini);

    const cardW = Math.round(w * (isMini ? 0.90 : 0.80));
    const cardH = Math.round(cardW * 0.48);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH, isMini);

    ctx.save();
    applyCardTransform(ctx, x, y, cardW, cardH, sp, fadeOut);
    drawThemedCard(ctx, x, y, cardW, cardH, 20, theme, accent);

    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(cardW * 0.035)}px system-ui, sans-serif`;
    ctx.fillText(`📈 ${(cue.title || 'MINH HỌA DỮ LIỆU').toUpperCase().slice(0, 28)}`, x + 16, y + 22);

    const ix = x + 16; const iy = y + 38; const iw = cardW - 32; const ih = cardH - 64;
    const imgObj = typeof cue.imageIndex === 'number' && cue.imageIndex >= 0 ? brollImages[cue.imageIndex] : null;

    if (imgObj && imgObj.img && imgObj.img.complete && imgObj.img.naturalWidth > 0) {
      ctx.save();
      rrect(ctx, ix, iy, iw, ih, 12); ctx.clip();
      const kz = 1 + 0.08 * Math.min(1, localT / Math.max(1, dur));
      const sc = Math.max(iw / imgObj.img.naturalWidth, ih / imgObj.img.naturalHeight) * kz;
      const dw = imgObj.img.naturalWidth * sc; const dh = imgObj.img.naturalHeight * sc;
      ctx.drawImage(imgObj.img, ix + (iw - dw) / 2, iy + (ih - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      ctx.fillStyle = theme.surface;
      rrect(ctx, ix, iy, iw, ih, 12); ctx.fill();

      const prog = easeOutExpo(Math.min(1, localT / Math.min(1.6, dur * 0.55)));
      const ct = cue.chartType || 'stock_cycle';
      const vals = (Array.isArray(cue.chartValues) && cue.chartValues.length ? cue.chartValues.map((v) => Math.max(10, Math.min(100, Number(v) || 50))) : [32, 56, 48, 84, 95]).slice(0, 5);
      const lbls = (Array.isArray(cue.chartLabels) && cue.chartLabels.length ? cue.chartLabels : ['T1', 'T2', 'T3', 'T4', 'T5']).slice(0, vals.length);

      if (ct === 'bar_chart') {
        const gap = 10;
        const bw = (iw - 28 - gap * (vals.length - 1)) / vals.length;
        vals.forEach((v, i) => {
          const bh = Math.max(8, ((v / 100) * (ih - 34)) * prog);
          const bx = ix + 14 + i * (bw + gap);
          const by = iy + ih - 22 - bh;
          ctx.fillStyle = i === vals.length - 1 ? theme.highlight : accent;
          rrect(ctx, bx, by, bw, bh, 6); ctx.fill();
          ctx.fillStyle = theme.subtext; ctx.font = `700 ${Math.round(cardW * 0.024)}px system-ui, sans-serif`;
          ctx.textAlign = 'center';
          ctx.fillText(String(lbls[i] || '').slice(0, 6), bx + bw / 2, iy + ih - 10);
        });
      } else if (ct === 'pie_donut') {
        const cx = ix + iw * 0.34; const cy = iy + ih / 2; const rad = Math.min(iw * 0.25, ih * 0.38);
        const total = vals.reduce((a, b) => a + b, 0) || 100;
        const colors = [accent, theme.positive, theme.highlight, theme.negative, '#a855f7'];
        let startA = -Math.PI / 2;
        vals.slice(0, 4).forEach((v, i) => {
          const sweep = (v / total) * Math.PI * 2 * prog;
          ctx.beginPath(); ctx.strokeStyle = colors[i % colors.length]; ctx.lineWidth = rad * 0.38;
          ctx.arc(cx, cy, rad * 0.78, startA, startA + sweep); ctx.stroke();
          startA += sweep;
          // Chú thích bên phải
          const lx = ix + iw * 0.62; const ly = iy + 22 + i * (ih * 0.21);
          ctx.fillStyle = colors[i % colors.length]; ctx.fillRect(lx, ly - 5, 10, 10);
          ctx.fillStyle = theme.text; ctx.font = `700 ${Math.round(cardW * 0.027)}px system-ui, sans-serif`;
          ctx.textAlign = 'left'; ctx.fillText(`${String(lbls[i] || `Mục ${i + 1}`).slice(0, 10)} (${Math.round((v / total) * 100)}%)`, lx + 14, ly);
        });
      } else if (ct === 'line_growth') {
        ctx.strokeStyle = accent; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
        ctx.beginPath();
        const maxI = Math.max(1, Math.floor((vals.length - 1) * prog));
        for (let i = 0; i <= maxI; i++) {
          const px = ix + 18 + (i / Math.max(1, vals.length - 1)) * (iw - 36);
          const py = iy + ih - 22 - (vals[i] / 100) * (ih - 36);
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        const lastX = ix + 18 + (maxI / Math.max(1, vals.length - 1)) * (iw - 36);
        const lastY = iy + ih - 22 - (vals[maxI] / 100) * (ih - 36);
        ctx.fillStyle = theme.highlight; ctx.beginPath(); ctx.arc(lastX, lastY, 6, 0, Math.PI * 2); ctx.fill();
      } else if (ct === 'warning_shield') {
        const cx = ix + iw / 2; const cy = iy + ih / 2;
        const pulse = 1 + Math.sin(localT * 6) * 0.06;
        ctx.save(); ctx.translate(cx, cy); ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.20)';
        ctx.beginPath(); ctx.arc(0, 0, ih * 0.40, 0, Math.PI * 2); ctx.fill();
        ctx.font = `${Math.round(ih * 0.46)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('🛡️', 0, 2);
        ctx.restore();
      } else {
        // stock_cycle: Giảm -> Tích lũy Sideway -> Bứt phá
        const swX = ix + iw * 0.28; const swW = iw * 0.42; const swY = iy + ih * 0.56; const swH = ih * 0.28;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)'; ctx.fillRect(swX, swY, swW, swH);
        ctx.setLineDash([5, 4]); ctx.strokeStyle = theme.positive; ctx.lineWidth = 1.4; ctx.strokeRect(swX, swY, swW, swH);
        ctx.setLineDash([]);
        ctx.fillStyle = theme.positive; ctx.font = `800 ${Math.round(cardW * 0.025)}px system-ui, sans-serif`;
        ctx.textAlign = 'center'; ctx.fillText('TÍCH LŨY (SIDEWAY)', swX + swW / 2, swY - 9);

        const pts = [[0.04, 0.18], [0.14, 0.45], [0.24, 0.78], [0.34, 0.64], [0.44, 0.76], [0.54, 0.62], [0.64, 0.74], [0.74, 0.50], [0.85, 0.28], [0.96, 0.14]];
        const maxSeg = Math.max(1, Math.floor((pts.length - 1) * prog));
        ctx.strokeStyle = accent; ctx.lineWidth = 3.5; ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= maxSeg; i++) {
          const px = ix + pts[i][0] * iw; const py = iy + pts[i][1] * ih;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();
        ctx.fillStyle = theme.highlight;
        ctx.beginPath(); ctx.arc(ix + pts[maxSeg][0] * iw, iy + pts[maxSeg][1] * ih, 6, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (cue.subtitle) {
      ctx.textAlign = 'left'; ctx.fillStyle = theme.subtext;
      ctx.font = `600 ${Math.round(cardW * 0.028)}px system-ui, sans-serif`;
      ctx.fillText(String(cue.subtitle).slice(0, 42), x + 16, y + cardH - 14);
    }
    ctx.restore();
  }

  function renderCueOnCanvas(ctx, w, h, cue, localT, dur, idx, isMini = false) {
    const theme = getTheme();
    switch (cue.type) {
      case 'toggle_list':   drawToggleList(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'focus_steps':   drawFocusSteps(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'stat_counter':  drawStatCounter(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'compare_card':  drawCompareCard(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'flow_chain':    drawFlowChain(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'quote_callout': drawQuoteCallout(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'progress_bar':  drawProgressBar(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'profile_card':  drawProfileCard(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'stacked_notis': drawStackedNotis(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      case 'smart_visual':  drawSmartVisual(ctx, w, h, cue, localT, dur, idx, theme, isMini); break;
      default: break;
    }
  }

  function renderAllActiveCues(ctx, w, h, elapsedOut) {
    if (!state.enabled || !Array.isArray(state.cues) || !state.cues.length) return;
    state.cues.forEach((cue, idx) => {
      if (cue.enabled === false) return;
      const st = Number(cue.startSec) || 0;
      const en = Number(cue.endSec) || st + 4;
      if (elapsedOut < st || elapsedOut > en) return;
      renderCueOnCanvas(ctx, w, h, cue, elapsedOut - st, Math.max(0.5, en - st), idx, false);
    });
  }

  // ================= 4. LIVE 30FPS MINI-PREVIEWER CHO TỪNG HIỆU ỨNG =================
  function stopMiniPreview() {
    cancelAnimationFrame(miniPreviewRaf);
    miniPreviewCueIdx = -1;
    const box = document.getElementById('acmd-mini-wrap');
    if (box) box.style.display = 'none';
  }

  function startMiniPreview(cueIdx) {
    const cue = state.cues[cueIdx];
    const box = document.getElementById('acmd-mini-wrap');
    const cnv = document.getElementById('acmd-mini-canvas');
    if (!cue || !box || !cnv) return;

    if (miniPreviewCueIdx === cueIdx) { stopMiniPreview(); return; }
    cancelAnimationFrame(miniPreviewRaf);
    miniPreviewCueIdx = cueIdx;
    box.style.display = 'block';

    cnv.width = 460;
    cnv.height = 240;
    const ctx = cnv.getContext('2d');
    const dur = Math.min(5.0, Math.max(2.6, (Number(cue.endSec) || 4) - (Number(cue.startSec) || 0)));
    const started = performance.now();

    function frame() {
      if (miniPreviewCueIdx !== cueIdx) return;
      const elapsed = ((performance.now() - started) / 1000) % (dur + 0.5);
      // Nền giả lập video tối nhẹ để nhìn rõ kính mờ & đổ bóng
      const bg = ctx.createLinearGradient(0, 0, 460, 240);
      bg.addColorStop(0, '#1e293b'); bg.addColorStop(1, '#0f172a');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, 460, 240);

      if (elapsed <= dur) {
        renderCueOnCanvas(ctx, 460, 240, cue, elapsed, dur, cueIdx, true);
      }
      miniPreviewRaf = requestAnimationFrame(frame);
    }
    miniPreviewRaf = requestAnimationFrame(frame);
  }

  // ================= 5. CHOREOGRAPHY CHỐNG CHỒNG LẤN & HOOK CANVAS/AUDIO =================
  function enforceAntiClutterChoreography(cues) {
    if (!Array.isArray(cues)) return [];
    const sorted = cues.slice().sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));
    let lastEnd = -1;
    return sorted.map((c, idx) => {
      let st = Math.max(0.4, Number(c.startSec) || 0.5);
      if (lastEnd > 0 && st < lastEnd + 0.55) st = Number((lastEnd + 0.55).toFixed(2));
      const rawDur = Math.min(7.5, Math.max(3.0, (Number(c.endSec) || st + 4.5) - (Number(c.startSec) || st)));
      const en = Number((st + rawDur).toFixed(2));
      lastEnd = en;
      return { ...c, id: c.id || ('mc_' + Date.now() + '_' + idx), startSec: st, endSec: en, enabled: c.enabled !== false };
    });
  }

  function computeExactOutputTime(videoEl) {
    if (!activePlanRef || !Array.isArray(activePlanRef.segments) || !activePlanRef.segments.length) {
      return videoEl ? (videoEl.currentTime || 0) : 0;
    }
    const segs = activePlanRef.segments;
    const idx = Math.min(segs.length - 1, Math.max(0, currentSegIndex));
    let prevDur = 0;
    for (let i = 0; i < idx; i++) {
      prevDur += Math.max(0.1, (segs[i].endSec - segs[i].startSec) / (segs[i].speed || 1));
    }
    const curSeg = segs[idx];
    const local = videoEl ? Math.max(0, ((videoEl.currentTime || curSeg.startSec) - curSeg.startSec) / (curSeg.speed || 1)) : 0;
    return prevDur + local;
  }

  function installCanvasAndAudioHooks() {
    if (window.__acMotionDirectorHooked) return;
    window.__acMotionDirectorHooked = true;

    const proto = CanvasRenderingContext2D.prototype;
    const origSave = proto.save;
    const origRestore = proto.restore;
    const origDrawImage = proto.drawImage;

    proto.save = function () {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') this.__mdDepth = (this.__mdDepth || 0) + 1;
      return origSave.apply(this, arguments);
    };
    proto.drawImage = function (img) {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas' && img && img.tagName === 'VIDEO') {
        this.__mdSawVideo = true; this.__mdLastVideo = img;
      }
      return origDrawImage.apply(this, arguments);
    };
    proto.restore = function () {
      const out = origRestore.apply(this, arguments);
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') {
        this.__mdDepth = Math.max(0, (this.__mdDepth || 1) - 1);
        if (this.__mdDepth === 0 && this.__mdSawVideo) {
          this.__mdSawVideo = false;
          try { renderAllActiveCues(this, this.canvas.width, this.canvas.height, computeExactOutputTime(this.__mdLastVideo)); }
          catch (_) {}
        }
      }
      return out;
    };

    const AudioCtxProto = (window.AudioContext || window.webkitAudioContext).prototype;
    const origCreateGain = AudioCtxProto.createGain;
    AudioCtxProto.createGain = function () {
      const g = origCreateGain.apply(this, arguments);
      if (!this.__mdMixCaptured && performance.now() - lastRenderClickAt < 1800) {
        this.__mdMixCaptured = true;
        activeRenderCtx = this;
        activeRenderMixBus = this.__acMixBus || g;
        firedSfxKeys = new Set();
      }
      return g;
    };

    function watchRenderProgress() {
      const progEl = document.getElementById('ac-render-progress');
      if (!progEl) return;
      if (progressObs) progressObs.disconnect();
      progressObs = new MutationObserver(() => {
        const m = (progEl.textContent || '').match(/cảnh\s+(\d+)\s*\/\s*(\d+)/i);
        if (m) currentSegIndex = Math.max(0, parseInt(m[1], 10) - 1);
      });
      progressObs.observe(progEl, { childList: true, characterData: true, subtree: true });
    }

    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('#ac-btn-play-edl, #ac-btn-export-edl')) {
        lastRenderClickAt = performance.now();
        currentSegIndex = 0;
        firedSfxKeys = new Set();
        watchRenderProgress();
      }
    }, true);
  }

  // ================= 6. TÁCH ÂM THANH 16kHz -> GỌI CLAUDE MOTION SKILLS DIRECTOR =================
  function uint8ToBase64(bytes) {
    let bin = '';
    for (let i = 0; i < bytes.length; i += 8192) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    return btoa(bin);
  }

  function encodeMonoWav(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buf);
    const wStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    wStr(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); wStr(8, 'WAVE'); wStr(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    wStr(36, 'data'); view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++, off += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  async function extractAudioChunks(file, chunkSec = 85) {
    const targetRate = 16000;
    const rawBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    let decoded = null;
    try { decoded = await ctx.decodeAudioData(rawBuf.slice(0)); }
    finally { ctx.close().catch(() => {}); }

    const totalDur = decoded.duration || 10;
    let monoData = null;
    try {
      const offline = new OfflineAudioContext(1, Math.max(1, Math.ceil(totalDur * targetRate)), targetRate);
      const src = offline.createBufferSource(); src.buffer = decoded; src.connect(offline.destination); src.start(0);
      monoData = (await offline.startRendering()).getChannelData(0);
    } catch (_) {
      const ch0 = decoded.getChannelData(0);
      const ratio = decoded.sampleRate / targetRate;
      monoData = new Float32Array(Math.max(1, Math.floor(ch0.length / ratio)));
      for (let i = 0; i < monoData.length; i++) monoData[i] = ch0[Math.floor(i * ratio)] || 0;
    }

    const chunks = [];
    const perChunk = chunkSec * targetRate;
    for (let s = 0; s < monoData.length; s += perChunk) {
      const slice = monoData.subarray(s, Math.min(monoData.length, s + perChunk));
      if (slice.length < targetRate * 0.35) continue;
      chunks.push({ offsetSec: s / targetRate, base64: uint8ToBase64(encodeMonoWav(slice, targetRate)), mime: 'audio/wav' });
    }
    return { durationSec: totalDur, chunks };
  }

  function grabQuickFrames(url, count = 3) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.src = url;
      const frames = [];
      const tm = setTimeout(() => resolve(frames), 10000);
      v.onloadedmetadata = async () => {
        const dur = v.duration || 10;
        const c = document.createElement('canvas');
        const tw = 340;
        const th = Math.max(180, Math.round(((v.videoHeight || 1280) / (v.videoWidth || 720)) * tw));
        c.width = tw; c.height = th;
        const ctx = c.getContext('2d');
        for (let i = 0; i < count; i++) {
          const t = Math.min(dur - 0.1, Math.max(0.1, dur * ((i + 0.5) / count)));
          await new Promise((r) => {
            let done = false;
            const fin = () => { if (done) return; done = true; v.removeEventListener('seeked', fin); clearTimeout(st); r(); };
            const st = setTimeout(fin, 1200);
            v.addEventListener('seeked', fin);
            v.currentTime = t;
          });
          try {
            ctx.drawImage(v, 0, 0, tw, th);
            const b64 = c.toDataURL('image/jpeg', 0.6).split(',')[1];
            if (b64) frames.push(b64);
          } catch (_) {}
        }
        clearTimeout(tm); resolve(frames);
      };
      v.onerror = () => { clearTimeout(tm); resolve(frames); };
    });
  }

  async function runMotionDirectorBuild() {
    if (isBuilding) return;
    if (!trackedClips.length) {
      const sideFiles = document.getElementById('rawVideoInput')?.files;
      if (sideFiles && sideFiles.length) {
        Array.from(sideFiles).slice(0, 8).forEach((f) => trackedClips.push({ file: f, url: URL.createObjectURL(f), name: f.name, durationSec: 0 }));
      }
    }
    if (!trackedClips.length) { alert('Hãy chọn ít nhất 1 Video Thô ở Mục 1 phía trên trước!'); return; }

    isBuilding = true;
    stopMiniPreview();
    const btn = document.getElementById('acmd-build-btn');
    const stEl = document.getElementById('acmd-status');
    if (btn) btn.disabled = true;

    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;

    try {
      if (state.muteRandomCutSfx) {
        const sfxChk = document.getElementById('acsfx-replace-chk');
        if (sfxChk && sfxChk.checked) {
          sfxChk.checked = false;
          sfxChk.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }

      const realTranscript = [];
      const clipsInfo = [];
      let rawFrames = [];

      for (let cIdx = 0; cIdx < trackedClips.length; cIdx++) {
        const clip = trackedClips[cIdx];
        if (!clip.file) continue;
        if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⏳ Bước 1/3: Đang tách tiếng thật 16kHz từ Clip #${cIdx + 1} (${escHtml(clip.name)})...</span>`;
        const { durationSec, chunks } = await extractAudioChunks(clip.file, 85);
        clip.durationSec = durationSec;
        clipsInfo.push({ clipIndex: cIdx, name: clip.name, durationSec: Number(durationSec.toFixed(1)) });
        if (cIdx === 0) rawFrames = await grabQuickFrames(clip.url, 3);

        for (let chIdx = 0; chIdx < chunks.length; chIdx++) {
          const ch = chunks[chIdx];
          if (stEl) stEl.innerHTML = `<span style="color:#a78bfa;">🎧 Bước 1/3 (Verbatim STT): Đang nghe lời thoại thật Clip #${cIdx + 1}${chunks.length > 1 ? ` (đoạn ${chIdx + 1}/${chunks.length})` : ''}...</span>`;
          const res = await fetch(proxy, {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'transcribe', audioBase64: ch.base64, audioMime: ch.mime, verbatimMode: true })
          });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error(data.error || `Lỗi bóc băng HTTP ${res.status}`);
          (data.subtitles || []).forEach((s) => {
            const txt = String(s.text || '').trim();
            if (!txt) return;
            realTranscript.push({
              clipIndex: cIdx,
              startSec: Number((ch.offsetSec + (Number(s.startSec) || 0)).toFixed(2)),
              endSec: Number(Math.min(durationSec, ch.offsetSec + (Number(s.endSec) || 1.5)).toFixed(2)),
              text: txt, isFiller: Boolean(s.isFiller), isIncomplete: Boolean(s.isIncomplete)
            });
          });
        }
      }

      if (!realTranscript.length) throw new Error('Không nghe thấy lời nói rõ ràng trong video thô.');

      let refFrames = [];
      if (refVideoFile) {
        if (stEl) stEl.innerHTML = '<span style="color:#38bdf8;">🎬 Bước 2/3: Đang học phong cách từ Video Mẫu...</span>';
        const rUrl = URL.createObjectURL(refVideoFile);
        refFrames = await grabQuickFrames(rUrl, 3);
        URL.revokeObjectURL(rUrl);
      }

      if (stEl) stEl.innerHTML = `<span style="color:#a78bfa;">🧠 Bước 2/3 (Claude Motion Skills): Đang ánh xạ ngữ nghĩa ${realTranscript.length} câu thoại thật → Chọn đúng Widget, Biểu Đồ & Theme...</span>`;
      const brandTag = (document.getElementById('ac-brand-tag')?.value || '').trim();
      const userHint = (document.getElementById('ac-auto-hint')?.value || '').trim();

      const res2 = await fetch(proxy, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'motion_director_plan',
          realTranscript, clipsInfo, rawFrames, refFrames,
          brandTag, profileName: state.profileName || brandTag, profileRole: state.profileRole,
          preferredTheme: state.designTheme || 'auto',
          brollNames: brollImages.map((b) => b.name),
          enabledWidgets: state.enabledWidgets,
          userHint
        })
      });
      const data2 = await res2.json();
      if (!res2.ok || data2.error || !data2.plan) throw new Error(data2.error || 'Lỗi tạo kịch bản Motion Graphics');

      const plan = data2.plan;
      if (Array.isArray(plan.segments)) {
        plan.segments = plan.segments.map((s) => ({ ...s, sfx: state.muteRandomCutSfx ? 'none' : (s.sfx || 'none') }));
      }
      activePlanRef = plan;
      state.enabled = true;
      if (data2.designTheme && DESIGN_THEMES[data2.designTheme]) state.activeResolvedTheme = data2.designTheme;
      state.cues = enforceAntiClutterChoreography(data2.motionCues || plan.motionCues || []);
      saveState(true);

      const themeName = (DESIGN_THEMES[state.designTheme === 'auto' ? state.activeResolvedTheme : state.designTheme] || DESIGN_THEMES.dark_finance).label;
      if (stEl) {
        stEl.innerHTML = `<span style="color:#4ade80;">✓ Hoàn tất (${escHtml(data2.provider)})! Theme: <b>${escHtml(themeName)}</b> • <b>${state.cues.length} hiệu ứng Motion Graphics</b> đã khớp ngữ nghĩa & chống chồng lấn. Bấm ▶️ trên từng hiệu ứng để xem trước 30fps hoặc bấm Xuất ngay!</span>`;
      }

      const cpInp = document.getElementById('ac-copilot-input');
      const cpBtn = document.getElementById('ac-send-copilot');
      if (cpInp && cpBtn) {
        pendingCopilotPlan = { reply: `✨ Claude Motion Skills v2: Đã đồng bộ phụ đề thật + nạp ${state.cues.length} hiệu ứng Spring Motion!`, plan };
        cpInp.value = '[Claude Motion Skills v2] Cập nhật bản dựng thông minh';
        cpBtn.click();
      } else {
        const scanBtn = document.getElementById('ac-btn-auto-scan');
        if (scanBtn) { pendingAutoScanPlan = plan; scanBtn.click(); }
      }
    } catch (err) {
      if (stEl) stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    } finally {
      isBuilding = false;
      if (btn) btn.disabled = false;
    }
  }

  // ================= 7. CẦU NỐI FETCH & QUẢN LÝ UI =================
  function installDataBridges() {
    if (window.__acMotionDirectorDataHooked) return;
    window.__acMotionDirectorDataHooked = true;

    document.addEventListener('change', (e) => {
      if (!e.target) return;
      if (e.target.id === 'ac-raw-input') {
        Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length)).forEach((f) => {
          trackedClips.push({ file: f, url: URL.createObjectURL(f), name: f.name, durationSec: 0 });
        });
      } else if (e.target.id === 'refVideoInput' || e.target.id === 'aclm-ref-input') {
        if (e.target.files && e.target.files[0]) refVideoFile = e.target.files[0];
      }
    }, true);

    document.addEventListener('click', (e) => {
      const rmBtn = e.target && e.target.closest && e.target.closest('[data-rm-clip]');
      if (!rmBtn) return;
      const idx = Number(rmBtn.getAttribute('data-rm-clip'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < trackedClips.length) {
        if (trackedClips[idx].url) URL.revokeObjectURL(trackedClips[idx].url);
        trackedClips.splice(idx, 1);
      }
    }, true);

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
        if (isProxyPost) {
          const payload = JSON.parse(init.body);
          if (payload && payload.action === 'copilot_refine' && pendingCopilotPlan) {
            const job = pendingCopilotPlan; pendingCopilotPlan = null; activePlanRef = job.plan;
            return new Response(JSON.stringify({ ok: true, reply: job.reply, plan: job.plan, provider: 'Claude Motion Skills v2' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }
          if (payload && payload.action === 'auto_scan_and_edit' && pendingAutoScanPlan) {
            const dp = pendingAutoScanPlan; pendingAutoScanPlan = null; activePlanRef = dp;
            return new Response(JSON.stringify({ ok: true, plan: dp, provider: 'Claude Motion Skills v2', sources: [] }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }
          const res = await prevFetch(input, init);
          try {
            const d = await res.clone().json();
            if (d && d.plan && Array.isArray(d.plan.segments)) activePlanRef = d.plan;
          } catch (_) {}
          return res;
        }
      } catch (_) {}
      return prevFetch(input, init);
    };
  }

  function addManualCue(type) {
    const lastEnd = state.cues.reduce((m, c) => Math.max(m, Number(c.endSec) || 0), 0);
    const st = Number((lastEnd > 0 ? lastEnd + 0.6 : 1.0).toFixed(1));
    const tpls = {
      profile_card:  { type: 'profile_card',  startSec: st, endSec: st + 4.5, position: 'lower_mid', title: state.profileName || 'CHUYÊN GIA', subtitle: state.profileRole || 'Phân tích thực chiến', tags: ['Xác minh', 'Chuyên sâu'] },
      stat_counter:  { type: 'stat_counter',  startSec: st, endSec: st + 4.5, position: 'top', title: 'CON SỐ QUAN TRỌNG', targetNumber: 4, prefix: '', suffix: ' CHU KỲ', subtitle: 'Quy luật vận động chính' },
      focus_steps:   { type: 'focus_steps',   startSec: st, endSec: st + 6.5, position: 'top', title: '4 GIAI ĐOẠN CHÍNH', items: ['Tích lũy', 'Tăng trưởng', 'Phân phối', 'Suy thoái'] },
      toggle_list:   { type: 'toggle_list',   startSec: st, endSec: st + 6.0, position: 'top', title: 'ĐẶC ĐIỂM NHẬN BIẾT', items: ['Biên độ giá hẹp', 'Đi ngang Sideway', 'Thanh khoản thấp'] },
      compare_card:  { type: 'compare_card',  startSec: st, endSec: st + 6.0, position: 'top', title: 'SO SÁNH CHIẾN LƯỢC', leftTitle: 'ĐÁM ĐÔNG', rightTitle: 'CHUYÊN GIA', leftItems: ['Mua đuổi đỉnh', 'Bán tháo đáy'], rightItems: ['Gom vùng tích lũy', 'Kỷ luật chu kỳ'] },
      flow_chain:    { type: 'flow_chain',    startSec: st, endSec: st + 5.5, position: 'top', title: 'QUY LUẬT VẬN ĐỘNG', nodes: ['Giảm sâu', 'Tích lũy', 'Bứt phá'] },
      progress_bar:  { type: 'progress_bar',  startSec: st, endSec: st + 4.8, position: 'top', title: 'XÁC SUẤT THÀNH CÔNG', targetPercent: 85, subtitle: 'Dựa trên dữ liệu lịch sử' },
      stacked_notis: { type: 'stacked_notis', startSec: st, endSec: st + 5.5, position: 'top', items: [{ icon: '📉', app: 'TIN THỊ TRƯỜNG', title: 'Tin tiêu cực phủ sóng', time: 'Vừa xong' }, { icon: '⚠️', app: 'TÂM LÝ', title: 'Nhà đầu tư chán nản rời bỏ', time: '1p trước' }] },
      quote_callout: { type: 'quote_callout', startSec: st, endSec: st + 5.0, position: 'top', badge: 'NGUYÊN TẮC VÀNG', quote: 'Cơ hội lớn nhất luôn xuất hiện khi thị trường đi ngang tích lũy', highlight: 'đi ngang tích lũy' },
      smart_visual:  { type: 'smart_visual',  startSec: st, endSec: st + 6.0, position: 'top', title: 'BIỂU ĐỒ MINH HỌA', subtitle: 'Mô phỏng trực quan', chartType: 'stock_cycle', chartLabels: ['T1', 'T2', 'T3', 'T4', 'T5'], chartValues: [30, 55, 48, 82, 95], imageIndex: brollImages.length ? 0 : -1 }
    };
    state.cues.push({ ...(tpls[type] || tpls.toggle_list), id: 'mc_' + Date.now(), enabled: true });
    saveState(true);
    startMiniPreview(state.cues.length - 1);
  }

  function renderCuesListUI() {
    const box = document.getElementById('acmd-cues-box');
    if (!box) return;
    if (!state.cues.length) {
      box.innerHTML = '<div style="font-size:10.5px; color:#94a3b8; padding:6px 0;">Chưa có hiệu ứng Motion Graphics. Bấm nút <b>"✨ Dựng Pro (Claude Motion Skills)"</b> để AI tự ánh xạ theo lời nói thật, hoặc bấm thêm thử 1 trong 10 hiệu ứng bên dưới.</div>';
      return;
    }

    const typeMeta = (t) => WIDGET_TYPES.find((w) => w.id === t) || { icon: '✨', label: t };

    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
        <span style="font-size:10.5px; font-weight:800; color:#fbbf24;">🎞️ ${state.cues.length} KHỐI MOTION GRAPHICS (Bấm ▶️ xem trước 30fps):</span>
        <button type="button" class="acp-btn" id="acmd-clear-cues" style="padding:2px 6px; font-size:9.5px; background:#7f1d1d;">Xóa hết</button>
      </div>
      <div style="max-height:220px; overflow-y:auto; padding-right:2px;">
        ${state.cues.map((c, idx) => {
          const meta = typeMeta(c.type);
          const isOn = c.enabled !== false;
          const itemsStr = c.type === 'stacked_notis'
            ? (c.items || []).map((x) => x.title || x).join(' | ')
            : (c.type === 'flow_chain' ? (c.nodes || []).join(' | ') : (Array.isArray(c.items) ? c.items.join(' | ') : ''));
          return `
            <div style="background:${isOn ? '#0c1829' : '#141720'}; border:1px solid ${isOn ? '#0284c7' : '#334155'}; border-radius:8px; padding:6px 8px; margin-bottom:5px; font-size:10.5px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-weight:800; color:#38bdf8;">
                  <input type="checkbox" data-mc-en="${idx}" ${isOn ? 'checked' : ''} />
                  ${meta.icon} ${meta.label}
                </label>
                <div style="display:flex; gap:3px; align-items:center;">
                  <button type="button" class="acp-btn" data-mc-prev="${idx}" style="padding:2px 6px; font-size:10px; background:#4f46e5;" title="Xem trước 30fps ngay tại đây">▶️</button>
                  <input type="number" step="0.5" data-mc-st="${idx}" value="${c.startSec}" style="width:42px; background:#090e1a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 3px; font-size:10px;" />
                  <span style="color:#64748b;">→</span>
                  <input type="number" step="0.5" data-mc-en2="${idx}" value="${c.endSec}" style="width:42px; background:#090e1a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 3px; font-size:10px;" />
                  <button type="button" class="acp-btn" data-mc-del="${idx}" style="padding:1px 5px; font-size:10px; background:#7f1d1d;">✕</button>
                </div>
              </div>
              ${c.triggerQuote ? `<div style="font-size:9.5px; color:#94a3b8; margin-bottom:3px; font-style:italic;">🎙️ Khớp lời: "${escHtml(c.triggerQuote.slice(0, 46))}"</div>` : ''}
              ${!['stacked_notis', 'quote_callout'].includes(c.type) ? `<input class="acp-inp" data-mc-title="${idx}" value="${escHtml(c.title || '')}" placeholder="Tiêu đề..." style="padding:4px 6px; font-size:10.5px; margin-bottom:4px;" />` : ''}
              ${c.type === 'quote_callout' ? `
                <input class="acp-inp" data-mc-quote="${idx}" value="${escHtml(c.quote || '')}" placeholder="Câu trích dẫn đắt giá..." style="padding:4px 6px; font-size:10.5px; margin-bottom:4px;" />
                <input class="acp-inp" data-mc-hl="${idx}" value="${escHtml(c.highlight || '')}" placeholder="Từ khóa quét bút dạ quang vàng..." style="padding:4px 6px; font-size:10px;" />
              ` : ''}
              ${c.type === 'stat_counter' ? `
                <div style="display:grid; grid-template-columns:70px 1fr 1fr; gap:4px;">
                  <input type="number" data-mc-num="${idx}" value="${c.targetNumber ?? 4}" class="acp-inp" style="padding:3px 5px; font-size:10.5px;" />
                  <input class="acp-inp" data-mc-suf="${idx}" value="${escHtml(c.suffix || '')}" placeholder="Đơn vị (%, CHU KỲ)..." style="padding:3px 5px; font-size:10.5px;" />
                  <input class="acp-inp" data-mc-sub="${idx}" value="${escHtml(c.subtitle || '')}" placeholder="Chú thích..." style="padding:3px 5px; font-size:10.5px;" />
                </div>
              ` : ''}
              ${c.type === 'compare_card' ? `
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:4px;">
                  <input class="acp-inp" data-mc-cmpl="${idx}" value="${escHtml((c.leftItems || []).join(' | '))}" placeholder="Cột Trái (dấu |)..." style="padding:3px 5px; font-size:10px;" />
                  <input class="acp-inp" data-mc-cmpr="${idx}" value="${escHtml((c.rightItems || []).join(' | '))}" placeholder="Cột Phải (dấu |)..." style="padding:3px 5px; font-size:10px;" />
                </div>
              ` : ''}
              ${['toggle_list', 'focus_steps', 'stacked_notis', 'flow_chain'].includes(c.type) ? `<input class="acp-inp" data-mc-items="${idx}" value="${escHtml(itemsStr)}" placeholder="Các mục cách nhau dấu | ..." style="padding:4px 6px; font-size:10.5px;" />` : ''}
              ${c.type === 'progress_bar' ? `<div style="display:flex; gap:5px; align-items:center;"><span style="color:#94a3b8;">Phần trăm (%):</span><input type="number" min="5" max="100" data-mc-pct="${idx}" value="${c.targetPercent || 85}" class="acp-inp" style="width:65px; padding:3px 6px; font-size:10.5px;" /></div>` : ''}
              ${c.type === 'smart_visual' ? `
                <select class="acp-sel" data-mc-vis="${idx}" style="padding:4px 6px; font-size:10.5px;">
                  <option value="chart:stock_cycle" ${c.imageIndex < 0 && (c.chartType || 'stock_cycle') === 'stock_cycle' ? 'selected' : ''}>📈 Biểu đồ Chu kỳ / Sideway động</option>
                  <option value="chart:bar_chart" ${c.imageIndex < 0 && c.chartType === 'bar_chart' ? 'selected' : ''}>📊 Biểu đồ Cột động</option>
                  <option value="chart:line_growth" ${c.imageIndex < 0 && c.chartType === 'line_growth' ? 'selected' : ''}>🚀 Đường Tăng Trưởng động</option>
                  <option value="chart:pie_donut" ${c.imageIndex < 0 && c.chartType === 'pie_donut' ? 'selected' : ''}>🍩 Biểu đồ Tỷ trọng Donut động</option>
                  <option value="chart:warning_shield" ${c.imageIndex < 0 && c.chartType === 'warning_shield' ? 'selected' : ''}>🛡️ Lá chắn Rủi ro / Cảnh báo</option>
                  ${brollImages.map((b, bi) => `<option value="img:${bi}" ${c.imageIndex === bi ? 'selected' : ''}>🖼️ Ảnh đã nạp #${bi + 1}: ${escHtml(b.name.slice(0, 22))}</option>`).join('')}
                </select>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;

    const clr = document.getElementById('acmd-clear-cues');
    if (clr) clr.onclick = () => { stopMiniPreview(); state.cues = []; saveState(true); };

    box.querySelectorAll('[data-mc-prev]').forEach((el) => { el.onclick = () => startMiniPreview(Number(el.dataset.mcPrev)); });
    box.querySelectorAll('[data-mc-en]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcEn)].enabled = el.checked; saveState(true); }; });
    box.querySelectorAll('[data-mc-st]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcSt)].startSec = Number(el.value) || 0; saveState(true); }; });
    box.querySelectorAll('[data-mc-en2]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcEn2)].endSec = Number(el.value) || 3; saveState(true); }; });
    box.querySelectorAll('[data-mc-del]').forEach((el) => { el.onclick = () => { stopMiniPreview(); state.cues.splice(Number(el.dataset.mcDel), 1); saveState(true); }; });
    box.querySelectorAll('[data-mc-title]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcTitle)].title = el.value.trim(); saveState(true); }; });
    box.querySelectorAll('[data-mc-quote]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcQuote)].quote = el.value.trim(); saveState(true); }; });
    box.querySelectorAll('[data-mc-hl]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcHl)].highlight = el.value.trim(); saveState(true); }; });
    box.querySelectorAll('[data-mc-num]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcNum)].targetNumber = Number(el.value) || 0; saveState(true); }; });
    box.querySelectorAll('[data-mc-suf]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcSuf)].suffix = el.value; saveState(true); }; });
    box.querySelectorAll('[data-mc-sub]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcSub)].subtitle = el.value.trim(); saveState(true); }; });
    box.querySelectorAll('[data-mc-cmpl]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcCmpl)].leftItems = el.value.split('|').map((x) => x.trim()).filter(Boolean); saveState(true); }; });
    box.querySelectorAll('[data-mc-cmpr]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcCmpr)].rightItems = el.value.split('|').map((x) => x.trim()).filter(Boolean); saveState(true); }; });
    box.querySelectorAll('[data-mc-pct]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcPct)].targetPercent = Number(el.value) || 80; saveState(true); }; });
    box.querySelectorAll('[data-mc-items]').forEach((el) => {
      el.onchange = () => {
        const c = state.cues[Number(el.dataset.mcItems)];
        const arr = el.value.split('|').map((x) => x.trim()).filter(Boolean).slice(0, 4);
        if (c.type === 'stacked_notis') c.items = arr.map((t, i) => ({ icon: i === 0 ? '🔔' : '⚠️', app: 'THÔNG BÁO', title: t, time: i === 0 ? 'Vừa xong' : '1p trước' }));
        else if (c.type === 'flow_chain') c.nodes = arr.slice(0, 3);
        else c.items = arr;
        saveState(true);
      };
    });
    box.querySelectorAll('[data-mc-vis]').forEach((el) => {
      el.onchange = () => {
        const c = state.cues[Number(el.dataset.mcVis)];
        const [kind, val] = el.value.split(':');
        if (kind === 'img') c.imageIndex = Number(val);
        else { c.imageIndex = -1; c.chartType = val; }
        saveState(true);
      };
    });
  }

  function syncUIWithState() {
    const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = v || ''; };
    const setC = (id, v) => { const e = document.getElementById(id); if (e) e.checked = Boolean(v); };
    setV('acmd-theme-sel', state.designTheme || 'auto');
    setV('acmd-prof-name', state.profileName);
    setV('acmd-prof-role', state.profileRole);
    setC('acmd-en-chk', state.enabled);
    setC('acmd-sfx-chk', state.eventMicroSfx);
    setC('acmd-mute-cut-chk', state.muteRandomCutSfx);
    document.querySelectorAll('[data-md-wchip]').forEach((el) => {
      const on = state.enabledWidgets.includes(el.getAttribute('data-md-wchip'));
      el.style.background = on ? '#1e3a8a' : '#090e1a';
      el.style.borderColor = on ? '#38bdf8' : '#263452';
      el.style.color = on ? '#fff' : '#94a3b8';
    });
    renderCuesListUI();
  }

  function mountMotionDirectorUI() {
    const tabAuto = document.getElementById('ac-tab-auto');
    const rawDrop = document.getElementById('ac-raw-drop');
    if (!tabAuto || !rawDrop || document.getElementById('acmd-card')) return false;

    const card = document.createElement('div');
    card.id = 'acmd-card';
    card.style.cssText = 'background:#0f172a; border:1.5px solid #0ea5e9; border-radius:12px; padding:11px; margin-bottom:11px; box-shadow:0 6px 24px rgba(14,165,233,0.16);';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <span style="font-size:11px; font-weight:900; color:#38bdf8; text-transform:uppercase;">✨ Claude Motion Skills v2 (10 Widget + Spring)</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:800;">Add-on #10</span>
      </div>
      <div style="font-size:10px; color:#c4b5fd; margin-bottom:7px; line-height:1.38;">
        Tích hợp: <b>Remotion Spring</b> • <b>10 Widget thông minh</b> • <b>5 Theme tự thích ứng</b> • <b>Phụ đề 100% lời thật</b>
      </div>

      <select id="acmd-theme-sel" class="acp-sel" style="margin-bottom:7px; font-size:11px;">
        ${Object.entries(DESIGN_THEMES).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join('')}
      </select>

      <div style="display:flex; flex-wrap:wrap; gap:3.5px; margin-bottom:7px;">
        ${WIDGET_TYPES.map((w) => `<button type="button" data-md-wchip="${w.id}" style="padding:3px 6.5px; border-radius:999px; font-size:9.5px; font-weight:700; cursor:pointer; border:1px solid #38bdf8; background:#1e3a8a; color:#fff;">${w.icon} ${w.label}</button>`).join('')}
      </div>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:6px;">
        <input id="acmd-prof-name" class="acp-inp" style="padding:6px 8px; font-size:11px;" placeholder="Tên trên Thẻ Hồ Sơ..." />
        <input id="acmd-prof-role" class="acp-inp" style="padding:6px 8px; font-size:11px;" placeholder="Chức danh / Lĩnh vực..." />
      </div>

      <input type="file" id="acmd-avatar-file" accept="image/*" style="display:none;" />
      <input type="file" id="acmd-broll-files" accept="image/*" multiple style="display:none;" />
      <div style="display:flex; gap:5px; margin-bottom:6px;">
        <button type="button" class="acp-btn" id="acmd-pick-avatar" style="flex:1; font-size:10.5px; padding:6px;">🪪 Ảnh Đại Diện</button>
        <button type="button" class="acp-btn" id="acmd-pick-broll" style="flex:1; font-size:10.5px; padding:6px;">🖼️ Nạp Ảnh Minh Họa (B-Roll)</button>
      </div>
      <div id="acmd-media-lbl" style="font-size:10px; color:#94a3b8; margin-bottom:6px;"></div>

      <div style="display:flex; flex-direction:column; gap:4px; margin-bottom:8px; font-size:11px; color:#e2e8f0;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-en-chk" checked />
          Vẽ các khối Motion Graphics lên Video khi Xem Thử & Xuất
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-sfx-chk" checked />
          Phát 6 Micro-SFX êm đúng khoảnh khắc bật hiệu ứng (công tắc, dạ quang, số...)
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-mute-cut-chk" checked />
          Tắt SFX cắt cảnh nổ lung tung đè giọng nói
        </label>
      </div>

      <button type="button" class="acp-btn" id="acmd-build-btn" style="width:100%; background:linear-gradient(135deg,#0284c7,#7c3aed,#db2777); font-size:12px; padding:9px;">
        ✨ Dựng Pro (Claude Motion Skills + Phụ Đề Lời Thật)
      </button>
      <div id="acmd-status" style="font-size:11px; margin-top:6px; line-height:1.4;"></div>

      <!-- Khung xem trước trực tiếp 30fps cho từng khối Motion -->
      <div id="acmd-mini-wrap" style="display:none; margin-top:8px; background:#060a14; border:1px solid #38bdf8; border-radius:9px; padding:6px; text-align:center;">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px; font-size:10px; color:#38bdf8; font-weight:700;">
          <span>🎬 XEM TRƯỚC HIỆU ỨNG TRỰC TIẾP (30 FPS SPRING)</span>
          <button type="button" class="acp-btn" id="acmd-mini-close" style="padding:1px 6px; font-size:9.5px; background:#334155;">Đóng</button>
        </div>
        <canvas id="acmd-mini-canvas" style="width:100%; max-height:180px; border-radius:7px; display:block;"></canvas>
      </div>

      <div id="acmd-cues-box" style="margin-top:8px;"></div>

      <div style="margin-top:6px; padding-top:6px; border-top:1px solid #1e293b;">
        <div style="font-size:10px; color:#94a3b8; margin-bottom:4px;">+ Thêm nhanh & xem thử 1 trong 10 hiệu ứng:</div>
        <div style="display:flex; flex-wrap:wrap; gap:3.5px;">
          ${WIDGET_TYPES.map((w) => `<button type="button" class="acp-btn" data-md-add="${w.id}" style="padding:3px 6.5px; font-size:9.5px; background:#1e293b;">+ ${w.icon} ${w.label}</button>`).join('')}
        </div>
      </div>
    `;

    const clipSec = rawDrop.closest('.acp-sec');
    if (clipSec && clipSec.nextSibling) tabAuto.insertBefore(card, clipSec.nextSibling);
    else tabAuto.appendChild(card);

    card.querySelectorAll('[data-md-wchip]').forEach((btn) => {
      btn.onclick = () => {
        const wid = btn.getAttribute('data-md-wchip');
        if (state.enabledWidgets.includes(wid)) state.enabledWidgets = state.enabledWidgets.filter((x) => x !== wid);
        else state.enabledWidgets.push(wid);
        syncUIWithState(); saveState(true);
      };
    });
    card.querySelectorAll('[data-md-add]').forEach((btn) => {
      btn.onclick = () => addManualCue(btn.getAttribute('data-md-add'));
    });

    document.getElementById('acmd-mini-close').onclick = stopMiniPreview;
    document.getElementById('acmd-theme-sel').onchange = (e) => { state.designTheme = e.target.value; saveState(true); };
    document.getElementById('acmd-prof-name').onchange = (e) => { state.profileName = e.target.value.trim(); saveState(true); };
    document.getElementById('acmd-prof-role').onchange = (e) => { state.profileRole = e.target.value.trim(); saveState(true); };
    document.getElementById('acmd-en-chk').onchange = (e) => { state.enabled = e.target.checked; saveState(true); };
    document.getElementById('acmd-sfx-chk').onchange = (e) => { state.eventMicroSfx = e.target.checked; saveState(true); };
    document.getElementById('acmd-mute-cut-chk').onchange = (e) => { state.muteRandomCutSfx = e.target.checked; saveState(true); };
    document.getElementById('acmd-build-btn').onclick = runMotionDirectorBuild;

    const updateMediaLabel = () => {
      const el = document.getElementById('acmd-media-lbl');
      if (!el) return;
      const parts = [];
      if (avatarName) parts.push(`🪪 Avatar: ${avatarName.slice(0, 18)}`);
      if (brollImages.length) parts.push(`🖼️ ${brollImages.length} ảnh B-Roll`);
      el.textContent = parts.join(' • ');
    };

    document.getElementById('acmd-pick-avatar').onclick = () => document.getElementById('acmd-avatar-file').click();
    document.getElementById('acmd-avatar-file').onchange = (e) => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      avatarName = f.name; avatarImg = new Image(); avatarImg.src = URL.createObjectURL(f);
      updateMediaLabel(); e.target.value = '';
    };
    document.getElementById('acmd-pick-broll').onclick = () => document.getElementById('acmd-broll-files').click();
    document.getElementById('acmd-broll-files').onchange = (e) => {
      Array.from(e.target.files || []).slice(0, 6).forEach((f) => {
        const url = URL.createObjectURL(f); const img = new Image(); img.src = url;
        brollImages.push({ name: f.name, img, url });
      });
      brollImages = brollImages.slice(0, 6);
      updateMediaLabel(); renderCuesListUI(); e.target.value = '';
    };

    syncUIWithState();
    pullStateFromCloud();
    return true;
  }

  installCanvasAndAudioHooks();
  installDataBridges();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (mountMotionDirectorUI() || tries > 60) clearInterval(bootTimer);
  }, 250);
})();
