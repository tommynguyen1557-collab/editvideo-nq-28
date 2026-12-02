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
        const st = Math.max
