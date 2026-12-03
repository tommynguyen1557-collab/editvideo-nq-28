/**
 * AutoCut Studio AI — Master Quality Guard v1.0
 * Đặt ở ĐẦU chuỗi script vá trong index.html (ngay trên motion-director.js) để chạy sát tầng mạng nhất:
 *  1. Tắt lớp hạt vuông Three.js gây nhiễu khung hình
 *  2. Xếp hàng tuần tự + Auto-Retry 3 lần cho bóc băng (chống mất phụ đề & Motion 30 giây đầu)
 *  3. Nén gọn Prompt Bloat từ 70 Skills + 23 Core chống AI rối & bịa chữ
 *  4. Khóa sạch lowerThird/titleCard mẫu cũ, kiểm duyệt Motion bám 100% lời thoại thật & giữ trọn đầu/cuối clip gốc
 */
(function () {
  'use strict';

  const CORE23_KEY = 'autocut_core_engines_23_v1';
  const RESET_3D_FLAG = 'autocut_qguard_reset3d_v1';

  // 1. TẮT NGAY LỚP HẠT VUÔNG THREE.JS GÂY RÁC KHUNG HÌNH (1 LẦN)
  try {
    if (!localStorage.getItem(RESET_3D_FLAG)) {
      const c23 = JSON.parse(localStorage.getItem(CORE23_KEY) || 'null');
      if (c23 && c23.three3dOverlay) {
        c23.three3dOverlay = false;
        localStorage.setItem(CORE23_KEY, JSON.stringify(c23));
      }
      localStorage.setItem(RESET_3D_FLAG, '1');
    }
  } catch (_) {}

  // 2. ĐO THỜI LƯỢNG CHÍNH XÁC TỪNG CLIP GỐC NGAY KHI NGƯỜI DÙNG CHỌN FILE
  const exactClipDurs = new Map();
  let trackedCount = 0;

  function probeExactDuration(file, idx) {
    if (!file) return;
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.src = url;
    const done = () => URL.revokeObjectURL(url);
    v.onloadedmetadata = () => {
      if (Number.isFinite(v.duration) && v.duration > 0.3) {
        exactClipDurs.set(idx, Number(v.duration.toFixed(2)));
      }
      done();
    };
    v.onerror = done;
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.type !== 'file') return;
    if (t.id === 'ac-raw-input') {
      Array.from(t.files || []).slice(0, Math.max(0, 8 - trackedCount)).forEach((f) => {
        probeExactDuration(f, trackedCount++);
      });
    } else if (t.id === 'rawVideoInput' && t.files?.[0]) {
      exactClipDurs.clear();
      trackedCount = 1;
      probeExactDuration(t.files[0], 0);
    }
  }, true);

  document.addEventListener('click', (e) => {
    const rm = e.target?.closest?.('[data-rm-clip]');
    if (!rm) return;
    const idx = Number(rm.getAttribute('data-rm-clip'));
    if (!Number.isNaN(idx) && idx >= 0) {
      exactClipDurs.delete(idx);
      trackedCount = Math.max(0, trackedCount - 1);
    }
  }, true);

  // 3. ĐO NĂNG LƯỢNG SÓNG ÂM WAV ĐỂ PHÁT HIỆN ĐOẠN CÓ TIẾNG NÓI BỊ RỚT STT
  function wavBase64HasSpeechEnergy(b64) {
    try {
      if (!b64 || b64.length < 400) return false;
      const bin = atob(b64);
      if (bin.length <= 44) return false;
      const sampleCount = Math.floor((bin.length - 44) / 2);
      const step = Math.max(1, Math.floor(sampleCount / 4000));
      let sumSq = 0, n = 0;
      for (let i = 0; i < sampleCount; i += step) {
        const off = 44 + i * 2;
        let val = bin.charCodeAt(off) | (bin.charCodeAt(off + 1) << 8);
        if (val >= 0x8000) val -= 0x10000;
        const norm = val / 32768;
        sumSq += norm * norm;
        n++;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, n));
      return rms > 0.008;
    } catch (_) {
      return true;
    }
  }

  // 4. NÉN GỌN PROMPT BLOAT (CHỐNG NHIỄU DO 70 SKILLS + 23 CORE NHỒI CHỒNG CHÉO)
  function compressBloatedUserHint(rawHint) {
    const text = String(rawHint || '');
    if (text.length < 500) return text;

    // Giữ lại phần yêu cầu gốc của người dùng (trước các khối ngoặc vuông tự động tiêm)
    const firstAutoBlock = text.search(/\n?\[(AI AGENT SKILLS HUB|PRO 50-SKILLS PACK|CORE 23 TELEMETRY|AUTO-SKILL ROUTER|QUY TẮC CẮT|CHỈ ĐẠO MOTION|BỐ CỤC CHỐNG)/);
    const userOwnText = (firstAutoBlock >= 0 ? text.slice(0, firstAutoBlock) : text).trim();

    const keptSignals = [];
    const sceneM = text.match(/\[Scene Detection thực tế\]:[^\n]+/);
    if (sceneM) keptSignals.push(sceneM[0]);
    const hlM = text.match(/\[Highlight Detection thực tế\]:[^\n]+/);
    if (hlM) keptSignals.push(hlM[0]);
    const refM = text.match(/\[Reference Analysis thực tế[^\n]+/);
    if (refM) keptSignals.push(refM[0]);
    if (/silver_platinum|xi bạch kim|trang sức bạc/i.test(text)) {
      keptSignals.push('Khóa màu gốc silver_platinum (giữ sắc bạc trắng xi bạch kim).');
    }

    const coreRules = [
      userOwnText ? `Yêu cầu người dùng: ${userOwnText}` : '',
      keptSignals.length ? keptSignals.join(' | ') : '',
      '[NGUYÊN TẮC BẮT BUỘC]:',
      '1. Giữ nguyên bản 100% từ giây 0.0s đến hết giây cuối cùng của clip gốc; KHÔNG cắt cụt câu mở đầu hay câu kết thúc; đặt transition="none" và sfx="none" cho video người nói.',
      '2. TẮT tuyệt đối titleCard và lowerThird (enabled=false).',
      '3. Tạo 5–6 motionCues trải đều toàn bộ thời lượng video (từ giây 2s đến gần cuối). MỌI nội dung và con số trong motionCues BẮT BUỘC rút 100% từ lời thoại thật trong realTranscript — TUYỆT ĐỐI KHÔNG tự bịa thêm bước/công dụng không được nói.'
    ].filter(Boolean).join('\n');

    return coreRules;
  }

  // 5. KIỂM DUYỆT & CHỐNG BỊA MOTION GRAPHICS + BÙ THẺ NỬA ĐẦU VIDEO NẾU THIẾU
  const STOP_WORDS = new Set(['là', 'và', 'của', 'thì', 'mà', 'này', 'kia', 'cho', 'với', 'một', 'các', 'những', 'rất', 'được', 'trong', 'như', 'khi', 'em', 'anh', 'chị', 'bạn', 'người', 'mọi', 'luôn', 'nha', 'nhé', 'cái', 'nó', 'đó', 'đây', 'không', 'có', 'lại', 'rồi', 'cũng', 'thế', 'quá', 'lắm']);

  function extractTokens(str) {
    return String(str || '')
      .toLowerCase()
      .replace(/[^a-z0-9à-ỹ\s]/gi, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !STOP_WORDS.has(w));
  }

  function cleanPhrase(txt, maxLen = 28) {
    const s = String(txt || '').replace(/[.,!?;:…]+$/g, '').replace(/\s+/g, ' ').trim();
    if (s.length <= maxLen) return s;
    const sp = s.lastIndexOf(' ', maxLen);
    return (sp > 10 ? s.slice(0, sp) : s.slice(0, maxLen)).trim();
  }

  function pickRealPhrasesNear(transcript, targetSec, count = 3) {
    const sorted = [...transcript]
      .filter((l) => l && l.status !== 'cut' && String(l.cleanText || l.text || '').trim().length >= 5)
      .sort((a, b) => Math.abs((Number(a.startSec) || 0) - targetSec) - Math.abs((Number(b.startSec) || 0) - targetSec));
    const out = [];
    for (const l of sorted) {
      const ph = cleanPhrase(l.cleanText || l.text, 24);
      if (ph && !out.includes(ph)) out.push(ph);
      if (out.length >= count) break;
    }
    return out;
  }

  function buildNumberCueFromLine(line) {
    const txt = String(line.cleanText || line.text || '');
    const m = txt.match(/(\d+(?:[.,]\d+)?)\s*(ngày|năm|tháng|tuần|giờ|phút|%|lần|bước|triệu|nghìn|dị nguyên|loại|điểm|cách)/i);
    if (!m) return null;
    const val = parseFloat(m[1].replace(',', '.'));
    const unit = m[2].toUpperCase();
    const st = Number(Math.max(1.5, Number(line.startSec) || 1.5).toFixed(2));
    return {
      type: 'stat_counter',
      startSec: st,
      endSec: Number((st + 4.2).toFixed(2)),
      position: 'top',
      title: 'CON SỐ THỰC TẾ',
      targetNumber: val,
      prefix: '',
      suffix: unit === '%' ? '%' : ` ${unit}`,
      subtitle: cleanPhrase(txt, 34)
    };
  }

  function groundAndFillMotionCues(rawCues, transcript, totalDur) {
    if (!Array.isArray(transcript) || !transcript.length) return rawCues || [];
    const corpusTokens = new Set(extractTokens(transcript.map((l) => l.cleanText || l.text).join(' ')));

    const isGrounded = (txt) => {
      const toks = extractTokens(txt);
      if (!toks.length) return false;
      const hits = toks.filter((t) => corpusTokens.has(t)).length;
      return hits >= Math.max(1, Math.ceil(toks.length * 0.35));
    };

    const verified = (Array.isArray(rawCues) ? rawCues : [])
      .filter((c) => c && typeof c === 'object')
      .map((c) => {
        const clone = { ...c };
        const st = Number(clone.startSec) || 2;
        // Sửa các mục bịa trong items / nodes / leftItems / rightItems bằng lời thoại thật quanh mốc giây đó
        ['items', 'nodes', 'leftItems', 'rightItems'].forEach((field) => {
          if (!Array.isArray(clone[field])) return;
          const fallback = pickRealPhrasesNear(transcript, st, clone[field].length);
          let fi = 0;
          clone[field] = clone[field].map((it) => {
            if (typeof it !== 'string') return it;
            if (isGrounded(it)) return it;
            return fallback[fi++] || it;
          });
        });
        if (clone.quote && !isGrounded(clone.quote)) {
          clone.quote = pickRealPhrasesNear(transcript, st, 1)[0] || clone.quote;
        }
        if (clone.subtitle && !isGrounded(clone.subtitle)) {
          clone.subtitle = pickRealPhrasesNear(transcript, st, 1)[0] || clone.subtitle;
        }
        return clone;
      })
      .filter((c) => (Number(c.startSec) || 0) < totalDur - 1.2)
      .sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0));

    const hasSlotFree = (st, en) => verified.every((c) => en < (Number(c.startSec) || 0) - 0.8 || st > (Number(c.endSec) || 0) + 0.8);

    // Ưu tiên trích toàn bộ con số CÓ THẬT trong lời thoại (VD: 60 NGÀY, 64 DỊ NGUYÊN, 3 NĂM)
    for (const line of transcript) {
      if (verified.length >= 6) break;
      const numCue = buildNumberCueFromLine(line);
      if (numCue && numCue.endSec < totalDur - 0.5 && hasSlotFree(numCue.startSec, numCue.endSec)) {
        verified.push(numCue);
      }
    }

    // Nếu nửa đầu video (< 45% thời lượng) vẫn trống hiệu ứng -> bổ sung thẻ thật theo câu nói ở nửa đầu
    const firstHalfLimit = totalDur * 0.45;
    if (totalDur >= 16 && !verified.some((c) => (Number(c.startSec) || 0) < firstHalfLimit)) {
      const earlyLines = transcript.filter((l) => (Number(l.startSec) || 0) >= 1.5 && (Number(l.startSec) || 0) <= firstHalfLimit);
      const anchor = earlyLines[Math.floor(earlyLines.length / 2)] || transcript[0];
      if (anchor) {
        const st = Number(Math.max(2.0, Number(anchor.startSec) || 2.0).toFixed(2));
        const en = Number(Math.min(totalDur - 1.0, st + 4.4).toFixed(2));
        if (hasSlotFree(st, en)) {
          verified.push({
            type: 'focus_steps',
            startSec: st,
            endSec: en,
            position: 'top',
            title: 'CHIA SẺ THỰC TẾ',
            items: pickRealPhrasesNear(transcript, st, 3)
          });
        }
      }
    }

    return verified.sort((a, b) => (Number(a.startSec) || 0) - (Number(b.startSec) || 0)).slice(0, 7);
  }

  // 6. CAN THIỆP FETCH SÁT TẦNG MẠNG NHẤT: HÀNG ĐỢI RETRY BÓC BĂNG + NÉN PROMPT + HẬU KIỂM
  if (!window.__acQualityGuardInstalled) {
    window.__acQualityGuardInstalled = true;
    const nativeFetch = window.fetch.bind(window);
    let transcribeQueue = Promise.resolve();

    async function runTranscribeWithRetry(input, init, payload) {
      const hasSpeech = wavBase64HasSpeechEnergy(payload.audioBase64);
      let lastRes = null;

      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          const res = await nativeFetch(input, init);
          lastRes = res;
          if (res.ok) {
            const data = await res.clone().json().catch(() => null);
            const subs = Array.isArray(data?.subtitles) ? data.subtitles : [];
            // Nếu có lời thoại hoặc đoạn âm thanh thực sự im lặng -> trả về ngay
            if (subs.length > 0 || !hasSpeech || attempt === 3) {
              return res;
            }
          }
        } catch (_) {}
        if (attempt < 3) {
          await new Promise((r) => setTimeout(r, attempt * 1100));
        }
      }
      return lastRes || nativeFetch(input, init);
    }

    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (!isProxyPost) return nativeFetch(input, init);

      let payload = null;
      try { payload = JSON.parse(init.body); } catch (_) { return nativeFetch(input, init); }

      // A. Xếp hàng tuần tự + Tự thử lại 3 lần cho mọi chunk bóc băng 16kHz (không bao giờ rớt 30s đầu)
      if (payload?.action === 'transcribe') {
        const task = transcribeQueue.then(async () => {
          const out = await runTranscribeWithRetry(input, init, payload);
          await new Promise((r) => setTimeout(r, 320));
          return out;
        });
        transcribeQueue = task.catch(() => {});
        return task;
      }

      // B. Nén gọn Prompt Bloat trước khi gửi lên AI
      const isEditAction = payload && (payload.action === 'auto_scan_and_edit' || payload.action === 'motion_director_plan');
      if (isEditAction) {
        if (payload.userHint) {
          payload.userHint = compressBloatedUserHint(payload.userHint);
        }
        if (Array.isArray(payload.activeSkills) && payload.activeSkills.length > 8) {
          payload.activeSkills = payload.activeSkills.slice(0, 8);
        }
        init = { ...init, body: JSON.stringify(payload) };
      }

      const res = await nativeFetch(input, init);
      if (!res.ok || !isEditAction) return res;

      // C. Hậu kiểm dữ liệu trả về: tắt rác cũ, giữ 100% đầu/cuối nguyên bản, lọc Motion bịa
      try {
        const data = await res.clone().json();
        if (!data || !data.plan) return res;

        const realLines = Array.isArray(payload.realTranscript) ? payload.realTranscript : [];
        const plan = data.plan;

        // Luôn tắt khung chữ mẫu cũ ("Chia Sẻ Chuyên Gia / Kiến thức thực chiến mỗi ngày")
        plan.titleCard = { enabled: false, durationSec: 0, headline: '', subline: '' };
        plan.lowerThird = { enabled: false, startSec: 0, endSec: 0, title: '', subtitle: '' };

        // Khóa trọn phần mở đầu (0.0s) và phần kết thúc đúng thời lượng clip gốc
        if (Array.isArray(plan.segments) && plan.segments.length > 0) {
          const firstSeg = plan.segments[0];
          const lastSeg = plan.segments[plan.segments.length - 1];
          const firstClip = Number(firstSeg.clipIndex) || 0;
          const lastClip = Number(lastSeg.clipIndex) || 0;
          const exactLastDur = exactClipDurs.get(lastClip) || Number(payload.clipsInfo?.[lastClip]?.durationSec) || 0;

          if (firstClip === 0 && (Number(firstSeg.startSec) || 0) > 0 && (Number(firstSeg.startSec) || 0) <= 5.0) {
            firstSeg.startSec = 0;
          }
          if (exactLastDur > 1 && (Number(lastSeg.endSec) || 0) < exactLastDur) {
            lastSeg.endSec = exactLastDur;
          }
        }

        const totalDur = (plan.segments || []).reduce(
          (acc, s) => acc + Math.max(0.2, (Number(s.endSec) - Number(s.startSec)) / (Number(s.speed) || 1)),
          0
        );

        // Kiểm duyệt Motion Graphics: chống bịa & phủ đều từ đầu đến cuối
        if (realLines.length > 0) {
          const rawCues = data.motionCues || plan.motionCues || [];
          const cleanCues = groundAndFillMotionCues(rawCues, realLines, totalDur);
          if (cleanCues.length) {
            plan.motionCues = cleanCues;
            if (payload.action === 'motion_director_plan' || Array.isArray(data.motionCues)) {
              data.motionCues = cleanCues;
            }
          }
        }

        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8' }
        });
      } catch (_) {
        return res;
      }
    };
  }
})();
