/**
 * AutoCut Studio AI — Add-on #7: Smart Retake & Repetition Remover (Lọc Câu Lặp, Nói Vấp & Chọn Take Đẹp)
 * Plugin cắm rời độc lập: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js, worker.js hay các add-on trước.
 * Đồng bộ nhánh riêng: autocut_saas/studio_addons/v7_retake_remover
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v7_retake_remover';
  const LOCAL_KEY = 'autocut_v7_retake_remover_state';
  const V6_CACHE_KEY = 'autocut_studio_v6_cache';

  const STRATEGIES = [
    { id: 'last_best', label: '🎯 Ưu tiên Take cuối cùng (Chuẩn quay nói lặp)' },
    { id: 'ai_smart',  label: '🧠 AI tự chấm Take trôi chảy & giàu năng lượng nhất' },
    { id: 'concise',   label: '⚡ Ưu tiên Take ngắn gọn, súc tích nhất (TikTok)' }
  ];

  const FILLER_REGEX = /^(à+|ừm+|ờ+|ơ+|ừ+|thì là|kiểu như|nói chung là|thì|là|mà|nhé|nha|ạ)[.,!?\s]*$/i;

  function defaultState() {
    return {
      strategy: 'last_best',
      cutFillers: true,
      autoInjectIntoAI: true,
      padSec: 0.12,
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
  let trackedClips = []; // [{ file, name, durationSec }] đồng bộ song song với #ac-raw-input
  let analyzedLines = []; // [{ id, clipIndex, clipName, startSec, endSec, text, highlight, status:'keep'|'cut', category:'good'|'repeat'|'stutter'|'filler'|'semantic', groupId, reason }]
  let isScanning = false;
  let syncTimer = null;

  // Cầu nối áp dụng thẳng vào bản dựng v6.0
  let pendingCopilotSwap = null;
  let pendingAutoScanPlan = null;

  function escHtml(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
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

  // ================= 1. TÁCH & NÉN ÂM THANH 16kHz MONO WAV TRỰC TIẾP TỪ VIDEO THÔ =================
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

  async function extractAudioChunksFromFile(file, chunkSec = 90) {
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
      // Dự phòng nếu trình duyệt không hỗ trợ OfflineAudioContext
      const ch0 = decoded.getChannelData(0);
      const ratio = decoded.sampleRate / targetRate;
      const outLen = Math.max(1, Math.floor(ch0.length / ratio));
      monoData = new Float32Array(outLen);
      for (let i = 0; i < outLen; i++) monoData[i] = ch0[Math.floor(i * ratio)] || 0;
    }

    const chunks = [];
    const samplesPerChunk = chunkSec * targetRate;
    for (let startSample = 0; startSample < monoData.length; startSample += samplesPerChunk) {
      const endSample = Math.min(monoData.length, startSample + samplesPerChunk);
      const slice = monoData.subarray(startSample, endSample);
      if (slice.length < targetRate * 0.4) continue;
      const wavBytes = encodeMonoWav(slice, targetRate);
      chunks.push({
        offsetSec: startSample / targetRate,
        durationSec: slice.length / targetRate,
        base64: uint8ToBase64(wavBytes),
        mime: 'audio/wav'
      });
    }
    return { durationSec: totalDur, chunks };
  }

  function fileToBase64Fallback(file) {
    return new Promise((resolve, reject) => {
      const r = new FileReader();
      r.onload = () => resolve(String(r.result).split(',')[1] || '');
      r.onerror = () => reject(new Error('Không đọc được file video'));
      r.readAsDataURL(file);
    });
  }

  // ================= 2. THUẬT TOÁN NHẬN DIỆN CÂU LẶP, NÓI VẤP & LẶP NGỮ NGHĨA =================
  function normalizeViWords(text) {
    return String(text || '')
      .toLowerCase()
      .replace(/[.,!?;:"'“”()\[\]\-–—/\\]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .split(' ')
      .filter(Boolean);
  }

  function calcOverlapMetrics(wordsA, wordsB) {
    if (!wordsA.length || !wordsB.length) return { jaccard: 0, containAInB: 0, prefixMatch: 0 };
    const setA = new Set(wordsA);
    const setB = new Set(wordsB);
    let inter = 0;
    setA.forEach((w) => { if (setB.has(w)) inter += 1; });
    const union = setA.size + setB.size - inter;
    const jaccard = union > 0 ? inter / union : 0;
    const containAInB = inter / setA.size;

    const minPrefix = Math.min(wordsA.length, wordsB.length, 4);
    let preHit = 0;
    for (let i = 0; i < minPrefix; i++) {
      if (wordsA[i] === wordsB[i]) preHit += 1;
    }
    const prefixMatch = minPrefix > 0 ? preHit / minPrefix : 0;
    return { jaccard, containAInB, prefixMatch };
  }

  // Phân tích cục bộ tức thì (chạy nền & dự phòng 100% chính xác cho nói vấp/lặp từ)
  function runLocalRepetitionAnalysis(lines, strategy, cutFillers) {
    const out = lines.map((l, idx) => ({
      ...l,
      id: idx,
      status: 'keep',
      category: 'good',
      groupId: 0,
      reason: 'Câu chuẩn, giữ lại'
    }));

    const wordsArr = out.map((l) => normalizeViWords(l.text));
    let nextGroup = 1;

    // 1. Gắn cờ từ đệm ngập ngừng
    if (cutFillers) {
      out.forEach((l, i) => {
        if (l.isFiller || FILLER_REGEX.test(l.text.trim()) || wordsArr[i].length === 0) {
          l.status = 'cut';
          l.category = 'filler';
          l.reason = 'Từ ngập ngừng / khoảng trống';
        }
      });
    }

    // 2. Gom nhóm câu lặp & nói vấp giữa chừng trong cửa sổ 4 câu gần nhau
    for (let i = 0; i < out.length; i++) {
      if (out[i].category === 'filler') continue;
      for (let j = i + 1; j <= Math.min(out.length - 1, i + 4); j++) {
        if (out[j].category === 'filler') continue;
        const m = calcOverlapMetrics(wordsArr[i], wordsArr[j]);
        const isFalseStart = wordsArr[i].length <= 6 && wordsArr[j].length >= wordsArr[i].length && (m.containAInB >= 0.66 || m.prefixMatch >= 0.75);
        const isDuplicate = m.jaccard >= 0.50 || (m.containAInB >= 0.75 && m.prefixMatch >= 0.5);

        if (isFalseStart || isDuplicate) {
          const gid = out[i].groupId || out[j].groupId || nextGroup++;
          out[i].groupId = gid;
          out[j].groupId = gid;
          if (isFalseStart && out[i].category === 'good') {
            out[i].category = 'stutter';
          }
        }
      }
    }

    // 3. Trong mỗi nhóm trùng lặp, chọn đúng 1 Take tốt nhất theo chiến lược
    const groups = new Map();
    out.forEach((l) => {
      if (l.groupId > 0) {
        if (!groups.has(l.groupId)) groups.set(l.groupId, []);
        groups.get(l.groupId).push(l);
      }
    });

    groups.forEach((members, gid) => {
      let winner = members[members.length - 1]; // Mặc định: Take cuối cùng hoàn chỉnh
      if (strategy === 'concise') {
        const completeOnes = members.filter((m) => m.category !== 'stutter' && normalizeViWords(m.text).length >= 4);
        const pool = completeOnes.length ? completeOnes : members;
        winner = pool.reduce((best, cur) => ((cur.endSec - cur.startSec) < (best.endSec - best.startSec) ? cur : best), pool[0]);
      } else {
        // Nếu câu cuối bị cụt hơn câu ngay trước nó quá nhiều, chọn câu đầy đủ nhất gần cuối
        const maxWords = Math.max(...members.map((m) => normalizeViWords(m.text).length));
        const fullCandidates = members.filter((m) => normalizeViWords(m.text).length >= maxWords * 0.68);
        winner = fullCandidates.length ? fullCandidates[fullCandidates.length - 1] : members[members.length - 1];
      }

      members.forEach((m) => {
        if (m.id === winner.id) {
          m.status = 'keep';
          m.category = 'good';
          m.reason = `✓ Take đẹp nhất (Nhóm lặp #${gid})`;
        } else {
          m.status = 'cut';
          m.category = m.category === 'stutter' ? 'stutter' : 'repeat';
          m.reason = m.category === 'stutter'
            ? `Nói vấp / bỏ dở (Nhóm #${gid} → giữ câu #${winner.id + 1})`
            : `Lặp lại câu #${winner.id + 1} (Nhóm #${gid})`;
        }
      });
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

  // Nâng cấp bằng AI để bắt cả lặp ngữ nghĩa (khác từ nhưng trùng ý) & chọn Take trôi chảy nhất
  async function refineAnalysisWithAI(localAnalyzed, strategy, cutFillers) {
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    const strategyDesc =
      strategy === 'concise' ? 'Ưu tiên giữ Take NGẮN GỌN, súc tích, đúng trọng tâm nhất.'
      : strategy === 'ai_smart' ? 'Tự chấm chọn Take TRÔI CHẢY, tròn câu và thuyết phục nhất.'
      : 'Ưu tiên giữ Take CUỐI CÙNG hoàn chỉnh nhất trong mỗi nhóm quay lặp (thói quen quay video nói lặp).';

    const compactTranscript = localAnalyzed.map((l) => ({
      id: l.id,
      clip: l.clipIndex,
      t: `${l.startSec}-${l.endSec}s`,
      text: l.text
    }));

    const prompt = `Bạn là Biên Tập Viên Video Chuyên Xử Lý Quay Lặp (Retake Editor / Descript AI).
Dưới đây là toàn bộ lời thoại đã bóc băng từ video thô theo thứ tự thời gian:
${JSON.stringify(compactTranscript)}

NHIỆM VỤ:
Phát hiện triệt để 4 lỗi lời thoại trong video quay thô:
1. "stutter": Nói vấp, nói hụt giữa chừng rồi dừng lại nói lại từ đầu.
2. "repeat": Quay lặp lại cùng 1 câu (2-3 take liên tiếp hoặc ở clip khác).
3. "semantic": Nói lặp ý (dùng từ khác nhưng lặp lại cùng 1 thông tin đã nói ngay trước đó gây dài dòng).
4. "filler": Câu chỉ có tiếng ngập ngừng vô nghĩa ("à, ừm, ờ...") ${cutFillers ? '(BẮT BUỘC cắt)' : '(giữ nếu tự nhiên)'}.

CHIẾN LƯỢC CHỌN TAKE: ${strategyDesc}
Với mỗi nhóm lặp, BẮT BUỘC giữ lại ĐÚNG 1 câu tốt nhất ("status": "keep") và cắt các câu thừa ("status": "cut"). Các câu nội dung độc lập không lặp thì luôn "keep".

BẮT BUỘC trả về DUY NHẤT 1 khối JSON hợp lệ (không giải thích ngoài JSON):
{
  "summary": "Tóm tắt 1 câu tiếng Việt (VD: Phát hiện 3 đoạn quay lặp và 2 lần nói vấp, đã giữ lại các Take chuẩn nhất)",
  "decisions": [
    { "id": 0, "status": "cut", "category": "stutter", "groupId": 1, "reason": "Nói vấp giữa chừng, giữ Take #2 hoàn chỉnh hơn" },
    { "id": 1, "status": "keep", "category": "good", "groupId": 1, "reason": "Take cuối trôi chảy, rõ ý nhất" }
  ]
}`;

    const res = await fetch(proxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'direct', instruction: prompt })
    });
    const data = await res.json();
    const parsed = extractJsonBlock(data && data.text);
    if (!parsed || !Array.isArray(parsed.decisions) || !parsed.decisions.length) {
      return { lines: localAnalyzed, summary: '' };
    }

    const decMap = new Map();
    parsed.decisions.forEach((d) => {
      if (d && typeof d.id === 'number') decMap.set(d.id, d);
    });

    const merged = localAnalyzed.map((l) => {
      const d = decMap.get(l.id);
      if (!d) return l;
      const st = d.status === 'cut' ? 'cut' : 'keep';
      const cat = ['good', 'repeat', 'stutter', 'filler', 'semantic'].includes(d.category) ? d.category : (st === 'cut' ? 'repeat' : 'good');
      return {
        ...l,
        status: st,
        category: st === 'keep' ? 'good' : cat,
        groupId: Number(d.groupId) || l.groupId || 0,
        reason: d.reason || l.reason
      };
    });

    // An toàn: không bao giờ cắt sạch 100% câu
    if (!merged.some((x) => x.status === 'keep') && merged.length) {
      merged[merged.length - 1].status = 'keep';
      merged[merged.length - 1].category = 'good';
    }

    return { lines: merged, summary: parsed.summary || '' };
  }

  // ================= 3. CHẠY QUÉT TOÀN BỘ VIDEO THÔ (BÓC BĂNG + PHÂN TÍCH LẶP) =================
  async function runRetakeScan() {
    if (isScanning) return;
    if (!trackedClips.length) {
      alert('Hãy chọn ít nhất 1 video thô ở mục "1. Chọn 1 Hoặc Nhiều Clip Thô" phía trên trước!');
      return;
    }

    isScanning = true;
    const btn = document.getElementById('acrr-scan-btn');
    const stEl = document.getElementById('acrr-status');
    if (btn) btn.disabled = true;

    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    const rawLines = [];

    try {
      for (let cIdx = 0; cIdx < trackedClips.length; cIdx++) {
        const clip = trackedClips[cIdx];
        if (!clip.file) continue;

        if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">⏳ Clip #${cIdx + 1}/${trackedClips.length}: Đang tách & nén âm thanh siêu nhẹ (${escHtml(clip.name)})...</span>`;

        let chunks = [];
        try {
          const extracted = await extractAudioChunksFromFile(clip.file, 90);
          clip.durationSec = extracted.durationSec;
          chunks = extracted.chunks;
        } catch (_) {
          if (clip.file.size <= 11 * 1024 * 1024) {
            const b64 = await fileToBase64Fallback(clip.file);
            chunks = [{ offsetSec: 0, durationSec: clip.durationSec || 30, base64: b64, mime: clip.file.type || 'video/mp4' }];
          } else {
            throw new Error(`Không tách được tiếng từ "${clip.name}" (file lớn hơn 11MB và định dạng âm thanh trình duyệt không giải mã được).`);
          }
        }

        for (let chIdx = 0; chIdx < chunks.length; chIdx++) {
          const ch = chunks[chIdx];
          if (stEl) {
            stEl.innerHTML = `<span style="color:#a78bfa;">🎙️ Đang nghe & bóc băng Clip #${cIdx + 1}${chunks.length > 1 ? ` (đoạn ${chIdx + 1}/${chunks.length})` : ''}...</span>`;
          }
          const res = await fetch(proxy, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'transcribe', audioBase64: ch.base64, audioMime: ch.mime })
          });
          const data = await res.json();
          if (!res.ok || data.error) throw new Error(data.error || `Lỗi bóc băng HTTP ${res.status}`);

          const subs = Array.isArray(data.subtitles) ? data.subtitles : [];
          subs.forEach((s) => {
            const st = Number(s.startSec) || 0;
            const en = Math.max(st + 0.35, Number(s.endSec) || st + 1.8);
            const txt = String(s.text || '').trim();
            if (!txt) return;
            rawLines.push({
              clipIndex: cIdx,
              clipName: clip.name,
              clipDuration: clip.durationSec || (ch.offsetSec + ch.durationSec),
              startSec: Number((ch.offsetSec + st).toFixed(2)),
              endSec: Number((ch.offsetSec + en).toFixed(2)),
              text: txt,
              highlight: s.highlight || '',
              isFiller: Boolean(s.isFiller)
            });
          });
        }
      }

      if (!rawLines.length) {
        if (stEl) stEl.innerHTML = '<span style="color:#fbbf24;">⚠️ Không phát hiện lời nói rõ ràng trong video thô (video chỉ có hình hoặc tiếng quá nhỏ).</span>';
        analyzedLines = [];
        renderRetakeResults();
        return;
      }

      if (stEl) stEl.innerHTML = `<span style="color:#38bdf8;">🧠 Đã nghe xong ${rawLines.length} câu thoại. AI đang phân tích câu lặp, nói vấp & chọn Take đẹp nhất...</span>`;

      const localPass = runLocalRepetitionAnalysis(rawLines, state.strategy, state.cutFillers);
      let finalLines = localPass;
      let aiSummary = '';

      try {
        const aiPass = await refineAnalysisWithAI(localPass, state.strategy, state.cutFillers);
        finalLines = aiPass.lines;
        aiSummary = aiPass.summary;
      } catch (_) {
        aiSummary = 'Đã phân tích câu lặp & nói vấp bằng bộ lọc thông minh cục bộ.';
      }

      analyzedLines = finalLines;

      // Đồng bộ lời thoại sạch sang ô TTS ở Tab 3 để tiện tham khảo
      const cleanScript = analyzedLines.filter((l) => l.status === 'keep').map((l) => l.text).join('. ');
      const ttsBox = document.getElementById('ac-tts-text');
      if (ttsBox && cleanScript && !ttsBox.value.trim()) {
        ttsBox.value = cleanScript;
      }

      const cutCount = analyzedLines.filter((l) => l.status === 'cut').length;
      const savedSec = calcSavedSeconds(analyzedLines);
      if (stEl) {
        stEl.innerHTML = `<span style="color:#4ade80;">✓ ${escHtml(aiSummary || `Đã phát hiện ${cutCount} câu lặp/vấp (rút gọn được ${savedSec.toFixed(1)}s thừa)!`)}</span>`;
      }
      renderRetakeResults();
    } catch (err) {
      if (stEl) stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    } finally {
      isScanning = false;
      if (btn) btn.disabled = false;
    }
  }

  function calcSavedSeconds(lines) {
    return lines
      .filter((l) => l.status === 'cut')
      .reduce((acc, l) => acc + Math.max(0, (l.endSec || 0) - (l.startSec || 0)), 0);
  }

  // ================= 4. DỰNG TIMELINE SẠCH (GỘP LIỀN MẠCH + CĂN LẠI PHỤ ĐỀ KHỚP TỪNG GIÂY) =================
  function buildCleanPlanFromKeptLines() {
    const kept = analyzedLines.filter((l) => l.status === 'keep');
    if (!kept.length) return null;

    const pad = Math.min(0.25, Math.max(0, Number(state.padSec) || 0.12));

    // Gộp các câu liên tiếp trên cùng 1 clip có khoảng cách nhỏ hơn 0.45s thành 1 đoạn mượt, không giật cục
    const mergedSegments = [];
    const outputSubtitles = [];
    let outputCursor = 0;

    let curSeg = null;
    kept.forEach((line, idx) => {
      const maxDur = line.clipDuration || (line.endSec + 1);
      const paddedStart = Math.max(0, line.startSec - pad);
      const paddedEnd = Math.min(maxDur, line.endSec + pad);

      const canMerge =
        curSeg &&
        curSeg.clipIndex === line.clipIndex &&
        paddedStart - curSeg.endSec <= 0.45 &&
        (paddedEnd - curSeg.startSec) <= 7.5;

      if (canMerge) {
        const subStart = outputCursor + Math.max(0, line.startSec - curSeg.endSec);
        const addedDur = Math.max(0.2, paddedEnd - curSeg.endSec);
        curSeg.endSec = Number(paddedEnd.toFixed(2));
        outputSubtitles.push({
          startSec: Number(Math.max(0, subStart).toFixed(2)),
          endSec: Number((subStart + Math.max(0.4, line.endSec - line.startSec)).toFixed(2)),
          text: line.text,
          highlight: line.highlight || ''
        });
        outputCursor += addedDur;
      } else {
        const segDur = Math.max(0.5, paddedEnd - paddedStart);
        curSeg = {
          clipIndex: line.clipIndex,
          startSec: Number(paddedStart.toFixed(2)),
          endSec: Number(paddedEnd.toFixed(2)),
          speed: 1.0,
          zoomFrom: 1.0,
          zoomTo: mergedSegments.length % 2 === 0 ? 1.08 : 1.03,
          focalX: 0.5,
          focalY: 0.46,
          easing: 'easeOutExpo',
          transition: mergedSegments.length === 0 ? 'flash' : 'fade',
          sfx: mergedSegments.length === 0 ? 'pop' : 'none',
          label: `Take chuẩn #${mergedSegments.length + 1}: ${line.text.slice(0, 26)}`
        };
        mergedSegments.push(curSeg);

        const subOffset = Math.max(0, line.startSec - paddedStart);
        outputSubtitles.push({
          startSec: Number((outputCursor + subOffset).toFixed(2)),
          endSec: Number((outputCursor + subOffset + Math.max(0.4, line.endSec - line.startSec)).toFixed(2)),
          text: line.text,
          highlight: line.highlight || ''
        });
        outputCursor += segDur;
      }
    });

    // Giữ lại cấu hình LUT/kiểu chữ/thương hiệu gần nhất từ cache v6 nếu có
    let existing = null;
    try {
      const cache = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      existing = cache && Array.isArray(cache.savedProjects) && cache.savedProjects[0] ? cache.savedProjects[0].plan : null;
    } catch (_) {}

    const brandTag = (document.getElementById('ac-brand-tag')?.value || '').trim();
    const cleanScript = kept.map((l) => l.text).join('. ');
    const cutCount = analyzedLines.filter((l) => l.status === 'cut').length;

    return {
      detectedGenre: (existing && existing.detectedGenre) || 'Video Thoại Đã Lọc Câu Lặp',
      thinkingSummary: `Đã tự động loại bỏ ${cutCount} đoạn nói lặp/vấp (rút gọn ${calcSavedSeconds(analyzedLines).toFixed(1)}s thừa), ghép ${mergedSegments.length} đoạn Take chuẩn liền mạch và đồng bộ phụ đề theo từng giây.`,
      matchedReference: {
        styleName: 'Clean Jump-Cut (Retake Remover)',
        hookFormula: 'Vào thẳng Take chuẩn đầu tiên',
        musicVibe: 'Nhạc nền nhẹ tôn giọng nói'
      },
      aspectRatio: (existing && existing.aspectRatio) || '9:16',
      lutPreset: (existing && existing.lutPreset) || 'natural_crisp',
      textStyle: (existing && existing.textStyle) || 'hormozi',
      filmGrain: false,
      titleCard: {
        enabled: false,
        durationSec: 1.4,
        headline: brandTag || 'AUTOCUT PRO',
        subline: ''
      },
      lowerThird: {
        enabled: Boolean(brandTag),
        startSec: 1.5,
        endSec: 4.8,
        title: brandTag || 'Nội Dung Đã Lọc Gọn',
        subtitle: 'Giữ trọn Take tốt nhất'
      },
      endCard: {
        enabled: true,
        durationSec: 1.6,
        cta: 'Nhắn Tin / Đặt Ngay',
        subCta: brandTag || 'Cảm ơn bạn đã xem'
      },
      segments: mergedSegments,
      stickers: [],
      subtitles: outputSubtitles,
      voiceoverScript: cleanScript
    };
  }

  function applyCleanCutToWorkspace() {
    const plan = buildCleanPlanFromKeptLines();
    if (!plan) {
      alert('Cần giữ lại ít nhất 1 câu thoại để cắt ghép!');
      return;
    }

    const cutCount = analyzedLines.filter((l) => l.status === 'cut').length;
    const cpInp = document.getElementById('ac-copilot-input');
    const cpBtn = document.getElementById('ac-send-copilot');

    // Trường hợp 1: Workspace bản dựng v6 đang mở → bơm tức thì 0ms qua cầu nối Co-Pilot
    if (cpInp && cpBtn) {
      pendingCopilotSwap = {
        reply: `✂️ Đã cắt bỏ ${cutCount} câu lặp/vấp & đồng bộ ${plan.subtitles.length} dòng phụ đề sạch!`,
        plan
      };
      cpInp.value = '[Retake Remover] Áp dụng cắt sạch câu lặp vào Timeline';
      cpBtn.click();
      return;
    }

    // Trường hợp 2: Chưa dựng bản nào → dùng nút Quét Đa Clip của v6 để mở thẳng Workspace với bản đã cắt sạch
    const scanBtn = document.getElementById('ac-btn-auto-scan');
    if (scanBtn) {
      pendingAutoScanPlan = plan;
      scanBtn.click();
    }
  }

  // Tạo khối chỉ dẫn ngữ cảnh bơm thẳng vào AI khi người dùng bấm "Quét Đa Clip & Tự Edit v6"
  function buildRetakeDirectiveForAI() {
    if (!analyzedLines.length) return '';
    const kept = analyzedLines.filter((l) => l.status === 'keep');
    const cut = analyzedLines.filter((l) => l.status === 'cut');
    if (!cut.length) return '';

    const cutList = cut.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.text}" (${l.reason})`).join(' ; ');
    const keepList = kept.map((l) => `Clip #${l.clipIndex} [${l.startSec}s–${l.endSec}s]: "${l.text}"`).join(' | ');

    return [
      `[PHÂN TÍCH LẶP CÂU & CHỌN TAKE TỪ VIDEO THÔ — BẮT BUỘC TUÂN THỦ]:`,
      `- TUYỆT ĐỐI CẮT BỎ (KHÔNG ĐƯỢC CHỌN VÀO segments) các đoạn nói lặp/vấp sau: ${cutList}`,
      `- CHỈ CHỌN segments nằm trong các mốc TAKE CHUẨN CẦN GIỮ sau: ${keepList}`,
      `- Đồng bộ subtitles và voiceoverScript khớp chính xác với nội dung các Take chuẩn đã giữ, không lặp lại ý thừa.`
    ].join('\n');
  }

  // ================= 5. CẦU NỐI FETCH & THEO DÕI DANH SÁCH CLIP THÔ =================
  function installRetakeBridges() {
    if (window.__acRetakeRemoverInstalled) return;
    window.__acRetakeRemoverInstalled = true;

    // 1. Theo dõi file chọn ở #ac-raw-input (Capture phase để lấy trước khi v6 reset input.value)
    document.addEventListener('change', (e) => {
      if (e.target && e.target.id === 'ac-raw-input') {
        const files = Array.from(e.target.files || []).slice(0, Math.max(0, 8 - trackedClips.length));
        files.forEach((f) => {
          trackedClips.push({ file: f, name: f.name, durationSec: 0 });
        });
        analyzedLines = [];
        updateClipSyncHint();
        renderRetakeResults();
      }
    }, true);

    // 2. Đồng bộ khi người dùng xóa bớt 1 clip ở danh sách v6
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

    // 3. Bọc window.fetch để bơm dữ liệu lọc câu lặp vào AI & hỗ trợ cắt 1 chạm 0ms
    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      try {
        const url = typeof input === 'string' ? input : (input && input.url) || '';
        const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';

        if (isProxyPost) {
          const payload = JSON.parse(init.body);

          // Áp dụng cắt sạch câu lặp tức thì qua Co-Pilot
          if (payload && payload.action === 'copilot_refine' && pendingCopilotSwap) {
            const job = pendingCopilotSwap;
            pendingCopilotSwap = null;
            return new Response(JSON.stringify({
              ok: true,
              reply: job.reply,
              plan: job.plan,
              provider: 'Retake Remover Pro'
            }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }

          // Áp dụng cắt sạch câu lặp ngay cả khi chưa chạy Quét Đa Clip
          if (payload && payload.action === 'auto_scan_and_edit' && pendingAutoScanPlan) {
            const directPlan = pendingAutoScanPlan;
            pendingAutoScanPlan = null;
            return new Response(JSON.stringify({
              ok: true,
              plan: directPlan,
              provider: 'Retake Remover Pro (Cắt Take Sạch)',
              sources: []
            }), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }

          // Tự động nạp bản đồ Câu Lặp / Take Đẹp vào lượt Quét Đa Clip AI thông thường
          if (payload && payload.action === 'auto_scan_and_edit' && state.autoInjectIntoAI && analyzedLines.length > 0) {
            const directive = buildRetakeDirectiveForAI();
            if (directive) {
              const curHint = (payload.userHint || '').trim();
              payload.userHint = `${directive}${curHint ? '\n\n' + curHint : ''}`;
              const nextInit = { ...init, body: JSON.stringify(payload) };
              return prevFetch(input, nextInit);
            }
          }
        }
      } catch (_) {}

      return prevFetch(input, init);
    };
  }

  // ================= 6. GIAO DIỆN QUẢN LÝ CÂU LẶP & TAKE TRONG TAB 1 =================
  function updateClipSyncHint() {
    const el = document.getElementById('acrr-clip-hint');
    if (!el) return;
    if (!trackedClips.length) {
      el.innerHTML = '<span style="color:#94a3b8;">Chọn 1 hoặc nhiều video thô ở mục 1 phía trên, rồi bấm quét lời thoại để tìm đoạn nói lặp/nói vấp.</span>';
    } else {
      el.innerHTML = `<span style="color:#4ade80;">✓ Đã sẵn sàng quét lời thoại từ <b>${trackedClips.length} clip thô</b> (tự tách tiếng siêu nhẹ, không giới hạn dung lượng video).</span>`;
    }
  }

  function renderRetakeResults() {
    const wrap = document.getElementById('acrr-results');
    if (!wrap) return;
    if (!analyzedLines.length) {
      wrap.innerHTML = '';
      return;
    }

    const keepCount = analyzedLines.filter((l) => l.status === 'keep').length;
    const cutCount = analyzedLines.length - keepCount;
    const savedSec = calcSavedSeconds(analyzedLines);

    const catBadge = (l) => {
      if (l.status === 'keep') return '<span style="background:#065f46; color:#6ee7b7; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">GIỮ TAKE</span>';
      if (l.category === 'stutter') return '<span style="background:#7f1d1d; color:#fca5a5; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">NÓI VẤP</span>';
      if (l.category === 'semantic') return '<span style="background:#78350f; color:#fde68a; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">LẶP Ý</span>';
      if (l.category === 'filler') return '<span style="background:#334155; color:#cbd5e1; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">NGẬP NGỪNG</span>';
      return '<span style="background:#991b1b; color:#fecaca; padding:1px 5px; border-radius:4px; font-size:9.5px; font-weight:700;">CÂU LẶP</span>';
    };

    wrap.innerHTML = `
      <div style="margin-top:8px; background:#090e1a; border:1px solid #263452; border-radius:9px; padding:8px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px; font-size:11px; margin-bottom:6px;">
          <span>✅ Giữ: <b style="color:#4ade80;">${keepCount}</b> câu • ✂️ Cắt: <b style="color:#f87171;">${cutCount}</b> câu (gọn <b>-${savedSec.toFixed(1)}s</b>)</span>
          <button type="button" class="acp-btn" id="acrr-recalc-btn" style="padding:2px 7px; font-size:10px;">↻ Áp lại chiến lược</button>
        </div>

        <div style="max-height:190px; overflow-y:auto; padding-right:2px;">
          ${analyzedLines.map((l, idx) => {
            const isKeep = l.status === 'keep';
            return `
              <div data-acrr-toggle="${idx}" style="cursor:pointer; display:flex; gap:6px; align-items:flex-start; background:${isKeep ? '#0d1f1b' : '#1f1016'}; border:1px solid ${isKeep ? '#14532d' : '#7f1d1d'}; border-radius:7px; padding:5px 7px; margin-bottom:4px; font-size:11px;">
                <input type="checkbox" ${isKeep ? 'checked' : ''} style="margin-top:2px; pointer-events:none;" />
                <div style="flex:1; min-width:0;">
                  <div style="display:flex; align-items:center; gap:5px; flex-wrap:wrap; margin-bottom:2px;">
                    <b style="color:#38bdf8; font-size:10px;">C${l.clipIndex + 1} [${l.startSec}→${l.endSec}s]</b>
                    ${catBadge(l)}
                    ${l.groupId ? `<span style="font-size:9.5px; color:#a78bfa;">Nhóm #${l.groupId}</span>` : ''}
                  </div>
                  <div style="color:${isKeep ? '#f1f5f9' : '#94a3b8'}; text-decoration:${isKeep ? 'none' : 'line-through'}; line-height:1.35;">${escHtml(l.text)}</div>
                  ${l.reason ? `<div style="font-size:9.5px; color:${isKeep ? '#86efac' : '#fca5a5'}; margin-top:2px;">${escHtml(l.reason)}</div>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <div style="display:flex; gap:6px; margin-top:7px;">
          <button type="button" class="acp-btn acp-btn-green" id="acrr-apply-cut-btn" style="flex:1; font-size:11px;">✂️ Cắt Sạch Câu Lặp Vào Timeline Ngay</button>
        </div>
        <div style="font-size:10px; color:#94a3b8; margin-top:4px; line-height:1.35;">
          💡 Bấm vào từng dòng để đổi Giữ/Cắt thủ công. Nếu bạn muốn AI dựng thêm hiệu ứng & chuyển cảnh trên các Take sạch này, chỉ cần bấm nút <b>"🚀 Quét Đa Clip & Tự Edit v6"</b> bên dưới!
        </div>
      </div>
    `;

    wrap.querySelectorAll('[data-acrr-toggle]').forEach((row) => {
      row.onclick = () => {
        const i = Number(row.getAttribute('data-acrr-toggle'));
        if (!analyzedLines[i]) return;
        const nextKeep = analyzedLines[i].status !== 'keep';
        analyzedLines[i].status = nextKeep ? 'keep' : 'cut';
        analyzedLines[i].reason = nextKeep ? '✓ Bạn đã chọn giữ thủ công' : '✂️ Bạn đã chọn cắt thủ công';
        renderRetakeResults();
      };
    });

    const recalcBtn = document.getElementById('acrr-recalc-btn');
    if (recalcBtn) {
      recalcBtn.onclick = () => {
        analyzedLines = runLocalRepetitionAnalysis(analyzedLines, state.strategy, state.cutFillers);
        renderRetakeResults();
      };
    }

    const applyBtn = document.getElementById('acrr-apply-cut-btn');
    if (applyBtn) {
      applyBtn.onclick = applyCleanCutToWorkspace;
    }
  }

  function syncUIWithState() {
    const sel = document.getElementById('acrr-strategy');
    if (sel) sel.value = state.strategy || 'last_best';
    const fChk = document.getElementById('acrr-cut-fillers');
    if (fChk) fChk.checked = Boolean(state.cutFillers);
    const iChk = document.getElementById('acrr-auto-inject');
    if (iChk) iChk.checked = Boolean(state.autoInjectIntoAI);
  }

  function mountRetakeRemoverUI() {
    const tabAuto = document.getElementById('ac-tab-auto');
    const rawDrop = document.getElementById('ac-raw-drop');
    if (!tabAuto || !rawDrop || document.getElementById('acrr-card')) return false;

    const card = document.createElement('div');
    card.id = 'acrr-card';
    card.style.cssText = 'background:#11192d; border:1px solid #e11d48; border-radius:12px; padding:11px; margin-bottom:11px;';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span style="font-size:11px; font-weight:800; color:#fb7185; text-transform:uppercase;">✂️ Lọc Câu Lặp, Nói Vấp & Chọn Take Đẹp</span>
        <span style="font-size:10px; color:#4ade80; font-weight:700;">Add-on #7</span>
      </div>
      <div id="acrr-clip-hint" style="font-size:11px; line-height:1.4; margin-bottom:7px;"></div>
      <select id="acrr-strategy" class="acp-sel" style="margin-bottom:6px;">
        ${STRATEGIES.map((s) => `<option value="${s.id}">${s.label}</option>`).join('')}
      </select>
      <div style="display:flex; flex-direction:column; gap:4px; margin-bottom:7px; font-size:11px; color:#e2e8f0;">
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-cut-fillers" checked />
          Cắt kèm từ ngập ngừng ("à, ừm, ờ...") và câu bỏ dở
        </label>
        <label style="display:flex; align-items:center; gap:6px; cursor:pointer;">
          <input type="checkbox" id="acrr-auto-inject" checked />
          Tự khóa danh sách câu lặp để AI né khi bấm "Quét Đa Clip & Tự Edit"
        </label>
      </div>
      <button type="button" class="acp-btn" id="acrr-scan-btn" style="width:100%; background:linear-gradient(135deg,#e11d48,#9333ea); font-size:11.5px;">
        🎧 Nghe Video Thô & Tìm Câu Lặp / Take Đẹp Nhất
      </button>
      <div id="acrr-status" style="font-size:11px; margin-top:6px; line-height:1.4;"></div>
      <div id="acrr-results"></div>
    `;

    // Đặt ngay dưới khối chọn Clip thô ở Tab 1 để liền mạch thao tác
    const clipSec = rawDrop.closest('.acp-sec');
    if (clipSec && clipSec.nextSibling) {
      tabAuto.insertBefore(card, clipSec.nextSibling);
    } else {
      tabAuto.appendChild(card);
    }

    document.getElementById('acrr-strategy').onchange = (e) => {
      state.strategy = e.target.value;
      saveState(true);
    };
    document.getElementById('acrr-cut-fillers').onchange = (e) => {
      state.cutFillers = e.target.checked;
      saveState(true);
    };
    document.getElementById('acrr-auto-inject').onchange = (e) => {
      state.autoInjectIntoAI = e.target.checked;
      saveState(true);
    };
    document.getElementById('acrr-scan-btn').onclick = runRetakeScan;

    syncUIWithState();
    updateClipSyncHint();
    pullStateFromCloud();
    return true;
  }

  installRetakeBridges();

  let tries = 0;
  const bootTimer = setInterval(() => {
    tries += 1;
    if (mountRetakeRemoverUI() || tries > 60) {
      clearInterval(bootTimer);
    }
  }, 250);
})();
