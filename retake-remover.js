/**
 * AutoCut Studio AI — Add-on #7 v2.0: Claude Editorial Skills Pack
 * Tích hợp 4 lõi kỹ năng miễn phí từ chuẩn Claude Video Editing Skills:
 *  1. Verbatim Dysfluency Transcriber (Bóc băng nguyên văn không tự làm đẹp)
 *  2. 6-Layer Repetition & Nonsense Audit (Lặp từ trong câu, nói vấp, lặp đoạn rộng 12 câu, câu vô nghĩa, hậu trường, lặp ý)
 *  3. Audio-Edge Silence Snapping (Căn mép cắt theo đáy sóng âm thật mỗi 20ms chống cụt chữ)
 *  4. Habit Words Memory + Self-Critique Review Gate (Ghi nhớ câu cửa miệng & gắn nhãn Cần duyệt với câu nhạy cảm)
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js hay các add-on khác.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_retake_remover';
  const LOCAL_KEY = 'autocut_v7_retake_remover_state';
  const V6_CACHE_KEY = 'autocut_studio_v6_cache';

  const STRATEGIES = [
    { id: 'last_best', label: '🎯 Ưu tiên Take cuối hoàn chỉnh (Chuẩn quay nói lặp)' },
    { id: 'ai_smart',  label: '🧠 Claude Skill tự chấm Take trôi chảy & cuốn hút nhất' },
    { id: 'concise',   label: '⚡ Ưu tiên Take ngắn gọn, súc tích nhất (TikTok/Reels)' }
  ];

  // Từ láy tiếng Việt hợp lệ — KHÔNG bị nhận nhầm là lỗi nói lắp lặp từ
  const VALID_VI_REDUPLICATIVES = new Set([
    'tu', 'nhe', 'xinh', 'sang', 'nhanh', 'ky', 'nho', 'deu', 'dan', 'lau',
    'cham', 'ro', 'min', 'dep', 'xa', 'gan', 'vua', 'nhieu', 'it', 'sach',
    'trang', 'mem', 'ngon', 'gion', 'am', 'mat', 'thom', 'ngot', 'cay', 'chua',
    'cao', 'thap', 'to', 'be', 'dai', 'ngan', 'day', 'mong', 'cung', 'chac',
    'luon', 'ngay', 'cang', 'moi', 'tung', 'chut', 'xiu', 'ti', 'khac', 'giong',
    'thuong', 'hay', 'de', 'kho', 'sao', 'dau', 'may', 'may', 'ai', 'gi', 'nao'
  ]);

  // Khẩu lệnh hậu trường / test mic / ngắt quay phổ biến
  const BACKSTAGE_PATTERNS = [
    /\b(alo|a lo)\b/i,
    /\b(1\s*2\s*3|mot hai ba|test mic|thu mic|thu tieng)\b/i,
    /\b(quay lai|noi lai|lam lai|doc lai|chay lai|thu lai|cat doan nay|bo doan nay)\b/i,
    /\b(khoan da|cho ti|doi ti|dung lai|nham roi|quen mat|quen roi|sai roi|bi vap|noi nham)\b/i,
    /\b(ok bat dau|chuan bi chua|bam quay chua|quay chua|tat quat|im lang)\b/i
  ];

  // Các cụm ảo giác ASR kinh điển khi gặp im lặng/tạp âm
  const HALLUCINATION_PATTERNS = [
    /^(cam on cac ban da xem|hay dang ky kenh|subscribe|thank you for watching|phu de duoc thuc hien|am thanh|nhac nen|tieng cuoi|vo tay)$/i,
    /^[\[\(].*[\]\)]$/,
    /^[.\-_,!?…\s]+$/
  ];

  // Từ chức năng rời rạc (nếu 1 câu chỉ gồm 1-3 từ loại này -> vô nghĩa / bỏ dở)
  const FUNCTION_WORDS = new Set([
    'a', 'um', 'o', 'u', 'thi', 'la', 'ma', 'va', 'cua', 'cai', 'nay', 'kia', 'do',
    'no', 'minh', 'em', 'anh', 'chi', 'ban', 'nha', 'nhe', 'nhe', 'a', 'da', 'vang',
    'roi', 'xong', 'kieu', 'nhu', 'the', 'vay', 'nhung', 'neu', 'vi', 'nen', 'de', 'cho',
    'voi', 'trong', 'ngoai', 'tren', 'duoi', 'tu', 'den', 've', 'ra', 'vao', 'len', 'xuong',
    'ok', 'okay', 'uh', 'uhm', 'hmm', 'er', 'erm'
  ]);

  function defaultState() {
    return {
      strategy: 'last_best',
      cutFillers: true,
      cutMeaningless: true,
      snapSilenceEdge: true,
      autoInjectIntoAI: true,
      habitWords: 'à, ừm, ờ, thì là, kiểu như, nói lại nhé, khoan đã',
      padSec: 0.10,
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
  let trackedClips = []; // [{ file, name, durationSec, rmsProfile: Float32Array|null, rmsStepSec: 0.02 }]
  let externalAudioOrSrtFile = null;
  let analyzedLines = [];
  let lastAuditMeta = { summary: '', selfCheckNote: '', provider: '' };
  let activeFilterTab = 'all'; // all | keep | cut | review
  let isScanning = false;
  let syncTimer = null;

  let pendingCopilotSwap = null;
  let pendingAutoScanPlan = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Khử dấu tiếng Việt chuẩn (kể cả đ/Đ) để so khớp câu lặp không trượt khi ASR sai dấu
  function stripViTones(str) {
    return String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .replace(/Đ/g, 'D')
      .toLowerCase();
  }

  function tokenizeNoTone(text) {
    return stripViTones(text)
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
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
        state = { ...defaultState(), ...remote };
        localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
        syncUIWithState();
      }
    } catch (_) {}
  }

  // ================= 1. TÁCH ÂM THANH 16kHz + LẬP BẢN ĐỒ SÓNG ÂM 20ms (AUDIO-EDGE SNAPPING) =================
  function uint8ToBase64(bytes) {
    let bin = '';
    const chunk = 8192;
    for (let i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function encodeMonoWav(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buf);
    const writeStr = (off, s) => { for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i)); };
    writeStr(0, 'RIFF');
    view.setUint32(4, 36 + samples.length * 2, true);
    writeStr(8, 'WAVE');
    writeStr(12, 'fmt ');
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true);
    view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true);
    view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true);
    view.setUint16(34, 16, true);
    writeStr(36, 'data');
    view.setUint32(40, samples.length * 2, true);
    let offset = 44;
    for (let i = 0; i < samples.length; i++, offset += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  function computeRmsProfile(monoData, sampleRate, stepSec = 0.02) {
    const stepSamples = Math.max(1, Math.floor(sampleRate * stepSec));
    const count = Math.ceil(monoData.length / stepSamples);
    const profile = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const start = i * stepSamples;
      const end = Math.min(monoData.length, start + stepSamples);
      let sum = 0;
      for (let j = start; j < end; j++) sum += monoData[j] * monoData[j];
      profile[i] = Math.sqrt(sum / Math.max(1, end - start));
    }
    return profile;
  }

  // Dịch mép cắt về đáy im lặng gần nhất trong bán kính 0.28s để KHÔNG BAO GIỜ cụt âm đầu/cuối câu
  function snapBoundaryToSilenceValley(clipIndex, sec, direction, maxDur) {
    if (!state.snapSilenceEdge) return sec;
    const clip = trackedClips[clipIndex];
    if (!clip || !clip.rmsProfile || !clip.rmsProfile.length) return sec;

    const step = clip.rmsStepSec || 0.02;
    const profile = clip.rmsProfile;
    const baseIdx = Math.min(profile.length - 1, Math.max(0, Math.round(sec / step)));
    const searchBins = Math.round(0.28 / step);

    const startIdx = direction === 'start' ? Math.max(0, baseIdx - searchBins) : baseIdx;
    const endIdx = direction === 'start' ? baseIdx : Math.min(profile.length - 1, baseIdx + searchBins);

    let bestIdx = baseIdx;
    let lowestRms = Infinity;
    for (let i = startIdx; i <= endIdx; i++) {
      if (profile[i] < lowestRms) {
        lowestRms = profile[i];
        bestIdx = i;
      }
    }
    const snapped = bestIdx * step;
    return Math.min(maxDur, Math.max(0, Number(snapped.toFixed(2))));
  }

  async function extractAudioChunksAndRms(file, chunkSec = 85) {
    const targetRate = 16000;
    const rawBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();

    let decoded = null;
    try {
      decoded = await ctx.decodeAudioData(rawBuf.slice(0));
    } finally {
      ctx.close().catch(() => {});
    }

    const totalDur = decoded.duration || 1;
    let monoData = null;
    try {
      const targetLen = Math.max(1, Math.ceil(totalDur * targetRate));
      const offline = new OfflineAudioContext(1, targetLen, targetRate);
      const src = offline.createBufferSource();
      src.buffer = decoded;
      src.connect(offline.destination);
      src.start(0);
      const rendered = await offline.startRendering();
      monoData = rendered.getChannelData(0);
    } catch (_) {
      const ch0 = decoded.getChannelData(0);
      const ratio = decoded.sampleRate / targetRate;
      const outLen = Math.max(1, Math.floor(ch0.length / ratio));
      monoData = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) monoData[i] = ch0[Math.floor(i * ratio)] || 0;
    }

    const rmsProfile = computeRmsProfile(monoData, targetRate, 0.02);
    const chunks = [];
    const samplesPerChunk = chunkSec * targetRate;
    for (let startSample = 0; startSample < monoData.length; startSample += samplesPerChunk) {
      const endSample = Math.min(monoData.length, startSample + samplesPerChunk);
      const slice = monoData.subarray(startSample, endSample);
      if (slice.length < targetRate * 0.35) continue;
      const wavBytes = encodeMonoWav(slice, targetRate);
      chunks.push({
        offsetSec: startSample / targetRate,
        durationSec: slice.length / targetRate,
        base64: uint8ToBase64(wavBytes),
        mime: 'audio/wav'
      });
    }
    return { durationSec: totalDur, rmsProfile, chunks };
  }

  function parseSrtTime(tStr) {
    const m = String(tStr || '').trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
    if (!m) return 0;
    return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) + Number(m[4]) / 1000;
  }

  async function parseSrtOrVttFile(file) {
    const raw = await file.text();
    const blocks = raw.replace(/\r/g, '').split(/\n\n+/);
    const lines = [];
    blocks.forEach((b) => {
      const rows = b.split('\n').map((x) => x.trim()).filter(Boolean);
      const timeIdx = rows.findIndex((r) => r.includes('-->'));
      if (timeIdx === -1) return;
      const parts = rows[timeIdx].split('-->');
      const st = parseSrtTime(parts[0]);
      const en = Math.max(st + 0.3, parseSrtTime(parts[1]));
      const text = rows.slice(timeIdx + 1).join(' ').replace(/<[^>]+>/g, '').trim();
      if (text) {
        lines.push({
          clipIndex: 0,
          clipName: trackedClips[0]?.name || file.name,
          clipDuration: trackedClips[0]?.durationSec || (en + 2),
          startSec: Number(st.toFixed(2)),
          endSec: Number(en.toFixed(2)),
          text,
          highlight: '',
          isFiller: false,
          isIncomplete: false,
          hasWordStutter: false,
          isMeaningless: false,
          isBackstage: false
        });
      }
    });
    return lines;
  }

  // ================= 2. BỘ PHÁT HIỆN 6 LỚP CỤC BỘ (KHỬ DẤU + LẶP TỪ + VÔ NGHĨA + CỬA SỔ RỘNG 12 CÂU) =================
  function detectIntraWordStutter(words) {
    if (words.length < 2) return null;
    // 1. Lặp 1 từ liền kề (bỏ qua từ láy tiếng Việt hợp lệ như "từ từ", "nhẹ nhẹ")
    for (let i = 0; i < words.length - 1; i++) {
      if (words[i] === words[i + 1] && !VALID_VI_REDUPLICATIVES.has(words[i])) {
        return `"${words[i]} ${words[i + 1]}"`;
      }
    }
    // 2. Lặp cụm 2 từ liền kề (VD: "hôm nay hôm nay", "mẫu này mẫu này")
    for (let i = 0; i < words.length - 3; i++) {
      if (words[i] === words[i + 2] && words[i + 1] === words[i + 3]) {
        return `"${words[i]} ${words[i + 1]}"`;
      }
    }
    return null;
  }

  function cleanIntraStutterText(rawText) {
    const parts = String(rawText || '').trim().split(/\s+/);
    const cleaned = [];
    for (let i = 0; i < parts.length; i++) {
      const curNorm = stripViTones(parts[i]).replace(/[^a-z0-9]/g, '');
      const prevNorm = cleaned.length ? stripViTones(cleaned[cleaned.length - 1]).replace(/[^a-z0-9]/g, '') : '';
      if (curNorm && curNorm === prevNorm && !VALID_VI_REDUPLICATIVES.has(curNorm)) {
        continue;
      }
      cleaned.push(parts[i]);
    }
    return cleaned.join(' ');
  }

  function buildBigrams(words) {
    const set = new Set();
    for (let i = 0; i < words.length - 1; i++) set.add(words[i] + '_' + words[i + 1]);
    return set;
  }

  function calcAdvancedSimilarity(wordsA, wordsB) {
    if (!wordsA.length || !wordsB.length) return { jaccard: 0, bigram: 0, containAInB: 0, prefix: 0 };
    const setA = new Set(wordsA);
    const setB = new Set(wordsB);
    let inter = 0;
    setA.forEach((w) => { if (setB.has(w)) inter += 1; });
    const jaccard = inter / Math.max(1, setA.size + setB.size - inter);
    const containAInB = inter / setA.size;

    const biA = buildBigrams(wordsA);
    const biB = buildBigrams(wordsB);
    let biInter = 0;
    biA.forEach((bg) => { if (biB.has(bg)) biInter += 1; });
    const bigram = biA.size && biB.size ? biInter / Math.min(biA.size, biB.size) : 0;

    const minP = Math.min(wordsA.length, wordsB.length, 4);
    let pHit = 0;
    for (let i = 0; i < minP; i++) if (wordsA[i] === wordsB[i]) pHit += 1;
    const prefix = minP > 0 ? pHit / minP : 0;

    return { jaccard, bigram, containAInB, prefix };
  }

  function getHabitListNoTone() {
    return String(state.habitWords || '')
      .split(/[,;\n]+/)
      .map((x) => stripViTones(x).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim())
      .filter((x) => x.length >= 2);
  }

  function runLocalClaudeRuleEngine(lines) {
    const habits = getHabitListNoTone();
    const out = lines.map((l, idx) => ({
      ...l,
      id: idx,
      status: 'keep',
      category: 'good',
      groupId: 0,
      reason: 'Câu chuẩn, giữ lại',
      cleanText: l.text
    }));

    const wordsArr = out.map((l) => tokenizeNoTone(l.text));

    // 1. Quét khẩu lệnh hậu trường, câu vô nghĩa, từ đệm ngập ngừng & thói quen riêng
    out.forEach((l, i) => {
      const noToneStr = wordsArr[i].join(' ');
      const words = wordsArr[i];
      const meaningfulWords = words.filter((w) => !FUNCTION_WORDS.has(w) && w.length >= 2);

      // A. Khẩu lệnh hậu trường
      if (l.isBackstage || BACKSTAGE_PATTERNS.some((rx) => rx.test(noToneStr))) {
        if (state.cutMeaningless) {
          l.status = 'cut';
          l.category = 'backstage';
          l.reason = 'Khẩu lệnh hậu trường / test mic ngoài nội dung';
          return;
        }
      }

      // B. Từ cửa miệng riêng người dùng khai báo (nếu cả câu chỉ là từ thói quen đó)
      if (state.cutFillers && habits.some((h) => noToneStr === h || (words.length <= 4 && noToneStr.includes(h) && meaningfulWords.length <= 1))) {
        l.status = 'cut';
        l.category = 'filler';
        l.reason = 'Khớp danh sách từ thừa / cửa miệng cần cắt';
        return;
      }

      // C. Câu vô nghĩa / ảo giác ASR / chỉ gồm từ chức năng rời rạc
      const isHallucination = HALLUCINATION_PATTERNS.some((rx) => rx.test(noToneStr));
      const isBrokenNonsense = words.length === 0 || (words.length <= 3 && meaningfulWords.length === 0) || (l.isMeaningless && words.length <= 6);
      if (state.cutMeaningless && (isHallucination || isBrokenNonsense)) {
        l.status = 'cut';
        l.category = 'meaningless';
        l.reason = isHallucination ? 'Ảo giác phụ đề từ tạp âm / im lặng' : 'Câu cụt vô nghĩa / không đủ thông tin';
        return;
      }

      // D. Ngập ngừng thuần túy
      if (state.cutFillers && l.isFiller && meaningfulWords.length <= 1) {
        l.status = 'cut';
        l.category = 'filler';
        l.reason = 'Tiếng ngập ngừng ("à, ừm...")';
        return;
      }

      // E. Lặp từ ngay trong 1 câu (nói lắp)
      const stutterHit = detectIntraWordStutter(words);
      if (stutterHit || l.hasWordStutter) {
        l.category = 'word_stutter';
        l.cleanText = cleanIntraStutterText(l.text);
        l.reason = `Phát hiện lặp từ trong câu (${stutterHit || 'nói lắp'})`;
      }
    });

    // 2. Gom nhóm câu lặp & nói vấp bỏ dở trong cửa sổ rộng 12 câu (bắt được cả lặp đoạn dài)
    let nextGroup = 1;
    for (let i = 0; i < out.length; i++) {
      if (['backstage', 'meaningless', 'filler'].includes(out[i].category)) continue;
      for (let j = i + 1; j <= Math.min(out.length - 1, i + 12); j++) {
        if (['backstage', 'meaningless', 'filler'].includes(out[j].category)) continue;
        const sim = calcAdvancedSimilarity(wordsArr[i], wordsArr[j]);
        const isNear = (j - i) <= 4;

        const isFalseStart =
          isNear &&
          wordsArr[i].length <= 7 &&
          wordsArr[j].length >= wordsArr[i].length &&
          (out[i].isIncomplete || sim.containAInB >= 0.65 || sim.prefix >= 0.72);

        const isRepeat =
          sim.jaccard >= 0.46 ||
          sim.bigram >= 0.50 ||
          (sim.containAInB >= 0.72 && wordsArr[i].length >= 3);

        if (isFalseStart || isRepeat) {
          const gid = out[i].groupId || out[j].groupId || nextGroup++;
          out[i].groupId = gid;
          out[j].groupId = gid;
          if (isFalseStart && out[i].category === 'good') out[i].category = 'stutter';
        }
      }
    }

    // 3. Chọn đúng 1 Take tốt nhất trong mỗi nhóm lặp
    const groups = new Map();
    out.forEach((l) => {
      if (l.groupId > 0) {
        if (!groups.has(l.groupId)) groups.set(l.groupId, []);
        groups.get(l.groupId).push(l);
      }
    });

    groups.forEach((members, gid) => {
      const cleanOnes = members.filter((m) => m.category !== 'stutter' && m.category !== 'word_stutter' && !m.isIncomplete);
      const pool = cleanOnes.length ? cleanOnes : members;
      const maxWords = Math.max(...pool.map((m) => tokenizeNoTone(m.text).length));
      const fullPool = pool.filter((m) => tokenizeNoTone(m.text).length >= maxWords * 0.65);
      const candidates = fullPool.length ? fullPool : pool;

      let winner = candidates[candidates.length - 1];
      if (state.strategy === 'concise') {
        winner = candidates.reduce((best, cur) => ((cur.endSec - cur.startSec) < (best.endSec - best.startSec) ? cur : best), candidates[0]);
      }

      members.forEach((m) => {
        if (m.id === winner.id) {
          m.status = 'keep';
          m.category = 'good';
          m.reason = `✓ Take chuẩn nhất (Nhóm lặp #${gid})`;
        } else {
          m.status = 'cut';
          if (m.category === 'word_stutter') {
            m.reason = `Nói lắp & đã có Take #${winner.id + 1} trôi chảy hơn`;
          } else if (m.category === 'stutter' || m.isIncomplete) {
            m.category = 'stutter';
            m.reason = `Nói vấp / bỏ dở (giữ Take #${winner.id + 1})`;
          } else {
            m.category = 'repeat';
            m.reason = `Quay lặp lại câu #${winner.id + 1} (Nhóm #${gid})`;
          }
        }
      });
    });

    // Nếu câu bị word_stutter đứng một mình (không có Take khác thay thế), giữ nhưng làm sạch phụ đề
    out.forEach((m) => {
      if (m.category === 'word_stutter' && m.status === 'keep') {
        m.reason = `⚠️ Có lặp từ trong câu (đã làm sạch phụ đề, bạn có thể bấm để cắt nếu muốn)`;
      }
    });

    return out;
  }

  function extractJsonBlock(raw) {
    try {
      const cleaned = String(raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
      const s = cleaned.indexOf('{');
      const e = cleaned.lastIndexOf('}');
      if (s !== -1 && e !== -1) return JSON.parse(cleaned.slice(s, e + 1));
    } catch (_) {}
    return null;
  }

  // ================= 3. GỌI CLAUDE EDITORIAL AUDIT PASS (QUA WORKER, CÓ FALLBACK AN TOÀN) =================
  async function runClaudeEditorialPass(localAnalyzed) {
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    const compact = localAnalyzed.map((l) => ({
      id: l.id,
      clip: l.clipIndex,
      t: `${l.startSec}-${l.endSec}s`,
      text: l.text,
      flags: [
        l.isFiller ? 'filler' : '',
        l.isIncomplete ? 'incomplete' : '',
        l.hasWordStutter ? 'word_stutter' : '',
        l.isMeaningless ? 'meaningless' : '',
        l.isBackstage ? 'backstage' : ''
      ].filter(Boolean)
    }));

    let audit = null;
    let provider = 'Claude Editorial Skill';

    try {
      const res = await fetch(proxy, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'claude_retake_audit',
          lines: compact,
          strategy: state.strategy,
          cutFillers: state.cutFillers,
          cutMeaningless: state.cutMeaningless,
          habitWords: state.habitWords || ''
        })
      });
      const data = await res.json();
      if (res.ok && data && data.audit && Array.isArray(data.audit.decisions) && data.audit.decisions.length) {
        audit = data.audit;
        provider = data.provider || provider;
      }
    } catch (_) {}

    // Fallback tự động qua nhánh 'direct' nếu Worker chưa kịp bấm Deploy bản v7.2
    if (!audit) {
      const fallbackPrompt = `Bạn là Biên Tập Viên Video chuẩn Claude Video Editing Skill.
Kiểm duyệt từng dòng lời thoại sau và phân loại 6 lỗi: "backstage" (khẩu lệnh hậu trường), "meaningless" (câu vô nghĩa/cụt ý/ảo giác tạp âm), "stutter" (nói vấp bỏ dở), "word_stutter" (lặp từ trong câu), "repeat" (quay lặp câu/đoạn), "semantic" (lặp ý), "filler" (ngập ngừng).
Chiến lược chọn Take: ${state.strategy}. Mỗi nhóm lặp giữ ĐÚNG 1 câu "keep", cắt câu thừa "cut"; câu phân vân ghi "review".
Lời thoại: ${JSON.stringify(compact)}
Trả về DUY NHẤT JSON: { "summary": "...", "selfCheckNote": "...", "decisions": [{ "id": 0, "status": "keep|cut|review", "category": "good|word_stutter|stutter|repeat|meaningless|backstage|semantic|filler", "groupId": 0, "reason": "...", "cleanText": "..." }] }`;
      try {
        const res2 = await fetch(proxy, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'direct', instruction: fallbackPrompt })
        });
        const data2 = await res2.json();
        const parsed2 = extractJsonBlock(data2 && data2.text);
        if (parsed2 && Array.isArray(parsed2.decisions) && parsed2.decisions.length) {
          audit = parsed2;
          provider = data2.provider || 'AI Fallback';
        }
      } catch (_) {}
    }

    if (!audit || !Array.isArray(audit.decisions) || !audit.decisions.length) {
      return { lines: localAnalyzed, summary: 'Đã lọc lặp từ & câu vô nghĩa bằng bộ quy tắc nội bộ 6 lớp.', selfCheckNote: '', provider: 'Local Engine' };
    }

    const decMap = new Map();
    audit.decisions.forEach((d) => {
      if (d && typeof d.id === 'number') decMap.set(d.id, d);
    });

    const validCats = new Set(['good', 'word_stutter', 'stutter', 'repeat', 'meaningless', 'backstage', 'semantic', 'filler']);
    const merged = localAnalyzed.map((l) => {
      const d = decMap.get(l.id);
      if (!d) return l;
      const st = ['keep', 'cut', 'review'].includes(d.status) ? d.status : 'keep';
      const cat = validCats.has(d.category) ? d.category : (st === 'cut' ? 'repeat' : 'good');
      // Không để AI bỏ sót lỗi khẩu lệnh hậu trường / vô nghĩa rõ ràng mà Local đã chắc chắn bắt được
      if (st === 'keep' && (l.category === 'backstage' || l.category === 'meaningless') && state.cutMeaningless) {
        return l;
      }
      return {
        ...l,
        status: st,
        category: st === 'keep' && cat !== 'word_stutter' ? 'good' : cat,
        groupId: Number(d.groupId) || l.groupId || 0,
        reason: d.reason || l.reason,
        cleanText: (d.cleanText && String(d.cleanText).trim()) || l.cleanText || l.text
      };
    });

    // Vòng tự kiểm tra an toàn (Self-Check): không bao giờ cắt sạch 100% hoặc cắt hết 1 nhóm lặp
    const gMap = new Map();
    merged.forEach((m) => {
      if (m.groupId > 0) {
        if (!gMap.has(m.groupId)) gMap.set(m.groupId, []);
        gMap.get(m.groupId).push(m);
      }
    });
    gMap.forEach((arr) => {
      if (!arr.some((x) => x.status === 'keep' || x.status === 'review')) {
        const last = arr[arr.length - 1];
        last.status = 'keep';
        last.category = 'good';
        last.reason = '✓ Tự khôi phục Take cuối (Self-Check chống cắt sạch nhóm)';
      }
    });
    if (!merged.some((x) => x.status === 'keep' || x.status === 'review') && merged.length) {
      merged[merged.length - 1].status = 'keep';
      merged[merged.length - 1].category = 'good';
    }

    return {
      lines: merged,
      summary: audit.summary || '',
      selfCheckNote: audit.selfCheckNote || '',
      provider
    };
  }

  // ================= 4. QUÉT VIDEO THÔ / AUDIO / SRT =================
  async function runClaudeRetakePipeline() {
    if (isScanning) return;

    // Tự tìm clip nếu người dùng nạp ở cột trái (#rawVideoInput) mà quên nạp ở Pro v6
    if (!trackedClips.length && !externalAudioOrSrtFile) {
      const sideFiles = document.getElementById('rawVideoInput')?.files;
      if (sideFiles && sideFiles.length) {
        Array.from(sideFiles).slice(0, 8).forEach((f) => trackedClips.push({ file: f, name: f.name, durationSec: 0, rmsProfile: null, rmsStepSec: 0.02 }));
        updateClipSyncHint();
      }
    }

    if (!trackedClips.length && !externalAudioOrSrtFile) {
      alert('Hãy chọn ít nhất 1 Video Thô ở mục 1 phía trên (hoặc nạp file Audio/SRT rời) trước!');
      return;
    }

    isScanning = true;
    const btn = document.getElementById('acrr-scan-btn');
    const stEl = document.getElementById('acrr-status');
    if (btn) btn.disabled = true;

    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    let rawLines = [];

    try {
      // Trường hợp người dùng nạp file phụ đề .srt/.vtt rời (cực nhanh cho video 1–2GB)
      if (externalAudioOrSrtFile && /\.(srt|vtt)$/i.test(externalAudioOrSrtFile.name)) {
        if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">📄 Đang đọc mốc thời gian từ file phụ đề "${escHtml(externalAudioOrSrtFile.name)}"...</span>`;
        rawLines = await parseSrtOrVttFile(externalAudioOrSrtFile);
      } else {
        const sources = externalAudioOrSrtFile
          ? [{ file: externalAudioOrSrtFile, name: externalAudioOrSrtFile.name, clipIndex: 0 }]
          : trackedClips.map((c, idx) => ({ file: c.file, name: c.name, clipIndex: idx }));

        for (let sIdx = 0; sIdx < sources.length; sIdx++) {
          const src = sources[sIdx];
          if (!src.file) continue;

          if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⏳ Skill 1/3: Đang tách tiếng 16kHz & đo sóng âm 20ms (${escHtml(src.name)})...</span>`;
          let chunks = [];
          try {
            const extracted = await extractAudioChunksAndRms(src.file, 85);
            if (trackedClips[src.clipIndex]) {
              trackedClips[src.clipIndex].durationSec = extracted.durationSec;
              trackedClips[src.clipIndex].rmsProfile = extracted.rmsProfile;
            }
            chunks = extracted.chunks;
          } catch (extractErr) {
            throw new Error(`Không tách được tiếng từ "${src.name}" (${extractErr.message}). Với video >180MB, hãy bấm nút "📄 Nạp Audio/SRT rời" ngay bên dưới!`);
          }

          for (let chIdx = 0; chIdx < chunks.length; chIdx++) {
            const ch = chunks[chIdx];
            if (stEl) {
              stEl.innerHTML = `<span style="color:#a78bfa;">🎧 Skill 1/3 (Verbatim STT): Đang bóc băng nguyên văn Clip #${src.clipIndex + 1}${chunks.length > 1 ? ` (đoạn ${chIdx + 1}/${chunks.length})` : ''} — giữ nguyên từ lặp & câu vấp...</span>`;
            }

            const res = await fetch(proxy, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                action: 'transcribe',
                audioBase64: ch.base64,
                audioMime: ch.mime,
                verbatimMode: true,
                habitWords: state.habitWords || ''
              })
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || `Lỗi bóc băng HTTP ${res.status}`);

            const subs = Array.isArray(data.subtitles) ? data.subtitles : [];
            const clipDur = trackedClips[src.clipIndex]?.durationSec || (ch.offsetSec + ch.durationSec);
            subs.forEach((s) => {
              const st = Number(s.startSec) || 0;
              const en = Math.max(st + 0.3, Number(s.endSec) || st + 1.6);
              const txt = String(s.text || '').trim();
              if (!txt) return;
              rawLines.push({
                clipIndex: src.clipIndex,
                clipName: src.name,
                clipDuration: clipDur,
                startSec: Number((ch.offsetSec + st).toFixed(2)),
                endSec: Number(Math.min(clipDur, ch.offsetSec + en).toFixed(2)),
                text: txt,
                highlight: s.highlight || '',
                isFiller: Boolean(s.isFiller),
                isIncomplete: Boolean(s.isIncomplete),
                hasWordStutter: Boolean(s.hasWordStutter),
                isMeaningless: Boolean(s.isMeaningless),
                isBackstage: Boolean(s.isBackstage)
              });
            });
          }
        }
      }

      if (!rawLines.length) {
        if (stEl) stEl.innerHTML = '<span style="color:#fbbf24;">⚠️ Không phát hiện lời nói rõ ràng trong clip.</span>';
        analyzedLines = [];
        renderRetakeResults();
        return;
      }

      if (stEl) {
        stEl.innerHTML = `<span style="color:#38bdf8;">🧠 Skill 2/3 & 3/3 (Claude Editorial Audit + Self-Critique): Đang kiểm duyệt 6 lớp lỗi trên ${rawLines.length} dòng thoại...</span>`;
      }

      const localPass = runLocalClaudeRuleEngine(rawLines);
      const aiPass = await runClaudeEditorialPass(localPass);

      analyzedLines = aiPass.lines;
      lastAuditMeta = { summary: aiPass.summary, selfCheckNote: aiPass.selfCheckNote, provider: aiPass.provider };
      activeFilterTab = 'all';

      const cleanScript = analyzedLines.filter((l) => l.status !== 'cut').map((l) => l.cleanText || l.text).join('. ');
      const ttsBox = document.getElementById('ac-tts-text');
      if (ttsBox && cleanScript) ttsBox.value = cleanScript;

      const stats = calcStats(analyzedLines);
      if (stEl) {
        stEl.innerHTML = `
          <span style="color:#4ade80;">✓ <b>${escHtml(aiPass.provider)}</b>: ${escHtml(aiPass.summary || `Đã loại ${stats.cutCount} đoạn lỗi (rút gọn -${stats.savedSec.toFixed(1)}s)`)}</span>
          ${aiPass.selfCheckNote ? `<div style="color:#94a3b8; font-size:10px; margin-top:2px;">🛡️ Self-Check: ${escHtml(aiPass.selfCheckNote)}</div>` : ''}
        `;
      }
      renderRetakeResults();
    } catch (err) {
      if (stEl) stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    } finally {
      isScanning = false;
      if (btn) btn.disabled = false;
    }
  }

  function calcStats(lines) {
    let keepCount = 0; let cutCount = 0; let reviewCount = 0;
    let savedSec = 0; let keptSec = 0; let keptWords = 0;
    lines.forEach((l) => {
      const dur = Math.max(0, (l.endSec || 0) - (l.startSec || 0));
      if (l.status === 'cut') { cutCount += 1; savedSec += dur; }
      else {
        if (l.status === 'review') reviewCount += 1;
        else keepCount += 1;
        keptSec += dur;
        keptWords += tokenizeNoTone(l.cleanText || l.text).length;
      }
    });
    const wpm = keptSec > 1 ? Math.round((keptWords / keptSec) * 60) : 0;
    return { keepCount, cutCount, reviewCount, savedSec, keptSec, wpm };
  }

  // ================= 5. DỰNG TIMELINE SẠCH CÓ CĂN MÉP SÓNG ÂM (AUDIO-EDGE SNAP) =================
  function buildCleanPlanFromKeptLines() {
    // Giữ cả 'keep' và 'review' (nguyên tắc an toàn: không tự xóa mục đang chờ người dùng duyệt)
    const kept = analyzedLines.filter((l) => l.status !== 'cut');
    if (!kept.length) return null;

    const pad = Math.min(0.22, Math.max(0, Number(state.padSec) || 0.10));
    const mergedSegments = [];
    const outputSubtitles = [];
    let outputCursor = 0;
    let curSeg = null;

    kept.forEach((line) => {
      const maxDur = line.clipDuration || (line.endSec + 1);
      const rawStart = Math.max(0, line.startSec - pad);
      const rawEnd = Math.min(maxDur, line.endSec + pad);

      // Skill 3: Căn mép cắt vào đáy khoảng lặng thật trên sóng âm để không bao giờ cụt chữ
      const snappedStart = snapBoundaryToSilenceValley(line.clipIndex, rawStart, 'start', maxDur);
      const snappedEnd = Math.max(snappedStart + 0.45, snapBoundaryToSilenceValley(line.clipIndex, rawEnd, 'end', maxDur));
      const subDisplay = (line.cleanText || line.text || '').trim();

      const canMerge =
        curSeg &&
        curSeg.clipIndex === line.clipIndex &&
        snappedStart - curSeg.endSec <= 0.42 &&
        (snappedEnd - curSeg.startSec) <= 7.5;

      if (canMerge) {
        const subStart = outputCursor + Math.max(0, line.startSec - curSeg.endSec);
        const addedDur = Math.max(0.18, snappedEnd - curSeg.endSec);
        curSeg.endSec = Number(snappedEnd.toFixed(2));
        outputSubtitles.push({
          startSec: Number(Math.max(0, subStart).toFixed(2)),
          endSec: Number((subStart + Math.max(0.4, line.endSec - line.startSec)).toFixed(2)),
          text: subDisplay,
          highlight: line.highlight || ''
        });
        outputCursor += addedDur;
      } else {
        const segDur = Math.max(0.45, snappedEnd - snappedStart);
        curSeg = {
          clipIndex: line.clipIndex,
          startSec: Number(snappedStart.toFixed(2)),
          endSec: Number(snappedEnd.toFixed(2)),
          speed: 1.0,
          zoomFrom: 1.0,
          zoomTo: mergedSegments.length % 2 === 0 ? 1.08 : 1.03,
          focalX: 0.5,
          focalY: 0.46,
          easing: 'easeOutExpo',
          transition: mergedSegments.length === 0 ? 'flash' : 'fade',
          sfx: mergedSegments.length === 0 ? 'pop' : 'none',
          label: `Take chuẩn #${mergedSegments.length + 1}: ${subDisplay.slice(0, 26)}`
        };
        mergedSegments.push(curSeg);

        const subOffset = Math.max(0, line.startSec - snappedStart);
        outputSubtitles.push({
          startSec: Number((outputCursor + subOffset).toFixed(2)),
          endSec: Number((outputCursor + subOffset + Math.max(0.4, line.endSec - line.startSec)).toFixed(2)),
          text: subDisplay,
          highlight: line.highlight || ''
        });
        outputCursor += segDur;
      }
    });

    let existing = null;
    try {
      const cache = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      existing = cache && Array.isArray(cache.savedProjects) && cache.savedProjects[0] ? cache.savedProjects[0].plan : null;
    } catch (_) {}

    const brandTag = (document.getElementById('ac-brand-tag')?.value || '').trim();
    const stats = calcStats(analyzedLines);

    return {
      detectedGenre: (existing && existing.detectedGenre) || 'Bản Cắt Sạch (Claude Editorial Skill)',
      thinkingSummary: `Claude Editorial Skill đã cắt ${stats.cutCount} đoạn lặp/vô nghĩa/hậu trường (rút gọn -${stats.savedSec.toFixed(1)}s, nhịp nói ${stats.wpm} từ/phút), căn mép cắt theo đáy sóng âm thật và đồng bộ ${outputSubtitles.length} dòng phụ đề sạch.`,
      matchedReference: {
        styleName: 'Claude Editorial Clean Cut',
        hookFormula: 'Vào thẳng Take chuẩn đầu tiên, không ngập ngừng',
        musicVibe: 'Nhạc nền nhẹ tôn giọng nói'
      },
      aspectRatio: (existing && existing.aspectRatio) || '9:16',
      lutPreset: (existing && existing.lutPreset) || 'natural_crisp',
      textStyle: (existing && existing.textStyle) || 'hormozi',
      filmGrain: false,
      titleCard: { enabled: false, durationSec: 1.4, headline: brandTag || 'AUTOCUT PRO', subline: '' },
      lowerThird: { enabled: Boolean(brandTag), startSec: 1.5, endSec: 4.8, title: brandTag || 'Nội Dung Đã Lọc Gọn', subtitle: 'Take hoàn chỉnh nhất' },
      endCard: { enabled: true, durationSec: 1.6, cta: 'Nhắn Tin / Đặt Ngay', subCta: brandTag || 'Cảm ơn bạn đã xem' },
      segments: mergedSegments,
      stickers: [],
      subtitles: outputSubtitles,
      voiceoverScript: kept.map((l) => l.cleanText || l.text).join('. ')
    };
  }

  function applyCleanCutToWorkspace() {
    const plan = buildCleanPlanFromKeptLines();
    if (!plan) { alert('Cần giữ lại ít nhất 1 câu thoại!'); return; }

    const stats = calcStats(analyzedLines);
    const cpInp = document.getElementById('ac-copilot-input');
    const cpBtn = document.getElementById('ac-send-copilot');

    if (cpInp && cpBtn) {
      pendingCopilotSwap = {
        reply: `✂️ Claude Skill: Đã cắt ${stats.cutCount} đoạn lặp/vô nghĩa (-${stats.savedSec.toFixed(1)}s) & căn mép sóng âm chống cụt chữ!`,
        plan
      };
      cpInp.value = '[Claude Editorial Skill] Cắt sạch lặp từ & câu vô nghĩa';
      cpBtn.click();
      return;
    }

    const scanBtn = document.getElementById('ac-btn-auto-scan');
    if (scanBtn) {
      pendingAutoScanPlan = plan;
      scanBtn.click();
    }
  }

  function buildRetakeDirectiveForAI() {
    if (!analyzedLines.length) return '';
    const kept = analyzedLines.filter((l) => l.status !== 'cut');
    const cut = analyzedLines.filter((l) => l.status === 'cut');
    if (!cut.length) return '';

    const cutList = cut.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.text}" (${l.category})`).join(' ; ');
    const keepList = kept.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.cleanText || l.text}"`).join(' | ');

    return [
      `[CLAUDE EDITORIAL SKILL — BẢN ĐỒ CẮT CÂU LẶP & VÔ NGHĨA BẮT BUỘC TUÂN THỦ]:`,
      `- TUYỆT ĐỐI LOẠI BỎ (KHÔNG ĐƯỢC CHỌN VÀO segments) các đoạn lỗi sau: ${cutList}`,
      `- CHỈ DỰNG segments từ các mốc TAKE CHUẨN CẦN GIỮ sau: ${keepList}`,
      `- Dùng đúng lời sạch trên cho subtitles và voiceoverScript, tuyệt đối không lặp ý.`
    ].join('\n');
  }

  // ================= 6. CẦU NỐI FETCH & THEO DÕI CLIP THÔ =================
  function installRetakeBridges() {
    if (window.__acRetakeRemoverInstalled) return;
    window.__acRetakeRemoverInstalled = true;

    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'ac-raw-input') {
        const files = Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length));
        files.forEach((f) => trackedClips.push({ file: f, name: f.name, durationSec: 0, rmsProfile: null, rmsStepSec: 0.02 }));
        analyzedLines = [];
        updateClipSyncHint();
        renderRetakeResults();
      }
    }, true);

    document.addEventListener('click', (e) => {
      const rmBtn = e.target && e.target.closest && e.target.closest('[data-rm-clip]');
      if (!rmBtn) return;
      const idx = Number(rmBtn.getAttribute('data-rm-clip'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < trackedClips.length) {
        trackedClips.splice(idx, 1);
        analyzedLines = [];
        updateClipSyncHint();
        renderRetakeResults();
      }
    }, true);

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';

        if (isProxyPost) {
          const payload = JSON.parse(init.body);

          if (payload && payload.action === 'copilot_refine' && pendingCopilotSwap) {
            const job = pendingCopilotSwap;
            pendingCopilotSwap = null;
            return new Response(JSON.stringify({ ok: true, reply: job.reply, plan: job.plan, provider: 'Claude Editorial Skill' }), {
              status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
          }

          if (payload && payload.action === 'auto_scan_and_edit' && pendingAutoScanPlan) {
            const directPlan = pendingAutoScanPlan;
            pendingAutoScanPlan = null;
            return new Response(JSON.stringify({ ok: true, plan: directPlan, provider: 'Claude Editorial Skill (Cắt Sạch)', sources: [] }), {
              status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
            });
          }

          if (payload && payload.action === 'auto_scan_and_edit' && state.autoInjectIntoAI && analyzedLines.length > 0) {
            const directive = buildRetakeDirectiveForAI();
            if (directive) {
              const curHint = (payload.userHint || '').trim();
              payload.userHint = `${directive}${curHint ? '\n\n' + curHint : ''}`;
              return prevFetch(input, { ...init, body: JSON.stringify(payload) });
            }
          }
        }
      } catch (_) {}

      return prevFetch(input, init);
    };
  }

  // ================= 7. GIAO DIỆN CLAUDE EDITORIAL SKILLS =================
  function updateClipSyncHint() {
    const el = document.getElementById('acrr-clip-hint');
    if (!el) return;
    if (externalAudioOrSrtFile) {
      el.innerHTML = `<span style="color:#38bdf8;">📄 Đang dùng nguồn rời: <b>${escHtml(externalAudioOrSrtFile.name)}</b> (phù hợp video nặng >180MB).</span>`;
    } else if (!trackedClips.length) {
      el.innerHTML = '<span style="color:#94a3b8;">Chọn video thô ở mục 1 phía trên, rồi bấm quét để phát hiện từ lặp, nói vấp, câu vô nghĩa & khẩu lệnh hậu trường.</span>';
    } else {
      el.innerHTML = `<span style="color:#4ade80;">✓ Đã sẵn sàng quét nguyên văn <b>${trackedClips.length} clip thô</b> + lập bản đồ sóng âm 20ms căn mép cắt.</span>`;
    }
  }

  function badgeForLine(l) {
    if (l.status === 'review') return '<span style="background:#854d0e; color:#fef08a; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">⚠️ CẦN DUYỆT</span>';
    if (l.status === 'keep' && l.category === 'word_stutter') return '<span style="background:#1e3a8a; color:#93c5fd; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">GIỮ (ĐÃ LỌC LẶP TỪ)</span>';
    if (l.status === 'keep') return '<span style="background:#065f46; color:#6ee7b7; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">✓ GIỮ TAKE</span>';
    const map = {
      word_stutter: ['#9f1239', '#fecdd3', 'LẶP TỪ'],
      stutter:      ['#7f1d1d', '#fca5a5', 'NÓI VẤP'],
      repeat:       ['#991b1b', '#fecaca', 'CÂU LẶP'],
      meaningless:  ['#581c87', '#e9d5ff', 'VÔ NGHĨA'],
      backstage:    ['#9a3412', '#fed7aa', 'HẬU TRƯỜNG'],
      semantic:     ['#78350f', '#fde68a', 'LẶP Ý'],
      filler:       ['#334155', '#cbd5e1', 'NGẬP NGỪNG']
    };
    const [bg, col, lbl] = map[l.category] || ['#991b1b', '#fecaca', 'CẮT BỎ'];
    return `<span style="background:${bg}; color:${col}; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">${lbl}</span>`;
  }

  function renderRetakeResults() {
    const wrap = document.getElementById('acrr-results');
    if (!wrap) return;
    if (!analyzedLines.length) { wrap.innerHTML = ''; return; }

    const stats = calcStats(analyzedLines);
    const filtered = analyzedLines.filter((l) => {
      if (activeFilterTab === 'keep') return l.status === 'keep';
      if (activeFilterTab === 'cut') return l.status === 'cut';
      if (activeFilterTab === 'review') return l.status === 'review';
      return true;
    });

    wrap.innerHTML = `
      <div style="margin-top:8px; background:#090e1a; border:1px solid #263452; border-radius:9px; padding:8px;">
        <!-- Bảng chỉ số tốc độ & thời lượng sau cắt -->
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px; font-size:10.5px; margin-bottom:6px; background:#0f172a; padding:6px 8px; border-radius:7px;">
          <span>✅ Giữ: <b style="color:#4ade80;">${stats.keepCount}</b> • ✂️ Cắt: <b style="color:#f87171;">${stats.cutCount}</b>${stats.reviewCount ? ` • ⚠️ Duyệt: <b style="color:#fde047;">${stats.reviewCount}</b>` : ''}</span>
          <span style="color:#38bdf8;"><b>-${stats.savedSec.toFixed(1)}s</b> thừa • <b>${stats.wpm}</b> từ/phút</span>
        </div>

        <!-- Bộ lọc nhanh -->
        <div style="display:flex; gap:4px; margin-bottom:6px; flex-wrap:wrap;">
          ${[
            ['all', `Tất cả (${analyzedLines.length})`],
            ['cut', `✂️ Bị cắt (${stats.cutCount})`],
            ['keep', `✅ Giữ (${stats.keepCount})`],
            ...(stats.reviewCount ? [['review', `⚠️ Duyệt (${stats.reviewCount})`]] : [])
          ].map(([k, lbl]) => `
            <button type="button" data-acrr-flt="${k}" style="padding:2px 7px; border-radius:999px; font-size:10px; font-weight:700; cursor:pointer; border:1px solid ${activeFilterTab === k ? '#a78bfa' : '#263452'}; background:${activeFilterTab === k ? '#312e81' : '#0b1120'}; color:${activeFilterTab === k ? '#fff' : '#94a3b8'};">${lbl}</button>
          `).join('')}
        </div>

        <!-- Danh sách từng câu kèm lý do -->
        <div style="max-height:215px; overflow-y:auto; padding-right:2px;">
          ${filtered.map((l) => {
            const isCut = l.status === 'cut';
            const isRev = l.status === 'review';
            const bg = isCut ? '#1f1016' : (isRev ? '#1f1a0d' : '#0d1f1b');
            const bd = isCut ? '#7f1d1d' : (isRev ? '#854d0e' : '#14532d');
            return `
              <div data-acrr-toggle="${l.id}" style="cursor:pointer; display:flex; gap:6px; align-items:flex-start; background:${bg}; border:1px solid ${bd}; border-radius:7px; padding:5px 7px; margin-bottom:4px; font-size:11px;">
                <input type="checkbox" ${isCut ? '' : 'checked'} style="margin-top:2px; pointer-events:none;" />
                <div style="flex:1; min-width:0;">
                  <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:2px;">
                    <b style="color:#38bdf8; font-size:10px;">C${l.clipIndex + 1} [${l.startSec}→${l.endSec}s]</b>
                    ${badgeForLine(l)}
                    ${l.groupId ? `<span style="font-size:9.5px; color:#a78bfa;">Nhóm #${l.groupId}</span>` : ''}
                  </div>
                  <div style="color:${isCut ? '#94a3b8' : '#f1f5f9'}; text-decoration:${isCut ? 'line-through' : 'none'}; line-height:1.35;">${escHtml(l.text)}</div>
                  ${!isCut && l.cleanText && l.cleanText !== l.text ? `<div style="font-size:10px; color:#38bdf8; margin-top:2px;">✨ Phụ đề sạch: ${escHtml(l.cleanText)}</div>` : ''}
                  ${l.reason ? `<div style="font-size:9.5px; color:${isCut ? '#fca5a5' : (isRev ? '#fde047' : '#86efac')}; margin-top:2px;">${escHtml(l.reason)}</div>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex; gap:5px; margin-top:7px;">
          <button type="button" class="acp-btn acp-btn-green" id="acrr-apply-cut-btn" style="flex:1; font-size:11px;">✂️ Cắt Sạch Vào Timeline (Căn Mép Sóng Âm)</button>
          <button type="button" class="acp-btn" id="acrr-copy-clean" style="font-size:10.5px; padding:6px 8px;" title="Copy toàn bộ lời thoại sạch">📋 Copy</button>
        </div>
      </div>
    `;

    wrap.querySelectorAll('[data-acrr-flt]').forEach((b) => {
      b.onclick = () => {
        activeFilterTab = b.getAttribute('data-acrr-flt');
        renderRetakeResults();
      };
    });

    wrap.querySelectorAll('[data-acrr-toggle]').forEach((row) => {
      row.onclick = () => {
        const id = Number(row.getAttribute('data-acrr-toggle'));
        const item = analyzedLines.find((x) => x.id === id);
        if (!item) return;
        const nextCut = item.status !== 'cut';
        item.status = nextCut ? 'cut' : 'keep';
        item.reason = nextCut ? '✂️ Bạn đã chọn cắt thủ công' : '✓ Bạn đã chọn giữ thủ công';
        renderRetakeResults();
      };
    });

    document.getElementById('acrr-apply-cut-btn').onclick = applyCleanCutToWorkspace;
    document.getElementById('acrr-copy-clean').onclick = (e) => {
      const clean = analyzedLines.filter((l) => l.status !== 'cut').map((l) => l.cleanText || l.text).join('\n');
      navigator.clipboard.writeText(clean).catch(() => {});
      e.target.textContent = '✓ Đã Copy';
      setTimeout(() => { e.target.textContent = '📋 Copy'; }, 1600);
    };
  }

  function syncUIWithState() {
    const setV = (id, v) => { const e = document.getElementById(id); if (e) e.value = v ?? ''; };
    const setC = (id, v) => { const e = document.getElementById(id); if (e) e.checked = Boolean(v); };
    setV('acrr-strategy', state.strategy || 'last_best');
    setV('acrr-habits', state.habitWords || '');
    setC('acrr-cut-fillers', state.cutFillers);
    setC('acrr-cut-meaningless', state.cutMeaningless);
    setC('acrr-snap-edge', state.snapSilenceEdge);
    setC('acrr-auto-inject', state.autoInjectIntoAI);
  }

  function mountRetakeRemoverUI() {
    const tabAuto = document.getElementById('ac-tab-auto');
    const rawDrop = document.getElementById('ac-raw-drop');
    if (!tabAuto || !rawDrop || document.getElementById('acrr-card')) return false;

    const card = document.createElement('div');
    card.id = 'acrr-card';
    card.style.cssText = 'background:#11192d; border:1px solid #e11d48; border-radius:12px; padding:11px; margin-bottom:11px;';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:5px;">
        <span style="font-size:11px; font-weight:800; color:#fb7185; text-transform:uppercase;">✂️ Claude Editorial Skills — Lọc Lặp Từ & Câu Vô Nghĩa</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v2.0 Pro</span>
      </div>
      <div style="font-size:10px; color:#c4b5fd; margin-bottom:6px; line-height:1.35;">
        4 Skills tích hợp: <b>Bóc băng nguyên văn</b> • <b>Lọc 6 lớp lặp/vô nghĩa</b> • <b>Self-Critique</b> • <b>Căn mép sóng âm 20ms</b>
      </div>
      <div id="acrr-clip-hint" style="font-size:11px; line-height:1.4; margin-bottom:7px;"></div>

      <select id="acrr-strategy" class="acp-sel" style="margin-bottom:6px;">
        ${STRATEGIES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}
      </select>

      <input id="acrr-habits" class="acp-inp" style="margin-bottom:6px; font-size:11px;" placeholder="Từ cửa miệng / khẩu lệnh riêng muốn cắt (cách nhau dấu phẩy)..." />

      <div style="display:flex; flex-direction:column; gap:4px; margin-bottom:7px; font-size:11px; color:#e2e8f0;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-cut-meaningless" checked />
          Loại bỏ câu vô nghĩa, cụt ý, ảo giác tạp âm & khẩu lệnh hậu trường
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-cut-fillers" checked />
          Cắt lặp từ trong câu, nói vấp & tiếng ngập ngừng ("à, ừm, ờ...")
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-snap-edge" checked />
          Căn mép cắt về đáy sóng âm thật (chống cụt chữ đầu/cuối câu)
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-auto-inject" checked />
          Tự khóa danh sách lỗi để AI né khi bấm "Quét Đa Clip & Tự Edit"
        </label>
      </div>

      <input type="file" id="acrr-ext-file" accept="audio/*,.srt,.vtt" style="display:none;" />
      <div style="display:flex; gap:5px;">
        <button type="button" class="acp-btn" id="acrr-scan-btn" style="flex:1; background:linear-gradient(135deg,#e11d48,#7c3aed); font-size:11.5px;">
          🎧 Quét Nguyên Văn & Lọc 6 Lớp Lỗi
        </button>
        <button type="button" class="acp-btn" id="acrr-pick-ext" style="font-size:10.5px; padding:6px 8px;" title="Nạp file Audio hoặc phụ đề .srt/.vtt nếu video thô nặng hơn 180MB">📄 Audio/SRT</button>
      </div>
      <div id="acrr-status" style="font-size:11px; margin-top:6px; line-height:1.4;"></div>
      <div id="acrr-results"></div>
    `;

    const clipSec = rawDrop.closest('.acp-sec');
    if (clipSec && clipSec.nextSibling) tabAuto.insertBefore(card, clipSec.nextSibling);
    else tabAuto.appendChild(card);

    document.getElementById('acrr-strategy').onchange = (e) => { state.strategy = e.target.value; saveState(true); };
    document.getElementById('acrr-habits').onchange = (e) => { state.habitWords = e.target.value; saveState(true); };
    document.getElementById('acrr-cut-meaningless').onchange = (e) => { state.cutMeaningless = e.target.checked; saveState(true); };
    document.getElementById('acrr-cut-fillers').onchange = (e) => { state.cutFillers = e.target.checked; saveState(true); };
    document.getElementById('acrr-snap-edge').onchange = (e) => { state.snapSilenceEdge = e.target.checked; saveState(true); };
    document.getElementById('acrr-auto-inject').onchange = (e) => { state.autoInjectIntoAI = e.target.checked; saveState(true); };
    document.getElementById('acrr-scan-btn').onclick = runClaudeRetakePipeline;

    document.getElementById('acrr-pick-ext').onclick = () => document.getElementById('acrr-ext-file').click();
    document.getElementById('acrr-ext-file').onchange = (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      externalAudioOrSrtFile = f;
      updateClipSyncHint();
      e.target.value = '';
    };

    syncUIWithState();
    updateClipSyncHint();
    pullStateFromCloud();
    return true;
  }

  installRetakeBridges();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (mountRetakeRemoverUI() || tries > 60) clearInterval(bootTimer);
  }, 250);
})();
