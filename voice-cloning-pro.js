/**
 * AutoCut Studio AI — Patch #17: Commercial In-Browser Voice Cloning Pro (ElevenLabs Cloud)
 * Khách hàng chỉ cần thả file ghi âm hoặc video mẫu (10–35s) -> tự lọc tiếng sạch 16kHz -> nhân bản giọng ->
 * tự thêm vào danh sách chọn giọng TTS để tạo lời bình & bấm "Gắn Vào Video Render" ngay trên trình duyệt.
 */
(function () {
  'use strict';

  const PROXY_URL = 'https://autocut-ai-proxy.tommynguyen1557.workers.dev';
  const STORE_KEY = 'autocut_cloned_voices_v1';

  function loadVoices() {
    try {
      const arr = JSON.parse(localStorage.getItem(STORE_KEY) || '[]');
      return Array.isArray(arr) ? arr.filter((v) => v && v.voiceId) : [];
    } catch (_) {
      return [];
    }
  }

  let savedVoices = loadVoices();

  function saveVoices() {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(savedVoices.slice(0, 8))); } catch (_) {}
    syncVoicesToTtsDropdown();
    renderClonedVoicesList();
  }

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function uint8ToBase64(bytes) {
    let bin = '';
    const step = 16384;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin);
  }

  function encodeMonoWav16Bit(samples, sampleRate) {
    const buf = new ArrayBuffer(44 + samples.length * 2);
    const view = new DataView(buf);
    const w = (off, str) => { for (let i = 0; i < str.length; i++) view.setUint8(off + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); view.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
    view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
    view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true);
    view.setUint16(32, 2, true); view.setUint16(34, 16, true);
    w(36, 'data'); view.setUint32(40, samples.length * 2, true);
    let off = 44;
    for (let i = 0; i < samples.length; i++, off += 2) {
      const s = Math.max(-1, Math.min(1, samples[i]));
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    }
    return new Uint8Array(buf);
  }

  // Tự tách & lọc sạch tối đa 35 giây giọng nói 16kHz Mono từ bất kỳ file Audio hoặc Video nào
  async function extractCleanVoiceSampleWav(file, maxSec = 35) {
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

    const useDur = Math.min(maxSec, decoded.duration || 10);
    const targetLen = Math.max(targetRate * 2, Math.ceil(useDur * targetRate));
    const numCh = decoded.numberOfChannels || 1;

    const offline = new OfflineAudioContext(1, targetLen, targetRate);
    const monoSrcLen = Math.min(decoded.length, Math.ceil(useDur * decoded.sampleRate));
    const monoBuf = offline.createBuffer(1, monoSrcLen, decoded.sampleRate);
    const out = monoBuf.getChannelData(0);
    const gain = 1 / numCh;
    for (let c = 0; c < numCh; c++) {
      const ch = decoded.getChannelData(c);
      for (let i = 0; i < monoSrcLen; i++) out[i] += ch[i] * gain;
    }

    const src = offline.createBufferSource();
    src.buffer = monoBuf;
    const hp = offline.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 85;
    src.connect(hp);
    hp.connect(offline.destination);
    src.start(0);

    const rendered = await offline.startRendering();
    const samples = new Float32Array(rendered.getChannelData(0));

    let peak = 0;
    for (let i = 0; i < samples.length; i++) {
      const a = Math.abs(samples[i]);
      if (a > peak) peak = a;
    }
    if (peak > 0.005 && peak < 0.88) {
      const boost = Math.min(8, 0.92 / peak);
      for (let i = 0; i < samples.length; i++) {
        samples[i] = Math.max(-1, Math.min(1, samples[i] * boost));
      }
    }

    return {
      durationSec: Number(useDur.toFixed(1)),
      base64: uint8ToBase64(encodeMonoWav16Bit(samples, targetRate)),
      mime: 'audio/wav'
    };
  }

  function syncVoicesToTtsDropdown(selectVoiceId = '') {
    const sel = document.getElementById('ac-tts-voice');
    if (!sel) return;

    const oldGroup = sel.querySelector('optgroup[data-acvc="1"]');
    if (oldGroup) oldGroup.remove();

    if (savedVoices.length) {
      const grp = document.createElement('optgroup');
      grp.label = '🌟 Giọng Nhân Bản AI (Voice Cloning)';
      grp.setAttribute('data-acvc', '1');
      savedVoices.forEach((v) => {
        const opt = document.createElement('option');
        opt.value = `clone:${v.voiceId}`;
        opt.textContent = `🌟 ${v.name}`;
        grp.appendChild(opt);
      });
      sel.prepend(grp);
    }

    if (selectVoiceId) {
      sel.value = `clone:${selectVoiceId}`;
    }
  }

  async function createClonedVoice() {
    const fileInp = document.getElementById('acvc-file');
    const nameInp = document.getElementById('acvc-name');
    const stEl = document.getElementById('acvc-status');
    const btn = document.getElementById('acvc-create-btn');

    const file = fileInp?.files?.[0];
    if (!file) {
      stEl.innerHTML = '<span style="color:#fbbf24;">⚠️ Hãy chọn 1 file ghi âm hoặc video có giọng nói của bạn (10–35 giây).</span>';
      return;
    }

    const voiceName = (nameInp?.value || '').trim() || `Giọng ${savedVoices.length + 1}`;
    btn.disabled = true;
    btn.textContent = '⏳ Đang xử lý giọng mẫu...';
    stEl.innerHTML = '<span style="color:#38bdf8;">🎙️ Bước 1/2: Đang trích xuất & lọc sạch tạp âm 16kHz từ file mẫu...</span>';

    try {
      const sample = await extractCleanVoiceSampleWav(file, 35);
      stEl.innerHTML = `<span style="color:#a78bfa;">🧠 Bước 2/2: Đang nhân bản giọng "${escHtml(voiceName)}" (${sample.durationSec}s mẫu) trên Cloud AI...</span>`;

      const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
      const res = await fetch(proxy, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'voice_clone_create',
          audioBase64: sample.base64,
          audioMime: sample.mime,
          voiceName
        })
      });
      const data = await res.json();
      if (!res.ok || data.error || !data.voiceId) throw new Error(data.error || `HTTP ${res.status}`);

      savedVoices.unshift({ voiceId: data.voiceId, name: voiceName, createdAt: Date.now() });
      saveVoices();
      syncVoicesToTtsDropdown(data.voiceId);

      if (nameInp) nameInp.value = '';
      if (fileInp) fileInp.value = '';
      stEl.innerHTML = `<span style="color:#4ade80;">✓ Đã nhân bản xong giọng "<b>${escHtml(voiceName)}</b>"! Giọng mới đã được chọn sẵn bên dưới — bấm <b>🔊 Tạo Giọng</b> rồi <b>🎙️ Gắn Vào Video Render</b>.</span>`;
    } catch (err) {
      stEl.innerHTML = `<span style="color:#f87171;">⚠️ ${escHtml(err.message)}</span>`;
    } finally {
      btn.disabled = false;
      btn.textContent = '✨ Nhân Bản Giọng Ngay';
    }
  }

  async function deleteClonedVoice(idx) {
    const item = savedVoices[idx];
    if (!item) return;
    const proxy = (window.AutoCutAuth && window.AutoCutAuth.getAIConfig().proxyUrl) || PROXY_URL;
    fetch(proxy, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'voice_clone_delete', voiceId: item.voiceId })
    }).catch(() => {});
    savedVoices.splice(idx, 1);
    saveVoices();
  }

  function renderClonedVoicesList() {
    const box = document.getElementById('acvc-list');
    if (!box) return;
    if (!savedVoices.length) {
      box.innerHTML = '<div style="font-size:10.5px; color:#94a3b8; margin-top:4px;">Chưa có giọng nhân bản nào. Hãy tải 1 đoạn ghi âm hoặc video mẫu 10–35s để tạo giọng riêng.</div>';
      return;
    }
    box.innerHTML = savedVoices.map((v, idx) => `
      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; background:#090f1d; border:1px solid #2e1065; border-radius:8px; padding:5px 8px; margin-top:5px; font-size:11px;">
        <span style="color:#e9d5ff; font-weight:700; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">🌟 ${escHtml(v.name)}</span>
        <div style="display:flex; gap:4px;">
          <button type="button" class="acp-btn acp-btn-main" data-vc-use="${idx}" style="padding:3px 7px; font-size:10px;">Dùng giọng</button>
          <button type="button" class="acp-btn" data-vc-del="${idx}" style="padding:3px 6px; font-size:10px; background:#7f1d1d;">✕</button>
        </div>
      </div>
    `).join('');

    box.querySelectorAll('[data-vc-use]').forEach((b) => {
      b.onclick = () => {
        const v = savedVoices[Number(b.getAttribute('data-vc-use'))];
        if (!v) return;
        syncVoicesToTtsDropdown(v.voiceId);
        const ttsTxt = document.getElementById('ac-tts-text');
        if (ttsTxt && ttsTxt.value.trim()) {
          document.getElementById('ac-run-tts')?.click();
        } else if (ttsTxt) {
          ttsTxt.focus();
        }
      };
    });

    box.querySelectorAll('[data-vc-del]').forEach((b) => {
      b.onclick = () => deleteClonedVoice(Number(b.getAttribute('data-vc-del')));
    });
  }

  function mountVoiceCloningCard() {
    const tabVoice = document.getElementById('ac-tab-voice');
    const ttsVoiceSel = document.getElementById('ac-tts-voice');
    if (!tabVoice || !ttsVoiceSel || document.getElementById('acvc-card')) return false;

    const card = document.createElement('div');
    card.id = 'acvc-card';
    card.className = 'acp-sec';
    card.style.cssText = 'border-color:#a855f7; background:linear-gradient(180deg,#15122d,#0f172a);';
    card.innerHTML = `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <label class="acp-label" style="margin:0; color:#e879f9;">🌟 Nhân Bản Giọng Nói Thật (Voice Cloning Pro)</label>
        <span style="font-size:9.5px; color:#4ade80; font-weight:700;">Cloud 1-Click</span>
      </div>
      <div style="font-size:10.5px; color:#cbd5e1; margin-bottom:6px; line-height:1.4;">
        Tải 1 file ghi âm <b>(.mp3/.wav)</b> hoặc <b>video quay sẵn (.mp4)</b> dài 10–35 giây có giọng rõ ràng — AI sẽ nhân bản đúng chất giọng để đọc mọi kịch bản mới.
      </div>
      <input id="acvc-name" class="acp-inp" placeholder="Đặt tên giọng (VD: Giọng Chính Chủ, Giọng Review)..." style="margin-bottom:6px;" />
      <input type="file" id="acvc-file" accept="audio/*,video/*" style="width:100%; font-size:11px; margin-bottom:7px; color:#cbd5e1;" />
      <button type="button" class="acp-btn acp-btn-main" id="acvc-create-btn" style="width:100%; background:linear-gradient(135deg,#9333ea,#db2777);">✨ Nhân Bản Giọng Ngay</button>
      <div id="acvc-status" style="font-size:11px; margin-top:6px; line-height:1.4;"></div>
      <div id="acvc-list" style="margin-top:4px;"></div>
    `;

    const ttsSec = ttsVoiceSel.closest('.acp-sec');
    if (ttsSec) ttsSec.insertAdjacentElement('beforebegin', card);
    else tabVoice.appendChild(card);

    document.getElementById('acvc-create-btn').onclick = createClonedVoice;

    syncVoicesToTtsDropdown();
    renderClonedVoicesList();
    return true;
  }

  let tries = 0;
  const boot = setInterval(() => {
    if (mountVoiceCloningCard() || ++tries > 60) clearInterval(boot);
  }, 250);
})();
