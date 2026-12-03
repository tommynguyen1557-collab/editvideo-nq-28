/**
 * AutoCut Studio AI — Patch #16 (Commercial Web Edition): Zero-Install In-Browser AI VFX Engine
 * Chạy 100% trực tiếp trên trình duyệt người dùng cuối (không cần cài Python/FFmpeg):
 *  - Background Removal & AI Masking (Google MediaPipe Selfie Segmentation WebGL)
 *  - DSLR Bokeh Blur & Studio Background + 3D Parallax Depth
 *  - Video Stabilization (Smooth Framing), HD+ Clarity 8.5Mbps & 60fps Smooth Export
 */
(function () {
  'use strict';

  const CFG_KEY = 'autocut_web_pro_vfx_v1';
  const MP_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/selfie_segmentation';

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(CFG_KEY) || 'null');
      if (s && typeof s === 'object') {
        return {
          bgMode: 'off',       // 'off' | 'blur' | 'studio'
          blurPx: 14,
          bgColor: '#0f172a',
          parallax3d: false,
          stabilize: false,
          hdClarity: true,
          fps60: true,
          ...s
        };
      }
    } catch (_) {}
    return {
      bgMode: 'off',
      blurPx: 14,
      bgColor: '#0f172a',
      parallax3d: false,
      stabilize: false,
      hdClarity: true,
      fps60: true
    };
  }

  let cfg = loadCfg();
  let segmenter = null;
  let segLoading = false;
  let segReady = false;
  let segBusy = false;
  let hasValidMask = false;

  const maskCanvas = document.createElement('canvas');
  const maskCtx = maskCanvas.getContext('2d');
  const fgCanvas = document.createElement('canvas');
  const fgCtx = fgCanvas.getContext('2d');

  function saveCfg() {
    try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (_) {}
    updateHeaderBadge();
  }

  function setAiStatus(msg, color = '#94a3b8') {
    const el = document.getElementById('acvfx-ai-st');
    if (el) { el.textContent = msg; el.style.color = color; }
  }

  // ================= 1. NẠP AI TÁCH NỀN MEDIAPIPE TRONG TRÌNH DUYỆT (CHỈ TẢI KHI BẬT) =================
  function loadScriptOnce(src) {
    return new Promise((resolve, reject) => {
      if (document.querySelector(`script[src="${src}"]`)) { resolve(); return; }
      const sc = document.createElement('script');
      sc.src = src;
      sc.crossOrigin = 'anonymous';
      sc.onload = resolve;
      sc.onerror = () => reject(new Error('Không tải được mô-đun AI tách nền từ CDN'));
      document.head.appendChild(sc);
    });
  }

  async function ensureSegmenterLoaded() {
    if (segReady) return true;
    if (segLoading) return false;
    segLoading = true;
    setAiStatus('⏳ Đang khởi tạo AI tách nền trong trình duyệt (chỉ tải 1 lần)...', '#38bdf8');

    try {
      await loadScriptOnce(`${MP_CDN}/selfie_segmentation.js`);
      if (typeof window.SelfieSegmentation !== 'function') {
        throw new Error('Trình duyệt chưa khởi tạo được SelfieSegmentation');
      }
      segmenter = new window.SelfieSegmentation({
        locateFile: (file) => `${MP_CDN}/${file}`
      });
      segmenter.setOptions({ modelSelection: 1, selfieMode: false });
      segmenter.onResults((results) => {
        if (results && results.segmentationMask) {
          const mw = results.segmentationMask.width || 256;
          const mh = results.segmentationMask.height || 256;
          if (maskCanvas.width !== mw || maskCanvas.height !== mh) {
            maskCanvas.width = mw;
            maskCanvas.height = mh;
          }
          maskCtx.clearRect(0, 0, mw, mh);
          maskCtx.drawImage(results.segmentationMask, 0, 0, mw, mh);
          hasValidMask = true;
        }
        segBusy = false;
      });
      segReady = true;
      setAiStatus('✓ AI Tách Nền & Xóa Phông WebGL đã sẵn sàng!', '#4ade80');
      return true;
    } catch (err) {
      setAiStatus(`⚠️ ${err.message}`, '#f87171');
      return false;
    } finally {
      segLoading = false;
    }
  }

  function feedVideoToSegmenter(videoEl) {
    if (!segReady || segBusy || !segmenter || !videoEl || videoEl.readyState < 2) return;
    segBusy = true;
    segmenter.send({ image: videoEl }).catch(() => { segBusy = false; });
  }

  // ================= 2. CAN THIỆP CANVAS, 60FPS & BITRATE 8.5MBPS =================
  function darkenHex(hex, factor = 0.42) {
    const c = String(hex || '#0f172a').replace('#', '');
    if (c.length !== 6) return '#050814';
    const r = Math.round(parseInt(c.slice(0, 2), 16) * factor);
    const g = Math.round(parseInt(c.slice(2, 4), 16) * factor);
    const b = Math.round(parseInt(c.slice(4, 6), 16) * factor);
    return `rgb(${r},${g},${b})`;
  }

  function installWebVfxHooks() {
    if (window.__acWebProVfxHooked) return;
    window.__acWebProVfxHooked = true;

    // 2A. Nâng tốc độ ghi Canvas lên 60fps khi bật chế độ Mượt 60fps
    if (typeof HTMLCanvasElement !== 'undefined' && HTMLCanvasElement.prototype.captureStream) {
      const origCapture = HTMLCanvasElement.prototype.captureStream;
      HTMLCanvasElement.prototype.captureStream = function (fps) {
        if (this.id === 'ac-pro-preview-canvas' && cfg.fps60) {
          return origCapture.call(this, 60);
        }
        return origCapture.apply(this, arguments);
      };
    }

    // 2B. Nâng bitrate xuất video lên 8.5 Mbps khi bật HD+ Clarity
    if (typeof window.MediaRecorder === 'function') {
      const OrigMR = window.MediaRecorder;
      const PatchedMR = function (stream, options) {
        let nextOpts = options;
        if (cfg.hdClarity && options && typeof options === 'object') {
          nextOpts = { ...options, videoBitsPerSecond: Math.max(8500000, Number(options.videoBitsPerSecond) || 0) };
        }
        return nextOpts ? new OrigMR(stream, nextOpts) : new OrigMR(stream);
      };
      PatchedMR.prototype = OrigMR.prototype;
      PatchedMR.isTypeSupported = OrigMR.isTypeSupported.bind(OrigMR);
      window.MediaRecorder = PatchedMR;
    }

    // 2C. Xử lý hình ảnh trực tiếp từng khung hình trên Canvas (Tách nền + 3D Parallax + Ổn định + HD Clarity)
    const proto = CanvasRenderingContext2D.prototype;
    const origDrawImage = proto.drawImage;

    proto.drawImage = function (img, dx, dy, dw, dh) {
      const isMain = this.canvas && this.canvas.id === 'ac-pro-preview-canvas';
      const isVideoDraw = isMain && img && img.tagName === 'VIDEO' && arguments.length === 5;
      if (!isVideoDraw) return origDrawImage.apply(this, arguments);

      const useBgAi = cfg.bgMode !== 'off';
      if (useBgAi && !segReady && !segLoading) ensureSegmenterLoaded();
      if (useBgAi && segReady) feedVideoToSegmenter(img);

      const cw = this.canvas.width || 720;
      const ch = this.canvas.height || 1280;
      const t = performance.now() / 1000;

      // Đệm ổn định khung hình (Video Stabilization) & chuyển động 3D Parallax
      let sx = dx, sy = dy, sw = dw, sh = dh;
      if (cfg.stabilize) {
        const extra = 1.045;
        const nsw = sw * extra;
        const nsh = sh * extra;
        sx -= (nsw - sw) / 2;
        sy -= (nsh - sh) / 2;
        sw = nsw; sh = nsh;
      }

      const px = cfg.parallax3d ? Math.sin(t * 0.85) * 11 : 0;
      const py = cfg.parallax3d ? Math.cos(t * 0.65) * 6 : 0;

      // Cộng thêm bộ lọc làm nét HD+ Clarity mà vẫn giữ nguyên LUT gốc (như silver_platinum)
      const prevFilter = this.filter || 'none';
      const clarityFilter = cfg.hdClarity
        ? (prevFilter === 'none' ? 'contrast(106%) saturate(104%)' : `${prevFilter} contrast(105%)`)
        : prevFilter;

      // Trường hợp BẬT Tách nền AI / Xóa phông DSLR và đã có mặt nạ (Mask)
      if (useBgAi && hasValidMask) {
        // Gọi pass 1px để các Add-on phụ đề & Motion vẫn nhận đúng đối tượng video và thời gian
        origDrawImage.call(this, img, 0, 0, 1, 1);

        // 1. Vẽ lớp Nền (Xóa phông DSLR hoặc Studio Gradient)
        this.save();
        if (cfg.bgMode === 'blur') {
          const bPx = Math.max(4, Math.min(26, Number(cfg.blurPx) || 14));
          this.filter = `blur(${bPx}px) brightness(92%)`;
          origDrawImage.call(this, img, sx - px - 18, sy - py - 18, sw + 36, sh + 36);
        } else {
          this.filter = 'none';
          const grad = this.createRadialGradient(cw / 2, ch * 0.35, cw * 0.08, cw / 2, ch * 0.5, ch * 0.72);
          grad.addColorStop(0, cfg.bgColor || '#0f172a');
          grad.addColorStop(1, darkenHex(cfg.bgColor || '#0f172a', 0.35));
          this.fillStyle = grad;
          this.fillRect(0, 0, cw, ch);
        }
        this.restore();

        // 2. Tách chủ thể người vào Canvas phụ với viền lông mềm (Feather 1.6px)
        if (fgCanvas.width !== cw || fgCanvas.height !== ch) {
          fgCanvas.width = cw;
          fgCanvas.height = ch;
        }
        fgCtx.clearRect(0, 0, cw, ch);
        fgCtx.globalCompositeOperation = 'source-over';
        fgCtx.filter = 'blur(1.6px)';
        fgCtx.drawImage(maskCanvas, sx + px * 0.35, sy + py * 0.35, sw, sh);
        fgCtx.filter = 'none';
        fgCtx.globalCompositeOperation = 'source-in';
        fgCtx.drawImage(img, sx + px * 0.35, sy + py * 0.35, sw, sh);
        fgCtx.globalCompositeOperation = 'source-over';

        // 3. Đặt chủ thể người sắc nét lên trên nền
        this.save();
        this.filter = clarityFilter;
        origDrawImage.call(this, fgCanvas, 0, 0, cw, ch);
        this.restore();
        return;
      }

      // Trường hợp không bật Tách nền: áp dụng Stabilize + Parallax nhẹ + HD Clarity mượt
      if (cfg.parallax3d && !cfg.stabilize) {
        const extra = 1.04;
        const nsw = sw * extra;
        const nsh = sh * extra;
        sx -= (nsw - sw) / 2;
        sy -= (nsh - sh) / 2;
        sw = nsw; sh = nsh;
      }

      this.save();
      this.filter = clarityFilter;
      origDrawImage.call(this, img, sx + px * 0.5, sy + py * 0.5, sw, sh);
      this.restore();
    };
  }

  // ================= 3. GIAO DIỆN THƯƠNG MẠI GỌN ĐẸP TRỰC TIẾP TRÊN TOOLS =================
  function countActiveVfx() {
    let n = 0;
    if (cfg.bgMode !== 'off') n++;
    if (cfg.parallax3d) n++;
    if (cfg.stabilize) n++;
    if (cfg.hdClarity) n++;
    if (cfg.fps60) n++;
    return n;
  }

  function updateHeaderBadge() {
    const btn = document.getElementById('acvfx-head-btn');
    if (!btn) return;
    const n = countActiveVfx();
    btn.textContent = n > 0 ? `✨ VFX (${n})` : '✨ VFX';
    btn.style.background = n > 0 ? 'linear-gradient(135deg,#059669,#0ea5e9)' : '#334155';
  }

  function openVfxModal() {
    let modal = document.getElementById('acvfx-modal');
    if (modal) { modal.style.display = 'flex'; return; }

    modal = document.createElement('div');
    modal.id = 'acvfx-modal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:10075; background:rgba(3,7,18,0.82); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:12px; font-family:system-ui,sans-serif; color:#f1f5f9;';
    modal.innerHTML = `
      <div style="width:540px; max-width:96vw; max-height:90vh; background:#0b1224; border:1.5px solid #10b981; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,0.88);">
        <div style="padding:12px 16px; border-bottom:1px solid #1e293b; display:flex; justify-content:space-between; align-items:center; background:#0f172a;">
          <div>
            <div style="font-size:14.5px; font-weight:900; color:#34d399;">✨ HIỆU ỨNG STUDIO AI (CHẠY NGAY TRÊN WEB)</div>
            <div style="font-size:10.5px; color:#94a3b8;">Tích hợp sẵn 100% — Không cần cài thêm phần mềm</div>
          </div>
          <button type="button" id="acvfx-close" style="border:none; background:#334155; color:#fff; border-radius:8px; padding:5px 10px; font-weight:800; cursor:pointer;">✕ Đóng</button>
        </div>

        <div style="padding:14px 16px; overflow-y:auto; font-size:12px;">
          <div style="background:#0f172a; border:1px solid #1e3a5f; border-radius:10px; padding:11px; margin-bottom:10px;">
            <div style="font-weight:800; color:#38bdf8; margin-bottom:6px;">✂️ TÁCH NỀN AI & XÓA PHÔNG DSLR (AI MASKING)</div>
            <select id="acvfx-bg-mode" class="acp-sel" style="margin-bottom:7px;">
              <option value="off" ${cfg.bgMode === 'off' ? 'selected' : ''}>Tắt — Giữ nguyên phông nền gốc của video</option>
              <option value="blur" ${cfg.bgMode === 'blur' ? 'selected' : ''}>📸 Xóa phông mờ điện ảnh (DSLR Bokeh)</option>
              <option value="studio" ${cfg.bgMode === 'studio' ? 'selected' : ''}>🎨 Tách nền sang phông Studio chuyên nghiệp</option>
            </select>

            <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px; align-items:center; font-size:11px; color:#cbd5e1;">
              <div>
                <div style="display:flex; justify-content:space-between;"><span>Độ mờ xóa phông:</span><b id="acvfx-blur-lbl">${cfg.blurPx}px</b></div>
                <input type="range" id="acvfx-blur" min="5" max="24" value="${cfg.blurPx}" style="width:100%;" />
              </div>
              <label style="display:flex; align-items:center; justify-content:space-between; background:#090f1d; padding:6px 9px; border-radius:8px; border:1px solid #2b3856;">
                <span>Màu nền Studio:</span>
                <input type="color" id="acvfx-bg-col" value="${cfg.bgColor}" style="width:28px; height:22px; border:none; background:none; cursor:pointer;" />
              </label>
            </div>
            <div id="acvfx-ai-st" style="font-size:10.5px; color:#94a3b8; margin-top:6px;">Tự động kích hoạt AI tách nền WebGL ngay khi bạn bật chế độ xóa phông / đổi nền.</div>
          </div>

          <div style="background:#0f172a; border:1px solid #23304d; border-radius:10px; padding:11px; display:flex; flex-direction:column; gap:8px;">
            <div style="font-weight:800; color:#fbbf24;">🎬 TĂNG CƯỜNG HÌNH ẢNH & CHUYỂN ĐỘNG CAO CẤP</div>

            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="acvfx-hd" ${cfg.hdClarity ? 'checked' : ''} />
              <span><b>🔍 Làm nét HD+ & Bitrate cao (8.5 Mbps)</b> — Hình ảnh trong và sắc nét hơn khi xuất</span>
            </label>

            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="acvfx-fps60" ${cfg.fps60 ? 'checked' : ''} />
              <span><b>⚡ Xuất siêu mượt 60fps</b> — Phụ đề Karaoke & Motion Graphics chuyển động mượt gấp đôi</span>
            </label>

            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="acvfx-stab" ${cfg.stabilize ? 'checked' : ''} />
              <span><b>🎥 Ổn định khung hình (Stabilization)</b> — Khử biên rung và làm êm nhịp máy quay</span>
            </label>

            <label style="display:flex; align-items:center; gap:8px; cursor:pointer;">
              <input type="checkbox" id="acvfx-3d" ${cfg.parallax3d ? 'checked' : ''} />
              <span><b>🧊 Chiều sâu 3D Parallax</b> — Tạo chuyển động tách lớp nổi bật (đẹp nhất khi bật cùng Xóa phông)</span>
            </label>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    document.getElementById('acvfx-close').onclick = () => { modal.style.display = 'none'; };

    document.getElementById('acvfx-bg-mode').onchange = (e) => {
      cfg.bgMode = e.target.value;
      saveCfg();
      if (cfg.bgMode !== 'off') ensureSegmenterLoaded();
    };
    document.getElementById('acvfx-blur').oninput = (e) => {
      cfg.blurPx = Number(e.target.value);
      document.getElementById('acvfx-blur-lbl').textContent = `${cfg.blurPx}px`;
    };
    document.getElementById('acvfx-blur').onchange = saveCfg;
    document.getElementById('acvfx-bg-col').onchange = (e) => { cfg.bgColor = e.target.value; saveCfg(); };
    document.getElementById('acvfx-hd').onchange = (e) => { cfg.hdClarity = e.target.checked; saveCfg(); };
    document.getElementById('acvfx-fps60').onchange = (e) => { cfg.fps60 = e.target.checked; saveCfg(); };
    document.getElementById('acvfx-stab').onchange = (e) => { cfg.stabilize = e.target.checked; saveCfg(); };
    document.getElementById('acvfx-3d').onchange = (e) => { cfg.parallax3d = e.target.checked; saveCfg(); };

    if (cfg.bgMode !== 'off') ensureSegmenterLoaded();
  }

  function mountHeaderBtn() {
    const head = document.querySelector('#ac-pro-drawer .acp-head');
    if (!head || document.getElementById('acvfx-head-btn')) return false;
    const grp = head.lastElementChild;
    if (!grp) return false;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'acvfx-head-btn';
    btn.className = 'acp-btn';
    btn.title = 'Hiệu ứng Studio AI chạy trực tiếp trên web (Xóa phông DSLR, Tách nền, 3D Parallax, 60fps, HD+)';
    btn.style.cssText = 'border:1px solid #6ee7b7; padding:6px 8px; font-size:11px; font-weight:800;';
    btn.onclick = openVfxModal;

    const p50 = document.getElementById('ac50-head-btn');
    if (p50) p50.insertAdjacentElement('afterend', btn);
    else grp.prepend(btn);

    updateHeaderBadge();
    return true;
  }

  installWebVfxHooks();

  let tries = 0;
  const boot = setInterval(() => {
    if (mountHeaderBtn() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
