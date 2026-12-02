/**
 * AutoCut Studio AI — Patch Phần 4 v1.2: Full-Edge Original Preservation + Seamless Sentence-Boundary Cut
 * Khắc phục triệt để lỗi cắt nhầm phần đầu & phần cuối video, giữ trọn nội dung nguyên bản:
 *  1. Tự đo chính xác thời lượng gốc (duration) của clip ngay khi nạp ở Bước 1
 *  2. Khóa trọn phần mở đầu (0.0s) và kéo hết câu kết + đệm bù trễ STT (+0.9s) tới sát cuối clip gốc
 *  3. Tự mở rộng đệm cuối mỗi vết cắt (+0.45s) để không bao giờ chém cụt chữ cuối
 * CÁCH LY 100%: Giữ nguyên vị trí giữa motion-layout-fix.js và real-speech-lock.js trong index.html.
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_seamless_cut_fix_v2';

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') {
        return {
          enabled: true,
          preserveEdges: true,
          keepOrder: true,
          mergeAdjacent: true,
          padSec: 0.22,
          mergeGapSec: 1.2,
          ...s
        };
      }
    } catch (_) {}
    return {
      enabled: true,
      preserveEdges: true,
      keepOrder: true,
      mergeAdjacent: true,
      padSec: 0.22,
      mergeGapSec: 1.2
    };
  }

  let cfg = loadCfg();
  const realClipDurations = new Map(); // clipIndex -> exact durationSec
  let trackedClipCount = 0;

  function saveCfg() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function updateStatus(msg, color = '#4ade80') {
    const el = document.getElementById('acscf-status');
    if (el) { el.textContent = msg; el.style.color = color; }
  }

  function countWords(txt) {
    return String(txt || '').trim().split(/\s+/).filter(Boolean).length;
  }

  function probeVideoDuration(file, clipIdx) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.src = url;
    const cleanup = () => { URL.revokeObjectURL(url); };
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration) && v.duration > 0.2) {
        realClipDurations.set(clipIdx, Number(v.duration.toFixed(2)));
      }
      cleanup();
    };
    v.onerror = cleanup;
  }

  // Theo dõi file nạp ở Bước 1 để nắm chính xác 100% thời lượng thật của từng clip gốc
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.type !== 'file') return;
    if (t.id === 'ac-raw-input') {
      const files = Array.from(t.files || []).slice(0, Math.max(0, 8 - trackedClipCount));
      files.forEach((f) => {
        const idx = trackedClipCount++;
        probeVideoDuration(f, idx);
      });
    } else if (t.id === 'rawVideoInput' && t.files?.[0]) {
      realClipDurations.clear();
      trackedClipCount = 1;
      probeVideoDuration(t.files[0], 0);
    }
  }, true);

  document.addEventListener('click', (e) => {
    const rm = e.target?.closest?.('[data-rm-clip]');
    if (!rm) return;
    const idx = Number(rm.getAttribute('data-rm-clip'));
    if (!Number.isNaN(idx) && idx >= 0) {
      realClipDurations.delete(idx);
      trackedClipCount = Math.max(0, trackedClipCount - 1);
    }
  }, true);

  // ================= 1. BẢO TOÀN PHẦN ĐẦU / CUỐI NGUYÊN BẢN + CẮT LIỀN MẠCH =================
  function repairTalkingHeadSegments(rawSegments, realLines, clipsInfo) {
    if (!Array.isArray(rawSegments) || !rawSegments.length) return { segments: rawSegments || [], changed: false };

    const clipDurMap = new Map();
    realClipDurations.forEach((dur, idx) => clipDurMap.set(idx, dur));
    (clipsInfo || []).forEach((c) => {
      const ci = Number(c?.clipIndex) || 0;
      const d = Number(c?.durationSec) || 0;
      if (d > 0 && (!clipDurMap.has(ci) || d > clipDurMap.get(ci))) clipDurMap.set(ci, d);
    });

    const validLines = (Array.isArray(realLines) ? realLines : [])
      .filter((l) => l && l.status !== 'cut' && !l.isBackstage && !l.isMeaningless && countWords(l.cleanText || l.text) > 0)
      .map((l) => ({
        clipIndex: Number(l.clipIndex) || 0,
        startSec: Math.max(0, Number(l.startSec) || 0),
        endSec: Math.max(0.25, Number(l.endSec) || (Number(l.startSec) || 0) + 1.5),
        words: countWords(l.cleanText || l.text)
      }))
      .sort((a, b) => (a.clipIndex - b.clipIndex) || (a.startSec - b.startSec));

    validLines.forEach((l) => {
      const cur = clipDurMap.get(l.clipIndex) || 0;
      if (l.endSec + 0.9 > cur) clipDurMap.set(l.clipIndex, Number((l.endSec + 0.9).toFixed(2)));
    });

    const padStart = Math.min(0.35, Math.max(0.10, Number(cfg.padSec) || 0.22));
    // Đệm cuối tối thiểu 0.45s để bù độ lệch mốc STT sớm ~0.5s, chống chém cụt âm cuối
    const padEnd = Math.max(0.45, padStart + 0.22);

    let segs = rawSegments.map((s) => ({ ...s, clipIndex: Number(s.clipIndex) || 0 }));

    // 1. Giữ đúng trình tự thời gian câu chuyện
    if (cfg.keepOrder) {
      segs.sort((a, b) => (a.clipIndex - b.clipIndex) || ((Number(a.startSec) || 0) - (Number(b.startSec) || 0)));
    }

    // 2. Kéo mép cắt ra đúng đầu/cuối câu thoại hoàn chỉnh
    segs = segs.map((s) => {
      const ci = s.clipIndex;
      const maxDur = clipDurMap.get(ci) || Math.max(Number(s.endSec) || 10, 10);
      const cLines = validLines.filter((l) => l.clipIndex === ci);
      let st = Math.max(0, Number(s.startSec) || 0);
      let en = Math.min(maxDur, Math.max(st + 0.4, Number(s.endSec) || st + 2.5));

      if (cLines.length) {
        const cutStartLine = cLines.find((l) => st > l.startSec + 0.04 && st < l.endSec - 0.06);
        if (cutStartLine) st = Math.max(0, cutStartLine.startSec - padStart);

        const cutEndLine = cLines.find((l) => en > l.startSec + 0.06 && en < l.endSec + 0.35);
        if (cutEndLine) en = Math.min(maxDur, Math.max(en, cutEndLine.endSec + padEnd));
      }

      return {
        ...s,
        startSec: Number(st.toFixed(2)),
        endSec: Number(Math.max(st + 0.5, en).toFixed(2)),
        speed: 1.0,
        zoomFrom: 1.0,
        zoomTo: Math.min(1.05, Math.max(1.0, Number(s.zoomTo) || 1.04)),
        easing: 'easeInOutCubic'
      };
    });

    // 3. KHÓA NGUYÊN BẢN PHẦN ĐẦU & PHẦN CUỐI (KHÔNG BAO GIỜ CẮT NHẦM CÂU MỞ ĐẦU / CÂU KẾT THÚC)
    if (cfg.preserveEdges && segs.length > 0) {
      // 3a. Phần đầu: kéo cảnh đầu tiên phủ trọn từ 0.0s (hoặc sát đầu câu nói đầu tiên nếu trước đó im lặng >3s)
      const firstSeg = segs[0];
      const firstClipLines = validLines.filter((l) => l.clipIndex === firstSeg.clipIndex);
      if (firstClipLines.length) {
        const firstSpeechStart = firstClipLines[0].startSec;
        const targetStart = firstSpeechStart <= 3.0 ? 0.0 : Math.max(0, firstSpeechStart - 0.45);
        if (firstSeg.startSec > targetStart) {
          firstSeg.startSec = Number(targetStart.toFixed(2));
        }
      } else if (firstSeg.startSec <= 4.0) {
        firstSeg.startSec = 0.0;
      }

      // 3b. Phần cuối: kéo cảnh cuối cùng phủ trọn hết câu nói cuối + 0.9s (hoặc hết thời lượng clip gốc)
      const lastSeg = segs[segs.length - 1];
      const lastClipMax = clipDurMap.get(lastSeg.clipIndex) || lastSeg.endSec;
      const lastClipLines = validLines.filter((l) => l.clipIndex === lastSeg.clipIndex);

      if (lastClipLines.length) {
        const lastSpeechEnd = lastClipLines[lastClipLines.length - 1].endSec;
        // Cộng +0.90s bù trễ STT; nếu phần đuôi còn lại <= 3.5s thì giữ nguyên tới đúng cuối clip gốc
        let targetEnd = Math.min(lastClipMax, lastSpeechEnd + 0.90);
        if (lastClipMax - targetEnd <= 3.5) {
          targetEnd = lastClipMax;
        }
        if (lastSeg.endSec < targetEnd) {
          lastSeg.endSec = Number(targetEnd.toFixed(2));
        }
      } else if (lastClipMax > lastSeg.endSec && (lastClipMax - lastSeg.endSec) <= 5.0) {
        lastSeg.endSec = Number(lastClipMax.toFixed(2));
      }
    }

    // 4. Tự gộp các đoạn thoại liền kề không có câu cắt/lỗi ở giữa thành mạch kể liền lạc
    let finalSegs = segs;
    if (cfg.mergeAdjacent && segs.length > 1) {
      const maxGap = Math.min(2.5, Math.max(0.45, Number(cfg.mergeGapSec) || 1.2));
      const merged = [segs[0]];

      for (let i = 1; i < segs.length; i++) {
        const cur = merged[merged.length - 1];
        const nxt = segs[i];
        const sameClip = cur.clipIndex === nxt.clipIndex;
        const gap = nxt.startSec - cur.endSec;

        let shouldMerge = false;
        if (sameClip && gap <= 0.45) {
          shouldMerge = true;
        } else if (sameClip && gap <= maxGap) {
          const hasSkippedSpeech = (Array.isArray(realLines) ? realLines : []).some((l) => {
            if (Number(l.clipIndex || 0) !== cur.clipIndex) return false;
            const ls = Number(l.startSec) || 0;
            const le = Number(l.endSec) || ls + 1;
            return ls >= cur.endSec + 0.12 && le <= nxt.startSec - 0.12 && countWords(l.text) >= 3;
          });
          if (!hasSkippedSpeech) shouldMerge = true;
        }

        if (shouldMerge) {
          cur.endSec = Number(Math.max(cur.endSec, nxt.endSec).toFixed(2));
          if (cur.label && !cur.label.includes('liền mạch')) {
            cur.label = `${cur.label.slice(0, 22)} (liền mạch)`;
          }
        } else {
          merged.push(nxt);
        }
      }
      finalSegs = merged;
    }

    // 5. Tắt chuyển cảnh giật & SFX nổ giữa mạch thoại liên tục
    finalSegs = finalSegs.map((s, idx) => {
      const prevSameClip = idx > 0 && finalSegs[idx - 1].clipIndex === s.clipIndex;
      return {
        ...s,
        transition: idx === 0 || prevSameClip ? 'none' : 'fade',
        sfx: 'none'
      };
    });

    return { segments: finalSegs, changed: true };
  }

  function clampMotionCuesToDuration(cues, segments) {
    if (!Array.isArray(cues) || !cues.length || !Array.isArray(segments) || !segments.length) return cues;
    const totalDur = segments.reduce((sum, s) => sum + Math.max(0.2, (Number(s.endSec) - Number(s.startSec)) / (Number(s.speed) || 1)), 0);
    return cues
      .filter((c) => c && (Number(c.startSec) || 0) < totalDur - 0.9)
      .map((c) => {
        const st = Math.max(1.4, Number(c.startSec) || 1.4);
        const en = Math.min(totalDur - 0.15, Math.max(st + 1.4, Number(c.endSec) || st + 3.2));
        return { ...c, startSec: Number(st.toFixed(2)), endSec: Number(en.toFixed(2)) };
      });
  }

  // ================= 2. CAN THIỆP FETCH =================
  if (!window.__acSeamlessCutPatched) {
    window.__acSeamlessCutPatched = true;
    const prevFetch = window.fetch.bind(window);

    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (!isProxyPost) return prevFetch(input, init);

      let payload = null;
      try { payload = JSON.parse(init.body); } catch (_) { return prevFetch(input, init); }

      const isEditAction = payload && (payload.action === 'auto_scan_and_edit' || payload.action === 'motion_director_plan');
      const realLines = Array.isArray(payload?.realTranscript) ? payload.realTranscript : [];
      const clipsInfo = Array.isArray(payload?.clipsInfo) ? payload.clipsInfo : [];

      if (cfg.enabled && isEditAction) {
        const edgeRule = cfg.preserveEdges
          ? 'BẮT BUỘC giữ trọn vẹn 100% phần mở đầu từ giây 0.0s (câu đầu tiên) đến hết giây cuối cùng của câu kết thúc nguyên bản, TUYỆT ĐỐI không tự ý cắt bỏ đoạn mở đầu hay đoạn kết thúc.'
          : '';
        const flowRule = `[QUY TẮC CẮT NGUYÊN BẢN v1.2]: ${edgeRule} Giữ đúng trình tự thời gian từ đầu đến cuối, KHÔNG cắt giữa câu nói, gộp các câu thoại liền nhau thành đoạn dài tự nhiên, đặt transition="none" và sfx="none" cho mọi đoạn thoại.`;
        payload.userHint = payload.userHint ? `${payload.userHint}\n${flowRule}` : flowRule;
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await prevFetch(input, init);
      if (!cfg.enabled || !res.ok || !isEditAction) return res;

      try {
        const data = await res.clone().json();
        // Không ghi đè nếu người dùng vừa chủ động bấm áp dụng bản cắt tay từ Timeline Lọc Lặp
        if (!data || !data.plan || /Retake Timeline|Real-Speech Lock/i.test(String(data.provider || ''))) return res;

        if (realLines.length > 0 || cfg.preserveEdges) {
          const fixed = repairTalkingHeadSegments(data.plan.segments, realLines, clipsInfo);
          if (fixed.changed && fixed.segments.length) {
            data.plan.segments = fixed.segments;
            if (Array.isArray(data.motionCues)) {
              data.motionCues = clampMotionCuesToDuration(data.motionCues, fixed.segments);
              data.plan.motionCues = data.motionCues;
            } else if (Array.isArray(data.plan.motionCues)) {
              data.plan.motionCues = clampMotionCuesToDuration(data.plan.motionCues, fixed.segments);
            }

            const firstSt = fixed.segments[0].startSec;
            const lastEn = fixed.segments[fixed.segments.length - 1].endSec;
            updateStatus(`✓ Đã giữ trọn nguyên bản (${firstSt}s → ${lastEn}s • ${fixed.segments.length} đoạn liền mạch)`);
            return new Response(JSON.stringify(data), {
              status: 200,
              headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
          }
        }
      } catch (_) {}
      return res;
    };
  }

  // ================= 3. KHUNG ĐIỀU KHIỂN TRONG BƯỚC 2 =================
  function mountSeamlessControls() {
    const rrCard = document.getElementById('acrr-card');
    if (!rrCard || document.getElementById('acscf-box')) return false;

    const box = document.createElement('div');
    box.id = 'acscf-box';
    box.style.cssText = 'margin:7px 0; padding:8px 9px; border-radius:9px; background:#091522; border:1px solid #10b981;';
    box.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:4px;">
        <label style="display:flex; align-items:center; gap:6px; font-size:11px; font-weight:800; color:#34d399; cursor:pointer;">
          <input type="checkbox" id="acscf-en" ${cfg.enabled ? 'checked' : ''} />
          🎬 Cắt Liền Mạch & Giữ Trọn Nguyên Bản
        </label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v1.2</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:3px; font-size:10.5px; color:#cbd5e1; margin-bottom:6px;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer; color:#fde047; font-weight:700;">
          <input type="checkbox" id="acscf-edges" ${cfg.preserveEdges ? 'checked' : ''} />
          🔒 Giữ trọn 100% phần mở đầu (0.0s) & phần kết thúc nguyên bản
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acscf-order" ${cfg.keepOrder ? 'checked' : ''} />
          Giữ đúng trình tự câu chuyện (chống đảo cảnh lung tung)
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acscf-merge" ${cfg.mergeAdjacent ? 'checked' : ''} />
          Tự gộp đoạn thoại liền kề & bỏ chuyển cảnh giật giữa câu
        </label>
      </div>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:10px; color:#94a3b8;">
        <label>Đệm hơi thở đầu câu:
          <select id="acscf-pad" class="acp-sel" style="padding:3px 6px; font-size:10.5px; margin-top:2px;">
            <option value="0.16" ${cfg.padSec == 0.16 ? 'selected' : ''}>0.16s (Gọn nhanh)</option>
            <option value="0.22" ${cfg.padSec == 0.22 ? 'selected' : ''}>0.22s (Chuẩn mượt)</option>
            <option value="0.30" ${cfg.padSec == 0.30 ? 'selected' : ''}>0.30s (Thoải mái)</option>
          </select>
        </label>
        <label>Ngưỡng gộp thoại:
          <select id="acscf-gap" class="acp-sel" style="padding:3px 6px; font-size:10.5px; margin-top:2px;">
            <option value="0.8" ${cfg.mergeGapSec == 0.8 ? 'selected' : ''}>≤ 0.8s (Cắt sát)</option>
            <option value="1.2" ${cfg.mergeGapSec == 1.2 ? 'selected' : ''}>≤ 1.2s (Chuẩn tự nhiên)</option>
            <option value="1.8" ${cfg.mergeGapSec == 1.8 ? 'selected' : ''}>≤ 1.8s (Liền mạch tối đa)</option>
          </select>
        </label>
      </div>
      <div id="acscf-status" style="font-size:10px; color:#94a3b8; margin-top:5px;">Đang khóa bảo vệ trọn vẹn phần đầu & phần cuối clip gốc</div>
    `;

    const scanBtnRow = document.getElementById('acrr-scan-btn')?.parentElement;
    if (scanBtnRow) scanBtnRow.insertAdjacentElement('beforebegin', box);
    else rrCard.appendChild(box);

    document.getElementById('acscf-en').onchange = (e) => { cfg.enabled = e.target.checked; saveCfg(); };
    document.getElementById('acscf-edges').onchange = (e) => { cfg.preserveEdges = e.target.checked; saveCfg(); };
    document.getElementById('acscf-order').onchange = (e) => { cfg.keepOrder = e.target.checked; saveCfg(); };
    document.getElementById('acscf-merge').onchange = (e) => { cfg.mergeAdjacent = e.target.checked; saveCfg(); };
    document.getElementById('acscf-pad').onchange = (e) => { cfg.padSec = Number(e.target.value) || 0.22; saveCfg(); };
    document.getElementById('acscf-gap').onchange = (e) => { cfg.mergeGapSec = Number(e.target.value) || 1.2; saveCfg(); };
    return true;
  }

  let tries = 0;
  const boot = setInterval(() => {
    if (mountSeamlessControls() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
