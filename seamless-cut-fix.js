/**
 * AutoCut Studio AI — Patch Phần 4: Seamless Sentence-Boundary Cut & Chronological Flow
 * Chống cắt cụt đầu/cuối chữ, chống cắt nhảy cóc lung tung & tự nối liền mạch video thoại.
 * CÁCH LY 100%: Đặt giữa motion-layout-fix.js và real-speech-lock.js trong index.html.
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_seamless_cut_fix_v1';

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') {
        return { enabled: true, keepOrder: true, mergeAdjacent: true, padSec: 0.20, mergeGapSec: 1.2, ...s };
      }
    } catch (_) {}
    return { enabled: true, keepOrder: true, mergeAdjacent: true, padSec: 0.20, mergeGapSec: 1.2 };
  }

  let cfg = loadCfg();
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

  // ================= 1. CHUẨN HÓA, KHỚP ĐẦU/CUỐI CÂU & GỘP MẠCH THOẠI LIỀN KỀ =================
  function repairTalkingHeadSegments(rawSegments, realLines, clipsInfo) {
    if (!Array.isArray(rawSegments) || !rawSegments.length) return { segments: rawSegments || [], changed: false };
    if (!Array.isArray(realLines) || !realLines.length) return { segments: rawSegments, changed: false };

    const validLines = realLines
      .filter((l) => l && l.status !== 'cut' && !l.isBackstage && !l.isMeaningless && countWords(l.cleanText || l.text) > 0)
      .map((l) => ({
        clipIndex: Number(l.clipIndex) || 0,
        startSec: Math.max(0, Number(l.startSec) || 0),
        endSec: Math.max(0.25, Number(l.endSec) || (Number(l.startSec) || 0) + 1.5),
        words: countWords(l.cleanText || l.text)
      }))
      .sort((a, b) => (a.clipIndex - b.clipIndex) || (a.startSec - b.startSec));

    if (!validLines.length) return { segments: rawSegments, changed: false };

    const clipDurMap = new Map();
    (clipsInfo || []).forEach((c) => {
      if (c && Number(c.durationSec) > 0) clipDurMap.set(Number(c.clipIndex) || 0, Number(c.durationSec));
    });
    validLines.forEach((l) => {
      const cur = clipDurMap.get(l.clipIndex) || 0;
      if (l.endSec + 0.4 > cur) clipDurMap.set(l.clipIndex, l.endSec + 0.4);
    });

    const pad = Math.min(0.35, Math.max(0.08, Number(cfg.padSec) || 0.20));
    let segs = rawSegments.map((s) => ({ ...s, clipIndex: Number(s.clipIndex) || 0 }));

    // 1. Giữ đúng trình tự thời gian câu chuyện (chống AI đảo đoạn cuối lên đầu làm loạn mạch kể)
    if (cfg.keepOrder) {
      segs.sort((a, b) => (a.clipIndex - b.clipIndex) || ((Number(a.startSec) || 0) - (Number(b.startSec) || 0)));
    }

    // 2. Kéo mép cắt ra đúng đầu/cuối câu thoại hoàn chỉnh + đệm hơi thở (chống cắt cụt "...tư chính là")
    segs = segs.map((s, idx) => {
      const ci = s.clipIndex;
      const maxDur = clipDurMap.get(ci) || Math.max(Number(s.endSec) || 10, 10);
      const cLines = validLines.filter((l) => l.clipIndex === ci);
      let st = Math.max(0, Number(s.startSec) || 0);
      let en = Math.min(maxDur, Math.max(st + 0.4, Number(s.endSec) || st + 2.5));

      if (cLines.length) {
        // Nếu đầu đoạn rơi vào giữa một câu đang nói -> kéo lùi về đầu câu đó
        const cutStartLine = cLines.find((l) => st > l.startSec + 0.04 && st < l.endSec - 0.08);
        if (cutStartLine) {
          st = Math.max(0, cutStartLine.startSec - pad);
        } else if (idx === 0 && st > 0 && st <= 1.25 && cLines[0].startSec <= 1.0) {
          // Mở đầu video gần câu đầu tiên -> lấy trọn từ đầu câu đầu tiên
          st = Math.max(0, cLines[0].startSec - pad);
        }

        // Nếu cuối đoạn rơi vào giữa một câu đang nói -> kéo tiếp hết câu đó
        const cutEndLine = cLines.find((l) => en > l.startSec + 0.08 && en < l.endSec - 0.04);
        if (cutEndLine) {
          en = Math.min(maxDur, cutEndLine.endSec + pad);
        }
      }

      if (idx === 0 && st <= 0.25) st = 0;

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

    // 3. Tự gộp các đoạn thoại liền kề không có lỗi/câu cắt ở giữa thành mạch kể liền lạc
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
          // Chỉ không gộp nếu bên trong khoảng hở thực sự có câu thoại bị AI chủ đích cắt bỏ (retake/lỗi)
          const hasSkippedSpeech = realLines.some((l) => {
            if (Number(l.clipIndex || 0) !== cur.clipIndex) return false;
            const ls = Number(l.startSec) || 0;
            const le = Number(l.endSec) || ls + 1;
            return ls >= cur.endSec + 0.12 && le <= nxt.startSec - 0.12 && countWords(l.text) >= 3;
          });
          if (!hasSkippedSpeech) shouldMerge = true;
        }

        if (shouldMerge) {
          cur.endSec = Number(Math.max(cur.endSec, nxt.endSec).toFixed(2));
          if (cur.label && nxt.label && !cur.label.includes('liền mạch')) {
            cur.label = `${cur.label.slice(0, 22)} (liền mạch)`;
          }
        } else {
          merged.push(nxt);
        }
      }
      finalSegs = merged;
    }

    // 4. Làm mượt chuyển cảnh: cùng 1 người nói liên tục không chớp/nổ SFX giữa mạch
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
        const st = Math.max(1.2, Number(c.startSec) || 1.2);
        const en = Math.min(totalDur - 0.15, Math.max(st + 1.4, Number(c.endSec) || st + 3.2));
        return { ...c, startSec: Number(st.toFixed(2)), endSec: Number(en.toFixed(2)) };
      });
  }

  // ================= 2. CAN THIỆP FETCH (CHẠY NGAY TRƯỚC REAL-SPEECH-LOCK TRÊN RESPONSE) =================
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

      if (cfg.enabled && isEditAction && realLines.length > 0) {
        const flowRule = '[QUY TẮC CẮT LIỀN MẠCH PHẦN 4]: Giữ đúng trình tự thời gian câu chuyện từ đầu đến cuối (không đảo đoạn sau lên trước), KHÔNG cắt giữa câu nói, gộp các câu thoại tốt liền nhau thành ít đoạn dài tự nhiên (6s-25s), đặt transition="none" và sfx="none" cho mọi đoạn thoại.';
        payload.userHint = payload.userHint ? `${payload.userHint}\n${flowRule}` : flowRule;
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await prevFetch(input, init);
      if (!cfg.enabled || !res.ok || !isEditAction || !realLines.length) return res;

      try {
        const data = await res.clone().json();
        // Không can thiệp nếu người dùng vừa bấm áp dụng bản cắt tay từ Timeline Lọc Lặp
        if (!data || !data.plan || /Retake Timeline|Real-Speech Lock/i.test(String(data.provider || ''))) return res;

        const beforeCount = Array.isArray(data.plan.segments) ? data.plan.segments.length : 0;
        const fixed = repairTalkingHeadSegments(data.plan.segments, realLines, clipsInfo);

        if (fixed.changed && fixed.segments.length) {
          data.plan.segments = fixed.segments;
          if (Array.isArray(data.motionCues)) {
            data.motionCues = clampMotionCuesToDuration(data.motionCues, fixed.segments);
            data.plan.motionCues = data.motionCues;
          } else if (Array.isArray(data.plan.motionCues)) {
            data.plan.motionCues = clampMotionCuesToDuration(data.plan.motionCues, fixed.segments);
          }

          updateStatus(`✓ Đã chỉnh mạch thoại: ${beforeCount} đoạn → ${fixed.segments.length} đoạn trọn câu (không cắt cụt chữ)`);
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { 'Content-Type': 'application/json; charset=utf-8' }
          });
        }
      } catch (_) {}
      return res;
    };
  }

  // ================= 3. KHUNG CÀI ĐẶT GỌN NGAY TRONG BƯỚC 2 (LỌC LẶP & CẮT) =================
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
          🎬 Cắt Cảnh Liền Mạch Theo Câu Hoàn Chỉnh
        </label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">Phần 4</span>
      </div>
      <div style="display:flex; flex-direction:column; gap:3px; font-size:10.5px; color:#cbd5e1; margin-bottom:6px;">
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
        <label>Đệm hơi thở:
          <select id="acscf-pad" class="acp-sel" style="padding:3px 6px; font-size:10.5px; margin-top:2px;">
            <option value="0.14" ${cfg.padSec == 0.14 ? 'selected' : ''}>0.14s (Gọn nhanh)</option>
            <option value="0.20" ${cfg.padSec == 0.20 ? 'selected' : ''}>0.20s (Chuẩn mượt)</option>
            <option value="0.28" ${cfg.padSec == 0.28 ? 'selected' : ''}>0.28s (Thoải mái)</option>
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
      <div id="acscf-status" style="font-size:10px; color:#94a3b8; margin-top:5px;">Tự bảo vệ trọn vẹn câu nói khi chạy AI dựng video</div>
    `;

    const scanBtnRow = document.getElementById('acrr-scan-btn')?.parentElement;
    if (scanBtnRow) scanBtnRow.insertAdjacentElement('beforebegin', box);
    else rrCard.appendChild(box);

    document.getElementById('acscf-en').onchange = (e) => { cfg.enabled = e.target.checked; saveCfg(); };
    document.getElementById('acscf-order').onchange = (e) => { cfg.keepOrder = e.target.checked; saveCfg(); };
    document.getElementById('acscf-merge').onchange = (e) => { cfg.mergeAdjacent = e.target.checked; saveCfg(); };
    document.getElementById('acscf-pad').onchange = (e) => { cfg.padSec = Number(e.target.value) || 0.20; saveCfg(); };
    document.getElementById('acscf-gap').onchange = (e) => { cfg.mergeGapSec = Number(e.target.value) || 1.2; saveCfg(); };
    return true;
  }

  let tries = 0;
  const boot = setInterval(() => {
    if (mountSeamlessControls() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
