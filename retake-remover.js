/**
 * AutoCut Studio AI — Add-on #7 v3.1-Turbo: Claude Editorial Skills + Interactive Retake Timeline
 * Nâng cấp tốc độ Turbo:
 *  1. Downsample trực tiếp 10kHz TypedArray (<40ms) + chia đoạn lớn 140s giảm số lần gọi mạng
 *  2. Tái sử dụng ngay kết quả bóc băng ngầm 0ms từ turbo-engine.js (hoặc gửi song song Promise.all)
 *  3. Hiện ngay Timeline sóng âm & kết quả lọc 6 lớp tức thì trong lúc AI rà soát sâu phía sau
 *  4. Giữ trọn vẹn Timeline chỉnh sửa trực quan: Zoom 1x/2x/4x, kéo mép vàng, ±0.1s, tách tại kim, nghe nối, Undo 30 bước
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js, worker.js hay các add-on khác.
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

  const VALID_VI_REDUPLICATIVES = new Set([
    'tu', 'nhe', 'xinh', 'sang', 'nhanh', 'ky', 'nho', 'deu', 'dan', 'lau',
    'cham', 'ro', 'min', 'dep', 'xa', 'gan', 'vua', 'nhieu', 'it', 'sach',
    'trang', 'mem', 'ngon', 'gion', 'am', 'mat', 'thom', 'ngot', 'cay', 'chua',
    'cao', 'thap', 'to', 'be', 'dai', 'ngan', 'day', 'mong', 'cung', 'chac',
    'luon', 'ngay', 'cang', 'moi', 'tung', 'chut', 'xiu', 'ti', 'khac', 'giong',
    'thuong', 'hay', 'de', 'kho', 'sao', 'dau', 'may', 'ai', 'gi', 'nao'
  ]);

  const BACKSTAGE_PATTERNS = [
    /\b(alo|a lo)\b/i,
    /\b(1\s*2\s*3|mot hai ba|test mic|thu mic|thu tieng)\b/i,
    /\b(quay lai|noi lai|lam lai|doc lai|chay lai|thu lai|cat doan nay|bo doan nay)\b/i,
    /\b(khoan da|cho ti|doi ti|dung lai|nham roi|quen mat|quen roi|sai roi|bi vap|noi nham)\b/i,
    /\b(ok bat dau|chuan bi chua|bam quay chua|quay chua|tat quat|im lang)\b/i
  ];

  const HALLUCINATION_PATTERNS = [
    /^(cam on cac ban da xem|hay dang ky kenh|subscribe|thank you for watching|phu de duoc thuc hien|am thanh|nhac nen|tieng cuoi|vo tay)$/i,
    /^[\[\(].*[\]\)]$/,
    /^[.\-_,!?…\s]+$/
  ];

  const FUNCTION_WORDS = new Set([
    'a', 'um', 'o', 'u', 'thi', 'la', 'ma', 'va', 'cua', 'cai', 'nay', 'kia', 'do',
    'no', 'minh', 'em', 'anh', 'chi', 'ban', 'nha', 'nhe', 'da', 'vang',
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
  let trackedClips = []; // [{ file, url, name, durationSec, rmsProfile, rmsStepSec }]
  let externalAudioOrSrtFile = null;
  let externalMediaUrl = null;
  let analyzedLines = [];
  let initialAiSnapshot = [];
  let undoStack = [];
  let nextLineId = 1000;

  let activeFilterTab = 'all';
  let activeTimelineClip = 0;
  let selectedLineId = null;
  let timelineZoom = 1;
  let playheadSec = 0;
  let isScanning = false;
  let syncTimer = null;

  let auditionEl = null;
  let auditionMode = 'idle';
  let auditionRafId = null;
  let auditionEndSec = 0;
  let auditionSeqList = [];
  let auditionSeqPos = 0;

  let dragTrimState = null;
  let pendingCopilotSwap = null;
  let pendingAutoScanPlan = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function fmtTime(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const r = (s - m * 60).toFixed(1).padStart(4, '0');
    return `${String(m).padStart(2, '0')}:${r}`;
  }

  function fileKey(file) {
    if (!file) return '';
    return `${file.name}:${file.size}:${file.lastModified || 0}`;
  }

  function cloneLines(arr) {
    return JSON.parse(JSON.stringify(arr || []));
  }

  function pushUndo() {
    undoStack.push(cloneLines(analyzedLines));
    if (undoStack.length > 30) undoStack.shift();
  }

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

  // ================= 1. TÁCH ÂM THANH SIÊU TỐC 10kHz TYPEDARRAY + SÓNG ÂM 20ms =================
  function uint8ToBase64(bytes) {
    let bin = '';
    const chunk = 16384;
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
      if (profile[i] < lowestRms) { lowestRms = profile[i]; bestIdx = i; }
    }
    return Math.min(maxDur, Math.max(0, Number((bestIdx * step).toFixed(2))));
  }

  async function extractAudioChunksAndRms(file, chunkSec = 140, skipChunkEncode = false) {
    const targetRate = 10000;
    const rawBuf = await file.arrayBuffer();
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    const ctx = new AudioCtx();
    let decoded = null;
    try { decoded = await ctx.decodeAudioData(rawBuf.slice(0)); }
    finally { ctx.close().catch(() => {}); }

    const totalDur = decoded.duration || 1;
    const ch0 = decoded.getChannelData(0);
    const ratio = decoded.sampleRate / targetRate;
    const outLen = Math.max(1, Math.floor(ch0.length / ratio));
    const monoData = new Float32Array(outLen);
    for (let i = 0; i < outLen; i++) monoData[i] = ch0[Math.floor(i * ratio)] || 0;

    const rmsProfile = computeRmsProfile(monoData, targetRate, 0.02);
    const chunks = [];
    if (!skipChunkEncode) {
      const samplesPerChunk = chunkSec * targetRate;
      for (let startSample = 0; startSample < monoData.length; startSample += samplesPerChunk) {
        const endSample = Math.min(monoData.length, startSample + samplesPerChunk);
        const slice = monoData.subarray(startSample, endSample);
        if (slice.length < targetRate * 0.35) continue;
        chunks.push({
          offsetSec: startSample / targetRate,
          durationSec: slice.length / targetRate,
          base64: uint8ToBase64(encodeMonoWav(slice, targetRate)),
          mime: 'audio/wav'
        });
      }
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
          isBackstage: false,
          manualTrim: false
        });
      }
    });
    return lines;
  }

  // ================= 2. BỘ PHÁT HIỆN 6 LỚP CỤC BỘ + CLAUDE AUDIT PASS =================
  function detectIntraWordStutter(words) {
    if (words.length < 2) return null;
    for (let i = 0; i < words.length - 1; i++) {
      if (words[i] === words[i + 1] && !VALID_VI_REDUPLICATIVES.has(words[i])) return `"${words[i]} ${words[i + 1]}"`;
    }
    for (let i = 0; i < words.length - 3; i++) {
      if (words[i] === words[i + 2] && words[i + 1] === words[i + 3]) return `"${words[i]} ${words[i + 1]}"`;
    }
    return null;
  }

  function cleanIntraStutterText(rawText) {
    const parts = String(rawText || '').trim().split(/\s+/);
    const cleaned = [];
    for (let i = 0; i < parts.length; i++) {
      const curNorm = stripViTones(parts[i]).replace(/[^a-z0-9]/g, '');
      const prevNorm = cleaned.length ? stripViTones(cleaned[cleaned.length - 1]).replace(/[^a-z0-9]/g, '') : '';
      if (curNorm && curNorm === prevNorm && !VALID_VI_REDUPLICATIVES.has(curNorm)) continue;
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
    const setA = new Set(wordsA); const setB = new Set(wordsB);
    let inter = 0;
    setA.forEach((w) => { if (setB.has(w)) inter += 1; });
    const jaccard = inter / Math.max(1, setA.size + setB.size - inter);
    const containAInB = inter / setA.size;

    const biA = buildBigrams(wordsA); const biB = buildBigrams(wordsB);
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
      cleanText: l.text,
      manualTrim: false
    }));

    const wordsArr = out.map((l) => tokenizeNoTone(l.text));

    out.forEach((l, i) => {
      const noToneStr = wordsArr[i].join(' ');
      const words = wordsArr[i];
      const meaningfulWords = words.filter((w) => !FUNCTION_WORDS.has(w) && w.length >= 2);

      if (l.isBackstage || BACKSTAGE_PATTERNS.some((rx) => rx.test(noToneStr))) {
        if (state.cutMeaningless) {
          l.status = 'cut'; l.category = 'backstage'; l.reason = 'Khẩu lệnh hậu trường / test mic'; return;
        }
      }
      if (state.cutFillers && habits.some((h) => noToneStr === h || (words.length <= 4 && noToneStr.includes(h) && meaningfulWords.length <= 1))) {
        l.status = 'cut'; l.category = 'filler'; l.reason = 'Khớp danh sách từ cửa miệng cần cắt'; return;
      }
      const isHallucination = HALLUCINATION_PATTERNS.some((rx) => rx.test(noToneStr));
      const isBrokenNonsense = words.length === 0 || (words.length <= 3 && meaningfulWords.length === 0) || (l.isMeaningless && words.length <= 6);
      if (state.cutMeaningless && (isHallucination || isBrokenNonsense)) {
        l.status = 'cut'; l.category = 'meaningless'; l.reason = isHallucination ? 'Ảo giác tạp âm / im lặng' : 'Câu cụt vô nghĩa'; return;
      }
      if (state.cutFillers && l.isFiller && meaningfulWords.length <= 1) {
        l.status = 'cut'; l.category = 'filler'; l.reason = 'Tiếng ngập ngừng ("à, ừm...")'; return;
      }
      const stutterHit = detectIntraWordStutter(words);
      if (stutterHit || l.hasWordStutter) {
        l.category = 'word_stutter';
        l.cleanText = cleanIntraStutterText(l.text);
        l.reason = `Phát hiện lặp từ trong câu (${stutterHit || 'nói lắp'})`;
      }
    });

    let nextGroup = 1;
    for (let i = 0; i < out.length; i++) {
      if (['backstage', 'meaningless', 'filler'].includes(out[i].category)) continue;
      for (let j = i + 1; j <= Math.min(out.length - 1, i + 12); j++) {
        if (['backstage', 'meaningless', 'filler'].includes(out[j].category)) continue;
        const sim = calcAdvancedSimilarity(wordsArr[i], wordsArr[j]);
        const isNear = (j - i) <= 4;
        const isFalseStart = isNear && wordsArr[i].length <= 7 && wordsArr[j].length >= wordsArr[i].length && (out[i].isIncomplete || sim.containAInB >= 0.65 || sim.prefix >= 0.72);
        const isRepeat = sim.jaccard >= 0.46 || sim.bigram >= 0.50 || (sim.containAInB >= 0.72 && wordsArr[i].length >= 3);
        if (isFalseStart || isRepeat) {
          const gid = out[i].groupId || out[j].groupId || nextGroup++;
          out[i].groupId = gid; out[j].groupId = gid;
          if (isFalseStart && out[i].category === 'good') out[i].category = 'stutter';
        }
      }
    }

    const groups = new Map();
    out.forEach((l) => {
      if (l.groupId > 0) { if (!groups.has(l.groupId)) groups.set(l.groupId, []); groups.get(l.groupId).push(l); }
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
          m.status = 'keep'; m.category = 'good'; m.reason = `✓ Take chuẩn nhất (Nhóm lặp #${gid})`;
        } else {
          m.status = 'cut';
          if (m.category === 'word_stutter') m.reason = `Nói lắp & đã có Take #${winner.id + 1} trôi chảy hơn`;
          else if (m.category === 'stutter' || m.isIncomplete) { m.category = 'stutter'; m.reason = `Nói vấp / bỏ dở (giữ Take #${winner.id + 1})`; }
          else { m.category = 'repeat'; m.reason = `Quay lặp lại câu #${winner.id + 1} (Nhóm #${gid})`; }
        }
      });
    });

    out.forEach((m) => {
      if (m.category === 'word_stutter' && m.status === 'keep') {
        m.reason = '⚠️ Có lặp từ trong câu — có thể kéo mép hoặc tách đôi trên Timeline để gọt sạch';
      }
    });

    return out;
  }

  function extractJsonBlock(raw) {
    try {
      const cleaned = String(raw || '').replace(/```json/gi, '').replace(/```/g, '').trim();
      const s = cleaned.indexOf('{'); const e = cleaned.lastIndexOf('}');
      if (s !== -1 && e !== -1) return JSON.parse(cleaned.slice(s, e + 1));
    } catch (_) {}
    return null;
  }

  async function runClaudeEditorialPass(localAnalyzed) {
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    const compact = localAnalyzed.map((l) => ({
      id: l.id, clip: l.clipIndex, t: `${l.startSec}-${l.endSec}s`, text: l.text,
      flags: [l.isFiller ? 'filler' : '', l.isIncomplete ? 'incomplete' : '', l.hasWordStutter ? 'word_stutter' : '', l.isMeaningless ? 'meaningless' : '', l.isBackstage ? 'backstage' : ''].filter(Boolean)
    }));

    let audit = null; let provider = 'Claude Editorial Skill';
    try {
      const res = await fetch(proxy, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'claude_retake_audit', lines: compact, strategy: state.strategy, cutFillers: state.cutFillers, cutMeaningless: state.cutMeaningless, habitWords: state.habitWords || '' })
      });
      const data = await res.json();
      if (res.ok && data && data.audit && Array.isArray(data.audit.decisions) && data.audit.decisions.length) {
        audit = data.audit; provider = data.provider || provider;
      }
    } catch (_) {}

    if (!audit) {
      const fallbackPrompt = `Kiểm duyệt từng dòng lời thoại và phân loại 6 lỗi: "backstage", "meaningless", "stutter", "word_stutter", "repeat", "semantic", "filler". Chiến lược: ${state.strategy}. Lời thoại: ${JSON.stringify(compact)}. Trả về JSON: { "summary": "...", "selfCheckNote": "...", "decisions": [{ "id": 0, "status": "keep|cut|review", "category": "good|word_stutter|stutter|repeat|meaningless|backstage|semantic|filler", "groupId": 0, "reason": "...", "cleanText": "..." }] }`;
      try {
        const res2 = await fetch(proxy, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'direct', instruction: fallbackPrompt }) });
        const data2 = await res2.json();
        const parsed2 = extractJsonBlock(data2 && data2.text);
        if (parsed2 && Array.isArray(parsed2.decisions) && parsed2.decisions.length) { audit = parsed2; provider = data2.provider || 'AI Fallback'; }
      } catch (_) {}
    }

    if (!audit || !Array.isArray(audit.decisions) || !audit.decisions.length) {
      return { lines: localAnalyzed, summary: 'Đã lọc lặp từ & câu vô nghĩa bằng bộ quy tắc nội bộ 6 lớp.', selfCheckNote: '', provider: 'Local Engine' };
    }

    const decMap = new Map();
    audit.decisions.forEach((d) => { if (d && typeof d.id === 'number') decMap.set(d.id, d); });
    const validCats = new Set(['good', 'word_stutter', 'stutter', 'repeat', 'meaningless', 'backstage', 'semantic', 'filler']);

    const merged = localAnalyzed.map((l) => {
      const d = decMap.get(l.id);
      if (!d) return l;
      const st = ['keep', 'cut', 'review'].includes(d.status) ? d.status : 'keep';
      const cat = validCats.has(d.category) ? d.category : (st === 'cut' ? 'repeat' : 'good');
      if (st === 'keep' && (l.category === 'backstage' || l.category === 'meaningless') && state.cutMeaningless) return l;
      return {
        ...l, status: st,
        category: st === 'keep' && cat !== 'word_stutter' ? 'good' : cat,
        groupId: Number(d.groupId) || l.groupId || 0,
        reason: d.reason || l.reason,
        cleanText: (d.cleanText && String(d.cleanText).trim()) || l.cleanText || l.text
      };
    });

    const gMap = new Map();
    merged.forEach((m) => { if (m.groupId > 0) { if (!gMap.has(m.groupId)) gMap.set(m.groupId, []); gMap.get(m.groupId).push(m); } });
    gMap.forEach((arr) => {
      if (!arr.some((x) => x.status === 'keep' || x.status === 'review')) {
        const last = arr[arr.length - 1];
        last.status = 'keep'; last.category = 'good'; last.reason = '✓ Tự khôi phục Take cuối (Self-Check)';
      }
    });
    if (!merged.some((x) => x.status === 'keep' || x.status === 'review') && merged.length) {
      merged[merged.length - 1].status = 'keep'; merged[merged.length - 1].category = 'good';
    }

    return { lines: merged, summary: audit.summary || '', selfCheckNote: audit.selfCheckNote || '', provider };
  }

  // ================= 3. BỘ PHÁT NGHE THỬ ĐỒNG BỘ KIM PLAYHEAD =================
  function getPlayableUrlForClip(clipIdx) {
    if (trackedClips[clipIdx] && trackedClips[clipIdx].url) return trackedClips[clipIdx].url;
    if (externalMediaUrl && externalAudioOrSrtFile && !/\.(srt|vtt)$/i.test(externalAudioOrSrtFile.name)) return externalMediaUrl;
    return null;
  }

  function ensureAuditionElement(clipIdx) {
    const url = getPlayableUrlForClip(clipIdx);
    if (!url) return null;
    if (!auditionEl) {
      auditionEl = document.createElement('video');
      auditionEl.playsInline = true;
      auditionEl.preload = 'auto';
      auditionEl.style.display = 'none';
      document.body.appendChild(auditionEl);
    }
    if (auditionEl.src !== url) auditionEl.src = url;
    return auditionEl;
  }

  function stopAudition() {
    cancelAnimationFrame(auditionRafId);
    auditionMode = 'idle';
    auditionSeqList = [];
    if (auditionEl) { try { auditionEl.pause(); } catch (_) {} }
    updatePlaybackButtons();
  }

  function updatePlayheadVisual() {
    const ph = document.getElementById('acrr-playhead');
    const lbl = document.getElementById('acrr-ph-lbl');
    const track = document.getElementById('acrr-tl-track');
    if (lbl) lbl.textContent = fmtTime(playheadSec);
    if (!ph || !track) return;
    const dur = Number(track.getAttribute('data-dur')) || 1;
    const widthPx = Number(track.getAttribute('data-w')) || 420;
    const x = Math.min(widthPx, Math.max(0, (playheadSec / dur) * widthPx));
    ph.style.left = x + 'px';

    if (auditionMode !== 'idle') {
      const scroller = document.getElementById('acrr-tl-scroll');
      if (scroller) {
        const viewL = scroller.scrollLeft;
        const viewR = viewL + scroller.clientWidth;
        if (x < viewL + 30 || x > viewR - 40) scroller.scrollLeft = Math.max(0, x - scroller.clientWidth * 0.3);
      }
    }
  }

  function updatePlaybackButtons() {
    const seqBtn = document.getElementById('acrr-play-kept-btn');
    if (seqBtn) {
      seqBtn.textContent = auditionMode === 'kept_seq' ? '⏹️ Dừng nghe nối' : '⏩ Nghe nối bản đã cắt';
      seqBtn.style.background = auditionMode === 'kept_seq' ? '#dc2626' : '#0284c7';
    }
    const segBtn = document.getElementById('acrr-play-sel-btn');
    if (segBtn) {
      segBtn.textContent = auditionMode === 'single' ? '⏹️ Dừng' : '▶️ Nghe đoạn này';
      segBtn.style.background = auditionMode === 'single' ? '#dc2626' : '#4f46e5';
    }
  }

  function playSingleLine(line) {
    if (!line) return;
    if (auditionMode === 'single') { stopAudition(); return; }
    stopAudition();
    const media = ensureAuditionElement(line.clipIndex);
    if (!media) { alert('Không tìm thấy file âm thanh/video để nghe thử.'); return; }

    activeTimelineClip = line.clipIndex;
    auditionMode = 'single';
    auditionEndSec = line.endSec;
    playheadSec = line.startSec;
    updatePlaybackButtons();

    media.currentTime = line.startSec;
    media.play().catch(() => {});

    const tick = () => {
      if (auditionMode !== 'single') return;
      playheadSec = media.currentTime || line.startSec;
      updatePlayheadVisual();
      if (playheadSec >= auditionEndSec - 0.02 || media.ended) { stopAudition(); return; }
      auditionRafId = requestAnimationFrame(tick);
    };
    auditionRafId = requestAnimationFrame(tick);
  }

  function playKeptSequence() {
    if (auditionMode === 'kept_seq') { stopAudition(); return; }
    stopAudition();
    const kept = analyzedLines
      .filter((l) => l.clipIndex === activeTimelineClip && l.status !== 'cut')
      .sort((a, b) => a.startSec - b.startSec);

    if (!kept.length) { alert('Không có đoạn nào đang ở trạng thái Giữ trên clip này!'); return; }
    const media = ensureAuditionElement(activeTimelineClip);
    if (!media) { alert('Không tìm thấy file âm thanh/video để nghe thử.'); return; }

    auditionMode = 'kept_seq';
    auditionSeqList = kept;
    auditionSeqPos = 0;
    updatePlaybackButtons();

    const startItem = (idx) => {
      if (auditionMode !== 'kept_seq' || idx >= auditionSeqList.length) { stopAudition(); return; }
      auditionSeqPos = idx;
      const seg = auditionSeqList[idx];
      selectedLineId = seg.id;
      highlightSelectedBlockOnly();
      playheadSec = seg.startSec;
      media.currentTime = seg.startSec;
      media.play().catch(() => {});
    };

    startItem(0);

    const tick = () => {
      if (auditionMode !== 'kept_seq') return;
      const curSeg = auditionSeqList[auditionSeqPos];
      if (!curSeg) { stopAudition(); return; }
      playheadSec = media.currentTime || curSeg.startSec;
      updatePlayheadVisual();
      if (playheadSec >= curSeg.endSec - 0.02 || media.ended) startItem(auditionSeqPos + 1);
      auditionRafId = requestAnimationFrame(tick);
    };
    auditionRafId = requestAnimationFrame(tick);
  }

  // ================= 4. THAO TÁC CHỈNH SỬA TIMELINE =================
  function getClipMaxDuration(clipIdx) {
    const clip = trackedClips[clipIdx];
    if (clip && clip.durationSec > 0) return clip.durationSec;
    const maxLineEnd = analyzedLines
      .filter((l) => l.clipIndex === clipIdx)
      .reduce((m, l) => Math.max(m, Number(l.endSec) || 0), 10);
    return Math.max(5, maxLineEnd + 1);
  }

  function toggleLineStatus(id) {
    const item = analyzedLines.find((x) => x.id === id);
    if (!item) return;
    pushUndo();
    const nextCut = item.status !== 'cut';
    item.status = nextCut ? 'cut' : 'keep';
    item.reason = nextCut ? '✂️ Bạn đã chọn bỏ trên Timeline' : '✓ Bạn đã chọn giữ trên Timeline';
    selectedLineId = id;
    renderRetakeResults();
  }

  function nudgeLineEdge(id, edge, deltaSec) {
    const item = analyzedLines.find((x) => x.id === id);
    if (!item) return;
    pushUndo();
    const maxDur = getClipMaxDuration(item.clipIndex);
    if (edge === 'left') {
      item.startSec = Number(Math.max(0, Math.min(item.endSec - 0.25, item.startSec + deltaSec)).toFixed(2));
      playheadSec = item.startSec;
    } else {
      item.endSec = Number(Math.min(maxDur, Math.max(item.startSec + 0.25, item.endSec + deltaSec)).toFixed(2));
      playheadSec = item.endSec;
    }
    item.manualTrim = true;
    item.reason = '🎚️ Đã tinh chỉnh mép cắt thủ công trên Timeline';
    renderRetakeResults();
  }

  function splitLineAtPlayhead(id) {
    const idx = analyzedLines.findIndex((x) => x.id === id);
    if (idx === -1) return;
    const item = analyzedLines[idx];
    const dur = item.endSec - item.startSec;
    if (dur < 0.65) { alert('Đoạn này ngắn hơn 0.65s, không thể tách nhỏ hơn nữa.'); return; }
    stopAudition();
    pushUndo();

    const splitAt = (playheadSec > item.startSec + 0.25 && playheadSec < item.endSec - 0.25)
      ? Number(playheadSec.toFixed(2))
      : Number(((item.startSec + item.endSec) / 2).toFixed(2));

    const ratio = (splitAt - item.startSec) / dur;
    const words = String(item.cleanText || item.text || '').trim().split(/\s+/).filter(Boolean);
    const cutWordIdx = Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio)));
    const textA = words.length > 1 ? words.slice(0, cutWordIdx).join(' ') : item.text;
    const textB = words.length > 1 ? words.slice(cutWordIdx).join(' ') : `${item.text} (phần 2)`;

    const partA = { ...item, endSec: splitAt, text: textA, cleanText: textA, manualTrim: true, reason: '✂️ Nửa đầu sau khi tách — bấm Giữ/Bỏ tùy ý' };
    const partB = { ...item, id: ++nextLineId, startSec: splitAt, text: textB, cleanText: textB, manualTrim: true, reason: '✂️ Nửa sau sau khi tách — bấm Giữ/Bỏ tùy ý' };

    analyzedLines.splice(idx, 1, partA, partB);
    selectedLineId = partA.id;
    playheadSec = splitAt;
    renderRetakeResults();
  }

  function performUndo() {
    if (!undoStack.length) return;
    stopAudition();
    analyzedLines = undoStack.pop();
    if (!analyzedLines.some((x) => x.id === selectedLineId)) {
      selectedLineId = analyzedLines[0] ? analyzedLines[0].id : null;
    }
    renderRetakeResults();
  }

  function applyBulkAction(mode) {
    if (!analyzedLines.length) return;
    stopAudition();
    pushUndo();
    if (mode === 'reset_ai' && initialAiSnapshot.length) analyzedLines = cloneLines(initialAiSnapshot);
    else if (mode === 'keep_all') analyzedLines.forEach((l) => { l.status = 'keep'; l.reason = '✓ Giữ tất cả'; });
    else if (mode === 'cut_review') analyzedLines.forEach((l) => { if (l.status === 'review') { l.status = 'cut'; l.reason = '✂️ Đã bỏ các đoạn Cần duyệt'; } });
    renderRetakeResults();
  }

  // ================= 5. QUÉT TURBO SONG SONG + TẬN DỤNG CACHE 0ms + HIỆN NGAY TỨC THÌ =================
  async function runClaudeRetakePipeline() {
    if (isScanning) return;
    stopAudition();

    if (!trackedClips.length && !externalAudioOrSrtFile) {
      const sideFiles = document.getElementById('rawVideoInput')?.files;
      if (sideFiles && sideFiles.length) {
        Array.from(sideFiles).slice(0, 8).forEach((f) => {
          trackedClips.push({ file: f, url: URL.createObjectURL(f), name: f.name, durationSec: 0, rmsProfile: null, rmsStepSec: 0.02 });
        });
        updateClipSyncHint();
      }
    }

    if (!trackedClips.length && !externalAudioOrSrtFile) {
      alert('Hãy chọn ít nhất 1 Video Thô ở mục 1 phía trên (hoặc nạp file Audio/SRT rời) trước!');
      return;
    }

    isScanning = true;
    const tStart = performance.now();
    const btn = document.getElementById('acrr-scan-btn');
    const stEl = document.getElementById('acrr-status');
    if (btn) btn.disabled = true;

    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    let rawLines = [];

    try {
      if (externalAudioOrSrtFile && /\.(srt|vtt)$/i.test(externalAudioOrSrtFile.name)) {
        if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">📄 Đang đọc mốc thời gian từ "${escHtml(externalAudioOrSrtFile.name)}"...</span>`;
        rawLines = await parseSrtOrVttFile(externalAudioOrSrtFile);
      } else {
        const sources = externalAudioOrSrtFile
          ? [{ file: externalAudioOrSrtFile, name: externalAudioOrSrtFile.name, clipIndex: 0 }]
          : trackedClips.map((c, idx) => ({ file: c.file, name: c.name, clipIndex: idx }));

        for (let sIdx = 0; sIdx < sources.length; sIdx++) {
          const src = sources[sIdx];
          if (!src.file) continue;

          // Kiểm tra Cache bóc băng ngầm 0ms từ turbo-engine.js
          const turboMap = window.__acTurboCache && window.__acTurboCache.fileMap;
          const cachedPromise = turboMap ? turboMap.get(fileKey(src.file)) : null;

          if (cachedPromise) {
            if (stEl) stEl.innerHTML = `<span style="color:#4ade80;">⚡ Đang lấy kết quả bóc băng Turbo có sẵn + dựng sóng âm (${escHtml(src.name)})...</span>`;
            const [cachedRes, rmsRes] = await Promise.all([
              cachedPromise.catch(() => null),
              extractAudioChunksAndRms(src.file, 140, true).catch(() => null)
            ]);
            if (rmsRes && trackedClips[src.clipIndex]) {
              trackedClips[src.clipIndex].durationSec = rmsRes.durationSec;
              trackedClips[src.clipIndex].rmsProfile = rmsRes.rmsProfile;
            }
            if (cachedRes && Array.isArray(cachedRes.subtitles) && cachedRes.subtitles.length) {
              const clipDur = (rmsRes && rmsRes.durationSec) || cachedRes.durationSec || 30;
              if (trackedClips[src.clipIndex] && !trackedClips[src.clipIndex].durationSec) {
                trackedClips[src.clipIndex].durationSec = clipDur;
              }
              cachedRes.subtitles.forEach((s) => {
                const txt = String(s.text || '').trim();
                if (!txt) return;
                const st = Number(s.startSec) || 0;
                const en = Math.max(st + 0.3, Number(s.endSec) || st + 1.6);
                rawLines.push({
                  clipIndex: src.clipIndex, clipName: src.name, clipDuration: clipDur,
                  startSec: Number(st.toFixed(2)), endSec: Number(Math.min(clipDur, en).toFixed(2)),
                  text: txt, highlight: s.highlight || '',
                  isFiller: Boolean(s.isFiller), isIncomplete: Boolean(s.isIncomplete),
                  hasWordStutter: Boolean(s.hasWordStutter), isMeaningless: Boolean(s.isMeaningless),
                  isBackstage: Boolean(s.isBackstage), manualTrim: false
                });
              });
              continue;
            }
          }

          // Nếu chưa có trong Cache ngầm -> tách tiếng 10kHz (<40ms) và gửi song song tất cả các khúc
          if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⚡ Tách tiếng siêu tốc 10kHz & đo sóng âm (${escHtml(src.name)})...</span>`;
          let chunks = [];
          let clipDur = 30;
          try {
            const extracted = await extractAudioChunksAndRms(src.file, 140, false);
            clipDur = extracted.durationSec;
            if (trackedClips[src.clipIndex]) {
              trackedClips[src.clipIndex].durationSec = extracted.durationSec;
              trackedClips[src.clipIndex].rmsProfile = extracted.rmsProfile;
            }
            chunks = extracted.chunks;
          } catch (extractErr) {
            throw new Error(`Không tách được tiếng từ "${src.name}" (${extractErr.message}). Với video >180MB, hãy bấm nút "📄 Audio/SRT" bên cạnh!`);
          }

          if (stEl) stEl.innerHTML = `<span style="color:#a78bfa;">⚡ Đang bóc băng song song ${chunks.length} phân đoạn Clip #${src.clipIndex + 1}...</span>`;
          const chunkResults = await Promise.all(chunks.map(async (ch) => {
            const res = await fetch(proxy, {
              method: 'POST', headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ action: 'transcribe', audioBase64: ch.base64, audioMime: ch.mime, verbatimMode: true, habitWords: state.habitWords || '' })
            });
            const data = await res.json();
            if (!res.ok || data.error) throw new Error(data.error || `Lỗi bóc băng HTTP ${res.status}`);
            return (Array.isArray(data.subtitles) ? data.subtitles : []).map((s) => {
              const st = Number(s.startSec) || 0;
              const en = Math.max(st + 0.3, Number(s.endSec) || st + 1.6);
              const txt = String(s.text || '').trim();
              if (!txt) return null;
              return {
                clipIndex: src.clipIndex, clipName: src.name, clipDuration: clipDur,
                startSec: Number((ch.offsetSec + st).toFixed(2)),
                endSec: Number(Math.min(clipDur, ch.offsetSec + en).toFixed(2)),
                text: txt, highlight: s.highlight || '',
                isFiller: Boolean(s.isFiller), isIncomplete: Boolean(s.isIncomplete),
                hasWordStutter: Boolean(s.hasWordStutter), isMeaningless: Boolean(s.isMeaningless),
                isBackstage: Boolean(s.isBackstage), manualTrim: false
              };
            }).filter(Boolean);
          }));
          chunkResults.flat().forEach((item) => rawLines.push(item));
        }
      }

      if (!rawLines.length) {
        if (stEl) stEl.innerHTML = '<span style="color:#fbbf24;">⚠️ Không phát hiện lời nói rõ ràng trong clip.</span>';
        analyzedLines = [];
        renderRetakeResults();
        return;
      }

      // HIỂN THỊ NGAY KẾT QUẢ LỌC 6 LỚP CỤC BỘ (<10ms) ĐỂ NGƯỜI DÙNG XEM TIMELINE LẬP TỨC
      const localPass = runLocalClaudeRuleEngine(rawLines);
      analyzedLines = localPass;
      activeFilterTab = 'all';
      activeTimelineClip = analyzedLines[0] ? analyzedLines[0].clipIndex : 0;
      selectedLineId = analyzedLines[0] ? analyzedLines[0].id : null;
      playheadSec = analyzedLines[0] ? analyzedLines[0].startSec : 0;
      renderRetakeResults();

      if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">🧠 Đã mở Timeline tức thì! AI đang rà soát sâu ngữ nghĩa trên ${rawLines.length} dòng thoại...</span>`;

      const aiPass = await runClaudeEditorialPass(localPass);
      analyzedLines = aiPass.lines;
      initialAiSnapshot = cloneLines(analyzedLines);
      undoStack = [];
      nextLineId = analyzedLines.length + 100;

      const cleanScript = analyzedLines.filter((l) => l.status !== 'cut').map((l) => l.cleanText || l.text).join('. ');
      const ttsBox = document.getElementById('ac-tts-text');
      if (ttsBox && cleanScript) ttsBox.value = cleanScript;

      const stats = calcStats(analyzedLines);
      const elapsedSec = ((performance.now() - tStart) / 1000).toFixed(1);
      if (stEl) {
        stEl.innerHTML = `
          <span style="color:#4ade80;">✓ <b>${escHtml(aiPass.provider)}</b> (${elapsedSec}s): ${escHtml(aiPass.summary || `Đã đánh dấu cắt ${stats.cutCount} đoạn lỗi (-${stats.savedSec.toFixed(1)}s)`)}</span>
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

  // ================= 6. DỰNG TIMELINE SẠCH =================
  function buildCleanPlanFromKeptLines() {
    const kept = analyzedLines
      .filter((l) => l.status !== 'cut')
      .sort((a, b) => (a.clipIndex - b.clipIndex) || (a.startSec - b.startSec));
    if (!kept.length) return null;

    const pad = Math.min(0.22, Math.max(0, Number(state.padSec) || 0.10));
    const mergedSegments = [];
    const outputSubtitles = [];
    let outputCursor = 0;
    let curSeg = null;

    kept.forEach((line) => {
      const maxDur = getClipMaxDuration(line.clipIndex);
      let finalStart = line.startSec;
      let finalEnd = line.endSec;

      if (!line.manualTrim) {
        const rawStart = Math.max(0, line.startSec - pad);
        const rawEnd = Math.min(maxDur, line.endSec + pad);
        finalStart = snapBoundaryToSilenceValley(line.clipIndex, rawStart, 'start', maxDur);
        finalEnd = Math.max(finalStart + 0.35, snapBoundaryToSilenceValley(line.clipIndex, rawEnd, 'end', maxDur));
      } else {
        finalStart = Math.max(0, Number(line.startSec));
        finalEnd = Math.min(maxDur, Math.max(finalStart + 0.25, Number(line.endSec)));
      }

      const subDisplay = (line.cleanText || line.text || '').trim();
      const canMerge =
        curSeg &&
        curSeg.clipIndex === line.clipIndex &&
        !line.manualTrim &&
        finalStart - curSeg.endSec <= 0.35 &&
        (finalEnd - curSeg.startSec) <= 7.5;

      if (canMerge) {
        const subStart = outputCursor + Math.max(0, line.startSec - curSeg.endSec);
        const addedDur = Math.max(0.15, finalEnd - curSeg.endSec);
        curSeg.endSec = Number(finalEnd.toFixed(2));
        outputSubtitles.push({
          startSec: Number(Math.max(0, subStart).toFixed(2)),
          endSec: Number((subStart + Math.max(0.35, line.endSec - line.startSec)).toFixed(2)),
          text: subDisplay,
          highlight: line.highlight || ''
        });
        outputCursor += addedDur;
      } else {
        const segDur = Math.max(0.25, finalEnd - finalStart);
        curSeg = {
          clipIndex: line.clipIndex,
          startSec: Number(finalStart.toFixed(2)),
          endSec: Number(finalEnd.toFixed(2)),
          speed: 1.0,
          zoomFrom: 1.0,
          zoomTo: mergedSegments.length % 2 === 0 ? 1.08 : 1.03,
          focalX: 0.5,
          focalY: 0.46,
          easing: 'easeOutExpo',
          transition: mergedSegments.length === 0 ? 'flash' : 'fade',
          sfx: 'none',
          label: `Take #${mergedSegments.length + 1}: ${subDisplay.slice(0, 26)}`
        };
        mergedSegments.push(curSeg);

        const subOffset = Math.max(0, line.startSec - finalStart);
        outputSubtitles.push({
          startSec: Number((outputCursor + subOffset).toFixed(2)),
          endSec: Number((outputCursor + subOffset + Math.max(0.35, line.endSec - line.startSec)).toFixed(2)),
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
      detectedGenre: (existing && existing.detectedGenre) || 'Bản Cắt Sạch (Turbo Timeline v3.1)',
      thinkingSummary: `Đã áp dụng Timeline lọc lặp: giữ ${stats.keepCount + stats.reviewCount} đoạn chuẩn (${stats.keptSec.toFixed(1)}s), cắt bỏ ${stats.cutCount} đoạn lỗi (-${stats.savedSec.toFixed(1)}s, nhịp ${stats.wpm} từ/phút).`,
      matchedReference: { styleName: 'Interactive Clean Cut (v3.1 Turbo)', hookFormula: 'Vào thẳng Take chuẩn đầu tiên', musicVibe: 'Nhạc nền nhẹ tôn giọng nói' },
      aspectRatio: (existing && existing.aspectRatio) || '9:16',
      lutPreset: (existing && existing.lutPreset) || 'natural_crisp',
      textStyle: (existing && existing.textStyle) || 'hormozi',
      filmGrain: false,
      titleCard: { enabled: false, durationSec: 1.4, headline: brandTag || 'AUTOCUT PRO', subline: '' },
      lowerThird: { enabled: Boolean(brandTag), startSec: 1.5, endSec: 4.8, title: brandTag || 'Nội Dung Đã Lọc Gọn', subtitle: 'Take chuẩn nhất' },
      endCard: { enabled: true, durationSec: 1.6, cta: 'Nhắn Tin / Đặt Ngay', subCta: brandTag || 'Cảm ơn bạn đã xem' },
      segments: mergedSegments,
      stickers: [],
      subtitles: outputSubtitles,
      voiceoverScript: kept.map((l) => l.cleanText || l.text).join('. ')
    };
  }

  function applyCleanCutToWorkspace() {
    stopAudition();
    const plan = buildCleanPlanFromKeptLines();
    if (!plan) { alert('Cần giữ lại ít nhất 1 câu thoại!'); return; }

    const stats = calcStats(analyzedLines);
    const cpInp = document.getElementById('ac-copilot-input');
    const cpBtn = document.getElementById('ac-send-copilot');

    if (cpInp && cpBtn) {
      pendingCopilotSwap = {
        reply: `✂️ Timeline Lọc Lặp: Đã chốt giữ ${stats.keepCount + stats.reviewCount} đoạn (${stats.keptSec.toFixed(1)}s), cắt ${stats.cutCount} đoạn thừa (-${stats.savedSec.toFixed(1)}s)!`,
        plan
      };
      cpInp.value = '[Retake Timeline v3.1] Áp dụng cắt sạch theo Timeline đã chỉnh';
      cpBtn.click();
      return;
    }

    const scanBtn = document.getElementById('ac-btn-auto-scan');
    if (scanBtn) { pendingAutoScanPlan = plan; scanBtn.click(); }
  }

  function buildRetakeDirectiveForAI() {
    if (!analyzedLines.length) return '';
    const kept = analyzedLines.filter((l) => l.status !== 'cut');
    const cut = analyzedLines.filter((l) => l.status === 'cut');
    if (!cut.length) return '';

    const cutList = cut.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.text}" (${l.category})`).join(' ; ');
    const keepList = kept.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.cleanText || l.text}"`).join(' | ');

    return [
      `[TIMELINE LỌC CÂU LẶP ĐÃ ĐƯỢC NGƯỜI DÙNG DUYỆT — BẮT BUỘC TUÂN THỦ]:`,
      `- TUYỆT ĐỐI LOẠI BỎ các đoạn sau: ${cutList}`,
      `- CHỈ DỰNG segments từ đúng các mốc TAKE ĐÃ CHỐT GIỮ sau: ${keepList}`,
      `- Dùng đúng lời sạch trên cho subtitles và voiceoverScript.`
    ].join('\n');
  }

  // ================= 7. CẦU NỐI FETCH & THEO DÕI CLIP THÔ =================
  function installRetakeBridges() {
    if (window.__acRetakeRemoverInstalled) return;
    window.__acRetakeRemoverInstalled = true;

    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'ac-raw-input') {
        const files = Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length));
        files.forEach((f) => trackedClips.push({ file: f, url: URL.createObjectURL(f), name: f.name, durationSec: 0, rmsProfile: null, rmsStepSec: 0.02 }));
        analyzedLines = [];
        stopAudition();
        updateClipSyncHint();
        renderRetakeResults();
      }
    }, true);

    document.addEventListener('click', (e) => {
      const rmBtn = e.target && e.target.closest && e.target.closest('[data-rm-clip]');
      if (!rmBtn) return;
      const idx = Number(rmBtn.getAttribute('data-rm-clip'));
      if (!Number.isNaN(idx) && idx >= 0 && idx < trackedClips.length) {
        if (trackedClips[idx].url) URL.revokeObjectURL(trackedClips[idx].url);
        trackedClips.splice(idx, 1);
        analyzedLines = [];
        stopAudition();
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
            const job = pendingCopilotSwap; pendingCopilotSwap = null;
            return new Response(JSON.stringify({ ok: true, reply: job.reply, plan: job.plan, provider: 'Retake Timeline v3.1' }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }
          if (payload && payload.action === 'auto_scan_and_edit' && pendingAutoScanPlan) {
            const directPlan = pendingAutoScanPlan; pendingAutoScanPlan = null;
            return new Response(JSON.stringify({ ok: true, plan: directPlan, provider: 'Retake Timeline v3.1 (Cắt Sạch)', sources: [] }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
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

  // ================= 8. VẼ TIMELINE SÓNG ÂM TƯƠNG TÁC + BẢNG TINH CHỈNH =================
  function drawTimelineWaveform(canvas, clipIdx, totalDur, widthPx, heightPx) {
    if (!canvas) return;
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#060a14';
    ctx.fillRect(0, 0, widthPx, heightPx);

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, widthPx, 16);
    ctx.strokeStyle = '#1e293b';
    ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(widthPx, 16); ctx.stroke();

    const stepSec = totalDur / (widthPx / 55) >= 10 ? 10 : (totalDur / (widthPx / 55) >= 5 ? 5 : (totalDur / (widthPx / 55) >= 2 ? 2 : 1));
    ctx.fillStyle = '#64748b';
    ctx.font = '600 9px monospace';
    for (let t = 0; t <= totalDur; t += stepSec) {
      const x = Math.round((t / totalDur) * widthPx);
      ctx.fillRect(x, 11, 1, 5);
      ctx.fillText(fmtTime(t).slice(0, 5), x + 2, 10);
    }

    const clip = trackedClips[clipIdx];
    const profile = clip && clip.rmsProfile;
    const waveTop = 18;
    const waveH = heightPx - waveTop - 4;
    const midY = waveTop + waveH / 2;

    if (profile && profile.length) {
      let maxVal = 0.05;
      for (let i = 0; i < profile.length; i++) if (profile[i] > maxVal) maxVal = profile[i];
      ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
      for (let x = 0; x < widthPx; x += 2) {
        const idx = Math.min(profile.length - 1, Math.floor((x / widthPx) * profile.length));
        const norm = Math.min(1, profile[idx] / maxVal);
        const h = Math.max(2, norm * (waveH * 0.92));
        ctx.fillRect(x, midY - h / 2, 1.5, h);
      }
    } else {
      ctx.strokeStyle = 'rgba(100,116,139,0.22)';
      ctx.beginPath(); ctx.moveTo(0, midY); ctx.lineTo(widthPx, midY); ctx.stroke();
    }
  }

  function highlightSelectedBlockOnly() {
    document.querySelectorAll('#acrr-tl-blocks .acrr-blk').forEach((el) => {
      const isSel = Number(el.getAttribute('data-blk-id')) === selectedLineId;
      el.style.outline = isSel ? '2px solid #ffffff' : 'none';
      el.style.zIndex = isSel ? '6' : '3';
    });
  }

  function bindTimelineDragEvents(trackEl, totalDur, widthPx) {
    const pxPerSec = widthPx / Math.max(0.5, totalDur);

    trackEl.querySelectorAll('.acrr-trim-h').forEach((handle) => {
      handle.onmousedown = (e) => {
        e.stopPropagation();
        e.preventDefault();
        const id = Number(handle.getAttribute('data-trim-id'));
        const edge = handle.getAttribute('data-edge');
        const item = analyzedLines.find((x) => x.id === id);
        if (!item) return;
        stopAudition();
        pushUndo();
        dragTrimState = { lineId: id, edge, startX: e.clientX, origStart: item.startSec, origEnd: item.endSec, pxPerSec, maxDur: getClipMaxDuration(item.clipIndex) };
      };
    });

    if (!window.__acrrGlobalDragBound) {
      window.__acrrGlobalDragBound = true;
      window.addEventListener('mousemove', (e) => {
        if (!dragTrimState) return;
        const item = analyzedLines.find((x) => x.id === dragTrimState.lineId);
        if (!item) return;
        const dxSec = (e.clientX - dragTrimState.startX) / dragTrimState.pxPerSec;
        if (dragTrimState.edge === 'left') {
          item.startSec = Number(Math.max(0, Math.min(dragTrimState.origEnd - 0.25, dragTrimState.origStart + dxSec)).toFixed(2));
          playheadSec = item.startSec;
        } else {
          item.endSec = Number(Math.min(dragTrimState.maxDur, Math.max(dragTrimState.origStart + 0.25, dragTrimState.origEnd + dxSec)).toFixed(2));
          playheadSec = item.endSec;
        }
        item.manualTrim = true;
        item.reason = '🎚️ Đã kéo mép cắt thủ công trên Timeline';
        renderRetakeResults();
      });
      window.addEventListener('mouseup', () => { dragTrimState = null; });
    }
  }

  function renderTimelineAndInspectorHtml(clipLines, totalDur, widthPx) {
    const uniqueClips = [...new Set(analyzedLines.map((l) => l.clipIndex))].sort((a, b) => a - b);
    const sel = analyzedLines.find((l) => l.id === selectedLineId) || clipLines[0] || null;
    if (sel) selectedLineId = sel.id;

    const blocksHtml = clipLines.map((l) => {
      const leftPx = Math.max(0, (l.startSec / totalDur) * widthPx);
      const wPx = Math.max(10, ((l.endSec - l.startSec) / totalDur) * widthPx);
      const isCut = l.status === 'cut';
      const isRev = l.status === 'review';
      const isSel = l.id === selectedLineId;
      const bg = isCut
        ? 'repeating-linear-gradient(45deg, rgba(185,28,28,0.55), rgba(185,28,28,0.55) 5px, rgba(127,29,29,0.55) 5px, rgba(127,29,29,0.55) 10px)'
        : (isRev ? 'rgba(202, 138, 4, 0.58)' : 'rgba(16, 185, 129, 0.52)');
      const borderCol = isCut ? '#f87171' : (isRev ? '#fde047' : '#34d399');

      return `
        <div class="acrr-blk" data-blk-id="${l.id}" title="${escHtml(`[${l.startSec}s–${l.endSec}s] ${l.text} — Nhấp đúp để đổi Giữ/Bỏ`)}"
          style="position:absolute; top:18px; bottom:4px; left:${leftPx.toFixed(1)}px; width:${wPx.toFixed(1)}px; background:${bg}; border:1px solid ${borderCol}; border-radius:5px; box-sizing:border-box; cursor:pointer; overflow:hidden; outline:${isSel ? '2px solid #ffffff' : 'none'}; z-index:${isSel ? 6 : 3};">
          <div style="font-size:9px; font-weight:700; color:#fff; padding:2px 6px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; text-shadow:0 1px 2px #000; pointer-events:none; text-decoration:${isCut ? 'line-through' : 'none'};">
            ${isCut ? '✂️' : (isRev ? '⚠️' : '✓')} ${escHtml(l.cleanText || l.text)}
          </div>
          ${isSel ? `
            <div class="acrr-trim-h" data-trim-id="${l.id}" data-edge="left" title="Kéo để gọt đầu đoạn" style="position:absolute; left:0; top:0; bottom:0; width:7px; background:#fde047; cursor:ew-resize; z-index:9;"></div>
            <div class="acrr-trim-h" data-trim-id="${l.id}" data-edge="right" title="Kéo để gọt cuối đoạn" style="position:absolute; right:0; top:0; bottom:0; width:7px; background:#fde047; cursor:ew-resize; z-index:9;"></div>
          ` : ''}
        </div>
      `;
    }).join('');

    const inspectorHtml = sel ? `
      <div style="margin-top:7px; background:#0f172a; border:1px solid ${sel.status === 'cut' ? '#991b1b' : '#0f766e'}; border-radius:8px; padding:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px; margin-bottom:5px;">
          <span style="font-size:10.5px; font-weight:800; color:#38bdf8;">🎯 Đang chọn: C${sel.clipIndex + 1} [${fmtTime(sel.startSec)} → ${fmtTime(sel.endSec)}] (${(sel.endSec - sel.startSec).toFixed(2)}s)</span>
          ${badgeForLine(sel)}
        </div>
        <input id="acrr-edit-text" class="acp-inp" value="${escHtml(sel.cleanText || sel.text)}" placeholder="Chỉnh sửa chữ phụ đề cho đoạn này..." style="padding:5px 8px; font-size:11px; margin-bottom:6px;" />
        <div style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:6px;">
          <button type="button" class="acp-btn" id="acrr-toggle-sel-btn" style="flex:1; padding:5px 7px; font-size:11px; background:${sel.status === 'cut' ? '#059669' : '#dc2626'};">
            ${sel.status === 'cut' ? '✓ Chuyển sang GIỮ' : '✂️ Chuyển sang BỎ'}
          </button>
          <button type="button" class="acp-btn" id="acrr-play-sel-btn" style="padding:5px 8px; font-size:11px; background:#4f46e5;">▶️ Nghe đoạn này</button>
          <button type="button" class="acp-btn" id="acrr-split-sel-btn" style="padding:5px 8px; font-size:11px; background:#7c3aed;">✂️ Tách tại kim</button>
        </div>
        <div style="display:grid; grid-template-columns:1fr 1fr; gap:6px; font-size:10px; color:#cbd5e1;">
          <div style="background:#090e1a; padding:4px 6px; border-radius:6px; display:flex; align-items:center; justify-content:space-between;">
            <span>Đầu: <b style="color:#fde047;">${sel.startSec}s</b></span>
            <span style="display:flex; gap:3px;">
              <button type="button" class="acp-btn" id="acrr-st-m" style="padding:2px 6px; font-size:10px;">-0.1</button>
              <button type="button" class="acp-btn" id="acrr-st-p" style="padding:2px 6px; font-size:10px;">+0.1</button>
            </span>
          </div>
          <div style="background:#090e1a; padding:4px 6px; border-radius:6px; display:flex; align-items:center; justify-content:space-between;">
            <span>Cuối: <b style="color:#fde047;">${sel.endSec}s</b></span>
            <span style="display:flex; gap:3px;">
              <button type="button" class="acp-btn" id="acrr-en-m" style="padding:2px 6px; font-size:10px;">-0.1</button>
              <button type="button" class="acp-btn" id="acrr-en-p" style="padding:2px 6px; font-size:10px;">+0.1</button>
            </span>
          </div>
        </div>
      </div>
    ` : '';

    return `
      <div style="margin-top:6px; background:#070b16; border:1px solid #334155; border-radius:8px; padding:7px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px; margin-bottom:5px;">
          <span style="font-size:10.5px; font-weight:800; color:#fbbf24;">🎞️ TIMELINE CHỈNH SỬA (Kim: <b id="acrr-ph-lbl" style="color:#38bdf8;">${fmtTime(playheadSec)}</b>)</span>
          <div style="display:flex; gap:3px; align-items:center;">
            ${[1, 2, 4].map((z) => `<button type="button" data-acrr-zoom="${z}" style="padding:2px 6px; border-radius:5px; font-size:9.5px; font-weight:700; cursor:pointer; border:1px solid ${timelineZoom === z ? '#fbbf24' : '#334155'}; background:${timelineZoom === z ? '#422006' : '#0f172a'}; color:${timelineZoom === z ? '#fde047' : '#94a3b8'};">${z}x</button>`).join('')}
            <button type="button" class="acp-btn" id="acrr-undo-btn" ${undoStack.length ? '' : 'disabled'} style="padding:2px 6px; font-size:9.5px; opacity:${undoStack.length ? 1 : 0.45};">↩️ Undo</button>
          </div>
        </div>
        ${uniqueClips.length > 1 ? `
          <div style="display:flex; gap:4px; margin-bottom:5px; flex-wrap:wrap;">
            ${uniqueClips.map((ci) => `<button type="button" data-acrr-clip="${ci}" style="padding:2px 7px; border-radius:5px; font-size:10px; font-weight:700; cursor:pointer; border:1px solid ${activeTimelineClip === ci ? '#38bdf8' : '#334155'}; background:${activeTimelineClip === ci ? '#0c4a6e' : '#0f172a'}; color:#e2e8f0;">Clip #${ci + 1}</button>`).join('')}
          </div>
        ` : ''}
        <div style="display:flex; gap:4px; flex-wrap:wrap; margin-bottom:6px;">
          <button type="button" class="acp-btn" id="acrr-play-kept-btn" style="flex:1; padding:4px 7px; font-size:10.5px; background:#0284c7;">⏩ Nghe nối bản đã cắt</button>
          <button type="button" class="acp-btn" id="acrr-bulk-reset" style="padding:4px 7px; font-size:10px;">↺ Gốc AI</button>
          <button type="button" class="acp-btn" id="acrr-bulk-keepall" style="padding:4px 7px; font-size:10px;">✓ Giữ hết</button>
        </div>
        <div id="acrr-tl-scroll" style="overflow-x:auto; border:1px solid #1e293b; border-radius:6px; background:#060a14; position:relative;">
          <div id="acrr-tl-track" data-dur="${totalDur}" data-w="${widthPx}" style="position:relative; width:${widthPx}px; height:74px; user-select:none;">
            <canvas id="acrr-tl-wave" style="position:absolute; inset:0; display:block; pointer-events:none;"></canvas>
            <div id="acrr-tl-blocks" style="position:absolute; inset:0;">${blocksHtml}</div>
            <div id="acrr-playhead" style="position:absolute; top:0; bottom:0; left:0px; width:2px; background:#f43f5e; box-shadow:0 0 6px #f43f5e; pointer-events:none; z-index:12;"></div>
          </div>
        </div>
        <div style="font-size:9.5px; color:#64748b; margin-top:3px;">
          💡 <b>Nhấp 1 lần</b> chọn đoạn & kéo mép vàng để gọt sát từ lặp • <b>Nhấp đúp</b> đổi Giữ/Bỏ • <b>Bấm thước trên</b> để đặt kim tách đôi.
        </div>
        ${inspectorHtml}
      </div>
    `;
  }

  function badgeForLine(l) {
    if (l.status === 'review') return '<span style="background:#854d0e; color:#fef08a; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">⚠️ CẦN DUYỆT</span>';
    if (l.status === 'keep' && l.category === 'word_stutter') return '<span style="background:#1e3a8a; color:#93c5fd; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">GIỮ (LỌC LẶP TỪ)</span>';
    if (l.status === 'keep') return '<span style="background:#065f46; color:#6ee7b7; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">✓ GIỮ</span>';
    const map = {
      word_stutter: ['#9f1239', '#fecdd3', 'LẶP TỪ'],
      stutter:      ['#7f1d1d', '#fca5a5', 'NÓI VẤP'],
      repeat:       ['#991b1b', '#fecaca', 'CÂU LẶP'],
      meaningless:  ['#581c87', '#e9d5ff', 'VÔ NGHĨA'],
      backstage:    ['#9a3412', '#fed7aa', 'HẬU TRƯỜNG'],
      semantic:     ['#78350f', '#fde68a', 'LẶP Ý'],
      filler:       ['#334155', '#cbd5e1', 'NGẬP NGỪNG']
    };
    const [bg, col, lbl] = map[l.category] || ['#991b1b', '#fecaca', 'BỎ'];
    return `<span style="background:${bg}; color:${col}; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">${lbl}</span>`;
  }

  function renderRetakeResults() {
    const wrap = document.getElementById('acrr-results');
    if (!wrap) return;
    if (!analyzedLines.length) { wrap.innerHTML = ''; return; }

    const prevScrollEl = document.getElementById('acrr-tl-scroll');
    const prevScrollLeft = prevScrollEl ? prevScrollEl.scrollLeft : 0;

    const stats = calcStats(analyzedLines);
    const clipLines = analyzedLines
      .filter((l) => l.clipIndex === activeTimelineClip)
      .sort((a, b) => a.startSec - b.startSec);

    const totalDur = getClipMaxDuration(activeTimelineClip);
    const widthPx = Math.min(10000, Math.max(410, Math.round(totalDur * 18 * timelineZoom)));

    const filtered = analyzedLines.filter((l) => {
      if (activeFilterTab === 'keep') return l.status === 'keep';
      if (activeFilterTab === 'cut') return l.status === 'cut';
      if (activeFilterTab === 'review') return l.status === 'review';
      return true;
    });

    wrap.innerHTML = `
      <div style="margin-top:8px; background:#090e1a; border:1px solid #263452; border-radius:9px; padding:8px;">
        <div style="display:flex; justify-content:space-between; flex-wrap:wrap; gap:4px; font-size:10.5px; background:#0f172a; padding:6px 8px; border-radius:7px;">
          <span>✅ Giữ: <b style="color:#4ade80;">${stats.keepCount}</b> • ✂️ Bỏ: <b style="color:#f87171;">${stats.cutCount}</b>${stats.reviewCount ? ` • ⚠️ Duyệt: <b style="color:#fde047;">${stats.reviewCount}</b>` : ''}</span>
          <span style="color:#38bdf8;"><b>-${stats.savedSec.toFixed(1)}s</b> thừa • <b>${stats.keptSec.toFixed(1)}s</b> sạch</span>
        </div>

        ${renderTimelineAndInspectorHtml(clipLines, totalDur, widthPx)}

        <div style="display:flex; gap:4px; margin:8px 0 5px; flex-wrap:wrap;">
          ${[
            ['all', `Tất cả (${analyzedLines.length})`],
            ['cut', `✂️ Bỏ (${stats.cutCount})`],
            ['keep', `✅ Giữ (${stats.keepCount})`],
            ...(stats.reviewCount ? [['review', `⚠️ Duyệt (${stats.reviewCount})`]] : [])
          ].map(([k, lbl]) => `
            <button type="button" data-acrr-flt="${k}" style="padding:2px 7px; border-radius:999px; font-size:10px; font-weight:700; cursor:pointer; border:1px solid ${activeFilterTab === k ? '#a78bfa' : '#263452'}; background:${activeFilterTab === k ? '#312e81' : '#0b1120'}; color:${activeFilterTab === k ? '#fff' : '#94a3b8'};">${lbl}</button>
          `).join('')}
        </div>

        <div style="max-height:175px; overflow-y:auto; padding-right:2px;">
          ${filtered.map((l) => {
            const isCut = l.status === 'cut';
            const isRev = l.status === 'review';
            const isSel = l.id === selectedLineId;
            const bg = isCut ? '#1f1016' : (isRev ? '#1f1a0d' : '#0d1f1b');
            const bd = isSel ? '#38bdf8' : (isCut ? '#7f1d1d' : (isRev ? '#854d0e' : '#14532d'));
            return `
              <div data-acrr-row="${l.id}" style="cursor:pointer; display:flex; gap:6px; align-items:flex-start; background:${bg}; border:1px solid ${bd}; border-radius:7px; padding:5px 7px; margin-bottom:4px; font-size:11px;">
                <input type="checkbox" data-acrr-chk="${l.id}" ${isCut ? '' : 'checked'} style="margin-top:2px; cursor:pointer;" title="Tick để Giữ, bỏ tick để Bỏ" />
                <div style="flex:1; min-width:0;">
                  <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:2px;">
                    <b style="color:#38bdf8; font-size:10px;">C${l.clipIndex + 1} [${l.startSec}→${l.endSec}s]</b>
                    ${badgeForLine(l)}
                    ${l.groupId ? `<span style="font-size:9.5px; color:#a78bfa;">Nhóm #${l.groupId}</span>` : ''}
                  </div>
                  <div style="color:${isCut ? '#94a3b8' : '#f1f5f9'}; text-decoration:${isCut ? 'line-through' : 'none'}; line-height:1.35;">${escHtml(l.cleanText || l.text)}</div>
                  ${l.reason ? `<div style="font-size:9.5px; color:${isCut ? '#fca5a5' : (isRev ? '#fde047' : '#86efac')}; margin-top:2px;">${escHtml(l.reason)}</div>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex; gap:5px; margin-top:7px;">
          <button type="button" class="acp-btn acp-btn-green" id="acrr-apply-cut-btn" style="flex:1; font-size:11px;">✂️ Áp Dụng Timeline Đã Chỉnh Vào Xuất Video</button>
          <button type="button" class="acp-btn" id="acrr-copy-clean" style="font-size:10.5px; padding:6px 8px;">📋 Copy</button>
        </div>
      </div>
    `;

    drawTimelineWaveform(document.getElementById('acrr-tl-wave'), activeTimelineClip, totalDur, widthPx, 74);
    const scroller = document.getElementById('acrr-tl-scroll');
    if (scroller) scroller.scrollLeft = prevScrollLeft;
    updatePlayheadVisual();
    updatePlaybackButtons();

    const trackEl = document.getElementById('acrr-tl-track');
    if (trackEl) {
      bindTimelineDragEvents(trackEl, totalDur, widthPx);
      trackEl.onclick = (e) => {
        if (e.target.closest('.acrr-trim-h')) return;
        const rect = trackEl.getBoundingClientRect();
        const relX = Math.max(0, Math.min(widthPx, e.clientX - rect.left));
        playheadSec = Number(((relX / widthPx) * totalDur).toFixed(2));
        updatePlayheadVisual();

        const blk = e.target.closest('.acrr-blk');
        if (blk) {
          const id = Number(blk.getAttribute('data-blk-id'));
          if (selectedLineId !== id) { selectedLineId = id; renderRetakeResults(); }
        }
      };
      trackEl.querySelectorAll('.acrr-blk').forEach((blk) => {
        blk.ondblclick = (e) => { e.stopPropagation(); toggleLineStatus(Number(blk.getAttribute('data-blk-id'))); };
      });
    }

    wrap.querySelectorAll('[data-acrr-zoom]').forEach((b) => {
      b.onclick = () => { timelineZoom = Number(b.getAttribute('data-acrr-zoom')) || 1; renderRetakeResults(); };
    });
    wrap.querySelectorAll('[data-acrr-clip]').forEach((b) => {
      b.onclick = () => {
        stopAudition();
        activeTimelineClip = Number(b.getAttribute('data-acrr-clip')) || 0;
        const first = analyzedLines.find((l) => l.clipIndex === activeTimelineClip);
        selectedLineId = first ? first.id : null;
        playheadSec = first ? first.startSec : 0;
        renderRetakeResults();
      };
    });
    const undoBtn = document.getElementById('acrr-undo-btn');
    if (undoBtn) undoBtn.onclick = performUndo;
    const seqBtn = document.getElementById('acrr-play-kept-btn');
    if (seqBtn) seqBtn.onclick = playKeptSequence;
    const resetBtn = document.getElementById('acrr-bulk-reset');
    if (resetBtn) resetBtn.onclick = () => applyBulkAction('reset_ai');
    const keepAllBtn = document.getElementById('acrr-bulk-keepall');
    if (keepAllBtn) keepAllBtn.onclick = () => applyBulkAction('keep_all');

    const selItem = analyzedLines.find((l) => l.id === selectedLineId);
    if (selItem) {
      document.getElementById('acrr-toggle-sel-btn').onclick = () => toggleLineStatus(selItem.id);
      document.getElementById('acrr-play-sel-btn').onclick = () => playSingleLine(selItem);
      document.getElementById('acrr-split-sel-btn').onclick = () => splitLineAtPlayhead(selItem.id);
      document.getElementById('acrr-st-m').onclick = () => nudgeLineEdge(selItem.id, 'left', -0.1);
      document.getElementById('acrr-st-p').onclick = () => nudgeLineEdge(selItem.id, 'left', 0.1);
      document.getElementById('acrr-en-m').onclick = () => nudgeLineEdge(selItem.id, 'right', -0.1);
      document.getElementById('acrr-en-p').onclick = () => nudgeLineEdge(selItem.id, 'right', 0.1);
      document.getElementById('acrr-edit-text').onchange = (e) => {
        pushUndo();
        selItem.cleanText = e.target.value.trim() || selItem.text;
        renderRetakeResults();
      };
    }

    wrap.querySelectorAll('[data-acrr-flt]').forEach((b) => {
      b.onclick = () => { activeFilterTab = b.getAttribute('data-acrr-flt'); renderRetakeResults(); };
    });
    wrap.querySelectorAll('[data-acrr-chk]').forEach((chk) => {
      chk.onclick = (e) => { e.stopPropagation(); toggleLineStatus(Number(chk.getAttribute('data-acrr-chk'))); };
    });
    wrap.querySelectorAll('[data-acrr-row]').forEach((row) => {
      row.onclick = () => {
        const id = Number(row.getAttribute('data-acrr-row'));
        const it = analyzedLines.find((x) => x.id === id);
        if (!it) return;
        activeTimelineClip = it.clipIndex;
        selectedLineId = id;
        playheadSec = it.startSec;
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

  function updateClipSyncHint() {
    const el = document.getElementById('acrr-clip-hint');
    if (!el) return;
    if (externalAudioOrSrtFile) {
      el.innerHTML = `<span style="color:#38bdf8;">📄 Đang dùng nguồn rời: <b>${escHtml(externalAudioOrSrtFile.name)}</b></span>`;
    } else if (!trackedClips.length) {
      el.innerHTML = '<span style="color:#94a3b8;">Chọn video thô ở Bước 1, bấm quét để mở <b>Timeline chỉnh sửa Giữ / Bỏ</b> siêu tốc.</span>';
    } else {
      el.innerHTML = `<span style="color:#4ade80;">✓ Đã sẵn sàng quét Turbo <b>${trackedClips.length} clip thô</b> + dựng Timeline sóng âm chỉnh tay Giữ/Bỏ.</span>`;
    }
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
        <span style="font-size:11px; font-weight:800; color:#fb7185; text-transform:uppercase;">✂️ Lọc Câu Lặp & Timeline Chỉnh Sửa Giữ / Bỏ</span>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">v3.1 Turbo</span>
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
          Căn mép cắt về đáy sóng âm thật (trừ các đoạn đã gọt tay)
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-auto-inject" checked />
          Tự khóa kết quả Timeline này cho AI khi bấm "Quét Đa Clip & Tự Edit"
        </label>
      </div>

      <input type="file" id="acrr-ext-file" accept="audio/*,.srt,.vtt" style="display:none;" />
      <div style="display:flex; gap:5px;">
        <button type="button" class="acp-btn" id="acrr-scan-btn" style="flex:1; background:linear-gradient(135deg,#e11d48,#7c3aed); font-size:11.5px;">
          ⚡ Quét Câu Lặp Siêu Tốc & Mở Timeline
        </button>
        <button type="button" class="acp-btn" id="acrr-pick-ext" style="font-size:10.5px; padding:6px 8px;" title="Nạp file Audio hoặc phụ đề .srt/.vtt rời">📄 Audio/SRT</button>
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
      if (externalMediaUrl) URL.revokeObjectURL(externalMediaUrl);
      externalAudioOrSrtFile = f;
      externalMediaUrl = URL.createObjectURL(f);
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
