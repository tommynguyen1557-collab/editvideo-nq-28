/**
 * AutoCut Studio AI — Add-on #8: Large Media Quota (Video Mẫu 300MB / Video Thô 2GB) + OOM Crash Guard
 * Plugin cắm rời độc lập: Không sửa auth.js, crm.html, editor.js, ai.js, editor-ai-core.js, worker.js hay 7 add-on trước.
 * Đồng bộ nhánh riêng: autocut_saas/studio_addons/v7_media_quota
 */
(function () {
  'use strict';

  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_media_quota';
  const LOCAL_KEY = 'autocut_v7_media_quota_state';

  const MB = 1024 * 1024;
  const GB = 1024 * MB;
  const MAX_REF_BYTES = 300 * MB;     // Video mẫu tối đa 300 MB
  const MAX_RAW_BYTES = 2 * GB;       // Video thô tối đa 2 GB (2048 MB)
  const SAFE_MEM_READ_LIMIT = 180 * MB; // Ngưỡng chặn đọc thẳng vào RAM tránh sập tab trình duyệt

  function defaultState() {
    return {
      maxRefMB: 300,
      maxRawGB: 2,
      protectOOM: true,
      cloneRefStyle: true,
      updatedAt: 0
    };
  }

  function loadLocalState() {
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (s && typeof s === 'object') return { ...defaultState(), ...s };
    } catch (_) {}
    return defaultState();
  }

  let state = loadLocalState();
  let refVideoObj = null; // { name, size, url, durationSec, frames: [{ b64, t }] }
  let rawLoadedSizes = []; // [{ name, size }]
  let syncTimer = null;

  function formatSize(bytes) {
    const b = Number(bytes) || 0;
    if (b >= GB) return (b / GB).toFixed(2) + ' GB';
    return (b / MB).toFixed(1) + ' MB';
  }

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isVideoFile(file) {
    if (!file) return false;
    if (file.type && file.type.toLowerCase().startsWith('video/')) return true;
    return /\.(mp4|mov|mkv|webm|avi|m4v|flv|wmv)$/i.test(file.name || '');
  }

  function saveState(syncCloud = true) {
    state.updatedAt = Date.now();
    localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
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
        state = { ...defaultState(), ...remote, maxRefMB: 300, maxRawGB: 2 };
        localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
        syncUIWithState();
      }
    } catch (_) {}
  }

  // ================= 1. THÔNG BÁO NỔI RÕ RÀNG KHI VƯỢT DUNG LƯỢNG =================
  function showMediaToast(msg, tone = 'warn') {
    let box = document.getElementById('aclm-toast');
    if (!box) {
      box = document.createElement('div');
      box.id = 'aclm-toast';
      box.style.cssText = 'position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:99999; max-width:92vw; padding:10px 16px; border-radius:10px; font-family:system-ui,sans-serif; font-size:12.5px; font-weight:700; box-shadow:0 12px 32px rgba(0,0,0,0.65); transition:opacity 0.25s;';
      document.body.appendChild(box);
    }
    const styles = {
      error: 'background:#7f1d1d; color:#fecaca; border:1px solid #ef4444;',
      ok:    'background:#064e3b; color:#a7f3d0; border:1px solid #10b981;',
      warn:  'background:#78350f; color:#fde68a; border:1px solid #f59e0b;'
    };
    box.style.cssText = `position:fixed; top:16px; left:50%; transform:translateX(-50%); z-index:99999; max-width:92vw; padding:10px 16px; border-radius:10px; font-family:system-ui,sans-serif; font-size:12.5px; font-weight:700; box-shadow:0 12px 32px rgba(0,0,0,0.65); ${styles[tone] || styles.warn}`;
    box.textContent = msg;
    box.style.display = 'block';
    clearTimeout(box._hideTimer);
    box._hideTimer = setTimeout(() => { box.style.display = 'none'; }, 5200);
  }

  // ================= 2. LÁ CHẮN CHỐNG TRÀN RAM (OOM GUARD) CHO FILE VIDEO 180MB – 2GB =================
  function installLargeVideoMemoryGuard() {
    if (window.__acLargeMediaOomGuard) return;
    window.__acLargeMediaOomGuard = true;

    // Ngăn hàm đọc toàn bộ file video >180MB vào ArrayBuffer làm sập tab Chrome
    if (typeof Blob !== 'undefined' && Blob.prototype && Blob.prototype.arrayBuffer) {
      const origArrayBuffer = Blob.prototype.arrayBuffer;
      Blob.prototype.arrayBuffer = function () {
        if (state.protectOOM && this instanceof File && isVideoFile(this) && this.size > SAFE_MEM_READ_LIMIT) {
          return Promise.reject(
            new Error(`Video lớn (${formatSize(this.size)}) đang chạy chế độ phát luồng bảo vệ RAM (bỏ qua bước đọc nhị phân nặng).`)
          );
        }
        return origArrayBuffer.apply(this, arguments);
      };
    }

    // Ngăn FileReader.readAsDataURL đọc nguyên file video >180MB vào chuỗi Base64 gây treo máy
    if (typeof FileReader !== 'undefined' && FileReader.prototype && FileReader.prototype.readAsDataURL) {
      const origReadAsDataURL = FileReader.prototype.readAsDataURL;
      FileReader.prototype.readAsDataURL = function (blob) {
        if (state.protectOOM && blob instanceof File && isVideoFile(blob) && blob.size > SAFE_MEM_READ_LIMIT) {
          showMediaToast(`🛡️ File "${blob.name}" (${formatSize(blob.size)}) đang chạy luồng trực tiếp để không treo máy.`, 'warn');
          setTimeout(() => {
            if (typeof this.onerror === 'function') {
              this.onerror(new ProgressEvent('error'));
            }
          }, 0);
          return;
        }
        return origReadAsDataURL.apply(this, arguments);
      };
    }
  }

  // ================= 3. QUÉT 3 KHUNG HÌNH ĐẠI DIỆN TỪ VIDEO MẪU (TỐI ĐA 300MB, 0-RAM STREAM) =================
  function extractReferenceFrames(file, maxFrames = 3) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.muted = true;
      v.playsInline = true;
      v.preload = 'metadata';
      v.src = url;

      let settled = false;
      const finish = (durationSec, frames) => {
        if (settled) return;
        settled = true;
        resolve({ url, durationSec: durationSec || 10, frames: frames || [] });
      };

      const timeout = setTimeout(() => finish(v.duration || 10, []), 12000);

      v.onloadedmetadata = async () => {
        const dur = v.duration || 10;
        const frames = [];
        try {
          const canvas = document.createElement('canvas');
          const tw = 360;
          const th = Math.max(180, Math.round(((v.videoHeight || 1280) / (v.videoWidth || 720)) * tw));
          canvas.width = tw;
          canvas.height = th;
          const ctx = canvas.getContext('2d');

          const ratios = [0.12, 0.45, 0.78].slice(0, maxFrames);
          for (const r of ratios) {
            const t = Math.min(Math.max(0.1, dur * r), Math.max(0.1, dur - 0.15));
            await new Promise((resSeek) => {
              const onSeek = () => {
                v.removeEventListener('seeked', onSeek);
                try {
                  ctx.drawImage(v, 0, 0, tw, th);
                  const b64 = canvas.toDataURL('image/jpeg', 0.62).split(',')[1];
                  if (b64) frames.push({ b64, t: Number(t.toFixed(1)) });
                } catch (_) {}
                resSeek();
              };
              v.addEventListener('seeked', onSeek);
              v.currentTime = t;
            });
          }
        } catch (_) {}
        clearTimeout(timeout);
        finish(dur, frames);
      };

      v.onerror = () => {
        clearTimeout(timeout);
        finish(10, []);
      };
    });
  }

  async function processReferenceVideoFile(file) {
    if (!file) return false;
    if (file.size > MAX_REF_BYTES) {
      showMediaToast(`⛔ Video mẫu "${file.name}" nặng ${formatSize(file.size)} — vượt mức tối đa 300 MB!`, 'error');
      return false;
    }

    const stEl = document.getElementById('aclm-ref-status');
    if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⏳ Đang quét khung hình Video Mẫu (${formatSize(file.size)} / 300 MB)...</span>`;

    if (refVideoObj && refVideoObj.url) URL.revokeObjectURL(refVideoObj.url);

    const scanned = await extractReferenceFrames(file, 3);
    refVideoObj = {
      name: file.name,
      size: file.size,
      url: scanned.url,
      durationSec: scanned.durationSec,
      frames: scanned.frames
    };

    // Cập nhật hiển thị tên Video Mẫu ở cả giao diện chính và Pro v6
    const mainRefName = document.getElementById('refVideoName');
    if (mainRefName) mainRefName.textContent = `${file.name.slice(0, 14)} (${formatSize(file.size)})`;

    renderQuotaPanel();
    showMediaToast(`✓ Đã nạp Video Mẫu (${formatSize(file.size)} / 300 MB) — Trích ${scanned.frames.length} khung hình học phong cách.`, 'ok');
    return true;
  }

  // ================= 4. KIỂM SOÁT HẠN MỨC TOÀN HỆ THỐNG (CAPTURE PHASE) =================
  function validateRawFiles(files, label) {
    const list = Array.from(files || []);
    if (!list.length) return { ok: true, files: [] };

    const oversized = list.find((f) => f.size > MAX_RAW_BYTES);
    if (oversized) {
      showMediaToast(`⛔ ${label} "${oversized.name}" nặng ${formatSize(oversized.size)} — vượt mức tối đa 2 GB!`, 'error');
      return { ok: false, files: [] };
    }

    const bigNotice = list.find((f) => f.size > SAFE_MEM_READ_LIMIT);
    if (bigNotice) {
      showMediaToast(`⚡ Đã nhận video lớn ${formatSize(bigNotice.size)} / 2 GB — Kích hoạt chế độ luồng nhẹ bảo vệ RAM.`, 'ok');
    }
    return { ok: true, files: list };
  }

  function installUploadQuotaInterceptor() {
    if (window.__acLargeMediaUploadHooked) return;
    window.__acLargeMediaUploadHooked = true;

    document.addEventListener('change', (e) => {
      const target = e.target;
      if (!target || target.type !== 'file') return;

      // 1. Video Mẫu ở giao diện chính (#refVideoInput) — Tối đa 300 MB
      if (target.id === 'refVideoInput') {
        const f = target.files && target.files[0];
        if (!f) return;
        if (f.size > MAX_REF_BYTES) {
          e.stopImmediatePropagation();
          e.preventDefault();
          target.value = '';
          showMediaToast(`⛔ Video mẫu "${f.name}" nặng ${formatSize(f.size)} — vượt giới hạn tối đa 300 MB!`, 'error');
          return;
        }
        processReferenceVideoFile(f);
        return;
      }

      // 2. Video Thô ở giao diện chính (#rawVideoInput), Pro v6 (#ac-raw-input) & Before/After (#acbg-before-file) — Tối đa 2 GB
      if (target.id === 'rawVideoInput' || target.id === 'ac-raw-input' || target.id === 'acbg-before-file') {
        const check = validateRawFiles(target.files, 'Video thô');
        if (!check.ok) {
          e.stopImmediatePropagation();
          e.preventDefault();
          target.value = '';
          return;
        }
        if (target.id === 'ac-raw-input' || target.id === 'rawVideoInput') {
          check.files.forEach((f) => {
            rawLoadedSizes.push({ name: f.name, size: f.size });
          });
          rawLoadedSizes = rawLoadedSizes.slice(-8);
          renderQuotaPanel();
        }
      }
    }, true);

    // Đồng bộ khi xóa clip trong Pro v6
    document.addEventListener('click', (e) => {
      const rmBtn = e.target && e.target.closest && e.target.closest('[data-rm-clip]');
      if (!rmBtn) return;
      const idx = Number(rmBtn.getAttribute('data-rm-clip'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < rawLoadedSizes.length) {
        rawLoadedSizes.splice(idx, 1);
        renderQuotaPanel();
      }
    }, true);
  }

  // ================= 5. BƠM KHUNG HÌNH VIDEO MẪU (300MB) VÀO LỆNH AI PRO v6 =================
  function installReferenceStyleFetchEnricher() {
    if (window.__acLargeMediaFetchHooked) return;
    window.__acLargeMediaFetchHooked = true;

    const prevFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
        if (isProxyPost && state.cloneRefStyle && refVideoObj && refVideoObj.frames.length > 0) {
          const payload = JSON.parse(init.body);
          if (payload && payload.action === 'auto_scan_and_edit') {
            const rawFrames = Array.isArray(payload.rawFrames) ? payload.rawFrames.slice(0, 5) : [];
            const rawMeta = Array.isArray(payload.frameMeta) ? payload.frameMeta.slice(0, rawFrames.length) : [];
            const refStartIdx = rawFrames.length + 1;

            refVideoObj.frames.slice(0, 3).forEach((rf) => {
              rawFrames.push(rf.b64);
              rawMeta.push({ clipIndex: 'VIDEO_MAU', t: rf.t });
            });

            payload.rawFrames = rawFrames;
            payload.frameMeta = rawMeta;

            const refNote = `[VIDEO MẪU THAM CHIẾU ĐANG NẠP: "${refVideoObj.name}", dài ${refVideoObj.durationSec.toFixed(1)}s]: Ảnh số ${refStartIdx} đến ${rawFrames.length} là khung hình từ VIDEO MẪU. Hãy học kiểu chữ (textStyle), tông màu (lutPreset), cách đặt sticker/nhãn dẫn chứng và nhịp chuyển cảnh của Video Mẫu để áp dụng dựng cho các Clip Video Thô (clipIndex số nguyên 0, 1, 2...). TUYỆT ĐỐI không tạo segment bằng clipIndex VIDEO_MAU.`;
            const curHint = (payload.userHint || '').trim();
            payload.userHint = `${refNote}${curHint ? '\n\n' + curHint : ''}`;

            return prevFetch(input, { ...init, body: JSON.stringify(payload) });
          }
        }
      } catch (_) {}
      return prevFetch(input, init);
    };
  }

  // ================= 6. GIAO DIỆN QUẢN LÝ HẠN MỨC 300MB / 2GB & VIDEO MẪU =================
  function renderQuotaPanel() {
    const rawInfo = document.getElementById('aclm-raw-info');
    if (rawInfo) {
      const totalRaw = rawLoadedSizes.reduce((a, x) => a + x.size, 0);
      const pct = Math.min(100, Math.round((totalRaw / MAX_RAW_BYTES) * 100));
      rawInfo.innerHTML = `
        <div style="display:flex; justify-content:space-between; font-size:10.5px; margin-bottom:3px;">
          <span style="color:#cbd5e1;">🎞️ Video Thô (Tối đa <b>2 GB</b> / file)</span>
          <span style="color:#4ade80; font-weight:700;">${rawLoadedSizes.length ? `${formatSize(totalRaw)} (${pct}%)` : 'Sẵn sàng tới 2 GB'}</span>
        </div>
        <div style="height:5px; background:#090e1a; border-radius:99px; overflow:hidden; border:1px solid #1e293b;">
          <div style="height:100%; width:${pct}%; background:linear-gradient(90deg,#10b981,#38bdf8);"></div>
        </div>
      `;
    }

    const refSt = document.getElementById('aclm-ref-status');
    const rmBtn = document.getElementById('aclm-rm-ref');
    if (refSt) {
      if (refVideoObj) {
        refSt.innerHTML = `<span style="color:#4ade80;">✓ <b>${escHtml(refVideoObj.name.slice(0, 26))}</b> (${formatSize(refVideoObj.size)} / 300 MB • ${refVideoObj.durationSec.toFixed(1)}s • ${refVideoObj.frames.length} khung học mẫu)</span>`;
      } else {
        refSt.innerHTML = '<span style="color:#94a3b8;">Chưa nạp Video Mẫu (Hỗ trợ tới <b>300 MB</b> — AI tự học kiểu chữ, màu & hiệu ứng).</span>';
      }
    }
    if (rmBtn) rmBtn.style.display = refVideoObj ? 'inline-block' : 'none';
  }

  function syncUIWithState() {
    const oomChk = document.getElementById('aclm-oom-chk');
    if (oomChk) oomChk.checked = Boolean(state.protectOOM);
    const refChk = document.getElementById('aclm-ref-chk');
    if (refChk) refChk.checked = Boolean(state.cloneRefStyle);
    renderQuotaPanel();
  }

  function updateSidebarLabels() {
    const rawMeta = document.getElementById('rawVideoMeta');
    if (rawMeta && !rawMeta.textContent.includes('2GB')) {
      rawMeta.textContent = 'Hỗ trợ video thô tối đa 2 GB / file (Chống tràn RAM)';
    }
    const refName = document.getElementById('refVideoName');
    if (refName && refName.textContent.trim() === 'Video Mẫu') {
      refName.textContent = 'Video Mẫu (≤300MB)';
    }
  }

  function mountLargeMediaUI() {
    const tabAuto = document.getElementById('ac-tab-auto');
    const rawDrop = document.getElementById('ac-raw-drop');
    if (!tabAuto || !rawDrop || document.getElementById('aclm-card')) return false;

    updateSidebarLabels();

    // Cập nhật dòng gợi ý ngay trong hộp kéo thả clip thô của Pro v6
    const dropTitle = rawDrop.querySelector('div');
    if (dropTitle && !dropTitle.textContent.includes('2GB')) {
      dropTitle.textContent = '📂 Bấm chọn 1 hoặc nhiều clip thô (Tối đa 2GB/file • tối đa 8 clip)';
    }

    const card = document.createElement('div');
    card.id = 'aclm-card';
    card.style.cssText = 'margin-top:8px; background:#0b1326; border:1px solid #0284c7; border-radius:10px; padding:9px;';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span style="font-size:10.5px; font-weight:800; color:#38bdf8; text-transform:uppercase;">📦 Hạn Mức Lớn: Video Mẫu 300MB • Video Thô 2GB</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">Add-on #8</span>
      </div>

      <div id="aclm-raw-info" style="margin-bottom:8px;"></div>

      <input type="file" id="aclm-ref-input" accept="video/*" style="display:none;" />
      <div style="display:flex; gap:5px; align-items:center; margin-bottom:5px;">
        <button type="button" class="acp-btn" id="aclm-pick-ref" style="flex:1; background:linear-gradient(135deg,#db2777,#7c3aed); font-size:11px; padding:6px 8px;">🎬 Nạp Video Mẫu Học Phong Cách (≤ 300 MB)</button>
        <button type="button" class="acp-btn" id="aclm-rm-ref" style="display:none; background:#7f1d1d; font-size:10.5px; padding:6px 8px;">Xóa</button>
      </div>
      <div id="aclm-ref-status" style="font-size:10.5px; line-height:1.4; margin-bottom:6px;"></div>

      <div style="display:flex; flex-direction:column; gap:4px; font-size:10.5px; color:#cbd5e1;">
        <label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
          <input type="checkbox" id="aclm-ref-chk" checked />
          Áp kiểu chữ, tông màu & hiệu ứng từ Video Mẫu khi AI tự dựng
        </label>
        <label style="display:flex; align-items:center; gap:5px; cursor:pointer;">
          <input type="checkbox" id="aclm-oom-chk" checked />
          Chế độ luồng nhẹ chống tràn RAM cho video lớn (180MB – 2GB)
        </label>
      </div>
    `;

    const brandInp = document.getElementById('ac-brand-tag');
    if (brandInp) {
      brandInp.insertAdjacentElement('afterend', card);
    } else {
      rawDrop.insertAdjacentElement('afterend', card);
    }

    document.getElementById('aclm-pick-ref').onclick = () => document.getElementById('aclm-ref-input').click();
    document.getElementById('aclm-ref-input').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (f) processReferenceVideoFile(f);
      e.target.value = '';
    };
    document.getElementById('aclm-rm-ref').onclick = () => {
      if (refVideoObj && refVideoObj.url) URL.revokeObjectURL(refVideoObj.url);
      refVideoObj = null;
      const mainRefName = document.getElementById('refVideoName');
      if (mainRefName) mainRefName.textContent = 'Video Mẫu (≤300MB)';
      renderQuotaPanel();
    };
    document.getElementById('aclm-ref-chk').onchange = (e) => {
      state.cloneRefStyle = e.target.checked;
      saveState(true);
    };
    document.getElementById('aclm-oom-chk').onchange = (e) => {
      state.protectOOM = e.target.checked;
      saveState(true);
    };

    syncUIWithState();
    pullStateFromCloud();
    return true;
  }

  installLargeVideoMemoryGuard();
  installUploadQuotaInterceptor();
  installReferenceStyleFetchEnricher();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (mountLargeMediaUI() || tries > 60) {
      clearInterval(bootTimer);
    }
  }, 250);
})();
