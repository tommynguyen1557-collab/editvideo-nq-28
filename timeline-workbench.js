/**
 * AutoCut Studio AI — Add-on #9: Smart Split Timeline Workbench (Bảng Phụ Phần Đã Cắt & Phần Chưa Cắt)
 * Plugin cắm rời độc lập: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js, worker.js hay 8 add-on trước.
 */
(function () {
  'use strict';

  const V6_CACHE_KEY = 'autocut_studio_v6_cache';
  const MAX_SEGMENTS = 12;

  const TRANSITIONS = [
    { id: 'flash',      label: '⚡ Flash' },
    { id: 'fade',       label: '🌫️ Fade' },
    { id: 'slide_left', label: '➡️ Slide' },
    { id: 'zoom_burst', label: '🔍 Zoom Burst' },
    { id: 'glitch',     label: '📺 Glitch' },
    { id: 'light_leak', label: '✨ Light Leak' }
  ];

  const SPEEDS = [0.75, 0.85, 1.0, 1.15, 1.25, 1.5];

  let trackedClips = []; // [{ file, url, name, durationSec }]
  let livePlan = null;
  let draftPlan = null;
  let originalSnapshot = null;
  let undoStack = [];

  let activeClipIdx = 0;
  let customInSec = 0;
  let customOutSec = 3;
  let customLabel = '';

  // Bộ phát xem trước trong Bảng Phụ
  let playMode = 'idle'; // idle | single | seq
  let playEndSec = 0;
  let seqIndex = 0;
  let rafId = null;

  // Cầu nối ghi ngược 0ms vào editor-ai-core.js qua Co-Pilot
  let pendingApplyJob = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function cloneObj(o) {
    return JSON.parse(JSON.stringify(o));
  }

  function fmtSec(s) {
    const v = Math.max(0, Number(s) || 0);
    const m = Math.floor(v / 60);
    const r = (v - m * 60).toFixed(1).padStart(4, '0');
    return `${String(m).padStart(2, '0')}:${r}`;
  }

  function probeVideoDuration(url) {
    return new Promise((resolve) => {
      const v = document.createElement('video');
      v.muted = true;
      v.preload = 'metadata';
      v.src = url;
      const done = (d) => resolve(Number.isFinite(d) && d > 0 ? d : 0);
      v.onloadedmetadata = () => done(v.duration);
      v.onerror = () => done(0);
    });
  }

  function getCachedLatestPlan() {
    try {
      const cache = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      if (cache && Array.isArray(cache.savedProjects) && cache.savedProjects[0] && cache.savedProjects[0].plan) {
        return cloneObj(cache.savedProjects[0].plan);
      }
    } catch (_) {}
    return null;
  }

  function ensureClipFallback() {
    if (!trackedClips.length) {
      const sideInput = document.getElementById('rawVideoInput');
      if (sideInput && sideInput.files && sideInput.files.length) {
        Array.from(sideInput.files).slice(0, 8).forEach((f) => {
          const url = URL.createObjectURL(f);
          const rec = { file: f, url, name: f.name, durationSec: 0 };
          trackedClips.push(rec);
          probeVideoDuration(url).then((d) => { rec.durationSec = d; });
        });
      }
    }
    if (!trackedClips.length) {
      const extVid = Array.from(document.querySelectorAll('video')).find((v) => v.src && !v.id.startsWith('actw-') && v.readyState >= 1);
      if (extVid) {
        trackedClips.push({ file: null, url: extVid.src, name: 'Video trên màn hình chính', durationSec: extVid.duration || 0 });
      }
    }
  }

  function getClipDuration(clipIdx) {
    const c = trackedClips[clipIdx];
    if (c && c.durationSec > 0) return Number(c.durationSec.toFixed(2));
    const segs = (draftPlan?.segments || []).filter((s) => (Number(s.clipIndex) || 0) === clipIdx);
    const maxEnd = segs.reduce((m, s) => Math.max(m, Number(s.endSec) || 0), 0);
    return Math.max(10, Number((maxEnd + 2).toFixed(2)));
  }

  function getAllClipIndices() {
    const set = new Set();
    trackedClips.forEach((_, idx) => set.add(idx));
    (draftPlan?.segments || []).forEach((s) => set.add(Number(s.clipIndex) || 0));
    if (!set.size) set.add(0);
    return Array.from(set).sort((a, b) => a - b);
  }

  // ================= 1. TÍNH TOÁN PHẦN CHƯA CẮT / CÒN LẠI TRÊN TỪNG CLIP =================
  function computeUnusedGapsForClip(clipIdx, segments, minGapSec = 0.4) {
    const totalDur = getClipDuration(clipIdx);
    const used = (segments || [])
      .filter((s) => (Number(s.clipIndex) || 0) === clipIdx)
      .map((s) => [Math.max(0, Number(s.startSec) || 0), Math.min(totalDur, Number(s.endSec) || 0)])
      .filter(([a, b]) => b > a + 0.05)
      .sort((x, y) => x[0] - y[0]);

    // Gộp các khoảng đang dùng bị chồng lấn
    const merged = [];
    used.forEach(([a, b]) => {
      if (!merged.length || a > merged[merged.length - 1][1] + 0.05) {
        merged.push([a, b]);
      } else {
        merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], b);
      }
    });

    const gaps = [];
    let cursor = 0;
    merged.forEach(([a, b]) => {
      if (a - cursor >= minGapSec) {
        gaps.push({
          clipIndex: clipIdx,
          startSec: Number(cursor.toFixed(2)),
          endSec: Number(a.toFixed(2)),
          durationSec: Number((a - cursor).toFixed(2))
        });
      }
      cursor = Math.max(cursor, b);
    });

    if (totalDur - cursor >= minGapSec) {
      gaps.push({
        clipIndex: clipIdx,
        startSec: Number(cursor.toFixed(2)),
        endSec: Number(totalDur.toFixed(2)),
        durationSec: Number((totalDur - cursor).toFixed(2))
      });
    }
    return gaps;
  }

  function computeAllUnusedGaps(segments) {
    const all = [];
    getAllClipIndices().forEach((ci) => {
      computeUnusedGapsForClip(ci, segments, 0.4).forEach((g) => all.push(g));
    });
    return all;
  }

  // ================= 2. BẮT SỰ KIỆN NẠP CLIP & ĐỒNG BỘ PLAN LIVE =================
  function installBridges() {
    if (window.__acTimelineWorkbenchInstalled) return;
    window.__acTimelineWorkbenchInstalled = true;

    // Theo dõi clip thô nạp vào Pro v6
    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'ac-raw-input') {
        const files = Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length));
        files.forEach((f) => {
          const url = URL.createObjectURL(f);
          const rec = { file: f, url, name: f.name, durationSec: 0 };
          trackedClips.push(rec);
          probeVideoDuration(url).then((d) => {
            rec.durationSec = d;
            if (isModalOpen()) renderWorkbenchBody();
          });
        });
      }
    }, true);

    // Đồng bộ khi xóa clip
    document.addEventListener('click', (e) => {
      const rmBtn = e.target && e.target.closest && e.target.closest('[data-rm-clip]');
      if (rmBtn) {
        const idx = Number(rmBtn.getAttribute('data-rm-clip'));
        if (!Number.isNaN(idx) && idx >= 0 && idx < trackedClips.length) {
          if (trackedClips[idx].url) URL.revokeObjectURL(trackedClips[idx].url);
          trackedClips.splice(idx, 1);
        }
        return;
      }

      // Đồng bộ khi người dùng bấm "Mở lại" 1 dự án cũ trong tab Viral & Cloud
      const loadBtn = e.target && e.target.closest && e.target.closest('[data-load-prj]');
      if (loadBtn) {
        const idx = Number(loadBtn.getAttribute('data-load-prj'));
        try {
          const cache = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
          if (cache && Array.isArray(cache.savedProjects) && cache.savedProjects[idx]?.plan) {
            livePlan = cloneObj(cache.savedProjects[idx].plan);
          }
        } catch (_) {}
      }
    }, true);

    // Bọc window.fetch để luôn giữ bản livePlan mới nhất & bơm bản đã sửa về v6 trong 0ms
    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
        if (isProxyPost) {
          const payload = JSON.parse(init.body);
          if (payload && payload.action === 'copilot_refine' && pendingApplyJob) {
            const job = pendingApplyJob;
            pendingApplyJob = null;
            livePlan = cloneObj(job.plan);
            return new Response(JSON.stringify({
              ok: true,
              reply: job.reply,
              plan: job.plan,
              provider: 'Bảng Cắt Ghép Thông Minh'
            }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }

          const res = await prevFetch(input, init);
          try {
            const cloned = res.clone();
            const data = await cloned.json();
            if (data && data.plan && Array.isArray(data.plan.segments)) {
              livePlan = cloneObj(data.plan);
            } else if (data && data.critic && data.critic.optimizedPlan && Array.isArray(data.critic.optimizedPlan.segments)) {
              livePlan = cloneObj(data.critic.optimizedPlan);
            }
          } catch (_) {}
          return res;
        }
      } catch (_) {}
      return prevFetch(input, init);
    };
  }

  // ================= 3. QUẢN LÝ CHỈNH SỬA TRONG BẢNG PHỤ (UNDO, CẮT, GHÉP, TÁCH, ĐỔI VỊ TRÍ) =================
  function pushUndo() {
    if (!draftPlan) return;
    undoStack.push(cloneObj(draftPlan));
    if (undoStack.length > 25) undoStack.shift();
  }

  function doUndo() {
    if (!undoStack.length) return;
    stopPlayer();
    draftPlan = undoStack.pop();
    renderWorkbenchBody();
  }

  function resetToOriginal() {
    if (!originalSnapshot) return;
    stopPlayer();
    pushUndo();
    draftPlan = cloneObj(originalSnapshot);
    renderWorkbenchBody();
  }

  function addSegmentToDraft(clipIdx, startSec, endSec, label, mode = 'append') {
    if (!draftPlan) return;
    if (draftPlan.segments.length >= MAX_SEGMENTS) {
      alert(`Bản dựng hỗ trợ tối đa ${MAX_SEGMENTS} cảnh trên Timeline. Hãy bỏ bớt hoặc gộp cảnh trước khi thêm mới.`);
      return;
    }
    const maxDur = getClipDuration(clipIdx);
    const st = Number(Math.max(0, Math.min(maxDur - 0.3, Number(startSec) || 0)).toFixed(2));
    const en = Number(Math.min(maxDur, Math.max(st + 0.3, Number(endSec) || st + 2)).toFixed(2));
    if (en - st < 0.25) {
      alert('Đoạn cắt quá ngắn (cần tối thiểu 0.3 giây).');
      return;
    }

    pushUndo();
    const newSeg = {
      clipIndex: clipIdx,
      startSec: st,
      endSec: en,
      speed: 1.0,
      zoomFrom: 1.0,
      zoomTo: 1.10,
      focalX: 0.5,
      focalY: 0.45,
      easing: 'easeOutExpo',
      transition: draftPlan.segments.length === 0 ? 'flash' : 'fade',
      sfx: 'whoosh',
      label: (label || `Cảnh cắt thêm [${st}→${en}s]`).trim()
    };

    if (mode === 'chronological') {
      let insertAt = draftPlan.segments.findIndex((s) => (Number(s.clipIndex) || 0) > clipIdx || ((Number(s.clipIndex) || 0) === clipIdx && Number(s.startSec) > st));
      if (insertAt === -1) draftPlan.segments.push(newSeg);
      else draftPlan.segments.splice(insertAt, 0, newSeg);
    } else {
      draftPlan.segments.push(newSeg);
    }
    renderWorkbenchBody();
  }

  function removeSegmentAt(idx) {
    if (!draftPlan || idx < 0 || idx >= draftPlan.segments.length) return;
    if (draftPlan.segments.length <= 1) {
      alert('Cần giữ lại ít nhất 1 cảnh trong bản dựng (hoặc hãy thêm cảnh khác từ cột Phần Chưa Cắt trước khi bỏ cảnh cuối cùng này).');
      return;
    }
    stopPlayer();
    pushUndo();
    draftPlan.segments.splice(idx, 1);
    renderWorkbenchBody();
  }

  function moveSegment(idx, dir) {
    if (!draftPlan) return;
    const target = idx + dir;
    if (target < 0 || target >= draftPlan.segments.length) return;
    stopPlayer();
    pushUndo();
    const arr = draftPlan.segments;
    [arr[idx], arr[target]] = [arr[target], arr[idx]];
    renderWorkbenchBody();
  }

  function splitSegmentAt(idx) {
    if (!draftPlan || !draftPlan.segments[idx]) return;
    if (draftPlan.segments.length >= MAX_SEGMENTS) {
      alert(`Đã đạt tối đa ${MAX_SEGMENTS} cảnh, không thể tách thêm.`);
      return;
    }
    const seg = draftPlan.segments[idx];
    const dur = seg.endSec - seg.startSec;
    if (dur < 0.9) {
      alert('Cảnh này ngắn hơn 0.9 giây, không thể tách đôi.');
      return;
    }

    const player = document.getElementById('actw-player');
    const curT = player && activeClipIdx === (Number(seg.clipIndex) || 0) ? Number(player.currentTime || 0) : -1;
    const splitPoint = (curT > seg.startSec + 0.35 && curT < seg.endSec - 0.35)
      ? Number(curT.toFixed(2))
      : Number(((seg.startSec + seg.endSec) / 2).toFixed(2));

    stopPlayer();
    pushUndo();
    const partA = { ...seg, endSec: splitPoint, label: `${seg.label} (Phần 1)` };
    const partB = { ...seg, startSec: splitPoint, label: `${seg.label} (Phần 2)` };
    draftPlan.segments.splice(idx, 1, partA, partB);
    renderWorkbenchBody();
  }

  function nudgeSegmentEdge(idx, edge, delta) {
    if (!draftPlan || !draftPlan.segments[idx]) return;
    const seg = draftPlan.segments[idx];
    const maxDur = getClipDuration(Number(seg.clipIndex) || 0);
    pushUndo();
    if (edge === 'start') {
      seg.startSec = Number(Math.max(0, Math.min(seg.endSec - 0.3, seg.startSec + delta)).toFixed(2));
    } else {
      seg.endSec = Number(Math.min(maxDur, Math.max(seg.startSec + 0.3, seg.endSec + delta)).toFixed(2));
    }
    renderWorkbenchBody();
  }

  function loadGapIntoCutter(clipIdx, startSec, endSec) {
    activeClipIdx = clipIdx;
    customInSec = Number(startSec.toFixed(2));
    customOutSec = Number(endSec.toFixed(2));
    customLabel = `Cảnh chọn [${customInSec}→${customOutSec}s]`;
    syncPlayerClip(clipIdx, customInSec, false);
    renderWorkbenchBody();
  }

  // ================= 4. TRÌNH PHÁT VIDEO XEM TRƯỚC TRONG BẢNG PHỤ =================
  function stopPlayer() {
    cancelAnimationFrame(rafId);
    playMode = 'idle';
    const player = document.getElementById('actw-player');
    if (player) { try { player.pause(); } catch (_) {} }
    updateSeqBtnUI();
  }

  function updateSeqBtnUI() {
    const b = document.getElementById('actw-play-seq');
    if (!b) return;
    b.textContent = playMode === 'seq' ? '⏹️ Dừng phát nối' : '⏩ Phát nối bản Đã Cắt';
    b.style.background = playMode === 'seq' ? '#dc2626' : '#0284c7';
  }

  function syncPlayerClip(clipIdx, seekSec = 0, autoPlay = false) {
    const player = document.getElementById('actw-player');
    const clip = trackedClips[clipIdx];
    if (!player) return false;
    if (!clip || !clip.url) {
      return false;
    }
    if (player.getAttribute('data-url') !== clip.url) {
      player.setAttribute('data-url', clip.url);
      player.src = clip.url;
    }
    const doSeekAndPlay = () => {
      try { player.currentTime = Math.max(0, seekSec); } catch (_) {}
      if (autoPlay) player.play().catch(() => {});
    };
    if (player.readyState >= 1) doSeekAndPlay();
    else player.onloadedmetadata = () => {
      if (player.duration > 0 && (!clip.durationSec || clip.durationSec <= 0)) {
        clip.durationSec = player.duration;
      }
      doSeekAndPlay();
    };
    return true;
  }

  function previewRange(clipIdx, startSec, endSec, speed = 1.0) {
    stopPlayer();
    activeClipIdx = clipIdx;
    const ok = syncPlayerClip(clipIdx, startSec, true);
    if (!ok) {
      alert('Chưa tìm thấy file video gốc để phát thử (nếu bạn vừa mở lại dự án cũ từ Cloud, hãy chọn lại file video thô ở Mục 1 trước).');
      return;
    }
    const player = document.getElementById('actw-player');
    player.playbackRate = speed || 1.0;
    playMode = 'single';
    playEndSec = endSec;

    const tick = () => {
      if (playMode !== 'single') return;
      updateMapPlayhead(player.currentTime || startSec);
      if (player.currentTime >= playEndSec - 0.03 || player.ended) {
        stopPlayer();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    renderVisualMapOnly();
  }

  function previewUsedSequence() {
    if (playMode === 'seq') { stopPlayer(); return; }
    stopPlayer();
    if (!draftPlan || !draftPlan.segments.length) return;

    playMode = 'seq';
    seqIndex = 0;
    updateSeqBtnUI();

    const playStep = (idx) => {
      if (playMode !== 'seq' || idx >= draftPlan.segments.length) {
        stopPlayer();
        return;
      }
      seqIndex = idx;
      const seg = draftPlan.segments[idx];
      const ci = Number(seg.clipIndex) || 0;
      activeClipIdx = ci;
      const ok = syncPlayerClip(ci, seg.startSec, true);
      if (!ok) {
        stopPlayer();
        alert('Chưa có file video thô để phát nối.');
        return;
      }
      const player = document.getElementById('actw-player');
      player.playbackRate = Number(seg.speed) || 1.0;
      const status = document.getElementById('actw-play-status');
      if (status) status.textContent = `▶️ Đang phát nối cảnh #${idx + 1}/${draftPlan.segments.length}: ${seg.label}`;
      renderVisualMapOnly();
    };

    playStep(0);

    const tick = () => {
      if (playMode !== 'seq') return;
      const seg = draftPlan.segments[seqIndex];
      const player = document.getElementById('actw-player');
      if (!seg || !player) { stopPlayer(); return; }
      updateMapPlayhead(player.currentTime || seg.startSec);
      if (player.currentTime >= seg.endSec - 0.03 || player.ended) {
        playStep(seqIndex + 1);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
  }

  function updateMapPlayhead(sec) {
    const ph = document.getElementById('actw-map-ph');
    const lbl = document.getElementById('actw-cur-time');
    if (lbl) lbl.textContent = fmtSec(sec);
    if (!ph) return;
    const total = getClipDuration(activeClipIdx);
    const pct = Math.min(100, Math.max(0, (sec / Math.max(0.5, total)) * 100));
    ph.style.left = pct.toFixed(2) + '%';
  }

  // ================= 5. ÁP DỤNG KẾT QUẢ VỀ BẢN DỰNG CHÍNH (0ms) =================
  function applyDraftToMainStudio() {
    stopPlayer();
    if (!draftPlan || !draftPlan.segments.length) {
      alert('Cần có ít nhất 1 cảnh trong cột Phần Đã Cắt!');
      return;
    }

    // Đồng bộ lại các lựa chọn LUT/Text/Ratio người dùng đang để ngoài giao diện v6
    const lutSel = document.getElementById('ac-lut-override');
    const txtSel = document.getElementById('ac-text-override');
    const ratSel = document.getElementById('ac-ratio-override');
    if (lutSel) draftPlan.lutPreset = lutSel.value;
    if (txtSel) draftPlan.textStyle = txtSel.value;
    if (ratSel) draftPlan.aspectRatio = ratSel.value;

    const totalOut = draftPlan.segments.reduce((acc, s) => acc + (s.endSec - s.startSec) / (s.speed || 1), 0);
    const cpInp = document.getElementById('ac-copilot-input');
    const cpBtn = document.getElementById('ac-send-copilot');

    if (cpInp && cpBtn) {
      pendingApplyJob = {
        reply: `🎛️ Bảng Cắt Ghép: Đã cập nhật ${draftPlan.segments.length} cảnh (tổng ~${totalOut.toFixed(1)}s) theo đúng phần bạn chọn!`,
        plan: cloneObj(draftPlan)
      };
      closeWorkbenchModal();
      cpInp.value = '[Bảng Cắt Ghép] Lưu danh sách cảnh đã cắt ghép thủ công';
      cpBtn.click();
    } else {
      alert('Không tìm thấy phiên dựng phim đang mở. Hãy tạo hoặc mở lại bản dựng trước.');
    }
  }

  // ================= 6. DỰNG GIAO DIỆN BẢNG PHỤ TOÀN MÀN HÌNH (MODAL) =================
  function isModalOpen() {
    const m = document.getElementById('actw-modal');
    return Boolean(m && m.style.display === 'flex');
  }

  function closeWorkbenchModal() {
    stopPlayer();
    const m = document.getElementById('actw-modal');
    if (m) m.style.display = 'none';
  }

  function openWorkbenchModal() {
    ensureClipFallback();
    const sourcePlan = livePlan ? cloneObj(livePlan) : getCachedLatestPlan();
    if (!sourcePlan || !Array.isArray(sourcePlan.segments)) {
      alert('Chưa có dữ liệu bản dựng để mở bảng cắt ghép. Hãy chạy Quét & Tự Edit trước!');
      return;
    }

    draftPlan = cloneObj(sourcePlan);
    originalSnapshot = cloneObj(sourcePlan);
    undoStack = [];
    activeClipIdx = draftPlan.segments[0] ? (Number(draftPlan.segments[0].clipIndex) || 0) : 0;

    const clipDur = getClipDuration(activeClipIdx);
    const firstGap = computeUnusedGapsForClip(activeClipIdx, draftPlan.segments, 0.4)[0];
    customInSec = firstGap ? firstGap.startSec : 0;
    customOutSec = firstGap ? Math.min(firstGap.endSec, firstGap.startSec + 4) : Math.min(clipDur, 3);
    customLabel = '';

    let modal = document.getElementById('actw-modal');
    if (!modal) {
      const st = document.createElement('style');
      st.textContent = `
        #actw-modal { position:fixed; inset:0; z-index:10020; background:rgba(3,7,18,0.86); backdrop-filter:blur(6px); display:none; align-items:center; justify-content:center; padding:14px; font-family:system-ui,-apple-system,sans-serif; color:#f1f5f9; }
        #actw-box { width:1140px; max-width:97vw; height:92vh; background:#0b1120; border:1px solid #334155; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 70px rgba(0,0,0,0.85); }
        .actw-head { padding:12px 16px; border-bottom:1px solid #1e293b; background:#0f172a; display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap; }
        .actw-top { padding:10px 16px; border-bottom:1px solid #1e293b; background:#090e1c; display:grid; grid-template-columns:280px 1fr; gap:12px; align-items:center; }
        .actw-cols { flex:1; min-height:0; display:grid; grid-template-columns:1.25fr 0.95fr; gap:12px; padding:12px 16px; overflow:hidden; }
        .actw-col { display:flex; flex-direction:column; min-height:0; background:#0f172a; border:1px solid #1e293b; border-radius:12px; overflow:hidden; }
        .actw-col-head { padding:9px 12px; border-bottom:1px solid #1e293b; display:flex; justify-content:space-between; align-items:center; font-size:12px; font-weight:800; }
        .actw-col-list { flex:1; overflow-y:auto; padding:8px; }
        .actw-foot { padding:10px 16px; border-top:1px solid #1e293b; background:#0f172a; display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; }
        .actw-btn { border:none; border-radius:7px; padding:6px 10px; font-size:11.5px; font-weight:700; cursor:pointer; color:#fff; background:#334155; }
        .actw-btn:hover { filter:brightness(1.12); }
        .actw-inp, .actw-sel { background:#090e1a; border:1px solid #334155; color:#f8fafc; border-radius:6px; padding:4px 7px; font-size:11px; outline:none; }
        @media (max-width: 860px) {
          .actw-top { grid-template-columns:1fr; }
          .actw-cols { grid-template-columns:1fr; overflow-y:auto; }
          .actw-col { min-height:240px; }
        }
      `;
      document.head.appendChild(st);

      modal = document.createElement('div');
      modal.id = 'actw-modal';
      modal.innerHTML = `
        <div id="actw-box">
          <div class="actw-head">
            <div>
              <div style="font-size:15px; font-weight:900; color:#fbbf24;">🎛️ BẢNG PHỤ CẮT GHÉP THÔNG MINH — ĐÃ CẮT & PHẦN CHƯA DÙNG</div>
              <div id="actw-play-status" style="font-size:11px; color:#94a3b8;">Nhấp vào bất kỳ khúc Xanh (đã cắt) hoặc Xám (chưa dùng) để xem trực tiếp và tự do ghép lại.</div>
            </div>
            <div style="display:flex; gap:6px; align-items:center;">
              <button type="button" class="actw-btn" id="actw-play-seq" style="background:#0284c7;">⏩ Phát nối bản Đã Cắt</button>
              <button type="button" class="actw-btn" id="actw-close" style="background:#475569;">✕ Đóng</button>
            </div>
          </div>

          <div class="actw-top">
            <div style="text-align:center;">
              <video id="actw-player" controls playsinline style="width:100%; max-height:155px; background:#000; border-radius:9px; border:1px solid #334155;"></video>
              <div style="font-size:10.5px; color:#94a3b8; margin-top:3px;">Vị trí video đang phát: <b id="actw-cur-time" style="color:#38bdf8;">00:00.0</b></div>
            </div>
            <div id="actw-map-area"></div>
          </div>

          <div class="actw-cols">
            <div class="actw-col" style="border-color:#065f46;">
              <div class="actw-col-head" style="background:rgba(16,185,129,0.12); color:#34d399;">
                <span id="actw-used-title">✅ PHẦN ĐÃ CẮT (Đang ghép vào Video)</span>
                <span style="font-size:10.5px; color:#a7f3d0;">Sắp xếp • Gọt giây • Tách đôi</span>
              </div>
              <div class="actw-col-list" id="actw-used-list"></div>
            </div>

            <div class="actw-col" style="border-color:#9a3412;">
              <div class="actw-col-head" style="background:rgba(249,115,22,0.12); color:#fdba74;">
                <span id="actw-unused-title">🎞️ PHẦN CHƯA CẮT / CÒN LẠI TRÊN VIDEO</span>
                <span style="font-size:10.5px; color:#fed7aa;">Bấm ➕ để lấy ghép lại</span>
              </div>
              <div class="actw-col-list" id="actw-unused-list"></div>
            </div>
          </div>

          <div class="actw-foot">
            <div id="actw-summary" style="font-size:12px; color:#cbd5e1;"></div>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              <button type="button" class="actw-btn" id="actw-undo">↩️ Hoàn tác</button>
              <button type="button" class="actw-btn" id="actw-reset">↺ Về bản AI gốc</button>
              <button type="button" class="actw-btn" id="actw-apply" style="background:#10b981; color:#052e16; padding:7px 16px; font-size:12.5px;">✅ Áp Dụng Vào Bản Dựng</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modal);

      document.getElementById('actw-close').onclick = closeWorkbenchModal;
      document.getElementById('actw-play-seq').onclick = previewUsedSequence;
      document.getElementById('actw-undo').onclick = doUndo;
      document.getElementById('actw-reset').onclick = resetToOriginal;
      document.getElementById('actw-apply').onclick = applyDraftToMainStudio;

      const player = document.getElementById('actw-player');
      player.ontimeupdate = () => {
        if (playMode === 'idle') updateMapPlayhead(player.currentTime || 0);
      };
    }

    modal.style.display = 'flex';
    syncPlayerClip(activeClipIdx, customInSec, false);
    renderWorkbenchBody();
  }

  function renderVisualMapOnly() {
    const area = document.getElementById('actw-map-area');
    if (!area || !draftPlan) return;

    const clipIndices = getAllClipIndices();
    const totalDur = getClipDuration(activeClipIdx);
    const clipSegs = draftPlan.segments
      .map((s, idx) => ({ ...s, origIdx: idx }))
      .filter((s) => (Number(s.clipIndex) || 0) === activeClipIdx);
    const clipGaps = computeUnusedGapsForClip(activeClipIdx, draftPlan.segments, 0.4);

    const usedBlocks = clipSegs.map((s) => {
      const l = (s.startSec / totalDur) * 100;
      const w = Math.max(1.2, ((s.endSec - s.startSec) / totalDur) * 100);
      return `<div data-map-play="${s.origIdx}" title="Đã cắt #${s.origIdx + 1}: ${s.startSec}→${s.endSec}s (${escHtml(s.label)})" style="position:absolute; top:3px; bottom:3px; left:${l.toFixed(2)}%; width:${w.toFixed(2)}%; background:rgba(16,185,129,0.75); border:1px solid #6ee7b7; border-radius:4px; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:9.5px; font-weight:800; color:#fff; overflow:hidden;">#${s.origIdx + 1}</div>`;
    }).join('');

    const gapBlocks = clipGaps.map((g, gi) => {
      const l = (g.startSec / totalDur) * 100;
      const w = Math.max(1.0, ((g.endSec - g.startSec) / totalDur) * 100);
      return `<div data-map-gap="${gi}" title="Chưa cắt: ${g.startSec}→${g.endSec}s (${g.durationSec}s) — Nhấp để nạp lên khung cắt" style="position:absolute; top:5px; bottom:5px; left:${l.toFixed(2)}%; width:${w.toFixed(2)}%; background:repeating-linear-gradient(45deg,rgba(249,115,22,0.3),rgba(249,115,22,0.3) 4px,rgba(30,41,59,0.5) 4px,rgba(30,41,59,0.5) 8px); border:1px dashed #fb923c; border-radius:4px; cursor:pointer;"></div>`;
    }).join('');

    area.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <div style="display:flex; gap:4px; flex-wrap:wrap; align-items:center;">
          <span style="font-size:11px; font-weight:800; color:#cbd5e1;">Sơ đồ Clip gốc:</span>
          ${clipIndices.map((ci) => `
            <button type="button" data-pick-clip="${ci}" style="padding:3px 8px; border-radius:6px; font-size:10.5px; font-weight:700; cursor:pointer; border:1px solid ${activeClipIdx === ci ? '#38bdf8' : '#334155'}; background:${activeClipIdx === ci ? '#0c4a6e' : '#1e293b'}; color:#fff;">
              Clip #${ci + 1} (${totalDur && activeClipIdx === ci ? totalDur.toFixed(1) : getClipDuration(ci).toFixed(1)}s)
            </button>
          `).join('')}
        </div>
        <div style="font-size:10.5px; display:flex; gap:10px;">
          <span style="color:#34d399;">■ Đã cắt (${clipSegs.length})</span>
          <span style="color:#fb923c;">▨ Chưa dùng (${clipGaps.length})</span>
        </div>
      </div>

      <!-- Thanh sơ đồ trực quan Đã Cắt vs Chưa Cắt -->
      <div id="actw-map-bar" style="position:relative; height:36px; background:#050914; border:1px solid #334155; border-radius:8px; overflow:hidden; cursor:crosshair; margin-bottom:8px;">
        ${gapBlocks}
        ${usedBlocks}
        <div id="actw-map-ph" style="position:absolute; top:0; bottom:0; left:0%; width:2px; background:#f43f5e; box-shadow:0 0 6px #f43f5e; pointer-events:none; z-index:10;"></div>
      </div>

      <!-- Bộ cắt đoạn tự do từ Video Gốc [In -> Out] -->
      <div style="background:#11192d; border:1px solid #334155; border-radius:8px; padding:7px 9px;">
        <div style="font-size:10.5px; font-weight:800; color:#38bdf8; margin-bottom:5px;">✂️ CẮT THÊM ĐOẠN TỰ DO TỪ CLIP #${activeClipIdx + 1} (Hoặc bấm "Cắt tỉa" từ cột Phần Chưa Cắt):</div>
        <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center;">
          <button type="button" class="actw-btn" id="actw-set-in" style="background:#1e3a8a; font-size:10.5px;">📍 Lấy Đầu (In)</button>
          <input type="number" step="0.1" min="0" max="${totalDur}" id="actw-in-val" class="actw-inp" value="${customInSec}" style="width:62px;" />
          <span style="color:#64748b;">→</span>
          <button type="button" class="actw-btn" id="actw-set-out" style="background:#1e3a8a; font-size:10.5px;">📍 Lấy Cuối (Out)</button>
          <input type="number" step="0.1" min="0" max="${totalDur}" id="actw-out-val" class="actw-inp" value="${customOutSec}" style="width:62px;" />
          <input type="text" id="actw-custom-lbl" class="actw-inp" value="${escHtml(customLabel)}" placeholder="Tên cảnh (tuỳ chọn)..." style="flex:1; min-width:110px;" />
          <button type="button" class="actw-btn" id="actw-prev-custom" style="background:#4f46e5; font-size:10.5px;">▶️ Xem</button>
          <button type="button" class="actw-btn" id="actw-add-custom" style="background:#10b981; color:#052e16; font-size:10.5px;">+ Ghép vào Bản Dựng</button>
        </div>
      </div>
    `;

    area.querySelectorAll('[data-pick-clip]').forEach((b) => {
      b.onclick = () => {
        stopPlayer();
        activeClipIdx = Number(b.getAttribute('data-pick-clip')) || 0;
        const d = getClipDuration(activeClipIdx);
        customInSec = 0;
        customOutSec = Math.min(d, 3);
        syncPlayerClip(activeClipIdx, 0, false);
        renderWorkbenchBody();
      };
    });

    const bar = document.getElementById('actw-map-bar');
    bar.onclick = (e) => {
      const segDiv = e.target.closest('[data-map-play]');
      if (segDiv) {
        const s = draftPlan.segments[Number(segDiv.getAttribute('data-map-play'))];
        if (s) previewRange(Number(s.clipIndex) || 0, s.startSec, s.endSec, s.speed);
        return;
      }
      const gapDiv = e.target.closest('[data-map-gap]');
      if (gapDiv) {
        const g = clipGaps[Number(gapDiv.getAttribute('data-map-gap'))];
        if (g) { loadGapIntoCutter(g.clipIndex, g.startSec, g.endSec); previewRange(g.clipIndex, g.startSec, g.endSec, 1.0); }
        return;
      }
      const rect = bar.getBoundingClientRect();
      const t = Number((((e.clientX - rect.left) / Math.max(1, rect.width)) * totalDur).toFixed(2));
      syncPlayerClip(activeClipIdx, t, false);
      updateMapPlayhead(t);
    };

    document.getElementById('actw-set-in').onclick = () => {
      const p = document.getElementById('actw-player');
      customInSec = Number((p ? p.currentTime : 0).toFixed(2));
      if (customOutSec <= customInSec + 0.3) customOutSec = Number(Math.min(totalDur, customInSec + 3).toFixed(2));
      renderVisualMapOnly();
    };
    document.getElementById('actw-set-out').onclick = () => {
      const p = document.getElementById('actw-player');
      customOutSec = Number((p ? p.currentTime : 3).toFixed(2));
      if (customInSec >= customOutSec - 0.3) customInSec = Number(Math.max(0, customOutSec - 3).toFixed(2));
      renderVisualMapOnly();
    };
    document.getElementById('actw-in-val').onchange = (e) => { customInSec = Number(e.target.value) || 0; };
    document.getElementById('actw-out-val').onchange = (e) => { customOutSec = Number(e.target.value) || 0; };
    document.getElementById('actw-custom-lbl').oninput = (e) => { customLabel = e.target.value; };
    document.getElementById('actw-prev-custom').onclick = () => {
      const st = Number(document.getElementById('actw-in-val').value) || 0;
      const en = Number(document.getElementById('actw-out-val').value) || st + 2;
      previewRange(activeClipIdx, st, en, 1.0);
    };
    document.getElementById('actw-add-custom').onclick = () => {
      const st = Number(document.getElementById('actw-in-val').value) || 0;
      const en = Number(document.getElementById('actw-out-val').value) || st + 2;
      const lbl = (document.getElementById('actw-custom-lbl').value || '').trim();
      addSegmentToDraft(activeClipIdx, st, en, lbl, 'chronological');
    };
  }

  function renderWorkbenchBody() {
    if (!draftPlan) return;
    renderVisualMapOnly();

    const usedList = document.getElementById('actw-used-list');
    const unusedList = document.getElementById('actw-unused-list');
    const usedTitle = document.getElementById('actw-used-title');
    const unusedTitle = document.getElementById('actw-unused-title');
    const sumEl = document.getElementById('actw-summary');
    const undoBtn = document.getElementById('actw-undo');

    const segs = draftPlan.segments || [];
    const allGaps = computeAllUnusedGaps(segs);
    const totalOutSec = segs.reduce((acc, s) => acc + (s.endSec - s.startSec) / (s.speed || 1), 0);
    const totalUnusedSec = allGaps.reduce((acc, g) => acc + g.durationSec, 0);

    if (usedTitle) usedTitle.textContent = `✅ PHẦN ĐÃ CẮT (${segs.length}/${MAX_SEGMENTS} cảnh • ${totalOutSec.toFixed(1)}s)`;
    if (unusedTitle) unusedTitle.textContent = `🎞️ PHẦN CHƯA CẮT / CÒN LẠI (${allGaps.length} khúc • ${totalUnusedSec.toFixed(1)}s)`;
    if (sumEl) {
      sumEl.innerHTML = `Thành phẩm: <b style="color:#4ade80;">${segs.length} cảnh (~${totalOutSec.toFixed(1)}s)</b> • Còn lại chưa dùng: <b style="color:#fb923c;">${allGaps.length} khúc (${totalUnusedSec.toFixed(1)}s)</b>`;
    }
    if (undoBtn) {
      undoBtn.disabled = undoStack.length === 0;
      undoBtn.style.opacity = undoStack.length ? '1' : '0.45';
    }

    // 1. CỘT TRÁI: PHẦN ĐÃ CẮT
    usedList.innerHTML = segs.map((s, idx) => {
      const ci = Number(s.clipIndex) || 0;
      const outDur = ((s.endSec - s.startSec) / (s.speed || 1)).toFixed(1);
      return `
        <div style="background:#0a1520; border:1px solid #14532d; border-radius:9px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:5px; margin-bottom:5px;">
            <span style="font-size:11px; font-weight:800; color:#38bdf8;">#${idx + 1} • Clip #${ci + 1} [${s.startSec}s → ${s.endSec}s] <span style="color:#4ade80;">(${outDur}s)</span></span>
            <div style="display:flex; gap:3px;">
              <button type="button" class="actw-btn" data-u-play="${idx}" style="padding:3px 7px; font-size:10.5px; background:#4f46e5;" title="Xem thử cảnh này">▶️</button>
              <button type="button" class="actw-btn" data-u-up="${idx}" ${idx === 0 ? 'disabled' : ''} style="padding:3px 6px; font-size:10px; opacity:${idx === 0 ? 0.35 : 1};" title="Đẩy lên trên">▲</button>
              <button type="button" class="actw-btn" data-u-dn="${idx}" ${idx === segs.length - 1 ? 'disabled' : ''} style="padding:3px 6px; font-size:10px; opacity:${idx === segs.length - 1 ? 0.35 : 1};" title="Đẩy xuống dưới">▼</button>
              <button type="button" class="actw-btn" data-u-split="${idx}" style="padding:3px 7px; font-size:10px; background:#7c3aed;" title="Tách đôi cảnh này">✂️ Tách</button>
              <button type="button" class="actw-btn" data-u-rm="${idx}" style="padding:3px 7px; font-size:10px; background:#b91c1c;" title="Bỏ ra cột Phần Chưa Dùng">✕ Bỏ</button>
            </div>
          </div>

          <input class="actw-inp" data-u-lbl="${idx}" value="${escHtml(s.label)}" style="width:100%; box-sizing:border-box; margin-bottom:5px;" placeholder="Mô tả ngắn cảnh này..." />

          <div style="display:flex; gap:5px; flex-wrap:wrap; align-items:center; font-size:10.5px;">
            <span style="color:#94a3b8;">Đầu:</span>
            <button type="button" class="actw-btn" data-u-nudge="${idx}:start:-0.2" style="padding:2px 5px; font-size:10px;">-0.2</button>
            <input type="number" step="0.1" class="actw-inp" data-u-st="${idx}" value="${s.startSec}" style="width:54px;" />
            <button type="button" class="actw-btn" data-u-nudge="${idx}:start:0.2" style="padding:2px 5px; font-size:10px;">+0.2</button>

            <span style="color:#94a3b8; margin-left:4px;">Cuối:</span>
            <button type="button" class="actw-btn" data-u-nudge="${idx}:end:-0.2" style="padding:2px 5px; font-size:10px;">-0.2</button>
            <input type="number" step="0.1" class="actw-inp" data-u-en="${idx}" value="${s.endSec}" style="width:54px;" />
            <button type="button" class="actw-btn" data-u-nudge="${idx}:end:0.2" style="padding:2px 5px; font-size:10px;">+0.2</button>

            <select class="actw-sel" data-u-spd="${idx}" style="margin-left:auto;">
              ${SPEEDS.map((sp) => `<option value="${sp}" ${Number(s.speed || 1) === sp ? 'selected' : ''}>${sp}x</option>`).join('')}
            </select>
            <select class="actw-sel" data-u-tr="${idx}">
              ${TRANSITIONS.map((t) => `<option value="${t.id}" ${s.transition === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}
            </select>
          </div>
        </div>
      `;
    }).join('');

    // 2. CỘT PHẢI: PHẦN CHƯA CẮT / CÒN LẠI
    if (!allGaps.length) {
      unusedList.innerHTML = '<div style="font-size:11.5px; color:#94a3b8; padding:14px; text-align:center;">Toàn bộ thời lượng video gốc đều đang được sử dụng trong cột Phần Đã Cắt!</div>';
    } else {
      unusedList.innerHTML = allGaps.map((g, gi) => `
        <div style="background:#171214; border:1px dashed #9a3412; border-radius:9px; padding:8px; margin-bottom:7px;">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
            <span style="font-size:11.5px; font-weight:800; color:#fdba74;">Clip #${g.clipIndex + 1} [${fmtSec(g.startSec)} → ${fmtSec(g.endSec)}]</span>
            <span style="font-size:10.5px; color:#94a3b8; font-weight:700;">Dài ${g.durationSec.toFixed(1)}s</span>
          </div>
          <div style="display:flex; gap:4px; flex-wrap:wrap;">
            <button type="button" class="actw-btn" data-g-play="${gi}" style="padding:4px 8px; font-size:10.5px; background:#4f46e5;">▶️ Xem khúc này</button>
            <button type="button" class="actw-btn" data-g-ins="${gi}" style="padding:4px 8px; font-size:10.5px; background:#059669;" title="Chèn vào đúng vị trí thời gian tương ứng bên cột Đã Cắt">➕ Chèn đúng chỗ</button>
            <button type="button" class="actw-btn" data-g-app="${gi}" style="padding:4px 8px; font-size:10.5px; background:#0284c7;">➕ Nối cuối</button>
            <button type="button" class="actw-btn" data-g-trim="${gi}" style="padding:4px 8px; font-size:10.5px; background:#7c3aed;" title="Đưa lên khung In/Out phía trên để cắt nhỏ hơn trước khi ghép">✂️ Cắt tỉa</button>
          </div>
        </div>
      `).join('');
    }

    // Gắn sự kiện Cột Trái
    usedList.querySelectorAll('[data-u-play]').forEach((b) => {
      b.onclick = () => {
        const s = draftPlan.segments[Number(b.getAttribute('data-u-play'))];
        if (s) previewRange(Number(s.clipIndex) || 0, s.startSec, s.endSec, s.speed);
      };
    });
    usedList.querySelectorAll('[data-u-up]').forEach((b) => { b.onclick = () => moveSegment(Number(b.getAttribute('data-u-up')), -1); });
    usedList.querySelectorAll('[data-u-dn]').forEach((b) => { b.onclick = () => moveSegment(Number(b.getAttribute('data-u-dn')), 1); });
    usedList.querySelectorAll('[data-u-split]').forEach((b) => { b.onclick = () => splitSegmentAt(Number(b.getAttribute('data-u-split'))); });
    usedList.querySelectorAll('[data-u-rm]').forEach((b) => { b.onclick = () => removeSegmentAt(Number(b.getAttribute('data-u-rm'))); });
    usedList.querySelectorAll('[data-u-nudge]').forEach((b) => {
      b.onclick = () => {
        const [iStr, edge, dStr] = b.getAttribute('data-u-nudge').split(':');
        nudgeSegmentEdge(Number(iStr), edge, Number(dStr));
      };
    });
    usedList.querySelectorAll('[data-u-lbl]').forEach((inp) => {
      inp.onchange = () => {
        const idx = Number(inp.getAttribute('data-u-lbl'));
        pushUndo();
        draftPlan.segments[idx].label = inp.value.trim() || `Cảnh #${idx + 1}`;
      };
    });
    usedList.querySelectorAll('[data-u-st]').forEach((inp) => {
      inp.onchange = () => {
        const idx = Number(inp.getAttribute('data-u-st'));
        const seg = draftPlan.segments[idx];
        const v = Number(inp.value);
        if (!Number.isNaN(v)) {
          pushUndo();
          seg.startSec = Number(Math.max(0, Math.min(seg.endSec - 0.3, v)).toFixed(2));
          renderWorkbenchBody();
        }
      };
    });
    usedList.querySelectorAll('[data-u-en]').forEach((inp) => {
      inp.onchange = () => {
        const idx = Number(inp.getAttribute('data-u-en'));
        const seg = draftPlan.segments[idx];
        const maxDur = getClipDuration(Number(seg.clipIndex) || 0);
        const v = Number(inp.value);
        if (!Number.isNaN(v)) {
          pushUndo();
          seg.endSec = Number(Math.min(maxDur, Math.max(seg.startSec + 0.3, v)).toFixed(2));
          renderWorkbenchBody();
        }
      };
    });
    usedList.querySelectorAll('[data-u-spd]').forEach((sel) => {
      sel.onchange = () => {
        const idx = Number(sel.getAttribute('data-u-spd'));
        pushUndo();
        draftPlan.segments[idx].speed = Number(sel.value) || 1.0;
        renderWorkbenchBody();
      };
    });
    usedList.querySelectorAll('[data-u-tr]').forEach((sel) => {
      sel.onchange = () => {
        const idx = Number(sel.getAttribute('data-u-tr'));
        pushUndo();
        draftPlan.segments[idx].transition = sel.value;
      };
    });

    // Gắn sự kiện Cột Phải (Phần Chưa Cắt)
    unusedList.querySelectorAll('[data-g-play]').forEach((b) => {
      b.onclick = () => {
        const g = allGaps[Number(b.getAttribute('data-g-play'))];
        if (g) previewRange(g.clipIndex, g.startSec, g.endSec, 1.0);
      };
    });
    unusedList.querySelectorAll('[data-g-ins]').forEach((b) => {
      b.onclick = () => {
        const g = allGaps[Number(b.getAttribute('data-g-ins'))];
        if (g) addSegmentToDraft(g.clipIndex, g.startSec, g.endSec, `Khúc lấy lại [${g.startSec}→${g.endSec}s]`, 'chronological');
      };
    });
    unusedList.querySelectorAll('[data-g-app]').forEach((b) => {
      b.onclick = () => {
        const g = allGaps[Number(b.getAttribute('data-g-app'))];
        if (g) addSegmentToDraft(g.clipIndex, g.startSec, g.endSec, `Khúc ghép thêm [${g.startSec}→${g.endSec}s]`, 'append');
      };
    });
    unusedList.querySelectorAll('[data-g-trim]').forEach((b) => {
      b.onclick = () => {
        const g = allGaps[Number(b.getAttribute('data-g-trim'))];
        if (g) { loadGapIntoCutter(g.clipIndex, g.startSec, g.endSec); previewRange(g.clipIndex, g.startSec, g.endSec, 1.0); }
      };
    });
  }

  // ================= 7. GẮN NÚT MỞ BẢNG PHỤ NGAY TẠI KHU VỰC "TIMELINE ĐA CLIP" =================
  function injectWorkbenchTriggerButton() {
    const autoResult = document.getElementById('ac-auto-result');
    if (!autoResult || !autoResult.children.length) return;
    if (document.getElementById('actw-open-banner')) return;

    // Tìm đúng khung Co-Pilot bên dưới danh sách TIMELINE ĐA CLIP để chèn ngay phía trên nó
    const cpInput = document.getElementById('ac-copilot-input');
    const cpBox = cpInput ? cpInput.closest('div[style*="border-radius:10px"]') : null;

    const banner = document.createElement('div');
    banner.id = 'actw-open-banner';
    banner.style.cssText = 'margin-top:8px; background:linear-gradient(135deg,rgba(14,165,233,0.14),rgba(124,58,237,0.16)); border:1px solid #0284c7; border-radius:9px; padding:8px 10px; display:flex; align-items:center; justify-content:space-between; gap:8px; flex-wrap:wrap;';
    banner.innerHTML = `
      <div style="font-size:11px; color:#e0f2fe; line-height:1.35;">
        <b style="color:#38bdf8;">🎛️ Bảng Phụ Cắt Ghép (Đã Cắt / Phần Chưa Dùng)</b><br/>
        <span style="color:#94a3b8; font-size:10px;">Xem trực tiếp cả khúc đã giữ lẫn khúc bị cắt bỏ, tự do thêm/bỏ/tách/đổi vị trí cảnh.</span>
      </div>
      <button type="button" class="acp-btn" id="actw-open-btn" style="background:linear-gradient(135deg,#0284c7,#7c3aed); font-size:11px; padding:7px 11px; white-space:nowrap;">✂️ Mở Bảng Cắt Ghép</button>
    `;

    if (cpBox && cpBox.parentNode) {
      cpBox.parentNode.insertBefore(banner, cpBox);
    } else {
      autoResult.prepend(banner);
    }

    document.getElementById('actw-open-btn').onclick = openWorkbenchModal;
  }

  function bootWatcher() {
    const autoResult = document.getElementById('ac-auto-result');
    if (!autoResult) return false;
    injectWorkbenchTriggerButton();
    const obs = new MutationObserver(() => injectWorkbenchTriggerButton());
    obs.observe(autoResult, { childList: true, subtree: true });
    return true;
  }

  installBridges();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (bootWatcher() || tries > 60) clearInterval(bootTimer);
  }, 250);
})();
