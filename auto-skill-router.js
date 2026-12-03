/**
 * AutoCut Studio AI — Patch #18: Zero-Config Commercial Auto-Skill Router
 * Người dùng chỉ cần thả video thô hoặc gõ prompt -> tự nhận diện dạng video & mục đích ->
 * tự động kích hoạt đồng bộ đúng bộ Skills trên cả Agent Hub (20), Pro Pack (50), VFX WebGL, Motion & Captions.
 * CÁCH LY 100%: Không sửa các tệp lõi hay phá vỡ Phần 1–4.
 */
(function () {
  'use strict';

  const PREF_KEY = 'autocut_auto_skill_router_v1';

  const PROFILES = {
    talking_expert: {
      id: 'talking_expert',
      name: '🎤 Chia Sẻ Chuyên Gia & Kể Chuyện',
      desc: 'Tối ưu giữ nguyên lời nói thật, lọc tạp âm giọng, phụ đề Karaoke khớp khẩu hình và thẻ Motion minh họa.',
      reasoningMode: 'deep_director',
      textStyle: 'hormozi',
      captionStyle: 'hormozi_pop',
      karaoke: true,
      realSpeechLock: true,
      preserveEdges: true,
      motionPreset: 'below_subs',
      agentSkills: [
        'firered_openstoryline', 'claude_95_skills', 'chengfeng_videocut', 'remotion_skills',
        'ai_director', 'video_understanding', 'highlight_detection', 'hook_generator', 'storytelling', 'emotion_analysis'
      ],
      pro50Skills: [
        'smart_cut', 'silence_removal', 'filler_removal', 'smart_transition', 'auto_reframe',
        'kinetic_typography', 'motion_graphics', 'camera_motion',
        'speech_recognition', 'word_alignment', 'voice_isolation', 'noise_removal', 'audio_normalization', 'audio_ducking',
        'auto_caption', 'dynamic_caption', 'keyword_highlight', 'retention_optimizer', 'pattern_interrupt',
        'visual_quality_check', 'audio_quality_check', 'caption_quality_check', 'safe_zone_check', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: false, parallax3d: false },
      directive: 'MỤC TIÊU: Video người nói chia sẻ giá trị. Giữ mạch kể liền lạc, bảo tồn trọn vẹn câu mở đầu/kết thúc, dùng Motion Infographic tóm tắt số liệu & so sánh thật.'
    },
    sales_affiliate: {
      id: 'sales_affiliate',
      name: '🛒 Bán Hàng, Review & Affiliate Chốt Đơn',
      desc: 'Đẩy mạnh Hook 3 giây đánh nỗi đau, nêu điểm nổi bật sản phẩm, CTA chốt đơn an toàn chính sách.',
      reasoningMode: 'sales_converter',
      textStyle: 'hormozi',
      captionStyle: 'opus_pill',
      karaoke: true,
      realSpeechLock: true,
      preserveEdges: true,
      motionPreset: 'below_subs',
      agentSkills: [
        'hyperframes_heygen', 'remotion_skills', 'hermes_video', 'claude_95_skills',
        'video_studio', 'ai_director', 'video_understanding', 'product_recognition', 'hook_generator', 'highlight_detection', 'smart_broll'
      ],
      pro50Skills: [
        'smart_cut', 'silence_removal', 'filler_removal', 'jump_cut', 'auto_reframe', 'motion_tracking',
        'product_showcase', 'color_grading', 'kinetic_typography', 'motion_graphics', 'camera_motion',
        'speech_recognition', 'word_alignment', 'voice_isolation', 'noise_removal', 'audio_normalization', 'audio_ducking', 'smart_sfx',
        'auto_caption', 'dynamic_caption', 'keyword_highlight', 'retention_optimizer', 'pattern_interrupt',
        'affiliate_script', 'product_pain_point', 'cta_generator', 'auto_thumbnail', 'multi_version',
        'safe_zone_check', 'brand_consistency', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: false, parallax3d: false },
      directive: 'MỤC TIÊU: Video bán hàng / Affiliate. Tập trung đánh trúng nỗi đau, làm nổi bật ưu điểm sản phẩm và chốt CTA rõ ràng, tuân thủ chính sách TikTok/Shopee.'
    },
    jewelry_luxury: {
      id: 'jewelry_luxury',
      name: '💎 Trang Sức Bạc Xi Bạch Kim & Luxury',
      desc: 'Khóa tuyệt đối sắc bạc trắng nguyên bản (silver_platinum), ổn định khung hình sắc nét và bố cục sang trọng.',
      reasoningMode: 'brand_preserve',
      textStyle: 'cinematic_clean',
      captionStyle: 'luxury_silver',
      karaoke: true,
      realSpeechLock: true,
      preserveEdges: true,
      motionPreset: 'below_subs',
      agentSkills: [
        'hyperframes_heygen', 'remotion_skills', 'video_studio', 'ai_director',
        'video_understanding', 'product_recognition', 'scene_detection', 'hook_generator', 'smart_broll'
      ],
      pro50Skills: [
        'smart_cut', 'auto_montage', 'beat_sync', 'smart_transition', 'auto_reframe', 'motion_tracking', 'video_stabilization',
        'product_showcase', 'color_grading', 'camera_motion', 'ai_upscaling', 'motion_graphics', 'kinetic_typography',
        'auto_caption', 'keyword_highlight', 'cta_generator', 'auto_thumbnail',
        'visual_quality_check', 'safe_zone_check', 'brand_consistency', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: true, parallax3d: false },
      directive: 'MỤC TIÊU: Trang sức bạc xi bạch kim / sản phẩm cao cấp. BẮT BUỘC đặt lutPreset="silver_platinum" và designTheme="luxury_silver" để giữ màu bạc trắng nguyên bản, tránh ám vàng.'
    },
    viral_montage_broll: {
      id: 'viral_montage_broll',
      name: '🔥 Montage Nhịp Nhanh, B-Roll & Beat-Sync',
      desc: 'Dành cho video không thoại hoặc quay cận cảnh/biến hình: cắt nhanh theo nhịp trống, ổn định hình & chiều sâu 3D.',
      reasoningMode: 'viral_hook',
      textStyle: 'neon_glow',
      captionStyle: 'neon_viral',
      karaoke: false,
      realSpeechLock: false,
      preserveEdges: false,
      motionPreset: 'top_header',
      agentSkills: [
        'openmontage', 'hyperframes_heygen', 'remotion_skills', 'hermes_video', 'agents_video_skills',
        'video_studio', 'ai_director', 'scene_detection', 'highlight_detection', 'hook_generator', 'smart_broll'
      ],
      pro50Skills: [
        'smart_cut', 'auto_montage', 'beat_sync', 'jump_cut', 'smart_transition', 'auto_reframe', 'motion_tracking', 'video_stabilization',
        'color_grading', 'speed_ramp', 'parallax', 'camera_motion', 'ai_upscaling', 'frame_interpolation',
        'smart_sfx', 'audio_beat_detection', 'retention_optimizer', 'pattern_interrupt', 'auto_thumbnail',
        'visual_quality_check', 'safe_zone_check', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: true, parallax3d: true },
      directive: 'MỤC TIÊU: Video hình ảnh / Montage nhịp nhanh không thoại. Ưu tiên nhịp cắt dứt khoát theo Beat-Sync, không tự bịa lời thoại vào phụ đề.'
    },
    cinematic_story: {
      id: 'cinematic_story',
      name: '🎬 Vlog Điện Ảnh & Kể Chuyện Cảm Xúc',
      desc: 'Chuyển cảnh cực êm, màu điện ảnh ấm sâu, phụ đề tối giản Apple Clean giữ trọn mạch cảm xúc.',
      reasoningMode: 'storyteller',
      textStyle: 'cinematic_clean',
      captionStyle: 'apple_minimal',
      karaoke: true,
      realSpeechLock: true,
      preserveEdges: true,
      motionPreset: 'below_subs',
      agentSkills: [
        'firered_openstoryline', 'remotion_skills', 'openmontage',
        'ai_director', 'video_understanding', 'scene_detection', 'storytelling', 'emotion_analysis', 'smart_broll'
      ],
      pro50Skills: [
        'smart_cut', 'smart_transition', 'auto_reframe', 'video_stabilization', 'color_grading', 'camera_motion',
        'speech_recognition', 'word_alignment', 'voice_isolation', 'noise_removal', 'audio_normalization', 'audio_ducking',
        'auto_caption', 'visual_quality_check', 'audio_quality_check', 'caption_quality_check', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: true, parallax3d: false },
      directive: 'MỤC TIÊU: Vlog điện ảnh / Kể chuyện cảm xúc. Nhịp dựng khoan thai, ưu tiên giữ cảm xúc giọng nói và chuyển động máy mượt.'
    },
    reference_clone: {
      id: 'reference_clone',
      name: '🎨 Nhân Bản Phong Cách Theo Video Mẫu',
      desc: 'Học bảng màu, nhịp cắt và bố cục trực tiếp từ video/ảnh mẫu tham chiếu.',
      reasoningMode: 'deep_director',
      textStyle: 'hormozi',
      captionStyle: 'hormozi_pop',
      karaoke: true,
      realSpeechLock: true,
      preserveEdges: true,
      motionPreset: 'below_subs',
      agentSkills: [
        'openmontage', 'hyperframes_heygen', 'agents_video_skills', 'openchatcut', 'remotion_skills',
        'reference_analysis', 'scene_detection', 'video_understanding', 'ai_director', 'smart_broll'
      ],
      pro50Skills: [
        'smart_cut', 'auto_montage', 'smart_transition', 'auto_reframe', 'color_grading',
        'motion_graphics', 'kinetic_typography', 'camera_motion',
        'auto_caption', 'dynamic_caption', 'visual_quality_check', 'safe_zone_check', 'auto_repair', 'performance_learning'
      ],
      vfx: { hdClarity: true, fps60: true, stabilize: false, parallax3d: false },
      directive: 'MỤC TIÊU: Học sát phong cách màu sắc, bố cục và nhịp dựng từ tệp mẫu tham chiếu.'
    }
  };

  function loadCfg() {
    try {
      const s = JSON.parse(localStorage.getItem(PREF_KEY) || 'null');
      if (s && typeof s === 'object') return { autoMode: true, manualOverride: 'auto', ...s };
    } catch (_) {}
    return { autoMode: true, manualOverride: 'auto' };
  }

  let cfg = loadCfg();
  let lastSignals = { fileName: '', durationSec: 0, speechCount: null, transcriptText: '', hasRef: false };
  let activeProfile = PROFILES.talking_expert;
  let lastReason = 'Chế độ mặc định — sẽ tự nhận diện ngay khi bạn thả video hoặc gõ prompt.';
  let promptDebounce = null;

  function saveCfg() {
    try { localStorage.setItem(PREF_KEY, JSON.stringify(cfg)); } catch (_) {}
  }

  function fileKey(f) {
    return f ? `${f.name}:${f.size}:${f.lastModified || 0}` : '';
  }

  // ================= 1. BỘ PHÂN LOẠI THỂ LOẠI VIDEO & Ý ĐỊNH NGƯỜI DÙNG =================
  function detectProfileAndVfx() {
    const prompt = (document.getElementById('ac-auto-hint')?.value || '').trim();
    const brand = (document.getElementById('ac-brand-tag')?.value || '').trim();
    const corpus = `${prompt} ${brand} ${lastSignals.fileName} ${lastSignals.transcriptText}`.toLowerCase();

    const promptVfx = {
      bgMode: /(tách nền|đổi nền|phông studio|xóa nền)/i.test(prompt)
        ? 'studio'
        : /(xóa phông|mờ nền|bokeh|mờ hậu cảnh)/i.test(prompt)
          ? 'blur'
          : null,
      parallax3d: /(3d|parallax|chiều sâu)/i.test(prompt) ? true : null,
      stabilize: /(chống rung|ổn định|đỡ rung)/i.test(prompt) ? true : null
    };

    if (cfg.manualOverride && cfg.manualOverride !== 'auto' && PROFILES[cfg.manualOverride]) {
      return {
        profile: PROFILES[cfg.manualOverride],
        reason: 'Đang dùng hồ sơ Skill bạn chọn thủ công.',
        promptVfx
      };
    }

    // 1. Ưu tiên nhận diện theo Video/Ảnh mẫu tham chiếu
    if (lastSignals.hasRef || /(giống video mẫu|theo video mẫu|theo mẫu|nhân bản style|tham chiếu|reference)/i.test(prompt)) {
      return {
        profile: PROFILES.reference_clone,
        reason: 'Phát hiện tệp mẫu tham chiếu / yêu cầu học theo video mẫu.',
        promptVfx
      };
    }

    // 2. Trang sức Bạc xi bạch kim / Hàng Luxury (ưu tiên bảo toàn màu gốc tuyệt đối)
    if (/(bạc|xi bạch kim|bạch kim|lắc tay|nhẫn|dây chuyền|bông tai|khuyên tai|trang sức|kim cương|đá quý|luxury)/i.test(corpus)) {
      const noSpeech = lastSignals.speechCount === 0;
      const prof = {
        ...PROFILES.jewelry_luxury,
        karaoke: !noSpeech,
        realSpeechLock: !noSpeech
      };
      return {
        profile: prof,
        reason: noSpeech
          ? 'Nhận diện video quay sản phẩm Trang sức Bạc / Luxury (không thoại) — đã khóa chuẩn màu bạc xi bạch kim.'
          : 'Nhận diện chủ đề Trang sức Bạc / Luxury — tự khóa màu bạc xi bạch kim & bộ Skill Product Showcase.',
        promptVfx
      };
    }

    // 3. Bán hàng / Affiliate / Review chốt đơn
    if (/(bán hàng|chốt đơn|affiliate|giỏ hàng|tiktok shop|shopee|giảm giá|ưu đãi|khuyến mãi|mua ngay|đặt ngay|mỹ phẩm|skincare|son|quần áo|thời trang|đập hộp|unboxing|review sản phẩm)/i.test(corpus)) {
      return {
        profile: PROFILES.sales_affiliate,
        reason: 'Nhận diện mục tiêu Bán hàng / Affiliate — tự bật bộ Skill Hook 3s, Nỗi đau, CTA & Chốt đơn.',
        promptVfx
      };
    }

    // 4. Vlog điện ảnh / Kể chuyện cảm xúc
    if (/(điện ảnh|cinematic|sâu lắng|nhẹ nhàng|chữa lành|healing|tâm trạng|phim ngắn|vlog ấm|chậm rãi)/i.test(prompt)) {
      return {
        profile: PROFILES.cinematic_story,
        reason: 'Nhận diện phong cách Điện ảnh / Cảm xúc — tự bật FireRed Storyline, Apple Clean & ổn định khung hình.',
        promptVfx
      };
    }

    // 5. Video không thoại hoặc yêu cầu Montage / Beat-Sync / Ẩm thực / Du lịch
    const isMontageKeyword = /(montage|beat|giật giật|biến hình|du lịch|travel|ẩm thực|đồ ăn|cà phê|coffee|bất động sản|nhà đẹp|ô tô|xe hơi|highlight nhanh|b-roll)/i.test(corpus);
    if (lastSignals.speechCount === 0 || (isMontageKeyword && !lastSignals.speechCount)) {
      return {
        profile: PROFILES.viral_montage_broll,
        reason: lastSignals.speechCount === 0
          ? 'Quét thấy video không có lời thoại — tự chuyển sang bộ Skill Montage, Beat-Sync, Speed Ramp & 3D.'
          : 'Nhận diện dạng video Montage / Hình ảnh — tự bật bộ Skill Cắt nhanh, Chống rung & Beat-Sync.',
        promptVfx
      };
    }

    // 6. Video có lời thoại chia sẻ / chuyên gia / kể chuyện (mặc định an toàn nhất cho Talking-Head)
    const hasSpeech = Number(lastSignals.speechCount) > 0;
    return {
      profile: PROFILES.talking_expert,
      reason: hasSpeech
        ? `Quét thấy ${lastSignals.speechCount} câu thoại thật — tự bật bộ Skill Kể chuyện, Lọc giọng, Khóa phụ đề & Motion v3.1.`
        : 'Nhận diện dạng Video Thoại / Chia sẻ — tự bật bộ Skill Kể chuyện, Phụ đề lời thật & Motion Cinema.',
      promptVfx
    };
  }

  // ================= 2. ĐỒNG BỘ TRỰC TIẾP SANG TẤT CẢ MODULE (KHÔNG GÂY NHÁY GIAO DIỆN) =================
  function ensureModalReadySilently(headBtnId, modalId) {
    let modal = document.getElementById(modalId);
    if (modal) return modal;
    const btn = document.getElementById(headBtnId);
    if (!btn) return null;
    btn.click();
    modal = document.getElementById(modalId);
    if (modal) modal.style.display = 'none';
    return modal;
  }

  function syncCheckboxGroup(modal, attr, targetIds) {
    if (!modal) return;
    const set = new Set(targetIds || []);
    modal.querySelectorAll(`[${attr}]`).forEach((cb) => {
      const shouldOn = set.has(cb.getAttribute(attr));
      if (cb.checked !== shouldOn) {
        cb.checked = shouldOn;
        cb.dispatchEvent(new Event('change', { bubbles: true }));
      }
    });
  }

  function setInputVal(id, val, isCheck = false) {
    const el = document.getElementById(id);
    if (!el) return;
    if (isCheck) {
      if (el.checked !== Boolean(val)) {
        el.checked = Boolean(val);
        el.dispatchEvent(new Event('change', { bubbles: true }));
      }
    } else if (val !== undefined && val !== null && String(el.value) !== String(val)) {
      el.value = String(val);
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
  }

  function applyRoutedProfile(result) {
    if (!result || !result.profile) return;
    const p = result.profile;
    const pv = result.promptVfx || {};
    activeProfile = p;
    lastReason = result.reason || '';

    // 1. Core Editor (Chế độ đạo diễn & kiểu chữ)
    setInputVal('ac-reasoning-mode', p.reasoningMode);
    setInputVal('ac-text-style-pref', p.textStyle);

    // 2. Phụ đề Karaoke, Khóa lời nói thật, Cắt liền mạch & Motion v3.1
    setInputVal('accb-kar-chk', p.karaoke, true);
    setInputVal('accb-style-sel', p.captionStyle);
    setInputVal('acrsl-chk', p.realSpeechLock, true);
    setInputVal('acscf-en', true, true);
    setInputVal('acscf-edges', p.preserveEdges, true);
    setInputVal('acmlf-cinema', true, true);
    setInputVal('acmlf-enrich', p.karaoke, true);
    setInputVal('acmlf-preset', p.motionPreset);

    // 3. Đồng bộ live 20 AI Agent Skills Hub
    const ashModal = ensureModalReadySilently('acash-head-btn', 'acash-modal');
    if (ashModal) {
      setInputVal('acash-master-en', true, true);
      syncCheckboxGroup(ashModal, 'data-ash-skill', p.agentSkills);
    }

    // 4. Đồng bộ live 50 Pro Skills Pack
    const p50Modal = ensureModalReadySilently('ac50-head-btn', 'ac50-modal');
    if (p50Modal) {
      setInputVal('ac50-master', true, true);
      syncCheckboxGroup(p50Modal, 'data-pro50-id', p.pro50Skills);
    }

    // 5. Đồng bộ live Web Pro VFX (chỉ bật tách nền/xóa phông khi prompt thực sự yêu cầu)
    const vfxModal = ensureModalReadySilently('acvfx-head-btn', 'acvfx-modal');
    if (vfxModal) {
      setInputVal('acvfx-hd', p.vfx.hdClarity, true);
      setInputVal('acvfx-fps60', p.vfx.fps60, true);
      setInputVal('acvfx-stab', pv.stabilize !== null ? pv.stabilize : p.vfx.stabilize, true);
      setInputVal('acvfx-3d', pv.parallax3d !== null ? pv.parallax3d : p.vfx.parallax3d, true);
      if (pv.bgMode !== null) {
        setInputVal('acvfx-bg-mode', pv.bgMode);
      }
    }

    renderRouterBanner();
  }

  function triggerAutoRoute() {
    if (!cfg.autoMode) return;
    applyRoutedProfile(detectProfileAndVfx());
  }

  // ================= 3. LẮNG NGHE VIDEO THÔ, BẢN BÓC BĂNG 16kHz & PROMPT =================
  function inspectUploadedVideo(file) {
    if (!file) return;
    lastSignals.fileName = file.name || '';
    lastSignals.speechCount = null;
    lastSignals.transcriptText = '';

    // 1. Đọc nhanh thông số cơ bản và chạy nhận diện tức thì lần 1
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.preload = 'metadata'; v.muted = true; v.src = url;
    v.onloadedmetadata = () => {
      lastSignals.durationSec = Number((v.duration || 0).toFixed(1));
      URL.revokeObjectURL(url);
      triggerAutoRoute();
    };
    v.onerror = () => { URL.revokeObjectURL(url); triggerAutoRoute(); };

    // 2. Chờ bản bóc băng 16kHz từ turbo-engine.js hoàn tất -> tinh chỉnh lại bộ Skill chuẩn xác 100% theo lời nói thật
    const key = fileKey(file);
    setTimeout(() => {
      const job = window.__acTurboCache?.fileMap?.get(key);
      if (!job) return;
      job.then((res) => {
        if (!res) return;
        const subs = Array.isArray(res.subtitles) ? res.subtitles : [];
        lastSignals.speechCount = subs.length;
        lastSignals.transcriptText = subs.map((s) => s.text).join(' ').slice(0, 600);
        triggerAutoRoute();
      }).catch(() => {});
    }, 650);
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t) return;
    if (t.type === 'file' && (t.id === 'ac-raw-input' || t.id === 'rawVideoInput') && t.files?.[0]) {
      inspectUploadedVideo(t.files[0]);
    } else if (t.type === 'file' && (t.id === 'acash-ref-file' || /ref/i.test(t.id)) && t.files?.[0]) {
      lastSignals.hasRef = true;
      triggerAutoRoute();
    }
  }, true);

  document.addEventListener('input', (e) => {
    const id = e.target?.id;
    if (id === 'ac-auto-hint' || id === 'ac-brand-tag') {
      clearTimeout(promptDebounce);
      promptDebounce = setTimeout(triggerAutoRoute, 450);
    }
  }, true);

  // Tiêm chỉ thị mục tiêu của bộ Skill vừa chọn vào lệnh gọi AI
  if (!window.__acAutoRouterFetchHooked) {
    window.__acAutoRouterFetchHooked = true;
    const prevFetch = window.fetch.bind(window);
    window.fetch = async function (input, init) {
      const url = typeof input === 'string' ? input : (input && input.url) || '';
      const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
      if (isProxyPost && cfg.autoMode && activeProfile) {
        try {
          const payload = JSON.parse(init.body);
          if (payload && (payload.action === 'auto_scan_and_edit' || payload.action === 'motion_director_plan')) {
            const routerBlock = `[AUTO-SKILL ROUTER — HỒ SƠ: ${activeProfile.name}]: ${activeProfile.directive}`;
            payload.userHint = payload.userHint ? `${payload.userHint}\n\n${routerBlock}` : routerBlock;
            init = { ...init, body: JSON.stringify(payload) };
          }
        } catch (_) {}
      }
      return prevFetch(input, init);
    };
  }

  // ================= 4. THANH TRẠNG THÁI AUTO-PILOT GỌN ĐẸP NGAY BƯỚC 1 =================
  function renderRouterBanner() {
    const nameEl = document.getElementById('acasr-prof-name');
    const reasonEl = document.getElementById('acasr-reason');
    const statsEl = document.getElementById('acasr-stats');
    const selEl = document.getElementById('acasr-override');
    if (nameEl) nameEl.textContent = activeProfile.name;
    if (reasonEl) reasonEl.textContent = lastReason;
    if (statsEl) {
      statsEl.innerHTML = `Đã tự chọn: <b>${activeProfile.agentSkills.length}/20 Agent Skills</b> • <b>${activeProfile.pro50Skills.length}/50 Pro Skills</b> • Phụ đề: <b>${activeProfile.karaoke ? activeProfile.captionStyle : 'Tắt (không thoại)'}</b>`;
    }
    if (selEl && selEl.value !== cfg.manualOverride) selEl.value = cfg.manualOverride;
  }

  function mountRouterBanner() {
    const tabAuto = document.getElementById('ac-tab-auto');
    if (!tabAuto || document.getElementById('acasr-card')) return false;

    const card = document.createElement('div');
    card.id = 'acasr-card';
    card.className = 'acp-sec';
    card.style.cssText = 'border-color:#10b981; background:linear-gradient(135deg,#071b1e,#0c152b); padding:10px 11px; margin-bottom:10px;';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; gap:6px; margin-bottom:5px;">
        <label style="display:flex; align-items:center; gap:6px; font-size:11.5px; font-weight:900; color:#34d399; cursor:pointer;">
          <input type="checkbox" id="acasr-en" ${cfg.autoMode ? 'checked' : ''} />
          🤖 AUTO-PILOT TỰ CHỌN BỘ SKILL THÔNG MINH
        </label>
        <span style="font-size:9.5px; padding:2px 6px; border-radius:999px; background:#064e3b; color:#6ee7b7; font-weight:800;">0-CLICK</span>
      </div>
      <div id="acasr-prof-name" style="font-size:12.5px; font-weight:800; color:#fde047; margin-bottom:3px;"></div>
      <div id="acasr-reason" style="font-size:10.5px; color:#cbd5e1; line-height:1.4; margin-bottom:5px;"></div>
      <div id="acasr-stats" style="font-size:10px; color:#7dd3fc; margin-bottom:6px;"></div>
      <select id="acasr-override" class="acp-sel" style="font-size:11px; padding:5px 8px;">
        <option value="auto">🤖 Tự động nhận diện theo Video & Prompt (Khuyên dùng)</option>
        ${Object.values(PROFILES).map((p) => `<option value="${p.id}">${p.name}</option>`).join('')}
      </select>
    `;

    tabAuto.prepend(card);

    document.getElementById('acasr-en').onchange = (e) => {
      cfg.autoMode = e.target.checked;
      saveCfg();
      if (cfg.autoMode) triggerAutoRoute();
    };
    document.getElementById('acasr-override').onchange = (e) => {
      cfg.manualOverride = e.target.value;
      saveCfg();
      triggerAutoRoute();
    };

    // Chạy đồng bộ ban đầu sau khi tất cả các module nút đỉnh ngăn kéo đã sẵn sàng
    setTimeout(triggerAutoRoute, 800);
    return true;
  }

  let tries = 0;
  const boot = setInterval(() => {
    if (mountRouterBanner() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
