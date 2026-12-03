/**
 * AutoCut Studio AI — Patch #14: 20 AI Agent Skills Hub & Real Signal Analyzers
 * Tích hợp đầy đủ 20 bộ kỹ năng (9 GitHub Agent Frameworks + 11 Core Studio AI Capabilities):
 *  - Bộ quét thực tế trên trình duyệt: Scene Detection (RGB Frame Diff), Highlight/Emotion (Audio RMS Peaks), Reference Analysis (Color/Luma)
 *  - Điều phối Agent Skills Contract tự động tiêm vào auto_scan_and_edit, motion_director_plan, copilot_refine, viral_critic
 *  - Đồng bộ cấu hình 20 Skills qua Firebase Cloud & hoàn toàn cách ly (không phá vỡ Phần 1–4)
 */
(function () {
  'use strict';

  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v8_agent_skills_hub';
  const LOCAL_KEY = 'autocut_agent_skills_hub_v1';

  const GITHUB_SKILL_PACKS = [
    { id: 'firered_openstoryline', name: 'FireRed OpenStoryline',            icon: '🔥', rule: 'OpenStoryline: Tổ chức cốt truyện có cảm xúc, chuyển tiếp phong cách nhất quán (Style Skill) và đồng bộ nhạc/nhịp dựng theo mạch kể.' },
    { id: 'hyperframes_heygen',    name: 'HyperFrames – HeyGen',             icon: '🎞️', rule: 'HyperFrames: Tư duy bố cục lớp đồ họa chuẩn xác từng khung hình (overlays, kinetic type, motion blocks, look nhất quán).' },
    { id: 'remotion_skills',       name: 'Remotion Skills',                  icon: '⚛️', rule: 'Remotion: Chuẩn hoạt ảnh vật lý lò xo (spring/easing), nhịp xuất hiện-biến mất chính xác từng 0.1s, không giật cục.' },
    { id: 'openmontage',           name: 'OpenMontage',                      icon: '🎬', rule: 'OpenMontage: Vận hành theo pipeline đa giai đoạn (kịch bản -> phân cảnh -> tự kiểm duyệt 7 tiêu chí giữ chân trước khi chốt).' },
    { id: 'openchatcut',           name: 'OpenChatCut',                      icon: '💬', rule: 'OpenChatCut: Dựng phim đa lớp theo hội thoại, chỉ sửa đúng đối tượng yêu cầu mà bảo tồn tuyệt đối các track còn lại.' },
    { id: 'claude_95_skills',      name: 'Claude Video Editing Skills – 95', icon: '🧠', rule: 'Claude 95 Skills: Áp dụng kỹ thuật dựng chuyên nghiệp (J/L-cut tự nhiên, phân cấp thị giác, giữ nhịp 2-5s/điểm nhấn, tối ưu retention).' },
    { id: 'hermes_video',          name: 'Hermes Video Editing',             icon: '⚡', rule: 'Hermes: Tối ưu tốc độ truyền tải thông điệp, loại bỏ đoạn thừa rườm rà, đẩy điểm cao trào lên sớm để chống lướt qua.' },
    { id: 'agents_video_skills',   name: 'Agents Video Editing Skills',      icon: '🤖', rule: 'Multi-Agent: Phối hợp 4 vai trò (Biên kịch -> Đạo diễn hình ảnh -> Biên tập cắt dựng -> Kiểm duyệt chất lượng).' },
    { id: 'chengfeng_videocut',    name: 'Chengfeng VideoCut Skills',        icon: '✂️', rule: 'Chengfeng VideoCut: Quy trình cắt gọn thực chiến cho video thoại TikTok/Douyin — sạch vấp, giữ trọn hơi thở tự nhiên.' }
  ];

  const CORE_STUDIO_SKILLS = [
    { id: 'video_studio',        name: 'Video Studio',        icon: '🏟️', rule: 'Video Studio: Đồng bộ hóa hình ảnh, màu sắc, phụ đề, motion và âm thanh thành một thành phẩm hoàn chỉnh.' },
    { id: 'ai_director',         name: 'AI Director',         icon: '🎥', rule: 'AI Director: Đạo diễn toàn cục, quyết định tiêu điểm khuôn hình (focalX/Y), nhịp zoom và bố cục sân khấu.' },
    { id: 'video_understanding', name: 'Video Understanding', icon: '👁️', rule: 'Video Understanding: Đọc hiểu ngữ cảnh hình ảnh + bối cảnh + hành động nhân vật để dựng khớp nội dung thật.' },
    { id: 'scene_detection',     name: 'Scene Detection',     icon: '📐', rule: 'Scene Detection: Bám sát các mốc đổi góc máy/chuyển cảnh thực tế đo được, tránh cắt ngang giữa cú máy đang chuyển động.' },
    { id: 'highlight_detection', name: 'Highlight Detection', icon: '🌟', rule: 'Highlight Detection: Nhận diện các mốc cao trào năng lượng cao nhất để đặt hiệu ứng nhấn hoặc mở màn ấn tượng.' },
    { id: 'hook_generator',      name: 'Hook Generator',      icon: '🪝', rule: 'Hook Generator: Tối ưu 3 giây đầu gây tò mò/chạm nỗi đau bằng nhịp mở sắc nét mà vẫn giữ trọn câu mở đầu nguyên bản.' },
    { id: 'storytelling',        name: 'Storytelling',        icon: '📖', rule: 'Storytelling: Cấu trúc kể chuyện 4 nhịp rõ ràng (Bối cảnh -> Xung đột/Vấn đề -> Chuyển hóa -> Kết luận/CTA).' },
    { id: 'emotion_analysis',    name: 'Emotion Analysis',    icon: '💓', rule: 'Emotion Analysis: Điều chỉnh sắc thái màu sắc, tốc độ chuyển động và thẻ nhấn theo đúng cung bậc cảm xúc giọng nói.' },
    { id: 'product_recognition', name: 'Product Recognition', icon: '💎', rule: 'Product Recognition: Nhận diện chính xác sản phẩm nổi bật; bảo toàn màu sắc trung thực (trang sức bạc/xi bạch kim bắt buộc giữ sắc bạc trắng chuẩn, lutPreset="silver_platinum").' },
    { id: 'smart_broll',         name: 'Smart B-Roll',        icon: '🖼️', rule: 'Smart B-Roll: Xác định đúng mốc cần hình minh họa phụ trợ giúp người xem dễ hình dung hơn mà không che mặt nhân vật.' },
    { id: 'reference_analysis',  name: 'Reference Analysis',  icon: '🎨', rule: 'Reference Analysis: Học bảng màu, độ tương phản và nhịp dựng từ dữ liệu video/ảnh mẫu tham chiếu.' }
  ];

  const ALL_SKILLS = [...GITHUB_SKILL_PACKS, ...CORE_STUDIO_SKILLS];

  const PRESET_COMBOS = {
    talking_story: {
      label: '🎤 Video Thoại & Kể Chuyện',
      ids: ['firered_openstoryline', 'claude_95_skills', 'chengfeng_videocut', 'ai_director', 'video_understanding', 'highlight_detection', 'hook_generator', 'storytelling', 'emotion_analysis']
    },
    sales_product: {
      label: '💎 Bán Hàng & Trang Sức / SP',
      ids: ['hyperframes_heygen', 'remotion_skills', 'hermes_video', 'video_studio', 'ai_director', 'product_recognition', 'hook_generator', 'smart_broll', 'scene_detection']
    },
    reference_pro: {
      label: '🎞️ Nhân Bản Video Mẫu (Full)',
      ids: ['openmontage', 'hyperframes_heygen', 'agents_video_skills', 'openchatcut', 'reference_analysis', 'scene_detection', 'video_understanding', 'smart_broll', 'ai_director']
    },
    all_20: {
      label: '⚡ Bật Cả 20 Skills',
      ids: ALL_SKILLS.map((s) => s.id)
    }
  };

  function defaultState() {
    return {
      enabled: true,
      activeIds: [...PRESET_COMBOS.talking_story.ids, 'remotion_skills', 'scene_detection', 'product_recognition'],
      autoScanTelemetry: true,
      updatedAt: 0
    };
  }

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (s && Array.isArray(s.activeIds)) return { ...defaultState(), ...s };
    } catch (_) {}
    return defaultState();
  }

  let state = loadState();
  let trackedRawFile = null;
  let telemetry = { scenes: [], highlights: [], emotionArc: '', refProfile: null, scannedFileKey: '' };
  let syncTimer = null;

  function fileKey(f) {
    return f ? `${f.name}:${f.size}:${f.lastModified || 0}` : '';
  }

  function saveState(syncCloud = true) {
    state.updatedAt = Date.now();
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (_) {}
    updateCounterBadges();
    if (syncCloud) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state)
        }).catch(() => {});
      }, 700);
    }
  }

  async function pullCloudState() {
    try {
      const res = await fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`);
      if (!res.ok) return;
      const remote = await res.json();
      if (remote && Array.isArray(remote.activeIds) && Number(remote.updatedAt || 0) > Number(state.updatedAt || 0)) {
        state = { ...defaultState(), ...remote };
        localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
        syncCheckboxesUI();
      }
    } catch (_) {}
  }

  // ================= 1. BỘ QUÉT THỰC TẾ TRÊN TRÌNH DUYỆT (SCENE + HIGHLIGHT + EMOTION + REFERENCE) =================
  async function analyzeVideoScenesReal(file) {
    return new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const v = document.createElement('video');
      v.muted = true; v.playsInline = true; v.src = url;
      const done = (arr) => { URL.revokeObjectURL(url); resolve(arr); };

      v.onloadedmetadata = async () => {
        const dur = Number(v.duration) || 0;
        if (dur < 2) { done([]); return; }
        const step = Math.max(1.2, dur / 22);
        const cnv = document.createElement('canvas');
        cnv.width = 64; cnv.height = 36;
        const ctx = cnv.getContext('2d', { willReadFrequently: true });
        let prevData = null;
        const cuts = [];

        for (let t = 0.2; t < dur - 0.3; t += step) {
          await new Promise((r) => {
            const tm = setTimeout(r, 450);
            const onS = () => { clearTimeout(tm); v.removeEventListener('seeked', onS); r(); };
            v.addEventListener('seeked', onS);
            try { v.currentTime = t; } catch (_) { clearTimeout(tm); r(); }
          });
          try {
            ctx.drawImage(v, 0, 0, 64, 36);
            const img = ctx.getImageData(0, 0, 64, 36).data;
            if (prevData) {
              let diff = 0;
              for (let i = 0; i < img.length; i += 4) {
                diff += Math.abs(img[i] - prevData[i]) + Math.abs(img[i + 1] - prevData[i + 1]) + Math.abs(img[i + 2] - prevData[i + 2]);
              }
              const avgDiff = diff / (64 * 36 * 3);
              if (avgDiff > 24) cuts.push({ sec: Number(t.toFixed(1)), intensity: Math.round(avgDiff) });
            }
            prevData = new Uint8ClampedArray(img);
          } catch (_) {}
        }
        done(cuts.slice(0, 10));
      };
      v.onerror = () => done([]);
    });
  }

  async function analyzeAudioHighlightsAndEmotionReal(file) {
    try {
      const buf = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      const ch = decoded.getChannelData(0);
      const sr = decoded.sampleRate;
      const win = Math.floor(sr * 0.5);
      const vals = [];
      for (let i = 0; i < ch.length; i += win) {
        let sum = 0;
        const end = Math.min(i + win, ch.length);
        for (let j = i; j < end; j++) sum += ch[j] * ch[j];
        vals.push({ t: Number((i / sr).toFixed(1)), rms: Math.sqrt(sum / Math.max(1, end - i)) });
      }
      ctx.close().catch(() => {});
      if (!vals.length) return { highlights: [], emotionArc: 'Trung tính' };

      const avg = vals.reduce((a, b) => a + b.rms, 0) / vals.length;
      const max = Math.max(...vals.map((v) => v.rms), 0.001);
      const peaks = [];
      for (let i = 1; i < vals.length - 1; i++) {
        if (vals[i].rms > avg * 1.38 && vals[i].rms >= vals[i - 1].rms && vals[i].rms >= vals[i + 1].rms) {
          if (!peaks.length || vals[i].t - peaks[peaks.length - 1].sec >= 2.2) {
            peaks.push({ sec: vals[i].t, level: Math.round((vals[i].rms / max) * 100) });
          }
        }
      }
      const ratio = max / Math.max(0.001, avg);
      const emotionArc = ratio > 3.2
        ? 'Biên độ cảm xúc mạnh (có điểm nhấn cao trào rõ)'
        : ratio > 2.0
          ? 'Nhịp kể linh hoạt, có nhấn nhá tự nhiên'
          : 'Giọng kể trầm ổn, điềm đạm (ưu tiên Storytelling tinh tế)';
      return { highlights: peaks.slice(0, 6), emotionArc };
    } catch (_) {
      return { highlights: [], emotionArc: '' };
    }
  }

  async function analyzeReferenceFileReal(file) {
    if (!file) return null;
    const isVideo = String(file.type || '').startsWith('video/');
    const url = URL.createObjectURL(file);

    const extractFromSource = (el, w, h) => {
      const cnv = document.createElement('canvas');
      cnv.width = 64; cnv.height = 64;
      const ctx = cnv.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(el, 0, 0, 64, 64);
      const d = ctx.getImageData(0, 0, 64, 64).data;
      let r = 0, g = 0, b = 0, n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; }
      r = Math.round(r / n); g = Math.round(g / n); b = Math.round(b / n);
      const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
      const tone = luma < 85 ? 'Tối điện ảnh (Dark/Luxury)' : luma > 165 ? 'Sáng sạch (Clean Studio)' : 'Cân bằng tự nhiên';
      const warmth = (r - b) > 18 ? 'Ám ấm (Warm)' : (b - r) > 14 ? 'Tông lạnh sắc nét (Cool/Silver)' : 'Trung tính chuẩn màu';
      const hex = '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
      return { name: file.name, hex, luma, tone, warmth, aspect: w >= h ? 'Ngang/Vuông' : 'Dọc 9:16' };
    };

    return new Promise((resolve) => {
      const finish = (res) => { URL.revokeObjectURL(url); resolve(res); };
      if (isVideo) {
        const v = document.createElement('video');
        v.muted = true; v.playsInline = true; v.src = url;
        v.onloadedmetadata = () => { v.currentTime = Math.min(1.5, (v.duration || 2) * 0.25); };
        v.onseeked = () => { try { finish(extractFromSource(v, v.videoWidth || 720, v.videoHeight || 1280)); } catch (_) { finish(null); } };
        v.onerror = () => finish(null);
      } else {
        const img = new Image();
        img.onload = () => { try { finish(extractFromSource(img, img.naturalWidth, img.naturalHeight)); } catch (_) { finish(null); } };
        img.onerror = () => finish(null);
        img.src = url;
      }
    });
  }

  async function runRealTelemetryScan(file, manual = false) {
    if (!file) {
      if (manual) setHubStatus('⚠️ Hãy nạp ít nhất 1 video thô ở Bước 1 trước khi quét.', '#fbbf24');
      return;
    }
    const key = fileKey(file);
    if (!manual && telemetry.scannedFileKey === key) return;

    setHubStatus('🔎 Đang chạy Scene Detection + Highlight & Emotion Analysis trên video gốc...', '#38bdf8');
    const [scenes, audioRes] = await Promise.all([
      analyzeVideoScenesReal(file),
      analyzeAudioHighlightsAndEmotionReal(file)
    ]);
    telemetry.scenes = scenes;
    telemetry.highlights = audioRes.highlights || [];
    telemetry.emotionArc = audioRes.emotionArc || '';
    telemetry.scannedFileKey = key;

    const scTxt = scenes.length ? `${scenes.length} điểm chuyển cảnh` : '1 cú máy liền mạch';
    const hlTxt = telemetry.highlights.length ? `${telemetry.highlights.length} đỉnh cao trào` : 'giọng kể đều';
    setHubStatus(`✓ Đã quét xong: ${scTxt} • ${hlTxt} • ${telemetry.emotionArc}`, '#4ade80');
  }

  // ================= 2. BIÊN DỊCH HỢP ĐỒNG 20 SKILLS TIÊM VÀO AI PAYLOAD =================
  function buildSkillsContractText() {
    if (!state.enabled || !state.activeIds.length) return '';
    const activeObjs = ALL_SKILLS.filter((s) => state.activeIds.includes(s.id));
    if (!activeObjs.length) return '';

    const parts = [];
    parts.push(`[AI AGENT SKILLS HUB — ${activeObjs.length}/20 SKILLS ĐANG KÍCH HOẠT]:`);

    // Nếu bật <= 10 skill -> gửi quy tắc chi tiết từng skill; nếu bật > 10 -> nén súc tích chống loãng prompt
    if (activeObjs.length <= 10) {
      activeObjs.forEach((s) => parts.push(`- ${s.rule}`));
    } else {
      parts.push(`- Frameworks: ${activeObjs.filter((s) => GITHUB_SKILL_PACKS.some((g) => g.id === s.id)).map((s) => s.name).join(', ')}.`);
      parts.push(`- Capabilities: ${activeObjs.filter((s) => CORE_STUDIO_SKILLS.some((c) => c.id === s.id)).map((s) => s.name).join(', ')}.`);
      parts.push('- Hợp đồng tổng hợp: Dựng theo pipeline đa giai đoạn (Video Understanding -> Hook 3s -> Storytelling 4 nhịp -> Motion chuẩn Remotion/HyperFrames -> Tự kiểm duyệt retention). Bảo toàn màu gốc vật liệu (trang sức bạc/xi bạch kim bắt buộc lutPreset="silver_platinum").');
    }

    // Tiêm số liệu đo thực tế từ video gốc & mẫu tham chiếu
    if (state.activeIds.includes('scene_detection') && telemetry.scenes.length) {
      parts.push(`- [Scene Detection thực tế]: Đổi góc/chuyển cảnh tại [${telemetry.scenes.map((x) => x.sec + 's').join(', ')}].`);
    }
    if (state.activeIds.includes('highlight_detection') && telemetry.highlights.length) {
      parts.push(`- [Highlight Detection thực tế]: Điểm cao trào giọng nói tại [${telemetry.highlights.map((x) => x.sec + 's').join(', ')}].`);
    }
    if (state.activeIds.includes('emotion_analysis') && telemetry.emotionArc) {
      parts.push(`- [Emotion Analysis thực tế]: ${telemetry.emotionArc}.`);
    }
    if (state.activeIds.includes('reference_analysis') && telemetry.refProfile) {
      const r = telemetry.refProfile;
      parts.push(`- [Reference Analysis thực tế từ "${r.name}"]: Tông ${r.tone}, sắc độ ${r.warmth}, màu nền ${r.hex}, khung ${r.aspect}. Hãy áp dụng vibe màu và nhịp dựng tương đồng.`);
    }

    return parts.join('\n');
  }

  function installFetchSkillOrchestrator() {
    if (window.__acAgentSkillsHubHooked) return;
    window.__acAgentSkillsHubHooked = true;

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (!isProxyPost || !state.enabled) return prevFetch(input, init);

      let payload = null;
      try { payload = JSON.parse(init.body); } catch (_) { return prevFetch(input, init); }

      const targetActions = ['auto_scan_and_edit', 'motion_director_plan', 'copilot_refine', 'viral_critic'];
      if (payload && targetActions.includes(payload.action)) {
        const contract = buildSkillsContractText();
        if (contract) {
          if (payload.action === 'copilot_refine') {
            payload.userCommand = `${payload.userCommand}\n\n${contract}`;
          } else {
            payload.userHint = payload.userHint ? `${payload.userHint}\n\n${contract}` : contract;
          }
          const activeNames = ALL_SKILLS.filter((s) => state.activeIds.includes(s.id)).map((s) => s.name);
          payload.activeSkills = Array.from(new Set([...(Array.isArray(payload.activeSkills) ? payload.activeSkills : []), ...activeNames]));
          payload.agentSkillsTelemetry = {
            sceneCuts: telemetry.scenes,
            highlightPeaks: telemetry.highlights,
            emotionArc: telemetry.emotionArc,
            referenceProfile: telemetry.refProfile
          };
          init = { ...init, body: JSON.stringify(payload) };
        }
      }
      return prevFetch(input, init);
    };
  }

  // ================= 3. GIAO DIỆN MODAL + CARD TRUNG TÂM 20 AI AGENT SKILLS =================
  function setHubStatus(msg, color = '#94a3b8') {
    const el = document.getElementById('acash-status');
    if (el) { el.textContent = msg; el.style.color = color; }
  }

  function updateCounterBadges() {
    const cnt = state.enabled ? state.activeIds.length : 0;
    const headBtn = document.getElementById('acash-head-btn');
    if (headBtn) headBtn.textContent = `🧩 ${cnt}/20 Skills`;
    const modalCnt = document.getElementById('acash-count-lbl');
    if (modalCnt) modalCnt.textContent = `${cnt}/20 Skills đang bật`;
  }

  function syncCheckboxesUI() {
    const master = document.getElementById('acash-master-en');
    if (master) master.checked = state.enabled;
    document.querySelectorAll('[data-ash-skill]').forEach((cb) => {
      cb.checked = state.activeIds.includes(cb.getAttribute('data-ash-skill'));
      const chip = cb.closest('label');
      if (chip) {
        chip.style.borderColor = cb.checked ? '#38bdf8' : '#23304d';
        chip.style.background = cb.checked ? 'rgba(14,165,233,0.16)' : '#0a1020';
      }
    });
    updateCounterBadges();
  }

  function openSkillsModal() {
    let modal = document.getElementById('acash-modal');
    if (modal) { modal.style.display = 'flex'; syncCheckboxesUI(); return; }

    modal = document.createElement('div');
    modal.id = 'acash-modal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:10050; background:rgba(3,7,18,0.82); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:14px; font-family:system-ui,sans-serif; color:#f1f5f9;';
    modal.innerHTML = `
      <div style="width:720px; max-width:96vw; max-height:90vh; background:#0b1224; border:1.5px solid #38bdf8; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,0.85);">
        <div style="padding:13px 16px; border-bottom:1px solid #1e293b; display:flex; justify-content:space-between; align-items:center; gap:8px; background:#0f172a;">
          <div>
            <div style="font-size:15px; font-weight:900; color:#38bdf8;">🧩 TRUNG TÂM 20 AI AGENT SKILLS (GITHUB + STUDIO)</div>
            <div id="acash-count-lbl" style="font-size:11px; color:#4ade80; font-weight:700;"></div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <label style="font-size:11.5px; color:#fde047; font-weight:700; display:flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="checkbox" id="acash-master-en" ${state.enabled ? 'checked' : ''} /> Kích hoạt Hub
            </label>
            <button type="button" id="acash-close" style="border:none; background:#334155; color:#fff; border-radius:8px; padding:6px 11px; font-weight:800; cursor:pointer;">✕ Đóng</button>
          </div>
        </div>

        <div style="padding:12px 16px; overflow-y:auto; flex:1;">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px;">
            ${Object.entries(PRESET_COMBOS).map(([k, v]) => `
              <button type="button" data-ash-combo="${k}" style="border:1px solid #4f46e5; background:#1e1b4b; color:#e0e7ff; border-radius:999px; padding:5px 11px; font-size:11px; font-weight:700; cursor:pointer;">${v.label}</button>
            `).join('')}
            <button type="button" id="acash-clear-all" style="border:1px solid #475569; background:#1e293b; color:#cbd5e1; border-radius:999px; padding:5px 10px; font-size:11px; font-weight:700; cursor:pointer;">Tắt hết</button>
          </div>

          <div style="background:#091426; border:1px solid #0284c7; border-radius:10px; padding:9px 11px; margin-bottom:12px;">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <span style="font-size:11.5px; font-weight:800; color:#7dd3fc;">📡 QUÉT TÍN HIỆU THẬT (Scene + Highlight + Emotion + Reference)</span>
              <div style="display:flex; gap:6px;">
                <input type="file" id="acash-ref-file" accept="video/*,image/*" style="display:none;" />
                <button type="button" id="acash-btn-ref" style="border:1px solid #8b5cf6; background:#2e1065; color:#ddd6fe; border-radius:7px; padding:4px 9px; font-size:11px; font-weight:700; cursor:pointer;">🎨 Nạp Video/Ảnh Mẫu</button>
                <button type="button" id="acash-btn-scan" style="border:none; background:#0284c7; color:#fff; border-radius:7px; padding:4px 10px; font-size:11px; font-weight:700; cursor:pointer;">🔎 Quét Ngay</button>
              </div>
            </div>
            <div id="acash-status" style="font-size:10.5px; color:#94a3b8; margin-top:5px;">Tự động quét mốc chuyển cảnh & cao trào âm thanh khi nạp video ở Bước 1</div>
            <div id="acash-ref-status" style="font-size:10.5px; color:#c4b5fd; margin-top:3px;"></div>
          </div>

          <div style="font-size:11px; font-weight:800; color:#fbbf24; margin-bottom:6px; text-transform:uppercase;">I. 9 Bộ GitHub AI Agent Video Frameworks</div>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(210px, 1fr)); gap:6px; margin-bottom:13px;">
            ${GITHUB_SKILL_PACKS.map((s) => `
              <label style="display:flex; align-items:center; gap:7px; padding:7px 9px; border-radius:9px; border:1px solid #23304d; background:#0a1020; font-size:11.5px; font-weight:700; cursor:pointer;" title="${s.rule}">
                <input type="checkbox" data-ash-skill="${s.id}" />
                <span>${s.icon} ${s.name}</span>
              </label>
            `).join('')}
          </div>

          <div style="font-size:11px; font-weight:800; color:#34d399; margin-bottom:6px; text-transform:uppercase;">II. 11 Core Studio AI Capabilities</div>
          <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(195px, 1fr)); gap:6px;">
            ${CORE_STUDIO_SKILLS.map((s) => `
              <label style="display:flex; align-items:center; gap:7px; padding:7px 9px; border-radius:9px; border:1px solid #23304d; background:#0a1020; font-size:11.5px; font-weight:700; cursor:pointer;" title="${s.rule}">
                <input type="checkbox" data-ash-skill="${s.id}" />
                <span>${s.icon} ${s.name}</span>
              </label>
            `).join('')}
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    document.getElementById('acash-close').onclick = () => { modal.style.display = 'none'; };
    document.getElementById('acash-master-en').onchange = (e) => { state.enabled = e.target.checked; saveState(true); };
    document.getElementById('acash-clear-all').onclick = () => { state.activeIds = []; syncCheckboxesUI(); saveState(true); };

    modal.querySelectorAll('[data-ash-combo]').forEach((btn) => {
      btn.onclick = () => {
        const combo = PRESET_COMBOS[btn.getAttribute('data-ash-combo')];
        if (!combo) return;
        state.enabled = true;
        state.activeIds = [...combo.ids];
        syncCheckboxesUI();
        saveState(true);
      };
    });

    modal.querySelectorAll('[data-ash-skill]').forEach((cb) => {
      cb.onchange = () => {
        const id = cb.getAttribute('data-ash-skill');
        if (cb.checked && !state.activeIds.includes(id)) state.activeIds.push(id);
        if (!cb.checked) state.activeIds = state.activeIds.filter((x) => x !== id);
        syncCheckboxesUI();
        saveState(true);
      };
    });

    document.getElementById('acash-btn-scan').onclick = () => runRealTelemetryScan(trackedRawFile, true);
    document.getElementById('acash-btn-ref').onclick = () => document.getElementById('acash-ref-file').click();
    document.getElementById('acash-ref-file').onchange = async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      const rs = document.getElementById('acash-ref-status');
      if (rs) rs.textContent = '⏳ Đang trích xuất màu sắc & tông hình ảnh từ mẫu tham chiếu...';
      const prof = await analyzeReferenceFileReal(f);
      telemetry.refProfile = prof;
      if (prof && !state.activeIds.includes('reference_analysis')) {
        state.activeIds.push('reference_analysis');
        syncCheckboxesUI();
        saveState(true);
      }
      if (rs) {
        rs.innerHTML = prof
          ? `✓ Mẫu "${prof.name}": <b style="color:#fde047;">${prof.tone}</b> • ${prof.warmth} • Màu chủ đạo <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${prof.hex};vertical-align:middle;"></span> ${prof.hex}`
          : '⚠️ Không đọc được file tham chiếu này.';
      }
      e.target.value = '';
    };

    syncCheckboxesUI();
  }

  function mountHeaderTriggerButton() {
    const head = document.querySelector('#ac-pro-drawer .acp-head');
    if (!head || document.getElementById('acash-head-btn')) return false;

    const btnGroup = head.lastElementChild;
    if (!btnGroup) return false;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'acash-head-btn';
    btn.className = 'acp-btn';
    btn.title = 'Mở Trung Tâm 20 AI Agent Skills (FireRed, HyperFrames, Remotion, OpenMontage, OpenChatCut, Claude 95...)';
    btn.style.cssText = 'background:linear-gradient(135deg,#0284c7,#7c3aed); border:1px solid #7dd3fc; padding:6px 9px; font-size:11px; font-weight:800;';
    btn.onclick = openSkillsModal;
    btnGroup.prepend(btn);

    updateCounterBadges();
    pullCloudState();
    return true;
  }

  // Tự động quét Scene Detection + Highlight/Emotion ngầm mỗi khi nạp video thô ở Bước 1
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.type !== 'file') return;
    if ((t.id === 'ac-raw-input' || t.id === 'rawVideoInput') && t.files?.[0]) {
      trackedRawFile = t.files[0];
      if (state.enabled && state.autoScanTelemetry) {
        setTimeout(() => runRealTelemetryScan(trackedRawFile, false), 900);
      }
    }
  }, true);

  installFetchSkillOrchestrator();

  let tries = 0;
  const boot = setInterval(() => {
    if (mountHeaderTriggerButton() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
