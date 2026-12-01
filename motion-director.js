/**
 * AutoCut Studio AI — Add-on #10: Pro Motion Graphics Director & Audio-Synced Editor
 * 1. Đồng bộ 100% lời thoại thật (bóc băng âm thanh gốc trước khi dựng -> triệt tiêu lỗi chữ bịa sai lời)
 * 2. Động cơ vẽ 6 hiệu ứng Motion Graphics chuẩn Remotion trực tiếp lên Canvas Xem Thử & Xuất Video:
 *    - toggle_list: Danh sách bật công tắc lần lượt
 *    - focus_steps: Khung đánh số lấy nét theo thứ tự (01, 02, 03, 04)
 *    - progress_bar: Thanh tải phần trăm tiến độ
 *    - profile_card: Thẻ hồ sơ đại diện (ảnh đại diện + tick xanh + nhãn thông số)
 *    - stacked_notis: Thông báo xếp chồng lần lượt
 *    - smart_visual: Biểu đồ vector động (chu kỳ chứng khoán, cột, cảnh báo, KPI) + Ảnh minh họa B-roll tự nạp
 * 3. Micro-SFX thông minh theo sự kiện bật hiệu ứng (tắt SFX nổ lung tung đè giọng nói)
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js hay 9 add-on trước.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_motion_director';
  const LOCAL_KEY = 'autocut_v7_motion_director_state';

  const WIDGET_TYPES = [
    { id: 'toggle_list',   icon: '🎚️', label: 'Công tắc bật lần lượt' },
    { id: 'focus_steps',   icon: '🔢', label: 'Khung số lấy nét (01→04)' },
    { id: 'progress_bar',  icon: '📊', label: 'Thanh tải % tiến độ' },
    { id: 'profile_card',  icon: '🪪', label: 'Thẻ hồ sơ đại diện' },
    { id: 'stacked_notis', icon: '🔔', label: 'Thông báo xếp chồng' },
    { id: 'smart_visual',  icon: '🖼️', label: 'Biểu đồ / Ảnh minh họa' }
  ];

  function defaultState() {
    return {
      enabled: true,
      eventMicroSfx: true,
      muteRandomCutSfx: true,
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
  let trackedClips = []; // [{ file, url, name, durationSec }]
  let refVideoFile = null;
  let avatarImg = null;
  let avatarName = '';
  let brollImages = []; // [{ name, img, url }]
  let activePlanRef = null;

  // Đồng bộ đồng hồ Render + Audio Micro-SFX
  let currentSegIndex = 0;
  let lastRenderClickAt = 0;
  let activeRenderCtx = null;
  let activeRenderMixBus = null;
  let firedSfxKeys = new Set();
  let progressObs = null;
  let isBuilding = false;
  let syncTimer = null;

  // Cầu nối 0ms bơm bản dựng vào editor-ai-core.js
  let pendingAutoScanPlan = null;
  let pendingCopilotPlan = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  // ================= 1. HÀM TOÁN EASING & VẼ HÌNH HỌC TRÊN CANVAS =================
  function easeOutBack(t) {
    const x = Math.min(1, Math.max(0, t));
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
  }

  function easeOutExpo(t) {
    const x = Math.min(1, Math.max(0, t));
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function rrect(ctx, x, y, w, h, r) {
    const rad = Math.min(r, w / 2, h / 2);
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

  function drawGlassCard(ctx, x, y, w, h, r, accent = '#38bdf8', alpha = 0.86) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.55)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, `rgba(11, 18, 36, ${alpha})`);
    grad.addColorStop(1, `rgba(22, 32, 58, ${Math.min(0.95, alpha + 0.06)})`);
    ctx.fillStyle = grad;
    rrect(ctx, x, y, w, h, r);
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
    ctx.lineWidth = 2;
    ctx.strokeStyle = accent;
    ctx.globalAlpha *= 0.85;
    ctx.stroke();
    ctx.restore();
  }

  // ================= 2. MICRO-SFX TINH TẾ THEO SỰ KIỆN BẬT HIỆU ỨNG =================
  function playMicroSfx(type, key) {
    if (!state.eventMicroSfx || !activeRenderCtx || !activeRenderMixBus) return;
    if (key && firedSfxKeys.has(key)) return;
    if (key) firedSfxKeys.add(key);

    try {
      const ctx = activeRenderCtx;
      const now = ctx.currentTime;
      const master = ctx.createGain();
      // Giữ mức âm lượng êm (0.18 - 0.25) để tôn giọng nói, không bao giờ lấn át người nói
      master.gain.setValueAtTime(0.22, now);
      master.connect(activeRenderMixBus);

      const beep = (oscType, f1, f2, dur, peak = 0.7, delay = 0) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const st = now + delay;
        o.type = oscType;
        o.frequency.setValueAtTime(f1, st);
        if (f2 !== f1) o.frequency.exponentialRampToValueAtTime(f2, st + dur);
        g.gain.setValueAtTime(0.001, st);
        g.gain.linearRampToValueAtTime(peak, st + Math.min(0.012, dur * 0.25));
        g.gain.exponentialRampToValueAtTime(0.001, st + dur);
        o.connect(g); g.connect(master);
        o.start(st); o.stop(st + dur + 0.02);
      };

      if (type === 'switch_click') {
        beep('triangle', 980, 1480, 0.055, 0.75, 0);
        beep('sine', 1650, 1980, 0.045, 0.45, 0.03);
      } else if (type === 'focus_tick') {
        beep('sine', 760, 1180, 0.07, 0.65, 0);
      } else if (type === 'noti_ding') {
        beep('sine', 1046, 1046, 0.14, 0.55, 0);
        beep('sine', 1568, 1568, 0.24, 0.50, 0.09);
      } else if (type === 'progress_rise') {
        beep('sine', 420, 880, 0.22, 0.45, 0);
      } else {
        // card_slide
        beep('sine', 340, 620, 0.10, 0.45, 0);
      }
    } catch (_) {}
  }

  // ================= 3. ĐỘNG CƠ VẼ 6 HIỆU ỨNG MOTION GRAPHICS TRÊN CANVAS =================
  function getWidgetTopY(pos, h, boxH) {
    if (pos === 'lower_mid') return Math.round(h * 0.56 - boxH * 0.5);
    if (pos === 'mid') return Math.round(h * 0.48 - boxH * 0.5);
    // Mặc định đặt gọn trong Safe-Zone phía trên (11% -> 34%) để không che mặt người nói và không bị nút App đè
    return Math.round(h * 0.115);
  }

  // 3.1. DANH SÁCH BẬT CÔNG TẮC LẦN LƯỢT (toggle_list)
  function drawToggleListWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const items = (Array.isArray(cue.items) && cue.items.length ? cue.items : ['Mục tiêu 1', 'Mục tiêu 2', 'Mục tiêu 3']).slice(0, 4);
    const enter = easeOutBack(Math.min(1, localT / 0.35));
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || '#10b981';

    const cardW = Math.round(w * 0.78);
    const rowH = Math.round(w * 0.088);
    const headH = Math.round(w * 0.082);
    const cardH = headH + items.length * rowH + 20;
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH);

    ctx.save();
    ctx.globalAlpha = Math.min(1, localT / 0.22) * fadeOut;
    ctx.translate(x + cardW / 2, y + cardH / 2);
    ctx.scale(0.88 + 0.12 * enter, 0.88 + 0.12 * enter);
    ctx.translate(-(x + cardW / 2), -(y + cardH / 2));

    drawGlassCard(ctx, x, y, cardW, cardH, 20, accent, 0.88);

    // Thanh tiêu đề
    ctx.fillStyle = accent;
    ctx.font = `800 ${Math.round(w * 0.032)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`⚡ ${(cue.title || 'DANH SÁCH KÍCH HOẠT').toUpperCase().slice(0, 30)}`, x + 22, y + headH * 0.56);

    const stepInterval = Math.min(0.85, Math.max(0.45, (dur - 0.9) / Math.max(1, items.length)));
    items.forEach((txt, idx) => {
      const ry = y + headH + idx * rowH + 6;
      const triggerAt = 0.32 + idx * stepInterval;
      const isOn = localT >= triggerAt;
      const swProg = isOn ? easeOutExpo(Math.min(1, (localT - triggerAt) / 0.22)) : 0;

      if (isOn) playMicroSfx('switch_click', `tg_${cueIdx}_${idx}`);

      // Nền dòng
      ctx.fillStyle = isOn ? 'rgba(16, 185, 129, 0.14)' : 'rgba(15, 23, 42, 0.55)';
      rrect(ctx, x + 16, ry, cardW - 32, rowH - 8, 12);
      ctx.fill();

      // Công tắc iOS bên phải
      const swW = Math.round(w * 0.115);
      const swH = Math.round(rowH * 0.56);
      const swX = x + cardW - 28 - swW;
      const swY = ry + (rowH - 8 - swH) / 2;

      ctx.fillStyle = isOn ? accent : '#334155';
      rrect(ctx, swX, swY, swW, swH, swH / 2);
      ctx.fill();

      const knobR = swH * 0.39;
      const knobX = swX + swH / 2 + swProg * (swW - swH);
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(knobX, swY + swH / 2, knobR, 0, Math.PI * 2);
      ctx.fill();

      // Nội dung chữ
      ctx.fillStyle = isOn ? '#ffffff' : '#94a3b8';
      ctx.font = `${isOn ? '800' : '600'} ${Math.round(w * 0.032)}px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(String(txt || '').slice(0, 26), x + 30, ry + (rowH - 8) / 2);
    });

    ctx.restore();
  }

  // 3.2. KHUNG ĐÁNH SỐ LẤY NÉT THEO THỨ TỰ (focus_steps)
  function drawFocusStepsWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const items = (Array.isArray(cue.items) && cue.items.length ? cue.items : ['Bước 1', 'Bước 2', 'Bước 3', 'Bước 4']).slice(0, 4);
    const enter = easeOutBack(Math.min(1, localT / 0.32));
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || '#f59e0b';

    const cardW = Math.round(w * 0.84);
    const boxH = Math.round(w * 0.24);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, boxH);

    // Xác định bước đang được lấy nét tuần tự theo thời gian
    const stepSpan = Math.max(0.6, (dur - 0.4) / items.length);
    const activeIdx = Math.min(items.length - 1, Math.floor(Math.max(0, localT - 0.15) / stepSpan));
    playMicroSfx('focus_tick', `fs_${cueIdx}_${activeIdx}`);

    ctx.save();
    ctx.globalAlpha = Math.min(1, localT / 0.2) * fadeOut;
    ctx.translate(x + cardW / 2, y + boxH / 2);
    ctx.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter);
    ctx.translate(-(x + cardW / 2), -(y + boxH / 2));

    drawGlassCard(ctx, x, y, cardW, boxH, 20, accent, 0.86);

    ctx.fillStyle = '#fde047';
    ctx.font = `800 ${Math.round(w * 0.030)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(`🎯 ${(cue.title || 'LỘ TRÌNH THEO THỨ TỰ').toUpperCase().slice(0, 34)}`, x + cardW / 2, y + 26);

    const gap = 10;
    const innerW = cardW - 28;
    const itemW = (innerW - gap * (items.length - 1)) / items.length;
    const itemH = boxH - 60;
    const iy = y + 46;

    items.forEach((lbl, i) => {
      const ix = x + 14 + i * (itemW + gap);
      const isFocused = i === activeIdx;
      const isPassed = i < activeIdx;

      ctx.save();
      if (isFocused) {
        ctx.translate(ix + itemW / 2, iy + itemH / 2);
        ctx.scale(1.06, 1.06);
        ctx.translate(-(ix + itemW / 2), -(iy + itemH / 2));
        ctx.shadowColor = accent;
        ctx.shadowBlur = 16;
      }

      ctx.fillStyle = isFocused ? accent : (isPassed ? 'rgba(16,185,129,0.22)' : 'rgba(30,41,59,0.72)');
      rrect(ctx, ix, iy, itemW, itemH, 12);
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.lineWidth = isFocused ? 2.5 : 1;
      ctx.strokeStyle = isFocused ? '#ffffff' : (isPassed ? '#34d399' : '#475569');
      ctx.stroke();

      // Số thứ tự lớn 01, 02, 03, 04
      ctx.fillStyle = isFocused ? '#0f172a' : (isPassed ? '#6ee7b7' : '#94a3b8');
      ctx.font = `900 ${Math.round(w * 0.044)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText(`0${i + 1}`, ix + itemW / 2, iy + itemH * 0.34);

      // Tên bước
      ctx.fillStyle = isFocused ? '#090e1a' : '#e2e8f0';
      ctx.font = `${isFocused ? '800' : '600'} ${Math.round(w * 0.024)}px system-ui, sans-serif`;
      const txt = String(lbl || '').slice(0, 14);
      ctx.fillText(txt, ix + itemW / 2, iy + itemH * 0.72);
      ctx.restore();
    });

    ctx.restore();
  }

  // 3.3. THANH TẢI PHẦN TRĂM TIẾN ĐỘ (progress_bar)
  function drawProgressBarWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const enter = easeOutBack(Math.min(1, localT / 0.3));
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || '#a855f7';
    const targetPct = Math.min(100, Math.max(5, Number(cue.targetPercent) || 85));
    const fillRatio = easeOutExpo(Math.min(1, Math.max(0, (localT - 0.15) / Math.min(1.6, dur * 0.55))));
    const curPct = Math.round(targetPct * fillRatio);

    playMicroSfx('progress_rise', `pb_${cueIdx}`);

    const cardW = Math.round(w * 0.80);
    const cardH = Math.round(w * 0.21);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH);

    ctx.save();
    ctx.globalAlpha = Math.min(1, localT / 0.2) * fadeOut;
    ctx.translate(x + cardW / 2, y + cardH / 2);
    ctx.scale(0.9 + 0.1 * enter, 0.9 + 0.1 * enter);
    ctx.translate(-(x + cardW / 2), -(y + cardH / 2));

    drawGlassCard(ctx, x, y, cardW, cardH, 18, accent, 0.88);

    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = '#f8fafc';
    ctx.font = `800 ${Math.round(w * 0.032)}px system-ui, sans-serif`;
    ctx.fillText((cue.title || 'TIẾN ĐỘ PHÂN TÍCH').toUpperCase().slice(0, 24), x + 22, y + cardH * 0.28);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#fde047';
    ctx.font = `900 ${Math.round(w * 0.052)}px system-ui, sans-serif`;
    ctx.fillText(`${curPct}%`, x + cardW - 22, y + cardH * 0.30);

    // Thanh rãnh nền
    const barX = x + 22;
    const barY = y + cardH * 0.56;
    const barW = cardW - 44;
    const barH = Math.round(w * 0.036);
    ctx.fillStyle = '#1e293b';
    rrect(ctx, barX, barY, barW, barH, barH / 2);
    ctx.fill();

    // Thanh tiến độ sáng
    const fw = Math.max(barH, (barW * curPct) / 100);
    const g = ctx.createLinearGradient(barX, barY, barX + fw, barY);
    g.addColorStop(0, accent);
    g.addColorStop(1, '#38bdf8');
    ctx.fillStyle = g;
    rrect(ctx, barX, barY, fw, barH, barH / 2);
    ctx.fill();

    if (cue.subtitle) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 ${Math.round(w * 0.025)}px system-ui, sans-serif`;
      ctx.fillText(String(cue.subtitle).slice(0, 40), x + 22, y + cardH * 0.84);
    }

    ctx.restore();
  }

  // 3.4. THẺ HỒ SƠ ĐẠI DIỆN (profile_card)
  function drawProfileCardWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const enter = easeOutExpo(Math.min(1, localT / 0.38));
    const fadeOut = localT > dur - 0.35 ? Math.max(0, (dur - localT) / 0.35) : 1;
    const accent = cue.accent || '#38bdf8';

    playMicroSfx('card_slide', `pc_${cueIdx}`);

    const cardW = Math.round(w * 0.78);
    const cardH = Math.round(w * 0.22);
    const x = Math.round(w * 0.06 - (1 - enter) * 140);
    const y = getWidgetTopY(cue.position || 'lower_mid', h, cardH);

    ctx.save();
    ctx.globalAlpha = enter * fadeOut;
    drawGlassCard(ctx, x, y, cardW, cardH, 20, accent, 0.90);

    // Avatar tròn bên trái
    const avR = Math.round(cardH * 0.35);
    const avCx = x + 20 + avR;
    const avCy = y + cardH / 2;

    ctx.save();
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (avatarImg && avatarImg.complete && avatarImg.naturalWidth > 0) {
      const sc = Math.max((avR * 2) / avatarImg.naturalWidth, (avR * 2) / avatarImg.naturalHeight);
      const dw = avatarImg.naturalWidth * sc;
      const dh = avatarImg.naturalHeight * sc;
      ctx.drawImage(avatarImg, avCx - dw / 2, avCy - dh / 2, dw, dh);
    } else {
      const ag = ctx.createLinearGradient(avCx - avR, avCy - avR, avCx + avR, avCy + avR);
      ag.addColorStop(0, accent);
      ag.addColorStop(1, '#7c3aed');
      ctx.fillStyle = ag;
      ctx.fillRect(avCx - avR, avCy - avR, avR * 2, avR * 2);
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${Math.round(avR * 0.9)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const initial = (state.profileName || cue.title || 'A').trim().charAt(0).toUpperCase();
      ctx.fillText(initial, avCx, avCy + 2);
    }
    ctx.restore();

    ctx.lineWidth = 3;
    ctx.strokeStyle = accent;
    ctx.beginPath();
    ctx.arc(avCx, avCy, avR, 0, Math.PI * 2);
    ctx.stroke();

    // Tick xanh xác minh
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(avCx + avR * 0.72, avCy + avR * 0.68, avR * 0.28, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = `900 ${Math.round(avR * 0.34)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('✓', avCx + avR * 0.72, avCy + avR * 0.70);

    // Thông tin tên & chức danh
    const tx = avCx + avR + 18;
    const nameStr = (state.profileName || cue.title || 'CHUYÊN GIA TƯ VẤN').slice(0, 24);
    const roleStr = (state.profileRole || cue.subtitle || 'Phân Tích & Chia Sẻ Thực Chiến').slice(0, 32);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#ffffff';
    ctx.font = `900 ${Math.round(w * 0.038)}px system-ui, sans-serif`;
    ctx.fillText(nameStr, tx, y + cardH * 0.30);

    ctx.fillStyle = '#38bdf8';
    ctx.font = `600 ${Math.round(w * 0.027)}px system-ui, sans-serif`;
    ctx.fillText(roleStr, tx, y + cardH * 0.54);

    // 2 thẻ kỹ năng nhỏ
    const tags = (Array.isArray(cue.tags) && cue.tags.length ? cue.tags : ['Xác minh', 'Thực chiến']).slice(0, 2);
    let tagX = tx;
    ctx.font = `700 ${Math.round(w * 0.022)}px system-ui, sans-serif`;
    tags.forEach((tg) => {
      const tStr = String(tg).slice(0, 16);
      const tw = ctx.measureText(tStr).width + 18;
      ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
      rrect(ctx, tagX, y + cardH * 0.69, tw, 24, 999);
      ctx.fill();
      ctx.fillStyle = '#e0f2fe';
      ctx.fillText(tStr, tagX + 9, y + cardH * 0.69 + 12);
      tagX += tw + 8;
    });

    ctx.restore();
  }

  // 3.5. THÔNG BÁO XẾP CHỒNG LẦN LƯỢT (stacked_notis)
  function drawStackedNotisWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const rawItems = Array.isArray(cue.items) && cue.items.length ? cue.items : [
      { icon: '🔔', app: 'THÔNG BÁO', title: 'Tín hiệu quan trọng mới', time: 'Vừa xong' },
      { icon: '⚡', app: 'CẬP NHẬT', title: 'Xu hướng đang thay đổi nhanh', time: '1 phút trước' }
    ];
    const items = rawItems.slice(0, 3);
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || '#ef4444';

    const cardW = Math.round(w * 0.80);
    const cardH = Math.round(w * 0.135);
    const x = Math.round((w - cardW) / 2);
    const baseY = Math.round(h * 0.11);
    const interval = Math.min(1.0, Math.max(0.55, (dur - 0.8) / Math.max(1, items.length)));

    items.forEach((nt, idx) => {
      const startAt = idx * interval;
      if (localT < startAt) return;
      const p = easeOutBack(Math.min(1, (localT - startAt) / 0.32));
      playMicroSfx('noti_ding', `nt_${cueIdx}_${idx}`);

      const ny = baseY + idx * (cardH + 10) - (1 - p) * 28;
      ctx.save();
      ctx.globalAlpha = Math.min(1, (localT - startAt) / 0.18) * fadeOut;

      drawGlassCard(ctx, x, ny, cardW, cardH, 18, accent, 0.92);

      // Hộp icon ứng dụng
      const icS = Math.round(cardH * 0.62);
      const icX = x + 16;
      const icY = ny + (cardH - icS) / 2;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      rrect(ctx, icX, icY, icS, icS, 14);
      ctx.fill();
      ctx.font = `${Math.round(icS * 0.56)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(nt.icon || '🔔', icX + icS / 2, icY + icS / 2 + 2);

      // Tên nguồn & thời gian
      const tx = icX + icS + 14;
      ctx.textAlign = 'left';
      ctx.fillStyle = '#fbbf24';
      ctx.font = `800 ${Math.round(w * 0.023)}px system-ui, sans-serif`;
      ctx.fillText(String(nt.app || 'CẢNH BÁO').toUpperCase().slice(0, 20), tx, ny + cardH * 0.30);

      ctx.textAlign = 'right';
      ctx.fillStyle = '#94a3b8';
      ctx.font = `600 ${Math.round(w * 0.021)}px system-ui, sans-serif`;
      ctx.fillText(nt.time || 'Vừa xong', x + cardW - 18, ny + cardH * 0.30);

      // Nội dung thông báo
      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(w * 0.030)}px system-ui, sans-serif`;
      ctx.fillText(String(nt.title || nt || '').slice(0, 32), tx, ny + cardH * 0.68);
      ctx.restore();
    });
  }

  // 3.6. HÌNH MINH HỌA THÔNG MINH: BIỂU ĐỒ VECTOR ĐỘNG HOẶC ẢNH B-ROLL TỰ NẠP (smart_visual)
  function drawSmartVisualWidget(ctx, w, h, cue, localT, dur, cueIdx) {
    const enter = easeOutBack(Math.min(1, localT / 0.35));
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const accent = cue.accent || '#38bdf8';

    playMicroSfx('card_slide', `sv_${cueIdx}`);

    const cardW = Math.round(w * 0.78);
    const cardH = Math.round(w * 0.36);
    const x = Math.round((w - cardW) / 2);
    const y = getWidgetTopY(cue.position || 'top', h, cardH);

    ctx.save();
    ctx.globalAlpha = Math.min(1, localT / 0.22) * fadeOut;
    ctx.translate(x + cardW / 2, y + cardH / 2);
    ctx.scale(0.88 + 0.12 * enter, 0.88 + 0.12 * enter);
    ctx.translate(-(x + cardW / 2), -(y + cardH / 2));

    drawGlassCard(ctx, x, y, cardW, cardH, 20, accent, 0.90);

    // Tiêu đề thẻ minh họa
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#fde047';
    ctx.font = `800 ${Math.round(w * 0.029)}px system-ui, sans-serif`;
    ctx.fillText(`📈 ${(cue.title || 'MINH HỌA TRỰC QUAN').toUpperCase().slice(0, 30)}`, x + 18, y + 26);

    const innerX = x + 18;
    const innerY = y + 46;
    const innerW = cardW - 36;
    const innerH = cardH - 76;

    // A. Nếu gán ảnh minh họa B-roll đã nạp
    const imgObj = typeof cue.imageIndex === 'number' && cue.imageIndex >= 0 ? brollImages[cue.imageIndex] : null;
    if (imgObj && imgObj.img && imgObj.img.complete && imgObj.img.naturalWidth > 0) {
      ctx.save();
      rrect(ctx, innerX, innerY, innerW, innerH, 12);
      ctx.clip();
      const kenZoom = 1 + 0.08 * Math.min(1, localT / Math.max(1, dur));
      const sc = Math.max(innerW / imgObj.img.naturalWidth, innerH / imgObj.img.naturalHeight) * kenZoom;
      const dw = imgObj.img.naturalWidth * sc;
      const dh = imgObj.img.naturalHeight * sc;
      ctx.drawImage(imgObj.img, innerX + (innerW - dw) / 2, innerY + (innerH - dh) / 2, dw, dh);
      ctx.restore();
    } else {
      // B. Vẽ biểu đồ / minh họa vector động theo chủ đề
      ctx.fillStyle = 'rgba(7, 11, 24, 0.85)';
      rrect(ctx, innerX, innerY, innerW, innerH, 12);
      ctx.fill();

      const drawProg = easeOutExpo(Math.min(1, localT / Math.min(1.8, dur * 0.6)));
      const ct = cue.chartType || 'stock_cycle';

      if (ct === 'bar_chart') {
        const vals = [0.35, 0.58, 0.48, 0.82, 0.94];
        const bw = (innerW - 60) / vals.length;
        vals.forEach((v, i) => {
          const bh = Math.max(8, v * (innerH - 28) * drawProg);
          const bx = innerX + 20 + i * (bw + 6);
          const by = innerY + innerH - 12 - bh;
          ctx.fillStyle = i === vals.length - 1 ? '#fde047' : accent;
          rrect(ctx, bx, by, bw - 8, bh, 6);
          ctx.fill();
        });
      } else if (ct === 'warning_shield') {
        const cx = innerX + innerW / 2;
        const cy = innerY + innerH / 2;
        const pulse = 1 + Math.sin(localT * 6) * 0.06;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(pulse, pulse);
        ctx.fillStyle = 'rgba(239, 68, 68, 0.22)';
        ctx.beginPath(); ctx.arc(0, 0, innerH * 0.42, 0, Math.PI * 2); ctx.fill();
        ctx.font = `${Math.round(innerH * 0.48)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('🛡️', 0, 2);
        ctx.restore();
      } else {
        // Mặc định: Biểu đồ chu kỳ chứng khoán động (Giảm mạnh -> Tích lũy Sideway -> Bứt phá)
        // Vẽ lưới ngang mờ
        ctx.strokeStyle = 'rgba(148,163,184,0.14)';
        ctx.lineWidth = 1;
        for (let r = 1; r <= 3; r++) {
          const ly = innerY + (innerH * r) / 4;
          ctx.beginPath(); ctx.moveTo(innerX + 10, ly); ctx.lineTo(innerX + innerW - 10, ly); ctx.stroke();
        }
        // Vùng hộp Sideway (Tích lũy)
        const swX = innerX + innerW * 0.28;
        const swW = innerW * 0.42;
        const swY = innerY + innerH * 0.56;
        const swH = innerH * 0.28;
        ctx.fillStyle = 'rgba(16, 185, 129, 0.16)';
        ctx.fillRect(swX, swY, swW, swH);
        ctx.setLineDash([6, 4]);
        ctx.strokeStyle = '#34d399';
        ctx.strokeRect(swX, swY, swW, swH);
        ctx.setLineDash([]);
        ctx.fillStyle = '#6ee7b7';
        ctx.font = `800 ${Math.round(w * 0.022)}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText('VÙNG TÍCH LŨY (SIDEWAY)', swX + swW / 2, swY - 10);

        // Đường giá chạy động theo thời gian
        const pts = [
          [0.04, 0.18], [0.14, 0.45], [0.24, 0.78], [0.34, 0.64], [0.44, 0.76],
          [0.54, 0.62], [0.64, 0.74], [0.74, 0.50], [0.85, 0.28], [0.96, 0.14]
        ];
        const maxSeg = Math.max(1, Math.floor((pts.length - 1) * drawProg));
        ctx.strokeStyle = accent;
        ctx.lineWidth = 4;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        for (let i = 0; i <= maxSeg; i++) {
          const px = innerX + pts[i][0] * innerW;
          const py = innerY + pts[i][1] * innerH;
          if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
        }
        ctx.stroke();

        // Điểm sáng dẫn đầu
        const lastPt = pts[maxSeg];
        const dotX = innerX + lastPt[0] * innerW;
        const dotY = innerY + lastPt[1] * innerH;
        ctx.fillStyle = '#fde047';
        ctx.beginPath(); ctx.arc(dotX, dotY, 7, 0, Math.PI * 2); ctx.fill();
      }
    }

    if (cue.subtitle) {
      ctx.textAlign = 'left';
      ctx.fillStyle = '#cbd5e1';
      ctx.font = `600 ${Math.round(w * 0.024)}px system-ui, sans-serif`;
      ctx.fillText(String(cue.subtitle).slice(0, 44), x + 18, y + cardH - 16);
    }

    ctx.restore();
  }

  function renderAllActiveCues(ctx, w, h, elapsedOut) {
    if (!state.enabled || !Array.isArray(state.cues) || !state.cues.length) return;

    state.cues.forEach((cue, idx) => {
      if (cue.enabled === false) return;
      const st = Number(cue.startSec) || 0;
      const en = Number(cue.endSec) || st + 4;
      if (elapsedOut < st || elapsedOut > en) return;

      const localT = elapsedOut - st;
      const dur = Math.max(0.5, en - st);
      if (cue.type === 'toggle_list') drawToggleListWidget(ctx, w, h, cue, localT, dur, idx);
      else if (cue.type === 'focus_steps') drawFocusStepsWidget(ctx, w, h, cue, localT, dur, idx);
      else if (cue.type === 'progress_bar') drawProgressBarWidget(ctx, w, h, cue, localT, dur, idx);
      else if (cue.type === 'profile_card') drawProfileCardWidget(ctx, w, h, cue, localT, dur, idx);
      else if (cue.type === 'stacked_notis') drawStackedNotisWidget(ctx, w, h, cue, localT, dur, idx);
      else if (cue.type === 'smart_visual') drawSmartVisualWidget(ctx, w, h, cue, localT, dur, idx);
    });
  }

  // ================= 4. CẦU NỐI CANVAS 30FPS & AUDIO MIXBUS (CHẠY CẢ XEM THỬ LẪN XUẤT VIDEO) =================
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

    // 1. Hook CanvasRenderingContext2D để vẽ Motion Graphics đồng bộ từng khung hình
    const proto = CanvasRenderingContext2D.prototype;
    const origSave = proto.save;
    const origRestore = proto.restore;
    const origDrawImage = proto.drawImage;

    proto.save = function () {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') {
        this.__mdDepth = (this.__mdDepth || 0) + 1;
      }
      return origSave.apply(this, arguments);
    };

    proto.drawImage = function (img) {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas' && img && img.tagName === 'VIDEO') {
        this.__mdSawVideo = true;
        this.__mdLastVideo = img;
      }
      return origDrawImage.apply(this, arguments);
    };

    proto.restore = function () {
      const out = origRestore.apply(this, arguments);
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') {
        this.__mdDepth = Math.max(0, (this.__mdDepth || 1) - 1);
        if (this.__mdDepth === 0 && this.__mdSawVideo) {
          this.__mdSawVideo = false;
          try {
            const elapsed = computeExactOutputTime(this.__mdLastVideo);
            renderAllActiveCues(this, this.canvas.width, this.canvas.height, elapsed);
          } catch (_) {}
        }
      }
      return out;
    };

    // 2. Hook AudioContext để ghi nhận mixBus phục vụ Micro-SFX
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
      const btn = e.target && e.target.closest && e.target.closest('#ac-btn-play-edl, #ac-btn-export-edl');
      if (btn) {
        lastRenderClickAt = performance.now();
        currentSegIndex = 0;
        firedSfxKeys = new Set();
        watchRenderProgress();
      }
    }, true);
  }

  // ================= 5. TÁCH ÂM THANH 16kHz & BÓC BĂNG THẬT -> GỌI MOTION DIRECTOR AI =================
  function uint8ToBase64(bytes) {
    let bin = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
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
      const src = offline.createBufferSource();
      src.buffer = decoded; src.connect(offline.destination); src.start(0);
      monoData = (await offline.startRendering()).getChannelData(0);
    } catch (_) {
      const ch0 = decoded.getChannelData(0);
      const ratio = decoded.sampleRate / targetRate;
      monoData = new Float32Array(Math.max(1, Math.floor(ch0.length / ratio)));
      for (let i = 0; i < monoData.length; i++) monoData[i] = ch0[Math.floor(i * ratio)] || 0;
    }

    const chunks = [];
    const samplesPerChunk = chunkSec * targetRate;
    for (let s = 0; s < monoData.length; s += samplesPerChunk) {
      const slice = monoData.subarray(s, Math.min(monoData.length, s + samplesPerChunk));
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
        clearTimeout(tm);
        resolve(frames);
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
    if (!trackedClips.length) {
      alert('Hãy chọn ít nhất 1 Video Thô ở Mục 1 phía trên trước!');
      return;
    }

    isBuilding = true;
    const btn = document.getElementById('acmd-build-btn');
    const stEl = document.getElementById('acmd-status');
    if (btn) btn.disabled = true;

    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;

    try {
      // Tự tắt SFX cắt cảnh ngẫu nhiên ở Add-on #6 nếu đang bật để tránh tiếng nổ đè giọng nói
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

      // BƯỚC 1: NGHE ÂM THANH THẬT & BÓC BĂNG NGUYÊN VĂN
      for (let cIdx = 0; cIdx < trackedClips.length; cIdx++) {
        const clip = trackedClips[cIdx];
        if (!clip.file) continue;
        if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⏳ Bước 1/3: Đang tách tiếng thật từ Clip #${cIdx + 1} (${escHtml(clip.name)}) để lấy lời thoại chính xác...</span>`;
        const { durationSec, chunks } = await extractAudioChunks(clip.file, 85);
        clip.durationSec = durationSec;
        clipsInfo.push({ clipIndex: cIdx, name: clip.name, durationSec: Number(durationSec.toFixed(1)) });

        if (cIdx === 0) rawFrames = await grabQuickFrames(clip.url, 3);

        for (let chIdx = 0; chIdx < chunks.length; chIdx++) {
          const ch = chunks[chIdx];
          if (stEl) stEl.innerHTML = `<span style="color:#a78bfa;">🎧 Bước 1/3: Đang nghe & chép chính xác lời thoại Clip #${cIdx + 1}${chunks.length > 1 ? ` (đoạn ${chIdx + 1}/${chunks.length})` : ''}...</span>`;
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
              text: txt,
              isFiller: Boolean(s.isFiller),
              isIncomplete: Boolean(s.isIncomplete)
            });
          });
        }
      }

      if (!realTranscript.length) throw new Error('Không nghe thấy lời nói rõ ràng trong video thô.');

      // BƯỚC 2: QUÉT VIDEO MẪU (NẾU CÓ) & GỌI MOTION DIRECTOR AI
      let refFrames = [];
      if (refVideoFile) {
        if (stEl) stEl.innerHTML = '<span style="color:#38bdf8;">🎬 Bước 2/3: Đang đọc phong cách từ Video Mẫu...</span>';
        const rUrl = URL.createObjectURL(refVideoFile);
        refFrames = await grabQuickFrames(rUrl, 3);
        URL.revokeObjectURL(rUrl);
      }

      if (stEl) stEl.innerHTML = `<span style="color:#a78bfa;">✨ Bước 2/3: Đạo Diễn Motion AI đang đồng bộ ${realTranscript.length} câu nói thật & thiết kế 6 hiệu ứng Motion Graphics...</span>`;

      const brandTag = (document.getElementById('ac-brand-tag')?.value || '').trim();
      const userHint = (document.getElementById('ac-auto-hint')?.value || '').trim();
      const res2 = await fetch(proxy, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'motion_director_plan',
          realTranscript,
          clipsInfo,
          rawFrames,
          refFrames,
          brandTag,
          profileName: state.profileName || brandTag,
          profileRole: state.profileRole,
          brollNames: brollImages.map((b) => b.name),
          enabledWidgets: state.enabledWidgets,
          userHint
        })
      });
      const data2 = await res2.json();
      if (!res2.ok || data2.error || !data2.plan) throw new Error(data2.error || 'Lỗi tạo kịch bản Motion Graphics');

      // Đảm bảo mọi segment không bắn SFX cắt cảnh ngẫu nhiên & lưu danh sách Motion Cues
      const plan = data2.plan;
      if (Array.isArray(plan.segments)) {
        plan.segments = plan.segments.map((s) => ({ ...s, sfx: state.muteRandomCutSfx ? 'none' : (s.sfx || 'none') }));
      }
      activePlanRef = plan;
      state.enabled = true;
      state.cues = (data2.motionCues || plan.motionCues || []).map((c, idx) => ({ ...c, id: 'mc_' + Date.now() + '_' + idx, enabled: true }));
      saveState(true);

      // BƯỚC 3: BƠM THẲNG VÀO WORKSPACE PRO v6 (0ms)
      if (stEl) {
        stEl.innerHTML = `<span style="color:#4ade80;">✓ Hoàn tất (${escHtml(data2.provider)})! Đã đồng bộ phụ đề chuẩn 100% lời thoại thật + tạo <b>${state.cues.length} hiệu ứng Motion Graphics</b>. Bấm "▶️ Xem Thử" hoặc "⬇️ Render & Xuất Video" bên dưới!</span>`;
      }

      const cpInp = document.getElementById('ac-copilot-input');
      const cpBtn = document.getElementById('ac-send-copilot');
      if (cpInp && cpBtn) {
        pendingCopilotPlan = { reply: `✨ Motion Director: Đã đồng bộ phụ đề chuẩn lời thoại thật + nạp ${state.cues.length} hiệu ứng Motion Graphics!`, plan };
        cpInp.value = '[Motion Director] Cập nhật bản dựng chuẩn lời thoại + Motion Graphics';
        cpBtn.click();
      } else {
        const scanBtn = document.getElementById('ac-btn-auto-scan');
        if (scanBtn) {
          pendingAutoScanPlan = plan;
          scanBtn.click();
        }
      }
    } catch (err) {
      if (stEl) stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    } finally {
      isBuilding = false;
      if (btn) btn.disabled = false;
    }
  }

  // ================= 6. CẦU NỐI FETCH & THEO DÕI CLIP / VIDEO MẪU =================
  function installDataBridges() {
    if (window.__acMotionDirectorDataHooked) return;
    window.__acMotionDirectorDataHooked = true;

    document.addEventListener('change', (e) => {
      if (!e.target) return;
      if (e.target.id === 'ac-raw-input') {
        const files = Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length));
        files.forEach((f) => trackedClips.push({ file: f, url: URL.createObjectURL(f), name: f.name, durationSec: 0 }));
      } else if (e.target.id === 'refVideoInput' || e.target.id === 'aclm-ref-input') {
        const f = e.target.files && e.target.files[0];
        if (f) refVideoFile = f;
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
            const job = pendingCopilotPlan;
            pendingCopilotPlan = null;
            activePlanRef = job.plan;
            return new Response(JSON.stringify({ ok: true, reply: job.reply, plan: job.plan, provider: 'Motion Graphics Director' }), {
              status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
          }
          if (payload && payload.action === 'auto_scan_and_edit' && pendingAutoScanPlan) {
            const directPlan = pendingAutoScanPlan;
            pendingAutoScanPlan = null;
            activePlanRef = directPlan;
            return new Response(JSON.stringify({ ok: true, plan: directPlan, provider: 'Motion Graphics Director (Audio-Synced)', sources: [] }), {
              status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
          }
          const res = await prevFetch(input, init);
          try {
            const cloned = res.clone();
            const d = await cloned.json();
            if (d && d.plan && Array.isArray(d.plan.segments)) activePlanRef = d.plan;
          } catch (_) {}
          return res;
        }
      } catch (_) {}
      return prevFetch(input, init);
    };
  }

  // ================= 7. GIAO DIỆN QUẢN LÝ & THÊM THỦ CÔNG 6 HIỆU ỨNG MOTION GRAPHICS =================
  function addManualCue(type) {
    const lastEnd = state.cues.reduce((m, c) => Math.max(m, Number(c.endSec) || 0), 0);
    const st = Number((lastEnd > 0 ? lastEnd + 0.5 : 1.0).toFixed(1));
    const templates = {
      toggle_list:   { type: 'toggle_list',   startSec: st, endSec: st + 6, position: 'top', accent: '#10b981', title: 'ĐẶC ĐIỂM NỔI BẬT', items: ['Tiêu chí 1', 'Tiêu chí 2', 'Tiêu chí 3'] },
      focus_steps:   { type: 'focus_steps',   startSec: st, endSec: st + 7, position: 'top', accent: '#f59e0b', title: '4 BƯỚC THỰC HIỆN', items: ['Tích lũy', 'Tăng trưởng', 'Phân phối', 'Suy thoái'] },
      progress_bar:  { type: 'progress_bar',  startSec: st, endSec: st + 5, position: 'top', accent: '#a855f7', title: 'MỨC ĐỘ HIỆU QUẢ', targetPercent: 85, subtitle: 'Thống kê thực tế' },
      profile_card:  { type: 'profile_card',  startSec: st, endSec: st + 4.5, position: 'lower_mid', accent: '#38bdf8', title: state.profileName || 'CHUYÊN GIA TƯ VẤN', subtitle: state.profileRole || 'Chia sẻ thực chiến', tags: ['Xác minh', 'Chuyên sâu'] },
      stacked_notis: { type: 'stacked_notis', startSec: st, endSec: st + 6, position: 'top', accent: '#ef4444', items: [{ icon: '🔔', app: 'THÔNG BÁO', title: 'Tín hiệu mới xuất hiện', time: 'Vừa xong' }, { icon: '⚠️', app: 'LƯU Ý', title: 'Cần kiểm tra kỹ trước khi chốt', time: '1 phút trước' }] },
      smart_visual:  { type: 'smart_visual',  startSec: st, endSec: st + 6, position: 'top', accent: '#38bdf8', title: 'BIỂU ĐỒ MINH HỌA', subtitle: 'Mô phỏng trực quan', chartType: 'stock_cycle', imageIndex: brollImages.length ? 0 : -1 }
    };
    state.cues.push({ ...(templates[type] || templates.toggle_list), id: 'mc_' + Date.now(), enabled: true });
    saveState(true);
  }

  function renderCuesListUI() {
    const box = document.getElementById('acmd-cues-box');
    if (!box) return;
    if (!state.cues.length) {
      box.innerHTML = '<div style="font-size:10.5px; color:#94a3b8; padding:6px 0;">Chưa có hiệu ứng Motion Graphics nào. Bấm nút <b>"✨ Dựng Chuẩn Lời Thoại + Motion Graphics"</b> để AI tự tạo khớp từng giây, hoặc bấm thêm thủ công bên dưới.</div>';
      return;
    }

    const typeMeta = (t) => WIDGET_TYPES.find((w) => w.id === t) || { icon: '✨', label: t };

    box.innerHTML = `
      <div style="font-size:10.5px; font-weight:800; color:#fbbf24; margin-bottom:5px;">🎞️ DANH SÁCH HIỆU ỨNG MOTION GRAPHICS (${state.cues.length} khối sẽ vẽ lên Video):</div>
      <div style="max-height:200px; overflow-y:auto; padding-right:2px;">
        ${state.cues.map((c, idx) => {
          const meta = typeMeta(c.type);
          const isOn = c.enabled !== false;
          const itemsStr = c.type === 'stacked_notis'
            ? (c.items || []).map((x) => x.title || x).join(' | ')
            : (Array.isArray(c.items) ? c.items.join(' | ') : '');
          return `
            <div style="background:${isOn ? '#0c1829' : '#141720'}; border:1px solid ${isOn ? '#0284c7' : '#334155'}; border-radius:8px; padding:6px 8px; margin-bottom:5px; font-size:10.5px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:4px; margin-bottom:4px;">
                <label style="display:flex; align-items:center; gap:5px; cursor:pointer; font-weight:800; color:#38bdf8;">
                  <input type="checkbox" data-mc-en="${idx}" ${isOn ? 'checked' : ''} />
                  ${meta.icon} ${meta.label}
                </label>
                <div style="display:flex; gap:3px; align-items:center;">
                  <input type="number" step="0.5" data-mc-st="${idx}" value="${c.startSec}" style="width:44px; background:#090e1a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 4px; font-size:10px;" />
                  <span style="color:#64748b;">→</span>
                  <input type="number" step="0.5" data-mc-en2="${idx}" value="${c.endSec}" style="width:44px; background:#090e1a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 4px; font-size:10px;" />
                  <button type="button" class="acp-btn" data-mc-del="${idx}" style="padding:1px 6px; font-size:10px; background:#7f1d1d;">✕</button>
                </div>
              </div>
              ${c.type !== 'stacked_notis' ? `<input class="acp-inp" data-mc-title="${idx}" value="${escHtml(c.title || '')}" placeholder="Tiêu đề hiệu ứng..." style="padding:4px 6px; font-size:10.5px; margin-bottom:4px;" />` : ''}
              ${['toggle_list', 'focus_steps', 'stacked_notis'].includes(c.type) ? `<input class="acp-inp" data-mc-items="${idx}" value="${escHtml(itemsStr)}" placeholder="Các mục cách nhau dấu | (VD: Tích lũy | Tăng trưởng | Phân phối)" style="padding:4px 6px; font-size:10.5px;" />` : ''}
              ${c.type === 'progress_bar' ? `<div style="display:flex; gap:5px; align-items:center;"><span style="color:#94a3b8;">Phần trăm (%):</span><input type="number" min="5" max="100" data-mc-pct="${idx}" value="${c.targetPercent || 85}" class="acp-inp" style="width:65px; padding:3px 6px; font-size:10.5px;" /></div>` : ''}
              ${c.type === 'smart_visual' ? `
                <select class="acp-sel" data-mc-vis="${idx}" style="padding:4px 6px; font-size:10.5px;">
                  <option value="chart:stock_cycle" ${c.imageIndex < 0 && (c.chartType || 'stock_cycle') === 'stock_cycle' ? 'selected' : ''}>📈 Biểu đồ Chu kỳ / Sideway động</option>
                  <option value="chart:bar_chart" ${c.imageIndex < 0 && c.chartType === 'bar_chart' ? 'selected' : ''}>📊 Biểu đồ Cột tăng trưởng động</option>
                  <option value="chart:warning_shield" ${c.imageIndex < 0 && c.chartType === 'warning_shield' ? 'selected' : ''}>🛡️ Lá chắn Cảnh báo / Quản trị rủi ro</option>
                  ${brollImages.map((b, bi) => `<option value="img:${bi}" ${c.imageIndex === bi ? 'selected' : ''}>🖼️ Ảnh đã nạp #${bi + 1}: ${escHtml(b.name.slice(0, 22))}</option>`).join('')}
                </select>
              ` : ''}
            </div>
          `;
        }).join('')}
      </div>
    `;

    box.querySelectorAll('[data-mc-en]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcEn)].enabled = el.checked; saveState(true); }; });
    box.querySelectorAll('[data-mc-st]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcSt)].startSec = Number(el.value) || 0; saveState(true); }; });
    box.querySelectorAll('[data-mc-en2]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcEn2)].endSec = Number(el.value) || 3; saveState(true); }; });
    box.querySelectorAll('[data-mc-del]').forEach((el) => { el.onclick = () => { state.cues.splice(Number(el.dataset.mcDel), 1); saveState(true); }; });
    box.querySelectorAll('[data-mc-title]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcTitle)].title = el.value.trim(); saveState(true); }; });
    box.querySelectorAll('[data-mc-pct]').forEach((el) => { el.onchange = () => { state.cues[Number(el.dataset.mcPct)].targetPercent = Number(el.value) || 80; saveState(true); }; });
    box.querySelectorAll('[data-mc-items]').forEach((el) => {
      el.onchange = () => {
        const c = state.cues[Number(el.dataset.mcItems)];
        const arr = el.value.split('|').map((x) => x.trim()).filter(Boolean).slice(0, 4);
        if (c.type === 'stacked_notis') c.items = arr.map((t, i) => ({ icon: i === 0 ? '🔔' : '⚠️', app: 'THÔNG BÁO', title: t, time: i === 0 ? 'Vừa xong' : '1p trước' }));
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
    card.style.cssText = 'background:#0f172a; border:1.5px solid #0ea5e9; border-radius:12px; padding:11px; margin-bottom:11px; box-shadow:0 6px 24px rgba(14,165,233,0.14);';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
        <span style="font-size:11px; font-weight:900; color:#38bdf8; text-transform:uppercase;">✨ Motion Graphics Studio & Phụ Đề Chuẩn Lời Thật</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:800;">Add-on #10</span>
      </div>
      <div style="font-size:10.5px; color:#cbd5e1; margin-bottom:7px; line-height:1.4;">
        Nghe giọng thật 100% để đồng bộ phụ đề không bịa chữ + tự gắn 6 hiệu ứng Motion Graphics & Micro-SFX êm đúng nhịp.
      </div>

      <!-- Chọn 6 hiệu ứng muốn AI tự dùng -->
      <div style="display:flex; flex-wrap:wrap; gap:4px; margin-bottom:7px;">
        ${WIDGET_TYPES.map((w) => `<button type="button" data-md-wchip="${w.id}" style="padding:3px 7px; border-radius:999px; font-size:10px; font-weight:700; cursor:pointer; border:1px solid #38bdf8; background:#1e3a8a; color:#fff;">${w.icon} ${w.label}</button>`).join('')}
      </div>

      <!-- Thẻ hồ sơ & Ảnh minh họa B-roll -->
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:5px; margin-bottom:6px;">
        <input id="acmd-prof-name" class="acp-inp" style="padding:6px 8px; font-size:11px;" placeholder="Tên trên Thẻ Hồ Sơ..." />
        <input id="acmd-prof-role" class="acp-inp" style="padding:6px 8px; font-size:11px;" placeholder="Chức danh / Lĩnh vực..." />
      </div>

      <input type="file" id="acmd-avatar-file" accept="image/*" style="display:none;" />
      <input type="file" id="acmd-broll-files" accept="image/*" multiple style="display:none;" />
      <div style="display:flex; gap:5px; margin-bottom:7px;">
        <button type="button" class="acp-btn" id="acmd-pick-avatar" style="flex:1; font-size:10.5px; padding:6px;">🪪 Ảnh Đại Diện</button>
        <button type="button" class="acp-btn" id="acmd-pick-broll" style="flex:1; font-size:10.5px; padding:6px;">🖼️ Nạp Ảnh Minh Họa (B-Roll)</button>
      </div>
      <div id="acmd-media-lbl" style="font-size:10px; color:#94a3b8; margin-bottom:6px;"></div>

      <div style="display:flex; flex-direction:column; gap:4px; margin-bottom:8px; font-size:11px; color:#e2e8f0;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-en-chk" checked />
          Vẽ các hiệu ứng Motion Graphics lên Video khi Xem Thử & Xuất
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-sfx-chk" checked />
          Phát Micro-SFX tinh tế đúng khoảnh khắc bật công tắc / thông báo / số lấy nét
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acmd-mute-cut-chk" checked />
          Tắt SFX nổ lung tung giữa câu nói trên video chia sẻ
        </label>
      </div>

      <button type="button" class="acp-btn" id="acmd-build-btn" style="width:100%; background:linear-gradient(135deg,#0284c7,#7c3aed,#db2777); font-size:12px; padding:9px;">
        ✨ Dựng Pro Chuẩn Lời Thoại Thật + Motion Graphics
      </button>
      <div id="acmd-status" style="font-size:11px; margin-top:6px; line-height:1.4;"></div>

      <div id="acmd-cues-box" style="margin-top:8px;"></div>

      <!-- Thanh thêm nhanh thủ công 6 hiệu ứng -->
      <div style="margin-top:6px; padding-top:6px; border-top:1px solid #1e293b;">
        <div style="font-size:10px; color:#94a3b8; margin-bottom:4px;">+ Thêm thủ công nhanh 1 hiệu ứng vào Video:</div>
        <div style="display:flex; flex-wrap:wrap; gap:4px;">
          ${WIDGET_TYPES.map((w) => `<button type="button" class="acp-btn" data-md-add="${w.id}" style="padding:3px 7px; font-size:10px; background:#1e293b;">+ ${w.icon} ${w.label.split(' ')[0]}</button>`).join('')}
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
        syncUIWithState();
        saveState(true);
      };
    });

    card.querySelectorAll('[data-md-add]').forEach((btn) => {
      btn.onclick = () => addManualCue(btn.getAttribute('data-md-add'));
    });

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
      if (brollImages.length) parts.push(`🖼️ Đã nạp ${brollImages.length} ảnh minh họa B-roll`);
      el.textContent = parts.join(' • ');
    };

    document.getElementById('acmd-pick-avatar').onclick = () => document.getElementById('acmd-avatar-file').click();
    document.getElementById('acmd-avatar-file').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      avatarName = f.name;
      avatarImg = new Image();
      avatarImg.src = URL.createObjectURL(f);
      updateMediaLabel();
      e.target.value = '';
    };

    document.getElementById('acmd-pick-broll').onclick = () => document.getElementById('acmd-broll-files').click();
    document.getElementById('acmd-broll-files').onchange = (e) => {
      const files = Array.from(e.target.files || []).slice(0, 6);
      files.forEach((f) => {
        const url = URL.createObjectURL(f);
        const img = new Image();
        img.src = url;
        brollImages.push({ name: f.name, img, url });
      });
      brollImages = brollImages.slice(0, 6);
      updateMediaLabel();
      renderCuesListUI();
      e.target.value = '';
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
