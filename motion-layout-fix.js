/**
 * AutoCut Studio AI — Patch Phần 3: Motion Graphics Anti-Face-Overlap & Anti-Truncate Layout
 * Đưa 10 khối Motion Graphics ra khỏi khuôn mặt, thu gọn thẩm mỹ & chặn cắt cụt chữ giữa từ.
 * CÁCH LY 100%: Cắm ngay sau motion-director.js trong index.html, không sửa các tệp cũ.
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_motion_layout_fix_v1';

  const PRESETS = {
    below_subs: { label: '🎯 Dưới Phụ Đề — Né mặt 100% (Khuyên dùng)', yPct: 77, xPct: 50, scalePct: 68 },
    top_header: { label: '⬆️ Sát Mép Trên — Trên đỉnh đầu (Gọn 64%)',    yPct: 14, xPct: 50, scalePct: 64 },
    corner_tl:  { label: '📌 Góc Trên Trái Mini (Thu gọn 54%)',          yPct: 16, xPct: 33, scalePct: 54 }
  };

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') {
        return { enabled: true, preset: 'below_subs', yPct: 77, xPct: 50, scalePct: 68, ...s };
      }
    } catch (_) {}
    return { enabled: true, preset: 'below_subs', yPct: 77, xPct: 50, scalePct: 68 };
  }

  let cfg = loadCfg();
  function saveCfg() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  // ================= 1. RÚT GỌN CÂU ĐÚNG RANH GIỚI TỪ (CHỐNG CẮT CỤT "ngón c") =================
  function fitPhraseClean(text, maxChars) {
    const clean = String(text || '').replace(/\s+/g, ' ').trim();
    if (!clean || clean.length <= maxChars) return clean;

    // Ưu tiên cắt tại dấu phẩy / gạch ngang / dấu chấm nếu nằm gọn trong ngưỡng
    const punctIdx = Math.max(
      clean.lastIndexOf(',', maxChars),
      clean.lastIndexOf(' - ', maxChars),
      clean.lastIndexOf(':', maxChars),
      clean.lastIndexOf(';', maxChars)
    );
    if (punctIdx >= Math.floor(maxChars * 0.55)) {
      return clean.slice(0, punctIdx).trim();
    }

    // Cắt lùi về khoảng trắng gần nhất để không bao giờ chém đôi chữ
    const spIdx = clean.lastIndexOf(' ', maxChars);
    if (spIdx >= Math.floor(maxChars * 0.45)) {
      return clean.slice(0, spIdx).replace(/[,;:\-–]+$/, '').trim();
    }
    return clean.slice(0, maxChars).trim();
  }

  function sanitizeMotionCues(cues) {
    if (!Array.isArray(cues) || !cues.length) return [];
    const sorted = cues
      .filter((c) => c && typeof c === 'object')
      .map((c) => ({ ...c }))
      .sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));

    const out = [];
    let lastEnd = 0.2;

    for (const c of sorted) {
      // Thẻ đầu tiên xuất hiện từ >= 1.2s để 1 giây đầu mở mặt nhân vật rõ nét; các thẻ cách nhau >= 0.9s
      let st = Math.max(out.length === 0 ? 1.2 : lastEnd + 0.9, Number(c.startSec) || 1.2);
      const rawDur = Math.max(2.6, Math.min(5.2, (Number(c.endSec) || st + 3.6) - (Number(c.startSec) || 0)));
      let en = Number((st + rawDur).toFixed(2));
      st = Number(st.toFixed(2));

      // Khóa toàn bộ về position="top" để phép dịch chuyển tọa độ trên Canvas luôn đồng nhất
      c.startSec = st;
      c.endSec = en;
      c.position = 'top';

      if (c.title) c.title = fitPhraseClean(c.title, 22);
      if (c.subtitle) c.subtitle = fitPhraseClean(c.subtitle, 24);
      if (c.badge) c.badge = fitPhraseClean(c.badge, 18);
      if (c.suffix) c.suffix = fitPhraseClean(c.suffix, 12);
      if (c.quote) c.quote = fitPhraseClean(c.quote, 46);
      if (c.leftTitle) c.leftTitle = fitPhraseClean(c.leftTitle, 14);
      if (c.rightTitle) c.rightTitle = fitPhraseClean(c.rightTitle, 14);

      if (Array.isArray(c.items)) {
        c.items = c.items.slice(0, 3).map((it) => {
          if (typeof it === 'string') return fitPhraseClean(it, 21);
          if (it && typeof it === 'object') {
            return {
              ...it,
              app: fitPhraseClean(it.app || '', 14),
              title: fitPhraseClean(it.title || '', 22),
              time: fitPhraseClean(it.time || '', 10)
            };
          }
          return it;
        });
      }
      if (Array.isArray(c.leftItems)) c.leftItems = c.leftItems.slice(0, 3).map((x) => fitPhraseClean(x, 15));
      if (Array.isArray(c.rightItems)) c.rightItems = c.rightItems.slice(0, 3).map((x) => fitPhraseClean(x, 15));
      if (Array.isArray(c.nodes)) c.nodes = c.nodes.slice(0, 3).map((x) => fitPhraseClean(x, 12));
      if (Array.isArray(c.tags)) c.tags = c.tags.slice(0, 2).map((x) => fitPhraseClean(x, 14));
      if (Array.isArray(c.chartLabels)) c.chartLabels = c.chartLabels.slice(0, 4).map((x) => fitPhraseClean(x, 10));

      out.push(c);
      lastEnd = en;
    }
    return out;
  }

  // ================= 2. CAN THIỆP CANVAS: DỊCH CHUYỂN & THU GỌN ĐÚNG LỚP MOTION GRAPHICS =================
  function applyMotionSafeTransform(ctx) {
    const w = ctx.canvas.width || 720;
    const h = ctx.canvas.height || 1280;
    const isLandscape = w > h;

    const sc = Math.min(1.0, Math.max(0.45, (Number(cfg.scalePct) || 68) / 100));
    // Vùng mặc định motion-director.js hay vẽ thẻ ở 9:16 là tâm dọc ~23.5% chiều cao
    const srcCenterX = w * 0.5;
    const srcCenterY = isLandscape ? h * 0.28 : h * 0.235;

    const dstCenterX = isLandscape
      ? w * 0.24
      : w * (Math.min(72, Math.max(28, Number(cfg.xPct) || 50)) / 100);
    const dstCenterY = isLandscape
      ? h * 0.28
      : h * (Math.min(84, Math.max(10, Number(cfg.yPct) || 77)) / 100);

    const tx = dstCenterX - srcCenterX * sc;
    const ty = dstCenterY - srcCenterY * sc;
    ctx.translate(tx, ty);
    ctx.scale(sc, sc);
  }

  function installCanvasMotionLayoutHook() {
    if (window.__acMotionLayoutHooked) return;
    window.__acMotionLayoutHooked = true;

    const proto = CanvasRenderingContext2D.prototype;
    const prevSave = proto.save;
    const prevRestore = proto.restore;
    const prevDrawImage = proto.drawImage;
    const prevFillText = proto.fillText;

    proto.save = function () {
      const isMain = this.canvas && this.canvas.id === 'ac-pro-preview-canvas';
      if (isMain && this.__mlfInMotionPass) {
        const out = prevSave.apply(this, arguments);
        if ((this.__mlfMotionLevel || 0) === 0 && cfg.enabled) {
          applyMotionSafeTransform(this);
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
          try {
            return prevRestore.apply(this, arguments);
          } finally {
            this.__mlfInMotionPass = false;
            this.__mlfMotionLevel = 0;
          }
        }
      }
      return prevRestore.apply(this, arguments);
    };

    // Chống tràn viền ngang cho mọi dòng chữ nằm trong thẻ Motion Graphics
    proto.fillText = function (text, x, y, maxWidth) {
      if (cfg.enabled && this.__mlfInMotionPass && this.canvas && this.canvas.id === 'ac-pro-preview-canvas' && typeof text === 'string' && text.length > 0) {
        const w = this.canvas.width || 720;
        const align = this.textAlign || 'start';
        const avail = align === 'center'
          ? w * 0.78
          : (align === 'right' || align === 'end' ? Math.max(80, x - w * 0.1) : Math.max(80, w * 0.87 - x));
        const safeW = typeof maxWidth === 'number' ? Math.min(maxWidth, avail) : avail;
        return prevFillText.call(this, text, x, y, safeW);
      }
      return prevFillText.apply(this, arguments);
    };
  }

  // ================= 3. CAN THIỆP FETCH: NHẮC AI VIẾT NGẮN & LÀM SẠCH MOTION CUES =================
  function installMotionFetchSanitizer() {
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
        const brevityRule = '[BỐ CỤC CHỐNG CHE MẶT & CHỐNG CẮT CHỮ]: Mọi tiêu đề tối đa 20 ký tự, mỗi mục trong items/leftItems/rightItems tối đa 19 ký tự (3-4 từ ngắn gọn đủ nghĩa, không viết câu dài), tối đa 3 mục/thẻ, chọn 3-6 motionCues giãn cách thoáng, đặt position="top", tắt titleCard và lowerThird.';
        payload.userHint = payload.userHint ? `${payload.userHint}\n${brevityRule}` : brevityRule;
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await prevFetch(input, init);
      if (!cfg.enabled || !res.ok || payload?.action !== 'motion_director_plan') return res;

      try {
        const data = await res.clone().json();
        if (data && data.ok) {
          if (Array.isArray(data.motionCues)) {
            data.motionCues = sanitizeMotionCues(data.motionCues);
          }
          if (data.plan) {
            if (Array.isArray(data.plan.motionCues)) {
              data.plan.motionCues = data.motionCues || sanitizeMotionCues(data.plan.motionCues);
            }
            // Tắt thẻ chữ mẫu & bảng tên cũ khi dùng Motion Skills để không đè nhau
            data.plan.titleCard = { enabled: false, durationSec: 0, headline: '', subline: '' };
            data.plan.lowerThird = { enabled: false, startSec: 0, endSec: 0, title: '', subtitle: '' };
          }
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        }
      } catch (_) {}
      return res;
    };
  }

  // ================= 4. THANH ĐIỀU CHỈNH VỊ TRÍ & CỠ KHUNG TRONG THẺ MOTION SKILLS (BƯỚC 3) =================
  function mountLayoutControls() {
    const mdCard = document.getElementById('acmd-card');
    if (!mdCard || document.getElementById('acmlf-box')) return false;

    const box = document.createElement('div');
    box.id = 'acmlf-box';
    box.style.cssText = 'margin:7px 0; padding:8px 9px; border-radius:9px; background:#091426; border:1px solid #0ea5e9;';
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
        <label style="display:flex; align-items:center; gap:6px; font-size:11px; font-weight:800; color:#38bdf8; cursor:pointer;">
          <input type="checkbox" id="acmlf-en" ${cfg.enabled ? 'checked' : ''} />
          🛡️ Chống che mặt & chống cắt cụt chữ Motion
        </label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">Phần 3</span>
      </div>
      <select id="acmlf-preset" class="acp-sel" style="margin-bottom:6px; font-size:11px;">
        ${Object.entries(PRESETS).map(([k, v]) => `<option value="${k}" ${cfg.preset === k ? 'selected' : ''}>${v.label}</option>`).join('')}
      </select>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; font-size:10.5px; color:#cbd5e1;">
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Vị trí dọc (Y):</span><b id="acmlf-y-lbl">${cfg.yPct}%</b></div>
          <input type="range" id="acmlf-y" min="10" max="84" value="${cfg.yPct}" style="width:100%;" />
        </div>
        <div>
          <div style="display:flex; justify-content:space-between;"><span>Cỡ khung Motion:</span><b id="acmlf-sc-lbl">${cfg.scalePct}%</b></div>
          <input type="range" id="acmlf-sc" min="48" max="95" value="${cfg.scalePct}" style="width:100%;" />
        </div>
      </div>
    `;

    // Gắn gọn ngay bên dưới dòng chọn Theme trong thẻ Claude Motion Skills v2
    const firstSel = mdCard.querySelector('select');
    if (firstSel) firstSel.insertAdjacentElement('afterend', box);
    else mdCard.prepend(box);

    document.getElementById('acmlf-en').onchange = (e) => { cfg.enabled = e.target.checked; saveCfg(); };
    document.getElementById('acmlf-preset').onchange = (e) => {
      const p = PRESETS[e.target.value];
      if (!p) return;
      cfg.preset = e.target.value;
      cfg.yPct = p.yPct;
      cfg.xPct = p.xPct;
      cfg.scalePct = p.scalePct;
      document.getElementById('acmlf-y').value = cfg.yPct;
      document.getElementById('acmlf-sc').value = cfg.scalePct;
      document.getElementById('acmlf-y-lbl').textContent = cfg.yPct + '%';
      document.getElementById('acmlf-sc-lbl').textContent = cfg.scalePct + '%';
      saveCfg();
    };
    document.getElementById('acmlf-y').oninput = (e) => {
      cfg.yPct = Number(e.target.value);
      document.getElementById('acmlf-y-lbl').textContent = cfg.yPct + '%';
    };
    document.getElementById('acmlf-y').onchange = saveCfg;
    document.getElementById('acmlf-sc').oninput = (e) => {
      cfg.scalePct = Number(e.target.value);
      document.getElementById('acmlf-sc-lbl').textContent = cfg.scalePct + '%';
    };
    document.getElementById('acmlf-sc').onchange = saveCfg;
    return true;
  }

  installCanvasMotionLayoutHook();
  installMotionFetchSanitizer();

  let tries = 0;
  const boot = setInterval(() => {
    if (mountLayoutControls() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
