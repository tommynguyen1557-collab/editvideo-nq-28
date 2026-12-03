/**
 * AutoCut Studio AI — Patch #15: 50 Pro Video Skills Pack + WebAudio Voice DSP + Automated QA/Auto-Repair + Performance Learning
 * Gồm đầy đủ 50 kỹ năng chia 5 nhóm, đồng bộ Firebase Cloud, cách ly 100% với 4 phần đã fix.
 */
(function () {
  'use strict';

  const FIREBASE_BASE = 'https://autocut-studio-30130-default-rtdb.asia-southeast1.firebasedatabase.app';
  const SYNC_NODE = 'autocut_saas/studio_addons/v8_pro_skills_50';
  const LOCAL_KEY = 'autocut_pro_skills_50_v1';

  const SKILL_GROUPS = [
    {
      id: 'editing', title: 'I. Cắt Dựng & Chuyển Động (10)', color: '#38bdf8',
      items: [
        { id: 'smart_cut',           name: 'Smart Cut',           mode: 'ai',   rule: 'Cắt gọn đúng điểm rơi thông tin, giữ trọn câu nói.' },
        { id: 'silence_removal',     name: 'Silence Removal',     mode: 'real', rule: 'Loại bỏ khoảng lặng thừa gây tụt nhịp.' },
        { id: 'filler_removal',      name: 'Filler Removal',      mode: 'real', rule: 'Loại bỏ từ ngập ngừng (à, ừm, ờ) và câu nói vấp.' },
        { id: 'auto_montage',        name: 'Auto Montage',        mode: 'ai',   rule: 'Ghép chuỗi cảnh liên kết theo nhịp kể mạch lạc.' },
        { id: 'beat_sync',           name: 'Beat Sync',           mode: 'real', rule: 'Căn điểm cắt và chuyển cảnh theo nhịp trống BGM.' },
        { id: 'jump_cut',            name: 'Jump Cut',            mode: 'ai',   rule: 'Tạo nhịp jump-cut gọn gàng giữa các ý lớn để giữ tốc độ.' },
        { id: 'smart_transition',    name: 'Smart Transition',    mode: 'real', rule: 'Chỉ dùng chuyển cảnh êm dịu khi đổi góc/đổi chủ đề.' },
        { id: 'auto_reframe',        name: 'Auto Reframe',        mode: 'real', rule: 'Tự căn khung dọc 9:16 giữ chủ thể ở tâm an toàn.' },
        { id: 'motion_tracking',     name: 'Motion Tracking',     mode: 'ai',   rule: 'Bám sát chuyển động chủ thể qua tọa độ focalX/focalY.' },
        { id: 'video_stabilization', name: 'Video Stabilization', mode: 'gpu',  rule: 'Ổn định biên độ zoom/pan mượt, tránh giật lắc khung hình.' }
      ]
    },
    {
      id: 'visual', title: 'II. Hình Ảnh, VFX & Hoàn Thiện (12)', color: '#c084fc',
      items: [
        { id: 'kinetic_typography',  name: 'Kinetic Typography',  mode: 'real', rule: 'Chữ động có nhịp nảy nhấn đúng từ trọng tâm.' },
        { id: 'motion_graphics',     name: 'Motion Graphics',     mode: 'real', rule: 'Chèn thẻ đồ họa Cinema Pro minh họa số liệu & so sánh thật.' },
        { id: 'animation_3d',        name: '3D Animation',        mode: 'gpu',  rule: 'Tạo cảm giác chiều sâu lớp kính nổi & đổ bóng 3D.' },
        { id: 'product_showcase',    name: 'Product Showcase',    mode: 'ai',   rule: 'Làm nổi bật chi tiết, ánh sáng và chất liệu sản phẩm.' },
        { id: 'color_grading',       name: 'Color Grading',       mode: 'real', rule: 'Chỉnh màu LUT chuẩn ngành; giữ sắc bạc trắng chuẩn cho bạc xi bạch kim.' },
        { id: 'speed_ramp',          name: 'Speed Ramp',          mode: 'ai',   rule: 'Tăng/giảm tốc mượt ở đoạn chuyển cảnh không thoại (giữ 1.0x khi thoại).' },
        { id: 'parallax',            name: 'Parallax',            mode: 'gpu',  rule: 'Tạo chiều sâu tách lớp nhẹ giữa nền video và đồ họa nổi.' },
        { id: 'background_removal',  name: 'Background Removal',  mode: 'gpu',  rule: 'Đánh dấu lớp chủ thể tách nền sạch (GPU post spec).' },
        { id: 'ai_masking',          name: 'AI Masking',          mode: 'gpu',  rule: 'Đánh dấu vùng mặt nạ giữ chữ/hiệu ứng né chủ thể.' },
        { id: 'camera_motion',       name: 'Camera Motion',       mode: 'real', rule: 'Áp chuyển động máy đẩy nhẹ (push-in 1.0->1.05) đầy sinh khí.' },
        { id: 'ai_upscaling',        name: 'AI Upscaling',        mode: 'gpu',  rule: 'Ưu tiên giữ độ nét cao, tránh zoom vượt 1.12 gây vỡ hình.' },
        { id: 'frame_interpolation', name: 'Frame Interpolation', mode: 'gpu',  rule: 'Đánh dấu làm mượt chuyển động khung hình cao (GPU post spec).' }
      ]
    },
    {
      id: 'audio', title: 'III. Âm Thanh & Giọng Nói (10)', color: '#34d399',
      items: [
        { id: 'speech_recognition',  name: 'Speech Recognition',  mode: 'real', rule: 'Bóc băng 16kHz chuẩn dấu tiếng Việt.' },
        { id: 'word_alignment',      name: 'Word Alignment',      mode: 'real', rule: 'Căn thời gian chạy từng từ khớp khẩu hình.' },
        { id: 'voice_generation',    name: 'Voice Generation',    mode: 'real', rule: 'Tạo lời bình/giọng đọc AI tự nhiên cho đoạn minh họa.' },
        { id: 'voice_cloning',       name: 'Voice Cloning',       mode: 'gpu',  rule: 'Giữ phong cách giọng đồng nhất (đặc tả nhân bản giọng GPU).' },
        { id: 'voice_isolation',     name: 'Voice Isolation',     mode: 'real', rule: 'Đẩy rõ dải tần giọng nói 2.8kHz–4kHz bằng WebAudio DSP.' },
        { id: 'noise_removal',       name: 'Noise Removal',       mode: 'real', rule: 'Cắt ù nền <90Hz và giảm ồn gió bằng bộ lọc thông cao.' },
        { id: 'audio_normalization', name: 'Audio Normalization', mode: 'real', rule: 'Cân bằng âm lượng ổn định qua DynamicsCompressor.' },
        { id: 'audio_ducking',       name: 'Audio Ducking',       mode: 'real', rule: 'Tự động hạ nhạc nền khi người nói cất tiếng.' },
        { id: 'smart_sfx',           name: 'Smart SFX',           mode: 'real', rule: 'Chỉ chèn SFX nhẹ ở chuyển cảnh lớn/EndCard, tắt SFX giữa thoại.' },
        { id: 'audio_beat_detection',name: 'Audio Beat Detection',mode: 'real', rule: 'Phân tích BPM và điểm rơi nhịp trống nhạc nền.' }
      ]
    },
    {
      id: 'growth', title: 'IV. Phụ Đề, Kịch Bản & Tăng Trưởng (10)', color: '#fbbf24',
      items: [
        { id: 'auto_caption',        name: 'Auto Caption',        mode: 'real', rule: 'Tự động tạo phụ đề khớp 100% lời nói thật.' },
        { id: 'dynamic_caption',     name: 'Dynamic Caption',     mode: 'real', rule: 'Phụ đề động Karaoke chạy sáng từng chữ.' },
        { id: 'keyword_highlight',   name: 'Keyword Highlight',   mode: 'real', rule: 'Tự trích từ khóa đắt giá nhất trong mỗi câu để tô sáng.' },
        { id: 'retention_optimizer', name: 'Retention Optimizer', mode: 'ai',   rule: 'Tối ưu nhịp giữ chân người xem qua từng mốc 3s–10s–20s.' },
        { id: 'pattern_interrupt',   name: 'Pattern Interrupt',   mode: 'ai',   rule: 'Thay đổi điểm nhấn thị giác mỗi 5–7 giây chống nhàm chán.' },
        { id: 'affiliate_script',    name: 'Affiliate Script',    mode: 'ai',   rule: 'Cấu trúc dẫn dắt gắn giỏ hàng tự nhiên, an toàn chính sách.' },
        { id: 'product_pain_point',  name: 'Product Pain Point',  mode: 'ai',   rule: 'Nhấn rõ vấn đề người xem gặp phải và giải pháp thực tế.' },
        { id: 'cta_generator',       name: 'CTA Generator',       mode: 'ai',   rule: 'Tạo lời kêu gọi hành động EndCard & Caption rõ ràng, dễ chốt.' },
        { id: 'auto_thumbnail',      name: 'Auto Thumbnail',      mode: 'real', rule: 'Đề xuất khung hình đắt giá nhất và tiêu đề ảnh bìa.' },
        { id: 'multi_version',       name: 'Multi-Version',       mode: 'ai',   rule: 'Sẵn sàng sinh nhiều biến thể Hook mở đầu để chạy A/B test.' }
      ]
    },
    {
      id: 'qa', title: 'V. Kiểm Duyệt QA, Tự Sửa & Học Hiệu Suất (8)', color: '#f472b6',
      items: [
        { id: 'ai_video_reviewer',     name: 'AI Video Reviewer',     mode: 'real', rule: 'Chấm điểm tổng thể kịch bản, nhịp dựng & độ mượt.' },
        { id: 'visual_quality_check',  name: 'Visual Quality Check',  mode: 'real', rule: 'Kiểm tra tỷ lệ khung, giới hạn zoom chống vỡ nét & tiêu điểm.' },
        { id: 'audio_quality_check',   name: 'Audio Quality Check',   mode: 'real', rule: 'Đo độ lớn RMS, kiểm tra rè vỡ (clipping) trên âm thanh gốc.' },
        { id: 'caption_quality_check', name: 'Caption Quality Check', mode: 'real', rule: 'Kiểm tra chồng lấn mốc giây, câu trống & độ dài dòng phụ đề.' },
        { id: 'safe_zone_check',       name: 'Safe Zone Check',       mode: 'real', rule: 'Bảo vệ vùng an toàn TikTok/Reels, tránh đè giao diện ứng dụng.' },
        { id: 'brand_consistency',     name: 'Brand Consistency',     mode: 'real', rule: 'Đồng bộ tên thương hiệu và chuẩn màu sản phẩm (bạc xi bạch kim).' },
        { id: 'auto_repair',           name: 'Auto Repair',           mode: 'real', rule: 'Tự động sửa ngay lỗi zoom, trùng mốc phụ đề, thiếu highlight, sai LUT.' },
        { id: 'performance_learning',  name: 'Performance Learning',  mode: 'real', rule: 'Ghi nhớ lịch sử điểm QA/Viral để tự tối ưu các phiên dựng sau.' }
      ]
    }
  ];

  const ALL_50 = SKILL_GROUPS.flatMap((g) => g.items);

  const COMBOS = {
    creator_pro: {
      label: '🎬 Creator Toàn Diện (24)',
      ids: [
        'smart_cut', 'silence_removal', 'filler_removal', 'smart_transition', 'auto_reframe',
        'kinetic_typography', 'motion_graphics', 'color_grading', 'camera_motion',
        'speech_recognition', 'word_alignment', 'voice_isolation', 'noise_removal', 'audio_normalization', 'audio_ducking',
        'auto_caption', 'dynamic_caption', 'keyword_highlight', 'retention_optimizer', 'pattern_interrupt',
        'visual_quality_check', 'audio_quality_check', 'caption_quality_check', 'safe_zone_check', 'auto_repair', 'performance_learning'
      ]
    },
    affiliate_sales: {
      label: '🛒 Bán Hàng / Affiliate (26)',
      ids: [
        'smart_cut', 'auto_montage', 'beat_sync', 'jump_cut', 'auto_reframe', 'motion_tracking',
        'product_showcase', 'color_grading', 'camera_motion', 'motion_graphics', 'kinetic_typography',
        'voice_isolation', 'noise_removal', 'audio_normalization', 'audio_ducking', 'smart_sfx',
        'auto_caption', 'dynamic_caption', 'keyword_highlight', 'affiliate_script', 'product_pain_point', 'cta_generator', 'auto_thumbnail', 'multi_version',
        'brand_consistency', 'safe_zone_check', 'auto_repair', 'performance_learning'
      ]
    },
    all_50: {
      label: '⚡ Bật Trọn 50 Skills',
      ids: ALL_50.map((s) => s.id)
    }
  };

  function defaultState() {
    return {
      enabled: true,
      activeIds: [...COMBOS.creator_pro.ids],
      learning: { runs: 0, avgQaScore: 0, bestCriticScore: 0, totalAutoRepairs: 0, topGenres: [] },
      updatedAt: 0
    };
  }

  function loadState() {
    try {
      const s = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
      if (s && Array.isArray(s.activeIds)) {
        return { ...defaultState(), ...s, learning: { ...defaultState().learning, ...(s.learning || {}) } };
      }
    } catch (_) {}
    return defaultState();
  }

  let state = loadState();
  let lastAudioAudit = null;
  let lastQaReport = null;
  let syncTimer = null;

  function hasSkill(id) {
    return state.enabled && state.activeIds.includes(id);
  }

  function saveState(syncCloud = true) {
    state.updatedAt = Date.now();
    try { localStorage.setItem(LOCAL_KEY, JSON.stringify(state)); } catch (_) {}
    updateBadges();
    if (syncCloud) {
      clearTimeout(syncTimer);
      syncTimer = setTimeout(() => {
        fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(state)
        }).catch(() => {});
      }, 750);
    }
  }

  async function pullCloudState() {
    try {
      const res = await fetch(`${FIREBASE_BASE}/${SYNC_NODE}.json`);
      if (!res.ok) return;
      const remote = await res.json();
      if (remote && Array.isArray(remote.activeIds) && Number(remote.updatedAt || 0) > Number(state.updatedAt || 0)) {
        state = { ...defaultState(), ...remote, learning: { ...defaultState().learning, ...(remote.learning || {}) } };
        localStorage.setItem(LOCAL_KEY, JSON.stringify(state));
        syncModalUI();
      }
    } catch (_) {}
  }

  // ================= 1. WEBAUDIO DSP THẬT (NOISE REMOVAL + VOICE ISOLATION + AUDIO NORMALIZATION) =================
  function installVoiceDspHook() {
    if (window.__acPro50DspInstalled) return;
    window.__acPro50DspInstalled = true;

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx || !AudioCtx.prototype) return;

    const origCreateMES = AudioCtx.prototype.createMediaElementSource;
    AudioCtx.prototype.createMediaElementSource = function (mediaEl) {
      const srcNode = origCreateMES.apply(this, arguments);
      // Chỉ áp chuỗi lọc giọng cho thẻ <video> (giọng nói gốc), không làm biến dạng nhạc nền <audio>
      if (!mediaEl || mediaEl.tagName !== 'VIDEO') return srcNode;

      const useNoise = hasSkill('noise_removal');
      const useVoice = hasSkill('voice_isolation');
      const useNorm = hasSkill('audio_normalization');
      if (!useNoise && !useVoice && !useNorm) return srcNode;

      try {
        const ctx = this;
        const nodes = [];
        if (useNoise) {
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass'; hp.frequency.value = 90; hp.Q.value = 0.7;
          nodes.push(hp);
        }
        if (useVoice) {
          const eq = ctx.createBiquadFilter();
          eq.type = 'peaking'; eq.frequency.value = 3000; eq.Q.value = 1.1; eq.gain.value = 3.2;
          nodes.push(eq);
        }
        if (useNorm) {
          const comp = ctx.createDynamicsCompressor();
          comp.threshold.value = -20; comp.knee.value = 24; comp.ratio.value = 4;
          comp.attack.value = 0.005; comp.release.value = 0.18;
          nodes.push(comp);
        }

        if (nodes.length) {
          let tail = srcNode;
          nodes.forEach((n) => { tail.connect(n); tail = n; });
          const origConnect = srcNode.connect.bind(srcNode);
          srcNode.connect = function (dest) {
            if (dest === nodes[0]) return origConnect(dest);
            return tail.connect.apply(tail, arguments);
          };
        }
      } catch (_) {}
      return srcNode;
    };
  }

  // ================= 2. AUDIO QUALITY CHECK THẬT TRÊN FILE GỐC =================
  async function runAudioQualityCheck(file) {
    if (!file || !hasSkill('audio_quality_check')) return;
    try {
      const buf = await file.arrayBuffer();
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      const ctx = new AudioCtx();
      const dec = await ctx.decodeAudioData(buf.slice(0));
      const ch = dec.getChannelData(0);
      let sumSq = 0, peak = 0, clipped = 0;
      const step = Math.max(1, Math.floor(ch.length / 180000));
      let count = 0;
      for (let i = 0; i < ch.length; i += step) {
        const a = Math.abs(ch[i]);
        sumSq += ch[i] * ch[i];
        if (a > peak) peak = a;
        if (a >= 0.985) clipped++;
        count++;
      }
      ctx.close().catch(() => {});
      const rmsDb = Number((20 * Math.log10(Math.max(1e-5, Math.sqrt(sumSq / Math.max(1, count))))).toFixed(1));
      const clipPct = Number(((clipped / Math.max(1, count)) * 100).toFixed(2));
      const status = clipPct > 1.2 ? 'Bị rè/vỡ đỉnh (cần hạ gain)' : rmsDb < -28 ? 'Giọng hơi nhỏ (đã bật Normalization)' : 'Âm lượng rõ chuẩn ✓';
      lastAudioAudit = { rmsDb, peak: Number(peak.toFixed(2)), clipPct, status };
      renderQaSummaryInModal();
    } catch (_) {}
  }

  // ================= 3. KIỂM DUYỆT QA TỰ ĐỘNG + AUTO-REPAIR (KHÔNG PHÁ MỐC CẮT ĐẦU/CUỐI) =================
  function pickKeywordFromSentence(text) {
    const stop = new Set(['là', 'và', 'của', 'thì', 'mà', 'này', 'kia', 'cho', 'với', 'một', 'các', 'những', 'rất', 'được', 'trong', 'như', 'khi', 'tôi', 'em', 'anh', 'chị', 'bạn', 'người', 'mọi', 'luôn', 'nha', 'nhé']);
    const words = String(text || '').replace(/[.,!?;:()"]/g, '').split(/\s+/).filter(Boolean);
    const numWord = words.find((w) => /\d/.test(w));
    if (numWord) return numWord;
    const candidates = words.filter((w) => w.length >= 4 && !stop.has(w.toLowerCase()));
    candidates.sort((a, b) => b.length - a.length);
    return candidates[0] || words[0] || '';
  }

  function runQualityAuditAndRepair(plan, hintText = '') {
    if (!plan || typeof plan !== 'object') return null;
    const checks = [];
    const repairs = [];
    let score = 100;

    // 1. Visual Quality Check
    if (hasSkill('visual_quality_check') || hasSkill('auto_repair')) {
      const segs = Array.isArray(plan.segments) ? plan.segments : [];
      let zoomFixed = 0, focalFixed = 0;
      segs.forEach((s) => {
        if ((Number(s.zoomTo) || 1) > 1.12) {
          score -= 3;
          if (hasSkill('auto_repair')) { s.zoomTo = 1.06; zoomFixed++; }
        }
        if ((Number(s.focalX) < 0.15 || Number(s.focalX) > 0.85) || (Number(s.focalY) < 0.15 || Number(s.focalY) > 0.85)) {
          score -= 2;
          if (hasSkill('auto_repair')) { s.focalX = 0.5; s.focalY = 0.45; focalFixed++; }
        }
      });
      if (zoomFixed) repairs.push(`Giảm zoom vỡ nét ở ${zoomFixed} cảnh`);
      if (focalFixed) repairs.push(`Căn lại tiêu điểm ở ${focalFixed} cảnh`);
      checks.push(`Visual: ${segs.length} cảnh`);
    }

    // 2. Caption Quality Check & Keyword Highlight
    if (hasSkill('caption_quality_check') || hasSkill('keyword_highlight') || hasSkill('auto_repair')) {
      const subs = Array.isArray(plan.subtitles) ? plan.subtitles : [];
      let overlapFix = 0, hlAdded = 0;
      for (let i = 0; i < subs.length; i++) {
        const s = subs[i];
        if (hasSkill('keyword_highlight') && (!s.highlight || !String(s.highlight).trim())) {
          s.highlight = pickKeywordFromSentence(s.text);
          if (s.highlight) hlAdded++;
        }
        if (i > 0 && Number(s.startSec) < Number(subs[i - 1].endSec) - 0.01) {
          score -= 2;
          if (hasSkill('auto_repair')) {
            subs[i - 1].endSec = Number(Math.max(Number(subs[i - 1].startSec) + 0.22, Number(s.startSec) - 0.02).toFixed(2));
            overlapFix++;
          }
        }
      }
      if (overlapFix) repairs.push(`Gỡ chồng lấn ${overlapFix} mốc phụ đề`);
      if (hlAdded) repairs.push(`Tự tô sáng từ khóa ${hlAdded} câu`);
      checks.push(`Captions: ${subs.length} câu`);
    }

    // 3. Safe Zone Check
    if (hasSkill('safe_zone_check') && Array.isArray(plan.stickers)) {
      let safeFix = 0;
      plan.stickers.forEach((st) => {
        if (st.position === 'bottom_right' || st.position === 'bottom_left') {
          score -= 3;
          if (hasSkill('auto_repair')) { st.position = 'top_right'; safeFix++; }
        }
      });
      if (safeFix) repairs.push(`Đẩy ${safeFix} sticker khỏi vùng nút TikTok`);
      checks.push('SafeZone: Chuẩn 9:16');
    }

    // 4. Brand Consistency (Bảo toàn sắc bạc trắng cho sản phẩm bạc xi bạch kim + tên thương hiệu)
    if (hasSkill('brand_consistency') || hasSkill('color_grading') || hasSkill('product_showcase')) {
      const corpus = `${hintText} ${plan.detectedGenre || ''} ${(plan.subtitles || []).map((x) => x.text).join(' ')}`.toLowerCase();
      if (/(bạc|xi bạch kim|bạch kim|lắc tay|nhẫn bạc|trang sức bạc)/i.test(corpus) && plan.lutPreset !== 'silver_platinum') {
        score -= 5;
        if (hasSkill('auto_repair')) {
          plan.lutPreset = 'silver_platinum';
          repairs.push('Khóa màu gốc silver_platinum (giữ sắc bạc xi bạch kim)');
        }
      }
      const brandInp = (document.getElementById('ac-brand-tag')?.value || '').trim();
      if (brandInp && plan.endCard && !plan.endCard.subCta && hasSkill('auto_repair')) {
        plan.endCard.subCta = brandInp;
        repairs.push(`Đồng bộ thương hiệu "${brandInp}" lên EndCard`);
      }
      checks.push(`LUT: ${plan.lutPreset || 'natural_crisp'}`);
    }

    // 5. Gắn đặc tả GPU Post-Process nếu bật các skill GPU-native
    const activeGpu = ALL_50.filter((s) => s.mode === 'gpu' && hasSkill(s.id)).map((s) => s.name);
    if (activeGpu.length) {
      plan.gpuPostSpec = activeGpu;
    }

    score = Math.max(60, Math.min(100, score + (repairs.length ? Math.min(8, repairs.length * 2) : 0)));

    // 6. Performance Learning: ghi nhận lịch sử chất lượng
    if (hasSkill('performance_learning')) {
      const L = state.learning;
      L.runs = (L.runs || 0) + 1;
      L.avgQaScore = Number((((L.avgQaScore || score) * (L.runs - 1) + score) / L.runs).toFixed(1));
      L.totalAutoRepairs = (L.totalAutoRepairs || 0) + repairs.length;
      if (plan.detectedGenre) {
        L.topGenres = [plan.detectedGenre, ...(L.topGenres || []).filter((g) => g !== plan.detectedGenre)].slice(0, 5);
      }
      saveState(true);
    }

    lastQaReport = { score, checks, repairs, at: new Date().toLocaleTimeString('vi-VN') };
    renderQaSummaryInModal();
    return lastQaReport;
  }

  // ================= 4. HỢP ĐỒNG 50 SKILLS & CAN THIỆP FETCH =================
  function build50SkillsContract() {
    if (!state.enabled || !state.activeIds.length) return '';
    const lines = [`[PRO 50-SKILLS PACK — ${state.activeIds.length}/50 KỸ NĂNG ĐANG BẬT]:`];

    SKILL_GROUPS.forEach((grp) => {
      const onItems = grp.items.filter((it) => state.activeIds.includes(it.id));
      if (!onItems.length) return;
      lines.push(`- ${grp.title}: ${onItems.map((x) => x.name).join(', ')}.`);
    });

    if (hasSkill('affiliate_script') || hasSkill('product_pain_point') || hasSkill('cta_generator')) {
      lines.push('- Kịch bản chuyển đổi: Nhấn rõ nỗi đau khách hàng, bằng chứng sản phẩm và CTA chốt đơn an toàn chính sách.');
    }
    if (hasSkill('retention_optimizer') || hasSkill('pattern_interrupt')) {
      lines.push('- Tối ưu giữ chân: Thay đổi điểm nhấn thị giác mỗi 5–7s nhưng giữ nguyên 100% câu nói thật & đầu/cuối nguyên bản.');
    }
    if (lastAudioAudit && hasSkill('audio_quality_check')) {
      lines.push(`- [Audio Quality Check]: RMS ${lastAudioAudit.rmsDb} dB, Clipping ${lastAudioAudit.clipPct}% (${lastAudioAudit.status}).`);
    }
    if (hasSkill('performance_learning') && state.learning.runs > 0) {
      lines.push(`- [Performance Learning]: Đã học qua ${state.learning.runs} phiên dựng (Điểm QA TB ${state.learning.avgQaScore}/100${state.learning.bestCriticScore ? `, Viral cao nhất ${state.learning.bestCriticScore}đ` : ''}).`);
    }
    return lines.join('\n');
  }

  function installFetchPipeline() {
    if (window.__acPro50FetchHooked) return;
    window.__acPro50FetchHooked = true;

    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (!isProxyPost || !state.enabled) return prevFetch(input, init);

      let payload = null;
      try { payload = JSON.parse(init.body); } catch (_) { return prevFetch(input, init); }

      const editActions = ['auto_scan_and_edit', 'motion_director_plan', 'viral_critic', 'generate_ab_hooks'];
      if (payload && editActions.includes(payload.action)) {
        const contract = build50SkillsContract();
        if (contract) {
          payload.userHint = payload.userHint ? `${payload.userHint}\n\n${contract}` : contract;
          const names = ALL_50.filter((s) => state.activeIds.includes(s.id)).map((s) => s.name);
          payload.activeSkills = Array.from(new Set([...(Array.isArray(payload.activeSkills) ? payload.activeSkills : []), ...names]));
          init = { ...init, body: JSON.stringify(payload) };
        }
      }

      const res = await prevFetch(input, init);
      if (!res.ok) return res;

      try {
        const data = await res.clone().json();
        // Ghi nhận điểm Viral Critic vào Performance Learning
        if (payload?.action === 'viral_critic' && data?.critic?.score && hasSkill('performance_learning')) {
          const sc = Number(data.critic.score) || 0;
          if (sc > (state.learning.bestCriticScore || 0)) {
            state.learning.bestCriticScore = sc;
            saveState(true);
          }
          return res;
        }

        // Chạy QA Audit & Auto-Repair không phá vỡ mốc cắt/phụ đề thật
        if (data && data.plan && ['auto_scan_and_edit', 'motion_director_plan'].includes(payload?.action)) {
          const qa = runQualityAuditAndRepair(data.plan, payload.userHint || '');
          if (qa) {
            data.qaReport = qa;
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

  // ================= 5. GIAO DIỆN QUẢN LÝ 50 PRO SKILLS + BẢNG ĐIỂM QA =================
  function updateBadges() {
    const cnt = state.enabled ? state.activeIds.length : 0;
    const btn = document.getElementById('ac50-head-btn');
    if (btn) btn.textContent = `⚡ ${cnt}/50 Pro`;
    const lbl = document.getElementById('ac50-cnt-lbl');
    if (lbl) lbl.textContent = `${cnt}/50 kỹ năng đang bật • DSP Giọng: ${hasSkill('noise_removal') || hasSkill('voice_isolation') ? 'BẬT' : 'TẮT'} • QA Auto-Repair: ${hasSkill('auto_repair') ? 'BẬT' : 'TẮT'}`;
  }

  function renderQaSummaryInModal() {
    const box = document.getElementById('ac50-qa-box');
    if (!box) return;
    const L = state.learning;
    const audioLine = lastAudioAudit
      ? `🎙️ <b>Audio Check:</b> ${lastAudioAudit.rmsDb} dB • Clip ${lastAudioAudit.clipPct}% (${lastAudioAudit.status})`
      : '🎙️ <b>Audio Check:</b> Tự đo khi bạn nạp video gốc ở Bước 1.';
    const qaLine = lastQaReport
      ? `✅ <b>QA gần nhất (${lastQaReport.at}):</b> <span style="color:#4ade80;font-weight:800;">${lastQaReport.score}/100</span> • ${lastQaReport.checks.join(' | ')}${lastQaReport.repairs.length ? `<br/>🛠️ <b>Auto-Repair:</b> ${lastQaReport.repairs.join(' • ')}` : ''}`
      : '🛡️ <b>Auto-Repair & QA:</b> Sẵn sàng tự kiểm duyệt & sửa lỗi mỗi khi AI dựng xong.';
    const learnLine = `📈 <b>Performance Learning:</b> ${L.runs || 0} phiên • QA TB: ${L.avgQaScore || 0}/100 • Đã tự sửa: ${L.totalAutoRepairs || 0} lỗi${L.bestCriticScore ? ` • Viral cao nhất: ${L.bestCriticScore}đ` : ''}`;
    box.innerHTML = `${audioLine}<br/>${qaLine}<br/>${learnLine}`;
  }

  function syncModalUI() {
    const m = document.getElementById('ac50-master');
    if (m) m.checked = state.enabled;
    document.querySelectorAll('[data-pro50-id]').forEach((cb) => {
      cb.checked = state.activeIds.includes(cb.getAttribute('data-pro50-id'));
      const lbl = cb.closest('label');
      if (lbl) {
        lbl.style.borderColor = cb.checked ? '#fbbf24' : '#23304d';
        lbl.style.background = cb.checked ? 'rgba(251,191,36,0.12)' : '#0a1020';
      }
    });
    updateBadges();
    renderQaSummaryInModal();
  }

  function openModal() {
    let modal = document.getElementById('ac50-modal');
    if (modal) { modal.style.display = 'flex'; syncModalUI(); return; }

    const modeBadge = (m) => m === 'real'
      ? '<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#064e3b;color:#6ee7b7;">LIVE</span>'
      : m === 'gpu'
        ? '<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#3b0764;color:#e9d5ff;">SPEC</span>'
        : '<span style="font-size:9px;padding:1px 4px;border-radius:4px;background:#1e3a8a;color:#93c5fd;">AI</span>';

    modal = document.createElement('div');
    modal.id = 'ac50-modal';
    modal.style.cssText = 'position:fixed; inset:0; z-index:10060; background:rgba(3,7,18,0.84); backdrop-filter:blur(6px); display:flex; align-items:center; justify-content:center; padding:12px; font-family:system-ui,sans-serif; color:#f1f5f9;';
    modal.innerHTML = `
      <div style="width:800px; max-width:97vw; max-height:91vh; background:#0b1224; border:1.5px solid #f59e0b; border-radius:16px; display:flex; flex-direction:column; overflow:hidden; box-shadow:0 24px 80px rgba(0,0,0,0.88);">
        <div style="padding:12px 16px; border-bottom:1px solid #1e293b; display:flex; justify-content:space-between; align-items:center; gap:8px; background:#0f172a;">
          <div>
            <div style="font-size:15px; font-weight:900; color:#fbbf24;">⚡ BỘ 50 PRO VIDEO SKILLS + DSP GIỌNG + AUTO-QA</div>
            <div id="ac50-cnt-lbl" style="font-size:11px; color:#4ade80; font-weight:700;"></div>
          </div>
          <div style="display:flex; align-items:center; gap:8px;">
            <label style="font-size:11.5px; color:#fde047; font-weight:700; display:flex; align-items:center; gap:5px; cursor:pointer;">
              <input type="checkbox" id="ac50-master" ${state.enabled ? 'checked' : ''} /> Kích hoạt
            </label>
            <button type="button" id="ac50-close" style="border:none; background:#334155; color:#fff; border-radius:8px; padding:6px 11px; font-weight:800; cursor:pointer;">✕ Đóng</button>
          </div>
        </div>

        <div style="padding:12px 16px; overflow-y:auto; flex:1;">
          <div style="display:flex; gap:6px; flex-wrap:wrap; margin-bottom:10px; align-items:center;">
            ${Object.entries(COMBOS).map(([k, v]) => `
              <button type="button" data-pro50-combo="${k}" style="border:1px solid #d97706; background:#451a03; color:#fde68a; border-radius:999px; padding:5px 11px; font-size:11px; font-weight:700; cursor:pointer;">${v.label}</button>
            `).join('')}
            <button type="button" id="ac50-clear" style="border:1px solid #475569; background:#1e293b; color:#cbd5e1; border-radius:999px; padding:5px 10px; font-size:11px; font-weight:700; cursor:pointer;">Tắt hết</button>
            <input id="ac50-search" placeholder="🔎 Lọc nhanh trong 50 skills..." style="margin-left:auto; background:#090f1d; border:1px solid #334155; color:#f8fafc; border-radius:999px; padding:5px 11px; font-size:11px; width:190px; outline:none;" />
          </div>

          <div id="ac50-qa-box" style="background:#091426; border:1px solid #0284c7; border-radius:10px; padding:8px 11px; margin-bottom:12px; font-size:11px; line-height:1.55; color:#cbd5e1;"></div>

          ${SKILL_GROUPS.map((g) => `
            <div class="ac50-grp" style="margin-bottom:12px;">
              <div style="font-size:11px; font-weight:800; color:${g.color}; margin-bottom:6px; text-transform:uppercase;">${g.title}</div>
              <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(180px, 1fr)); gap:6px;">
                ${g.items.map((it) => `
                  <label class="ac50-chip" data-name="${it.name.toLowerCase()}" style="display:flex; align-items:center; justify-content:space-between; gap:5px; padding:6px 8px; border-radius:8px; border:1px solid #23304d; background:#0a1020; font-size:11px; font-weight:700; cursor:pointer;" title="${it.rule}">
                    <span style="display:flex; align-items:center; gap:5px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                      <input type="checkbox" data-pro50-id="${it.id}" />
                      <span>${it.name}</span>
                    </span>
                    ${modeBadge(it.mode)}
                  </label>
                `).join('')}
              </div>
            </div>
          `).join('')}
        </div>
      </div>
    `;
    document.body.appendChild(modal);

    modal.onclick = (e) => { if (e.target === modal) modal.style.display = 'none'; };
    document.getElementById('ac50-close').onclick = () => { modal.style.display = 'none'; };
    document.getElementById('ac50-master').onchange = (e) => { state.enabled = e.target.checked; saveState(true); };
    document.getElementById('ac50-clear').onclick = () => { state.activeIds = []; syncModalUI(); saveState(true); };

    modal.querySelectorAll('[data-pro50-combo]').forEach((b) => {
      b.onclick = () => {
        const c = COMBOS[b.getAttribute('data-pro50-combo')];
        if (!c) return;
        state.enabled = true;
        state.activeIds = [...c.ids];
        syncModalUI();
        saveState(true);
      };
    });

    modal.querySelectorAll('[data-pro50-id]').forEach((cb) => {
      cb.onchange = () => {
        const id = cb.getAttribute('data-pro50-id');
        if (cb.checked && !state.activeIds.includes(id)) state.activeIds.push(id);
        if (!cb.checked) state.activeIds = state.activeIds.filter((x) => x !== id);
        syncModalUI();
        saveState(true);
      };
    });

    document.getElementById('ac50-search').oninput = (e) => {
      const q = e.target.value.trim().toLowerCase();
      modal.querySelectorAll('.ac50-chip').forEach((chip) => {
        chip.style.display = !q || chip.getAttribute('data-name').includes(q) ? 'flex' : 'none';
      });
    };

    syncModalUI();
  }

  function mountTriggerButton() {
    const head = document.querySelector('#ac-pro-drawer .acp-head');
    if (!head || document.getElementById('ac50-head-btn')) return false;
    const btnGroup = head.lastElementChild;
    if (!btnGroup) return false;

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.id = 'ac50-head-btn';
    btn.className = 'acp-btn';
    btn.title = 'Mở bộ 50 Pro Video Skills + WebAudio DSP + Auto-QA & Performance Learning';
    btn.style.cssText = 'background:linear-gradient(135deg,#d97706,#db2777); border:1px solid #fde047; padding:6px 8px; font-size:11px; font-weight:800;';
    btn.onclick = openModal;

    const hubBtn = document.getElementById('acash-head-btn');
    if (hubBtn) hubBtn.insertAdjacentElement('afterend', btn);
    else btnGroup.prepend(btn);

    updateBadges();
    pullCloudState();
    return true;
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.type !== 'file') return;
    if ((t.id === 'ac-raw-input' || t.id === 'rawVideoInput') && t.files?.[0]) {
      setTimeout(() => runAudioQualityCheck(t.files[0]), 600);
    }
  }, true);

  installVoiceDspHook();
  installFetchPipeline();

  let tries = 0;
  const boot = setInterval(() => {
    if (mountTriggerButton() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
