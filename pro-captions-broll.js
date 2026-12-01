/**
 * AutoCut Studio AI — Add-on #11 v2.1: Anti-Freeze Render Rescue + Toggleable Center Stage + Karaoke Captions + Free B-Roll
 * Nâng cấp v2.1:
 *  - Tự đánh thức AudioContext bị Chrome treo (nguyên nhân chính gây đứng khung hình khi Render)
 *  - Giới hạn chờ an toàn 2.5s cho video.play() ẩn (triệt tiêu treo vĩnh viễn giữa các cảnh)
 *  - Watchdog thông minh 12s theo dõi cả video lẫn EndCard, tách thanh cảnh báo riêng tự ẩn khi chạy lại
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js, worker.js hay các add-on khác.
 */
(function () {
  'use strict';

  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_captions_broll';
  const LOCAL_KEY = 'autocut_v7_captions_broll_state';
  const V6_CACHE_KEY = 'autocut_studio_v6_cache';

  const CAPTION_STYLES = [
    { id: 'hormozi_pop',   label: '🔥 Hormozi Pop (Vàng rực + nhảy đúng từ đang nói)' },
    { id: 'opus_pill',     label: '🟢 OpusClip Pill (Hộp màu bám từng từ)' },
    { id: 'apple_minimal', label: '🍎 Apple Clean (Mờ 50% → Sáng 100% theo nhịp)' },
    { id: 'neon_viral',    label: '⚡ Neon TikTok (Phát sáng từ khóa)' },
    { id: 'luxury_silver', label: '💎 Luxury Silver (Bạc trắng xi bạch kim)' }
  ];

  const BROLL_MODES = [
    { id: 'pip_top',    label: '🖼️ Khung Kính PiP Trên (Không che mặt)' },
    { id: 'split_top',  label: '📐 Chia Nửa Màn Hình Trên' },
    { id: 'full_broll', label: '🎬 Phủ Toàn Màn Hình (Ken Burns Zoom)' }
  ];

  const VI_TO_EN = {
    'chứng khoán': 'stock market chart',
    'cổ phiếu': 'stock exchange trading',
    'tích lũy': 'financial candlestick chart',
    'tài chính': 'finance business chart',
    'đầu tư': 'investment growth graph',
    'bạc': 'silver jewelry bracelet',
    'trang sức': 'silver ring jewelry luxury',
    'nhẫn': 'silver ring macro',
    'lắc tay': 'silver bracelet jewelry',
    'mỹ phẩm': 'skincare cosmetic bottle',
    'bất động sản': 'modern house architecture',
    'ô tô': 'modern car dashboard',
    'cà phê': 'coffee latte art cafe',
    'ẩm thực': 'gourmet food dish',
    'công nghệ': 'modern technology workspace'
  };

  function defaultState() {
    return {
      centerStage: true,
      stageMinimized: false,
      karaokeEnabled: true,
      autoMuteOldSubs: true,
      styleId: 'hormozi_pop',
      yPct: 62,
      sizePct: 100,
      maxWordsPerBurst: 5,
      brollEnabled: true,
      brollMode: 'pip_top',
      brollCues: [],
      updatedAt: 0
    };
  }

  function loadLocalState() {
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (s && typeof s === 'object') {
        const d = defaultState();
        return { ...d, ...s, brollCues: Array.isArray(s.brollCues) ? s.brollCues.filter((x) => x && !x.isLocal) : [] };
      }
    } catch (_) {}
    return defaultState();
  }

  let state = loadLocalState();
  let activePlanRef = null;
  let customSubOverrides = null;
  const imgCache = new Map();
  let currentSegIndex = 0;
  let lastFrameDrawnAt = 0;
  let watchdogTimer = null;
  let progressObs = null;
  let syncTimer = null;
  let originalCanvasSlot = null;

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function loadLatestPlanFromCache() {
    try {
      const c = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      if (c && Array.isArray(c.savedProjects) && c.savedProjects[0]?.plan) return c.savedProjects[0].plan;
    } catch (_) {}
    return null;
  }

  function getWorkingSubtitles() {
    if (Array.isArray(customSubOverrides) && customSubOverrides.length) return customSubOverrides;
    const plan = activePlanRef || loadLatestPlanFromCache();
    return plan && Array.isArray(plan.subtitles) ? plan.subtitles : [];
  }

  function getCachedImage(url) {
    if (!url) return null;
    if (imgCache.has(url)) return imgCache.get(url);
    const img = new Image();
    if (/^https?:\/\//i.test(url)) img.crossOrigin = 'anonymous';
    img.src = url;
    imgCache.set(url, img);
    return img;
  }

  function saveState(syncCloud = true) {
    state.updatedAt = Date.now();
    const persistable = { ...state, brollCues: (state.brollCues || []).filter((c) => !c.isLocal).slice(0, 12) };
    localStorage.setItem(LOCAL_KEY, JSON.stringify(persistable));
    renderBrollCuesList();
    if (syncCloud) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(persistable)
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
        const localOnly = (state.brollCues || []).filter((c) => c.isLocal);
        state = { ...d, ...remote, brollCues: [...localOnly, ...(Array.isArray(remote.brollCues) ? remote.brollCues : [])] };
        localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...state, brollCues: state.brollCues.filter((c) => !c.isLocal) }));
        syncUIWithState();
      }
    } catch (_) {}
  }

  // ================= 0. BỘ GIẢI CỨU CHỐNG ĐỨNG KHUNG HÌNH (AUDIO RESUME + SAFE PLAY) =================
  function installAntiFreezeRescue() {
    if (window.__acAntiFreezeInstalled) return;
    window.__acAntiFreezeInstalled = true;

    // 1. Tự đánh thức AudioContext khi bị trình duyệt treo ở trạng thái suspended
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx && AudioCtx.prototype && !AudioCtx.prototype.__acAutoResumePatched) {
      AudioCtx.prototype.__acAutoResumePatched = true;
      const origCreateMES = AudioCtx.prototype.createMediaElementSource;
      AudioCtx.prototype.createMediaElementSource = function () {
        if (this.state === 'suspended') this.resume().catch(() => {});
        return origCreateMES.apply(this, arguments);
      };
    }

    // 2. Giới hạn chờ 2.5s cho video ẩn khi Render/Xem thử để không bao giờ treo vô hạn ở lệnh play()
    if (typeof HTMLMediaElement !== 'undefined' && !HTMLMediaElement.prototype.__acSafePlayPatched) {
      HTMLMediaElement.prototype.__acSafePlayPatched = true;
      const origPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        const p = origPlay.apply(this, arguments);
        if (!p || typeof p.then !== 'function') return p;
        if (this.tagName === 'VIDEO' && !this.controls) {
          return Promise.race([
            p.catch(() => {}),
            new Promise((resolve) => setTimeout(resolve, 2500))
          ]);
        }
        return p;
      };
    }
  }

  // ================= 1. SÂN KHẤU XEM THỬ CHÍNH GIỮA MÀN HÌNH =================
  function updateToggleControlsUI() {
    const isOpen = Boolean(state.centerStage);
    const chk = document.getElementById('accb-stage-chk');
    if (chk) chk.checked = isOpen;

    const fabToggle = document.getElementById('accb-floating-toggle');
    if (fabToggle) {
      fabToggle.textContent = isOpen ? '🎬 Xem Thử: BẬT' : '🎬 Xem Thử: TẮT';
      fabToggle.style.background = isOpen ? 'linear-gradient(135deg, #0284c7, #10b981)' : '#1e293b';
      fabToggle.style.borderColor = isOpen ? '#6ee7b7' : '#475569';
      fabToggle.style.color = isOpen ? '#ffffff' : '#cbd5e1';
    }

    const reopenBtn = document.getElementById('accb-reopen-stage');
    if (reopenBtn) {
      reopenBtn.textContent = isOpen ? '🖥️ Đang Mở Ở Giữa Màn Hình (Bấm Để Tắt)' : '🖥️ Mở Khung Xem Thử Chính Giữa';
      reopenBtn.style.background = isOpen ? '#0f766e' : 'linear-gradient(135deg, #6366f1, #8b5cf6)';
    }

    const minBtn = document.getElementById('accb-min-btn');
    const bodyWrap = document.getElementById('accb-stage-body');
    if (minBtn && bodyWrap) {
      bodyWrap.style.display = state.stageMinimized ? 'none' : 'flex';
      minBtn.textContent = state.stageMinimized ? '➕ Mở rộng' : '➖ Thu gọn';
    }
  }

  function repositionFloatingAndStage() {
    const fabToggle = document.getElementById('accb-floating-toggle');
    if (fabToggle && fabToggle.parentElement === document.body) {
      if (window.innerWidth <= 640) {
        fabToggle.style.left = '16px';
        fabToggle.style.bottom = '64px';
      } else {
        fabToggle.style.left = '240px';
        fabToggle.style.bottom = '16px';
      }
    }

    const stage = document.getElementById('accb-center-stage');
    if (!stage || stage.style.display === 'none') return;
    const drawer = document.getElementById('ac-pro-drawer');
    const drawerOpen = drawer && drawer.classList.contains('open') && window.innerWidth > 920;
    if (drawerOpen) {
      stage.style.left = 'calc((100vw - 540px) / 2)';
      stage.style.maxWidth = 'calc(100vw - 570px)';
    } else {
      stage.style.left = '50%';
      stage.style.maxWidth = '94vw';
    }
  }

  function mountFloatingStageToggle() {
    if (document.getElementById('accb-floating-toggle')) return;
    const btn = document.createElement('button');
    btn.id = 'accb-floating-toggle';
    btn.type = 'button';
    btn.title = 'Bật hoặc tắt bảng mẫu xem thử video chính giữa màn hình';
    btn.style.cssText = 'position:fixed; left:240px; bottom:16px; z-index:9995; border:1.5px solid #6ee7b7; border-radius:999px; padding:10px 15px; font-size:12.5px; font-weight:800; cursor:pointer; box-shadow:0 8px 24px rgba(0,0,0,0.55); font-family:system-ui,sans-serif; transition:all 0.2s ease;';
    btn.onclick = () => setCenterStageOpen(!state.centerStage, true);
    document.body.appendChild(btn);
    repositionFloatingAndStage();
    updateToggleControlsUI();
  }

  function ensureCenterStageElement() {
    let stage = document.getElementById('accb-center-stage');
    if (stage) return stage;

    stage = document.createElement('div');
    stage.id = 'accb-center-stage';
    stage.style.cssText = 'position:fixed; top:50%; left:50%; transform:translate(-50%,-50%); z-index:9990; background:rgba(9,14,28,0.96); border:1.5px solid #38bdf8; border-radius:16px; padding:11px 14px; box-shadow:0 24px 80px rgba(0,0,0,0.88); backdrop-filter:blur(10px); display:none; flex-direction:column; align-items:center; font-family:system-ui,sans-serif; color:#f1f5f9; min-width:300px;';
    stage.innerHTML = `
      <div style="width:100%; display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px;">
        <span style="font-size:12px; font-weight:800; color:#38bdf8;">🎬 BẢNG MẪU XEM THỬ VIDEO</span>
        <div style="display:flex; gap:5px; align-items:center;">
          <button type="button" id="accb-min-btn" style="border:1px solid #334155; background:#1e293b; color:#cbd5e1; border-radius:7px; padding:4px 8px; font-size:11px; font-weight:700; cursor:pointer;">➖ Thu gọn</button>
          <button type="button" id="accb-close-stage" style="border:1px solid #991b1b; background:#7f1d1d; color:#fecaca; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:800; cursor:pointer;" title="Đóng bảng xem thử (Esc)">✕ Đóng</button>
        </div>
      </div>

      <div id="accb-stage-body" style="width:100%; display:flex; flex-direction:column; align-items:center;">
        <div id="accb-stage-canvas-wrap" style="position:relative; display:flex; align-items:center; justify-content:center; background:#000; border-radius:12px; overflow:hidden; border:1px solid #334155; min-width:260px; min-height:160px;">
          <div id="accb-empty-stage-msg" style="padding:20px; text-align:center; font-size:11.5px; color:#94a3b8; max-width:280px; line-height:1.45;">
            Chưa có bản dựng nào đang mở.<br/>Hãy chọn video thô và bấm <b>Quét / Dựng Pro</b> trong ngăn kéo bên phải!
          </div>
        </div>
        <div id="accb-stage-status" style="font-size:11.5px; color:#fbbf24; margin-top:7px; text-align:center; min-height:16px;"></div>
        <div id="accb-stage-watchdog" style="display:none; margin-top:5px; padding:6px 10px; border-radius:8px; background:rgba(120,53,15,0.45); border:1px solid #f59e0b; font-size:11px; color:#fde68a; text-align:center; max-width:380px;"></div>
        <div style="width:100%; display:flex; gap:7px; margin-top:7px; flex-wrap:wrap; justify-content:center;">
          <button type="button" id="accb-st-play" style="border:none; border-radius:8px; padding:8px 14px; font-size:12px; font-weight:800; cursor:pointer; color:#fff; background:linear-gradient(135deg,#6366f1,#8b5cf6);">▶️ Xem Thử</button>
          <button type="button" id="accb-st-export" style="border:none; border-radius:8px; padding:8px 14px; font-size:12px; font-weight:800; cursor:pointer; color:#052e16; background:#10b981;">⬇️ Render & Xuất Video</button>
          <button type="button" id="accb-st-zone" style="border:1px solid #047857; border-radius:8px; padding:8px 11px; font-size:11.5px; font-weight:700; cursor:pointer; color:#6ee7b7; background:#064e3b;">📐 Safe-Zone</button>
        </div>
      </div>
    `;
    document.body.appendChild(stage);

    document.getElementById('accb-close-stage').onclick = () => setCenterStageOpen(false, true);
    document.getElementById('accb-min-btn').onclick = () => {
      state.stageMinimized = !state.stageMinimized;
      updateToggleControlsUI();
      saveState(false);
    };
    document.getElementById('accb-st-play').onclick = () => document.getElementById('ac-btn-play-edl')?.click();
    document.getElementById('accb-st-export').onclick = () => document.getElementById('ac-btn-export-edl')?.click();
    document.getElementById('accb-st-zone').onclick = () => {
      const zChk = document.getElementById('acsz-show-guide');
      if (zChk) { zChk.checked = !zChk.checked; zChk.dispatchEvent(new Event('change', { bubbles: true })); }
    };

    window.addEventListener('resize', repositionFloatingAndStage);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.centerStage) setCenterStageOpen(false, true);
    });
    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('#ac-pro-fab, #ac-pro-close')) {
        setTimeout(repositionFloatingAndStage, 60);
      }
    });

    return stage;
  }

  function setCenterStageOpen(open, persist = true) {
    state.centerStage = Boolean(open);
    if (state.centerStage) {
      state.stageMinimized = false;
      moveCanvasToCenterStage();
    } else {
      dockCanvasToDrawer();
    }
    updateToggleControlsUI();
    if (persist) saveState(true);
  }

  function moveCanvasToCenterStage() {
    const stage = ensureCenterStageElement();
    const wrap = document.getElementById('accb-stage-canvas-wrap');
    const emptyMsg = document.getElementById('accb-empty-stage-msg');
    const canvas = document.getElementById('ac-pro-preview-canvas');

    if (canvas) {
      if (emptyMsg) emptyMsg.style.display = 'none';
      if (canvas.parentElement && canvas.parentElement !== wrap) {
        originalCanvasSlot = canvas.parentElement;
        if (!document.getElementById('accb-drawer-placeholder')) {
          const ph = document.createElement('div');
          ph.id = 'accb-drawer-placeholder';
          ph.style.cssText = 'background:#090f1d; border:1px dashed #38bdf8; border-radius:10px; padding:10px; text-align:center;';
          ph.innerHTML = `
            <div style="font-size:11px; color:#94a3b8; margin-bottom:6px;">Khung Xem Thử Video có nút bật/tắt nhanh ở góc dưới bên trái hoặc bấm bên dưới:</div>
            <button type="button" class="acp-btn acp-btn-main" id="accb-reopen-stage" style="font-size:11px; padding:6px 12px;">🖥️ Đang Mở Ở Giữa Màn Hình (Bấm Để Tắt)</button>
          `;
          originalCanvasSlot.appendChild(ph);
          document.getElementById('accb-reopen-stage').onclick = () => setCenterStageOpen(!state.centerStage, true);
        }
      }

      wrap.appendChild(canvas);
      canvas.style.maxHeight = '66vh';
      canvas.style.maxWidth = '100%';
      canvas.style.width = 'auto';
      canvas.style.height = 'auto';
      canvas.style.display = 'block';

      const szOverlay = document.getElementById('acsz-overlay-ac-pro-preview-canvas');
      if (szOverlay) wrap.appendChild(szOverlay);
    } else if (emptyMsg) {
      emptyMsg.style.display = 'block';
    }

    stage.style.display = 'flex';
    repositionFloatingAndStage();
    updateToggleControlsUI();
    setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
  }

  function dockCanvasToDrawer() {
    const canvas = document.getElementById('ac-pro-preview-canvas');
    const stage = document.getElementById('accb-center-stage');
    if (stage) stage.style.display = 'none';
    if (canvas && originalCanvasSlot) {
      originalCanvasSlot.prepend(canvas);
      canvas.style.maxHeight = '280px';
      canvas.style.maxWidth = '100%';
      const szOverlay = document.getElementById('acsz-overlay-ac-pro-preview-canvas');
      if (szOverlay) originalCanvasSlot.appendChild(szOverlay);
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    }
    updateToggleControlsUI();
  }

  // ================= 2. VẼ PHỤ ĐỀ KARAOKE CHẠY TỪNG TỪ & ẢNH B-ROLL =================
  function ensureOldStaticSubMuted() {
    if (!state.karaokeEnabled || !state.autoMuteOldSubs) return;
    const chip = document.querySelector('#ac-skills-wrap .acp-skill[data-sid="kinetic_text"]');
    if (chip && chip.classList.contains('on')) chip.click();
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

  function easeOutExpo(t) {
    const x = Math.min(1, Math.max(0, t));
    return x === 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function getActiveBurstAndWord(sub, elapsed) {
    const startSec = Number(sub.startSec) || 0;
    const endSec = Math.max(startSec + 0.35, Number(sub.endSec) || startSec + 2.0);
    const words = String(sub.text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return null;

    const weights = words.map((w) => Math.max(2, w.replace(/[.,!?;:]/g, '').length + 1.5));
    const totalW = weights.reduce((a, b) => a + b, 0);
    const dur = endSec - startSec;
    const localT = Math.min(dur, Math.max(0, elapsed - startSec));

    let accW = 0;
    let activeIdx = words.length - 1;
    let wordProg = 1;
    for (let i = 0; i < words.length; i++) {
      const wStart = (accW / totalW) * dur;
      const wDur = (weights[i] / totalW) * dur;
      if (localT >= wStart && localT <= wStart + wDur + 0.001) {
        activeIdx = i;
        wordProg = Math.min(1, Math.max(0, (localT - wStart) / Math.max(0.05, wDur)));
        break;
      }
      accW += weights[i];
    }

    const burstSize = Math.min(7, Math.max(3, Number(state.maxWordsPerBurst) || 5));
    const sliceStart = Math.floor(activeIdx / burstSize) * burstSize;
    return {
      burstWords: words.slice(sliceStart, sliceStart + burstSize),
      activeInBurst: activeIdx - sliceStart,
      wordProg
    };
  }

  function drawKaraokeCaptions(ctx, w, h, elapsedOut) {
    if (!state.karaokeEnabled) return;
    const subs = getWorkingSubtitles();
    if (!subs.length) return;
    const sub = subs.find((s) => elapsedOut >= Number(s.startSec) && elapsedOut <= Number(s.endSec));
    if (!sub) return;

    const info = getActiveBurstAndWord(sub, elapsedOut);
    if (!info || !info.burstWords.length) return;

    const { burstWords, activeInBurst, wordProg } = info;
    const styleId = state.styleId || 'hormozi_pop';
    const scaleFactor = Math.min(1.4, Math.max(0.75, (Number(state.sizePct) || 100) / 100));
    const baseFs = Math.round(w * (styleId === 'apple_minimal' || styleId === 'luxury_silver' ? 0.048 : 0.058) * scaleFactor);
    const centerY = Math.round(h * (Math.min(86, Math.max(40, Number(state.yPct) || 62)) / 100));
    const maxLineW = Math.round(w * 0.84);

    ctx.save();
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `${styleId === 'apple_minimal' ? '700' : '900'} ${baseFs}px system-ui, -apple-system, sans-serif`;
    const spaceW = Math.round(baseFs * 0.30);

    const lines = [[]];
    let curW = 0;
    burstWords.forEach((word, i) => {
      const displayWord = styleId === 'hormozi_pop' || styleId === 'opus_pill' ? word.toUpperCase() : word;
      const ww = ctx.measureText(displayWord).width;
      if (lines[lines.length - 1].length > 0 && curW + spaceW + ww > maxLineW && lines.length < 2) {
        lines.push([]);
        curW = 0;
      }
      lines[lines.length - 1].push({ text: displayWord, width: ww, idx: i });
      curW += (lines[lines.length - 1].length > 1 ? spaceW : 0) + ww;
    });

    const lineGap = Math.round(baseFs * 1.38);
    const totalBlockH = lines.length * lineGap;
    const maxActualLineW = Math.max(...lines.map((ln) => ln.reduce((acc, it, k) => acc + it.width + (k > 0 ? spaceW : 0), 0)));

    if (styleId === 'apple_minimal' || styleId === 'luxury_silver') {
      const padX = 24; const padY = 14;
      const bx = Math.round((w - maxActualLineW) / 2 - padX);
      const by = Math.round(centerY - totalBlockH / 2 - padY);
      ctx.fillStyle = styleId === 'luxury_silver' ? 'rgba(9,11,18,0.78)' : 'rgba(15,23,42,0.68)';
      rrect(ctx, bx, by, maxActualLineW + padX * 2, totalBlockH + padY * 2, 16);
      ctx.fill();
      if (styleId === 'luxury_silver') {
        ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(226,232,240,0.55)'; ctx.stroke();
      }
    }

    lines.forEach((ln, li) => {
      const lineTotalW = ln.reduce((acc, it, k) => acc + it.width + (k > 0 ? spaceW : 0), 0);
      let cursorX = Math.round((w - lineTotalW) / 2);
      const ly = Math.round(centerY - ((lines.length - 1) * lineGap) / 2 + li * lineGap);

      ln.forEach((item) => {
        const isActive = item.idx === activeInBurst;
        const isSpoken = item.idx < activeInBurst;
        const popLift = isActive ? Math.sin(Math.min(1, wordProg * 1.8) * Math.PI) * 5 : 0;
        const drawY = ly - popLift;

        ctx.save();
        if (styleId === 'opus_pill') {
          if (isActive) {
            ctx.fillStyle = '#10b981';
            rrect(ctx, cursorX - 9, drawY - baseFs * 0.58, item.width + 18, baseFs * 1.16, 12);
            ctx.fill();
          }
          ctx.lineWidth = Math.max(5, Math.round(baseFs * 0.16)); ctx.strokeStyle = '#000'; ctx.lineJoin = 'round';
          ctx.strokeText(item.text, cursorX, drawY);
          ctx.fillStyle = isActive ? '#fff' : (isSpoken ? '#e2e8f0' : 'rgba(255,255,255,0.82)');
          ctx.fillText(item.text, cursorX, drawY);
        } else if (styleId === 'apple_minimal') {
          ctx.fillStyle = isActive ? '#fde047' : (isSpoken ? '#fff' : 'rgba(226,232,240,0.48)');
          ctx.fillText(item.text, cursorX, drawY);
        } else if (styleId === 'luxury_silver') {
          if (isActive) { ctx.shadowColor = 'rgba(241,245,249,0.85)'; ctx.shadowBlur = 14; }
          ctx.fillStyle = isActive ? '#fff' : (isSpoken ? '#e2e8f0' : 'rgba(148,163,184,0.58)');
          ctx.fillText(item.text, cursorX, drawY);
        } else if (styleId === 'neon_viral') {
          ctx.lineWidth = Math.max(4, Math.round(baseFs * 0.13)); ctx.strokeStyle = '#090e1a'; ctx.lineJoin = 'round';
          if (isActive) { ctx.shadowColor = '#e879f9'; ctx.shadowBlur = 22; }
          ctx.strokeText(item.text, cursorX, drawY);
          ctx.fillStyle = isActive ? '#f0abfc' : (isSpoken ? '#38bdf8' : '#fff');
          ctx.fillText(item.text, cursorX, drawY);
        } else {
          ctx.lineWidth = Math.max(6, Math.round(baseFs * 0.18)); ctx.strokeStyle = '#000'; ctx.lineJoin = 'round';
          ctx.shadowColor = 'rgba(0,0,0,0.75)'; ctx.shadowBlur = 10; ctx.shadowOffsetY = 4;
          ctx.strokeText(item.text, cursorX, drawY);
          ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
          ctx.fillStyle = isActive ? '#facc15' : (isSpoken ? '#fff' : 'rgba(241,245,249,0.88)');
          ctx.fillText(item.text, cursorX, drawY);
        }
        ctx.restore();
        cursorX += item.width + spaceW;
      });
    });

    ctx.restore();
  }

  function drawActiveBroll(ctx, w, h, elapsedOut) {
    if (!state.brollEnabled || !Array.isArray(state.brollCues) || !state.brollCues.length) return;
    const cue = state.brollCues.find((c) => c.enabled !== false && elapsedOut >= Number(c.startSec) && elapsedOut <= Number(c.endSec));
    if (!cue || !cue.url) return;

    const img = getCachedImage(cue.url);
    if (!img || !img.complete || img.naturalWidth <= 0) return;

    const st = Number(cue.startSec) || 0;
    const dur = Math.max(0.5, (Number(cue.endSec) || st + 3) - st);
    const localT = elapsedOut - st;
    const enter = easeOutExpo(Math.min(1, localT / 0.35));
    const fadeOut = localT > dur - 0.3 ? Math.max(0, (dur - localT) / 0.3) : 1;
    const mode = cue.mode || state.brollMode || 'pip_top';
    const kenZoom = 1.0 + 0.09 * Math.min(1, localT / dur);

    let bx = 0; let by = 0; let bw = w; let bh = h; let rad = 0;
    if (mode === 'pip_top') {
      bw = Math.round(w * 0.78); bh = Math.round(h * 0.30);
      bx = Math.round((w - bw) / 2); by = Math.round(h * 0.115 - (1 - enter) * 24);
      rad = 20;
    } else if (mode === 'split_top') {
      bw = w; bh = Math.round(h * 0.46); by = Math.round(-(1 - enter) * 35);
    }

    ctx.save();
    ctx.globalAlpha = Math.min(1, localT / 0.22) * fadeOut;

    if (mode === 'pip_top') {
      ctx.shadowColor = 'rgba(0,0,0,0.65)'; ctx.shadowBlur = 26; ctx.shadowOffsetY = 10;
      ctx.fillStyle = '#090e1a'; rrect(ctx, bx, by, bw, bh, rad); ctx.fill();
      ctx.shadowBlur = 0; ctx.shadowOffsetY = 0;
    }

    try {
      ctx.save();
      if (rad > 0) { rrect(ctx, bx, by, bw, bh, rad); ctx.clip(); }
      else { ctx.beginPath(); ctx.rect(bx, by, bw, bh); ctx.clip(); }
      const sc = Math.max(bw / img.naturalWidth, bh / img.naturalHeight) * kenZoom;
      const dw = img.naturalWidth * sc; const dh = img.naturalHeight * sc;
      ctx.drawImage(img, bx + (bw - dw) / 2, by + (bh - dh) / 2, dw, dh);
      ctx.restore();
    } catch (_) {
      ctx.restore();
      return;
    }

    if (mode === 'pip_top') {
      ctx.lineWidth = 2.5; ctx.strokeStyle = 'rgba(56,189,248,0.85)';
      rrect(ctx, bx, by, bw, bh, rad); ctx.stroke();
    } else if (mode === 'split_top') {
      ctx.fillStyle = '#38bdf8'; ctx.fillRect(0, by + bh - 3, w, 4);
    }

    if (cue.title) {
      const label = `🖼️ ${String(cue.title).slice(0, 28)}`;
      const fs = Math.round(w * 0.026);
      ctx.font = `800 ${fs}px system-ui, sans-serif`;
      const tw = ctx.measureText(label).width + 20;
      const lx = bx + 14; const ly = by + bh - fs - 18;
      ctx.fillStyle = 'rgba(9,13,28,0.82)'; rrect(ctx, lx, ly, tw, fs + 12, 8); ctx.fill();
      ctx.fillStyle = '#fde047'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      ctx.fillText(label, lx + 10, ly + (fs + 12) / 2);
    }
    ctx.restore();
  }

  // ================= 3. WATCHDOG THÔNG MINH KHÔNG GHI ĐÈ TIẾN TRÌNH =================
  function computeExactOutputTime(videoEl) {
    const plan = activePlanRef || loadLatestPlanFromCache();
    if (!plan || !Array.isArray(plan.segments) || !plan.segments.length) return videoEl ? (videoEl.currentTime || 0) : 0;
    const segs = plan.segments;
    const idx = Math.min(segs.length - 1, Math.max(0, currentSegIndex));
    let prevDur = 0;
    for (let i = 0; i < idx; i++) {
      prevDur += Math.max(0.1, (segs[i].endSec - segs[i].startSec) / (segs[i].speed || 1));
    }
    const curSeg = segs[idx];
    const local = videoEl ? Math.max(0, ((videoEl.currentTime || curSeg.startSec) - curSeg.startSec) / (curSeg.speed || 1)) : 0;
    return prevDur + local;
  }

  function setWatchdogBanner(show, msgHtml = '') {
    let drawerBar = document.getElementById('accb-drawer-watchdog');
    const progEl = document.getElementById('ac-render-progress');
    if (progEl && !drawerBar) {
      drawerBar = document.createElement('div');
      drawerBar.id = 'accb-drawer-watchdog';
      drawerBar.style.cssText = 'display:none; margin-top:6px; padding:7px 9px; border-radius:8px; background:rgba(120,53,15,0.42); border:1px solid #f59e0b; font-size:11px; color:#fde68a; text-align:center; line-height:1.4;';
      progEl.insertAdjacentElement('afterend', drawerBar);
    }
    const stageBar = document.getElementById('accb-stage-watchdog');

    [drawerBar, stageBar].forEach((bar) => {
      if (!bar) return;
      if (show) {
        bar.innerHTML = msgHtml;
        bar.style.display = 'block';
      } else {
        bar.style.display = 'none';
      }
    });
  }

  function startRenderWatchdog() {
    clearInterval(watchdogTimer);
    setWatchdogBanner(false);
    lastFrameDrawnAt = performance.now();

    watchdogTimer = setInterval(() => {
      const progEl = document.getElementById('ac-render-progress');
      const txt = progEl ? (progEl.textContent || '') : '';
      const isFinished = txt.includes('✓') || txt.includes('Lỗi Render');
      const isActive = !isFinished && (txt.includes('Đang Render') || txt.includes('Phát thử'));

      if (!isActive) {
        setWatchdogBanner(false);
        clearInterval(watchdogTimer);
        return;
      }

      const idleMs = performance.now() - lastFrameDrawnAt;
      if (idleMs < 3000) {
        setWatchdogBanner(false);
      } else if (idleMs > 12000) {
        const hiddenNote = document.hidden
          ? 'Tab trình duyệt đang bị ẩn/thu nhỏ — hãy giữ tab này hiển thị trên màn hình.'
          : 'Khung hình đang chậm giải mã (video nặng hoặc chuẩn codec HEVC). Giữ nguyên tab hoặc bấm F5 tải lại nếu đứng quá 30 giây.';
        setWatchdogBanner(true, `⚠️ <b>Chậm khung hình:</b> ${hiddenNote}`);
      }
    }, 1500);
  }

  function installCanvasAndFetchHooks() {
    if (window.__acCaptionsBrollHooked) return;
    window.__acCaptionsBrollHooked = true;

    const proto = CanvasRenderingContext2D.prototype;
    const origSave = proto.save;
    const origRestore = proto.restore;
    const origDrawImage = proto.drawImage;
    const origFillRect = proto.fillRect;

    proto.save = function () {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') this.__cbDepth = (this.__cbDepth || 0) + 1;
      return origSave.apply(this, arguments);
    };
    proto.fillRect = function () {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') {
        lastFrameDrawnAt = performance.now();
      }
      return origFillRect.apply(this, arguments);
    };
    proto.drawImage = function (img) {
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas' && img && img.tagName === 'VIDEO') {
        this.__cbSawVideo = true;
        this.__cbLastVideo = img;
        lastFrameDrawnAt = performance.now();
      }
      return origDrawImage.apply(this, arguments);
    };
    proto.restore = function () {
      const out = origRestore.apply(this, arguments);
      if (this.canvas && this.canvas.id === 'ac-pro-preview-canvas') {
        this.__cbDepth = Math.max(0, (this.__cbDepth || 1) - 1);
        if (this.__cbDepth === 0 && this.__cbSawVideo) {
          this.__cbSawVideo = false;
          try {
            const elapsed = computeExactOutputTime(this.__cbLastVideo);
            drawActiveBroll(this, this.canvas.width, this.canvas.height, elapsed);
            drawKaraokeCaptions(this, this.canvas.width, this.canvas.height, elapsed);
          } catch (_) {}
        }
      }
      return out;
    };

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const res = await prevFetch(input, init);
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        if (url.includes('autocut-ai-proxy')) {
          const d = await res.clone().json();
          if (d && d.plan && Array.isArray(d.plan.subtitles)) {
            activePlanRef = d.plan;
            customSubOverrides = null;
            renderSubtitleQuickEditor();
          }
        }
      } catch (_) {}
      return res;
    };

    document.addEventListener('click', (e) => {
      if (e.target && e.target.closest && e.target.closest('#ac-btn-play-edl, #ac-btn-export-edl')) {
        currentSegIndex = 0;
        ensureOldStaticSubMuted();
        if (state.centerStage) moveCanvasToCenterStage();
        startRenderWatchdog();
      }
    }, true);
  }

  // ================= 4. TÌM & TỰ ĐỘNG GẮN ẢNH MINH HỌA B-ROLL MIỄN PHÍ (CC0) =================
  function translateQueryToEn(rawQ) {
    const low = String(rawQ || '').toLowerCase().trim();
    for (const [vi, en] of Object.entries(VI_TO_EN)) {
      if (low.includes(vi)) return en;
    }
    return rawQ;
  }

  async function fetchWikimediaImages(query, limit = 6) {
    const enQ = translateQueryToEn(query);
    const apiUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrlimit=${limit + 4}&gsrsearch=${encodeURIComponent(enQ + ' filetype:bitmap')}&prop=imageinfo&iiprop=url|mime|size&iiurlwidth=720&format=json&origin=*`;
    const res = await fetch(apiUrl);
    const data = await res.json();
    const pages = data?.query?.pages ? Object.values(data.query.pages) : [];
    return pages
      .map((p) => {
        const info = p.imageinfo && p.imageinfo[0];
        if (!info) return null;
        const mime = (info.mime || '').toLowerCase();
        if (!mime.startsWith('image/') || mime.includes('svg')) return null;
        const cleanName = String(p.title || '').replace(/^File:/i, '').replace(/\.[^.]+$/, '').replace(/_/g, ' ');
        return { title: cleanName.slice(0, 30), url: info.thumburl || info.url };
      })
      .filter(Boolean)
      .slice(0, limit);
  }

  async function searchBrollOnline() {
    const q = (document.getElementById('accb-broll-q')?.value || '').trim();
    const resBox = document.getElementById('accb-broll-results');
    if (!q || !resBox) return;
    resBox.innerHTML = '<div style="font-size:10.5px; color:#38bdf8; padding:4px 0;">⏳ Đang tìm ảnh minh họa miễn phí...</div>';
    try {
      const items = await fetchWikimediaImages(q, 6);
      if (!items.length) {
        resBox.innerHTML = '<div style="font-size:10.5px; color:#fbbf24;">Không tìm thấy ảnh phù hợp, hãy thử từ khóa khác (VD: chứng khoán, trang sức, cà phê, nhà đẹp).</div>';
        return;
      }
      resBox.innerHTML = `<div style="display:grid; grid-template-columns:repeat(3,1fr); gap:5px; margin-top:5px;">
        ${items.map((it, idx) => `
          <div data-pick-broll="${idx}" style="cursor:pointer; background:#090e1a; border:1px solid #334155; border-radius:7px; overflow:hidden; text-align:center;" title="Bấm để thêm vào Video">
            <img src="${escHtml(it.url)}" crossorigin="anonymous" style="width:100%; height:56px; object-fit:cover; display:block;" />
            <div style="font-size:9px; color:#38bdf8; font-weight:700; padding:2px 4px;">+ Thêm ảnh</div>
          </div>
        `).join('')}
      </div>`;

      resBox.querySelectorAll('[data-pick-broll]').forEach((card) => {
        card.onclick = () => {
          const it = items[Number(card.getAttribute('data-pick-broll'))];
          if (!it) return;
          const lastEnd = state.brollCues.reduce((m, c) => Math.max(m, Number(c.endSec) || 0), 0);
          const st = Number((lastEnd > 0 ? lastEnd + 0.8 : 2.0).toFixed(1));
          state.brollCues.push({ id: 'br_' + Date.now(), startSec: st, endSec: st + 3.5, title: q.slice(0, 26), url: it.url, mode: state.brollMode, enabled: true });
          getCachedImage(it.url);
          saveState(true);
        };
      });
    } catch (err) {
      resBox.innerHTML = `<div style="font-size:10.5px; color:#f87171;">⚠️ ${escHtml(err.message)}</div>`;
    }
  }

  async function autoPopulateBrollFromScript() {
    const subs = getWorkingSubtitles();
    const plan = activePlanRef || loadLatestPlanFromCache();
    const topic = (plan?.detectedGenre || subs.map((s) => s.text).join(' ')).trim();
    if (!topic) { alert('Hãy chạy Quét & Tự Dựng trước để AI đọc chủ đề lời thoại!'); return; }

    const stEl = document.getElementById('accb-auto-broll-st');
    if (stEl) stEl.textContent = '⏳ Đang tự tìm ảnh minh họa khớp nội dung lời nói...';
    try {
      const photos = await fetchWikimediaImages(topic.slice(0, 40), 3);
      if (!photos.length) throw new Error('Không tìm thấy ảnh minh họa tự động cho chủ đề này.');
      const totalDur = subs.length ? Math.max(...subs.map((s) => Number(s.endSec) || 5)) : 18;
      const step = totalDur / (photos.length + 1);
      photos.forEach((p, idx) => {
        const st = Number((step * (idx + 0.6)).toFixed(1));
        state.brollCues.push({ id: 'br_' + Date.now() + '_' + idx, startSec: st, endSec: Number((st + 3.5).toFixed(1)), title: p.title, url: p.url, mode: state.brollMode, enabled: true });
        getCachedImage(p.url);
      });
      saveState(true);
      if (stEl) stEl.innerHTML = `<span style="color:#4ade80;">✓ Đã tự gắn ${photos.length} ảnh minh họa B-Roll vào các mốc trên video!</span>`;
    } catch (err) {
      if (stEl) stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    }
  }

  // ================= 5. GIAO DIỆN QUẢN LÝ PHỤ ĐỀ KARAOKE & B-ROLL =================
  function renderSubtitleQuickEditor() {
    const box = document.getElementById('accb-subs-editor');
    if (!box) return;
    const subs = getWorkingSubtitles();
    if (!subs.length) {
      box.innerHTML = '<div style="font-size:10px; color:#94a3b8;">Chưa có phụ đề. Chạy dựng video xong, toàn bộ câu phụ đề sẽ hiện tại đây để bạn sửa chữ.</div>';
      return;
    }
    box.innerHTML = `
      <div style="font-size:10px; font-weight:800; color:#fbbf24; margin-bottom:4px;">✏️ SỬA NHANH CHỮ PHỤ ĐỀ (${subs.length} câu):</div>
      <div style="max-height:135px; overflow-y:auto; padding-right:2px;">
        ${subs.map((s, i) => `
          <div style="display:flex; gap:4px; align-items:center; margin-bottom:4px;">
            <span style="font-size:9.5px; color:#38bdf8; min-width:56px;">${Number(s.startSec).toFixed(1)}→${Number(s.endSec).toFixed(1)}s</span>
            <input class="acp-inp" data-sub-edit="${i}" value="${escHtml(s.text)}" style="padding:3px 6px; font-size:10.5px;" />
          </div>
        `).join('')}
      </div>
    `;
    box.querySelectorAll('[data-sub-edit]').forEach((inp) => {
      inp.onchange = () => {
        if (!customSubOverrides) customSubOverrides = JSON.parse(JSON.stringify(subs));
        const idx = Number(inp.dataset.subEdit);
        if (customSubOverrides[idx]) customSubOverrides[idx].text = inp.value.trim();
      };
    });
  }

  function renderBrollCuesList() {
    const box = document.getElementById('accb-broll-list');
    if (!box) return;
    if (!state.brollCues.length) { box.innerHTML = ''; return; }
    box.innerHTML = state.brollCues.map((c, idx) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:5px; background:#090e1a; border:1px solid #263452; border-radius:7px; padding:4px 7px; margin-top:4px; font-size:10.5px;">
        <img src="${escHtml(c.url)}" style="width:28px; height:28px; object-fit:cover; border-radius:4px;" />
        <span style="flex:1; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escHtml(c.title || 'Ảnh minh họa')}</span>
        <input type="number" step="0.5" data-br-st="${idx}" value="${c.startSec}" style="width:42px; background:#0f172a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 3px; font-size:10px;" />
        <span>→</span>
        <input type="number" step="0.5" data-br-en="${idx}" value="${c.endSec}" style="width:42px; background:#0f172a; border:1px solid #334155; color:#fde047; border-radius:4px; padding:1px 3px; font-size:10px;" />
        <button type="button" class="acp-btn" data-br-del="${idx}" style="padding:1px 5px; font-size:10px; background:#7f1d1d;">✕</button>
      </div>
    `).join('');

    box.querySelectorAll('[data-br-st]').forEach((el) => { el.onchange = () => { state.brollCues[Number(el.dataset.brSt)].startSec = Number(el.value) || 0; saveState(true); }; });
    box.querySelectorAll('[data-br-en]').forEach((el) => { el.onchange = () => { state.brollCues[Number(el.dataset.brEn)].endSec = Number(el.value) || 3; saveState(true); }; });
    box.querySelectorAll('[data-br-del]').forEach((el) => { el.onclick = () => { state.brollCues.splice(Number(el.dataset.brDel), 1); saveState(true); }; });
  }

  function syncUIWithState() {
    const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = v; };
    const setC = (id, v) => { const e = document.getElementById(id); if (e) e.checked = Boolean(v); };
    setC('accb-stage-chk', state.centerStage);
    setC('accb-kar-chk', state.karaokeEnabled);
    setV('accb-style-sel', state.styleId);
    setV('accb-y-rng', state.yPct);
    setV('accb-sz-rng', state.sizePct);
    setV('accb-bmode-sel', state.brollMode);
    const yl = document.getElementById('accb-y-lbl'); if (yl) yl.textContent = state.yPct + '%';
    const sl = document.getElementById('accb-sz-lbl'); if (sl) sl.textContent = state.sizePct + '%';
    updateToggleControlsUI();
    renderSubtitleQuickEditor();
    renderBrollCuesList();
  }

  function mountUIAndObserver() {
    const tabAuto = document.getElementById('ac-tab-auto');
    const autoResult = document.getElementById('ac-auto-result');
    if (!tabAuto || !autoResult || document.getElementById('accb-card')) return false;

    mountFloatingStageToggle();

    const card = document.createElement('div');
    card.id = 'accb-card';
    card.style.cssText = 'background:#10192e; border:1px solid #8b5cf6; border-radius:12px; padding:11px; margin-bottom:11px;';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
        <span style="font-size:11px; font-weight:800; color:#c4b5fd; text-transform:uppercase;">🎤 Phụ Đề Karaoke Từng Từ & Ảnh B-Roll</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v2.1 Anti-Freeze</span>
      </div>

      <label style="display:flex; align-items:center; gap:6px; font-size:11px; color:#38bdf8; font-weight:700; cursor:pointer; margin-bottom:5px;">
        <input type="checkbox" id="accb-stage-chk" checked />
        🖥️ Bật bảng mẫu Xem Thử Video ở chính giữa màn hình
      </label>

      <label style="display:flex; align-items:center; gap:6px; font-size:11px; color:#e2e8f0; cursor:pointer; margin-bottom:6px;">
        <input type="checkbox" id="accb-kar-chk" checked />
        Bật phụ đề Karaoke nhảy sáng từng từ đang nói
      </label>

      <select id="accb-style-sel" class="acp-sel" style="margin-bottom:6px; font-size:11px;">
        ${CAPTION_STYLES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}
      </select>

      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:10.5px; color:#cbd5e1; margin-bottom:7px;">
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Độ cao chữ:</span><b id="accb-y-lbl">62%</b></div>
          <input type="range" id="accb-y-rng" min="42" max="84" value="62" style="width:100%;" />
        </div>
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Cỡ chữ:</span><b id="accb-sz-lbl">100%</b></div>
          <input type="range" id="accb-sz-rng" min="75" max="135" value="100" style="width:100%;" />
        </div>
      </div>

      <div id="accb-subs-editor" style="margin-bottom:8px;"></div>

      <div style="padding-top:7px; border-top:1px solid #23304d;">
        <div style="font-size:10.5px; font-weight:800; color:#38bdf8; margin-bottom:5px;">🖼️ ẢNH MINH HỌA B-ROLL MIỄN PHÍ (KEN BURNS ZOOM)</div>
        <select id="accb-bmode-sel" class="acp-sel" style="margin-bottom:5px; font-size:11px;">
          ${BROLL_MODES.map((m) => `<option value="${m.id}">${m.label}</option>`).join('')}
        </select>
        <div style="display:flex; gap:5px; margin-bottom:5px;">
          <input id="accb-broll-q" class="acp-inp" placeholder="Tìm ảnh miễn phí (chứng khoán, bạc, cà phê)..." style="flex:1; padding:5px 8px; font-size:11px;" />
          <button type="button" class="acp-btn acp-btn-main" id="accb-broll-find" style="padding:5px 9px; font-size:11px;">Tìm</button>
        </div>
        <input type="file" id="accb-broll-local" accept="image/*" multiple style="display:none;" />
        <div style="display:flex; gap:5px;">
          <button type="button" class="acp-btn acp-btn-green" id="accb-broll-auto" style="flex:1; font-size:10.5px; padding:5px 7px;">✨ Tự Gắn Ảnh Theo Lời Thoại</button>
          <button type="button" class="acp-btn" id="accb-broll-up" style="font-size:10.5px; padding:5px 8px;">📂 Ảnh Máy</button>
        </div>
        <div id="accb-auto-broll-st" style="font-size:10.5px; margin-top:4px;"></div>
        <div id="accb-broll-results"></div>
        <div id="accb-broll-list"></div>
      </div>
    `;

    const mdCard = document.getElementById('acmd-card');
    if (mdCard && mdCard.nextSibling) tabAuto.insertBefore(card, mdCard.nextSibling);
    else tabAuto.prepend(card);

    document.getElementById('accb-stage-chk').onchange = (e) => setCenterStageOpen(e.target.checked, true);
    document.getElementById('accb-kar-chk').onchange = (e) => {
      state.karaokeEnabled = e.target.checked;
      ensureOldStaticSubMuted();
      saveState(true);
    };
    document.getElementById('accb-style-sel').onchange = (e) => { state.styleId = e.target.value; saveState(true); };
    document.getElementById('accb-y-rng').oninput = (e) => {
      state.yPct = Number(e.target.value);
      document.getElementById('accb-y-lbl').textContent = state.yPct + '%';
    };
    document.getElementById('accb-y-rng').onchange = () => saveState(true);
    document.getElementById('accb-sz-rng').oninput = (e) => {
      state.sizePct = Number(e.target.value);
      document.getElementById('accb-sz-lbl').textContent = state.sizePct + '%';
    };
    document.getElementById('accb-sz-rng').onchange = () => saveState(true);
    document.getElementById('accb-bmode-sel').onchange = (e) => { state.brollMode = e.target.value; saveState(true); };
    document.getElementById('accb-broll-find').onclick = searchBrollOnline;
    document.getElementById('accb-broll-q').onkeydown = (e) => { if (e.key === 'Enter') searchBrollOnline(); };
    document.getElementById('accb-broll-auto').onclick = autoPopulateBrollFromScript;
    document.getElementById('accb-broll-up').onclick = () => document.getElementById('accb-broll-local').click();
    document.getElementById('accb-broll-local').onchange = (e) => {
      Array.from(e.target.files || []).slice(0, 6).forEach((f) => {
        const url = URL.createObjectURL(f);
        const lastEnd = state.brollCues.reduce((m, c) => Math.max(m, Number(c.endSec) || 0), 0);
        const st = Number((lastEnd > 0 ? lastEnd + 0.8 : 2.0).toFixed(1));
        state.brollCues.push({ id: 'brl_' + Date.now() + Math.random(), startSec: st, endSec: st + 3.5, title: f.name.replace(/\.[^.]+$/, ''), url, isLocal: true, mode: state.brollMode, enabled: true });
        getCachedImage(url);
      });
      renderBrollCuesList();
      e.target.value = '';
    };

    const obs = new MutationObserver(() => {
      const cnv = document.getElementById('ac-pro-preview-canvas');
      if (cnv && state.centerStage && cnv.parentElement && cnv.parentElement.id !== 'accb-stage-canvas-wrap') {
        moveCanvasToCenterStage();
        renderSubtitleQuickEditor();
      }
      const progEl = document.getElementById('ac-render-progress');
      if (progEl && !progressObs) {
        progressObs = new MutationObserver(() => {
          const txt = progEl.textContent || '';
          const m = txt.match(/cảnh\s+(\d+)\s*\/\s*(\d+)/i);
          if (m) currentSegIndex = Math.max(0, parseInt(m[1], 10) - 1);
          const mirror = document.getElementById('accb-stage-status');
          if (mirror) mirror.innerHTML = progEl.innerHTML;
          if (txt.includes('✓') || txt.includes('Lỗi Render')) setWatchdogBanner(false);
        });
        progressObs.observe(progEl, { childList: true, characterData: true, subtree: true });
      }
    });
    obs.observe(autoResult, { childList: true, subtree: true });

    syncUIWithState();
    pullStateFromCloud();
    return true;
  }

  installAntiFreezeRescue();
  installCanvasAndFetchHooks();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (mountUIAndObserver() || tries > 60) clearInterval(bootTimer);
  }, 250);
})();
