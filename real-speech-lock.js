/**
 * AutoCut Studio AI — Patch Phần 2 v1.2: Real-Speech Subtitle Lock + Mouth-Sync Delay & Punctuation Pacing
 * Khóa 100% lời nói thật + lùi nhịp chữ mặc định +0.50s khớp khẩu hình (có thanh trượt tinh chỉnh -0.5s -> +1.2s).
 * CÁCH LY 100%: Không cần sửa pro-captions-broll.js hay các add-on cũ.
 */
(function () {
  'use strict';

  const V6_CACHE_KEY = 'autocut_studio_v6_cache';
  const LOCK_PREF_KEY = 'autocut_real_speech_lock';
  const DELAY_PREF_KEY = 'autocut_real_speech_delay_sec';
  const FAKE_SUB_RX = /(lắng nghe chia sẻ|nắm bắt thông tin|kiến thức chuyên sâu|chia sẻ hữu ích|thông tin quan trọng|đừng bỏ lỡ video này)/i;

  let lockEnabled = localStorage.getItem(LOCK_PREF_KEY) !== '0';
  let subDelaySec = Number(localStorage.getItem(DELAY_PREF_KEY));
  if (!Number.isFinite(subDelaySec)) subDelaySec = 0.50;

  let trackedFiles = [];
  const clipTranscripts = new Map();
  let pendingSubSwap = null;
  let firstObservedProgEl = null;
  let activeProgEl = null;
  let activeProgMirrorObs = null;

  window.__acGetSubDelaySec = () => subDelaySec;

  function fileKey(f) {
    return f ? `${f.name}:${f.size}:${f.lastModified || 0}` : '';
  }

  // 1. VÁ LỖI KẸT CẢNH #1 TRONG pro-captions-broll.js
  if (!window.__acProgRelayPatched && typeof MutationObserver !== 'undefined') {
    window.__acProgRelayPatched = true;
    const origObserve = MutationObserver.prototype.observe;
    MutationObserver.prototype.observe = function (target, opts) {
      if (target && target.id === 'ac-render-progress' && !firstObservedProgEl) {
        firstObservedProgEl = target;
      }
      return origObserve.apply(this, arguments);
    };
  }

  function syncProgressRelay() {
    const cur = document.getElementById('ac-render-progress');
    if (!cur || !firstObservedProgEl || cur === firstObservedProgEl || cur === activeProgEl) return;
    if (activeProgMirrorObs) activeProgMirrorObs.disconnect();
    activeProgEl = cur;
    activeProgMirrorObs = new MutationObserver(() => {
      if (firstObservedProgEl && cur) firstObservedProgEl.innerHTML = cur.innerHTML;
    });
    activeProgMirrorObs.observe(cur, { childList: true, characterData: true, subtree: true });
  }

  // 2. THU THẬP BẢN BÓC BĂNG 16kHz TỪ turbo-engine.js
  function bindTurboFile(file, idx) {
    setTimeout(() => {
      const job = window.__acTurboCache?.fileMap?.get(fileKey(file));
      if (!job) return;
      job.then((res) => {
        if (res && Array.isArray(res.subtitles) && res.subtitles.length) {
          clipTranscripts.set(idx, res.subtitles.map((s) => ({ ...s, clipIndex: idx })));
          updateLockStatusText(`✓ Sẵn sàng ${countCachedLines()} câu thoại thật (trễ +${subDelaySec.toFixed(2)}s)`, '#4ade80');
        }
      }).catch(() => {});
    }, 450);
  }

  function countCachedLines() {
    let total = 0;
    clipTranscripts.forEach((arr) => { total += arr.length; });
    return total;
  }

  async function collectRealTranscript(waitMs = 15000) {
    const turboMap = window.__acTurboCache?.fileMap;
    if (turboMap && trackedFiles.length) {
      for (let i = 0; i < trackedFiles.length; i++) {
        if (clipTranscripts.has(i)) continue;
        const job = turboMap.get(fileKey(trackedFiles[i]));
        if (!job) continue;
        const res = await Promise.race([job.catch(() => null), new Promise((r) => setTimeout(() => r(null), waitMs))]);
        if (res && Array.isArray(res.subtitles) && res.subtitles.length) {
          clipTranscripts.set(i, res.subtitles.map((s) => ({ ...s, clipIndex: i })));
        }
      }
    }
    if (clipTranscripts.size === 0 && turboMap && turboMap.size > 0) {
      const latest = Array.from(turboMap.values()).pop();
      const res = await Promise.race([latest.catch(() => null), new Promise((r) => setTimeout(() => r(null), waitMs))]);
      if (res && Array.isArray(res.subtitles) && res.subtitles.length) {
        clipTranscripts.set(0, res.subtitles.map((s) => ({ ...s, clipIndex: 0 })));
      }
    }
    const merged = [];
    Array.from(clipTranscripts.keys()).sort((a, b) => a - b).forEach((ci) => {
      (clipTranscripts.get(ci) || []).forEach((l) => merged.push({ ...l, clipIndex: ci }));
    });
    return merged;
  }

  // 3. CHIA CỤM ĐỀU 3-5 TỪ CÓ TRỌNG SỐ ÂM TIẾT + DẤU CÂU (KHÔNG CHẠY VƯỢT GIỌNG NÓI)
  function wordWeight(w) {
    const clean = String(w || '').replace(/[.,!?;:…]/g, '');
    let wt = Math.max(1.8, clean.length * 0.65 + 1.3);
    if (/[.!?…]$/.test(w)) wt += 3.2;
    else if (/[,;:]$/.test(w)) wt += 2.0;
    return wt;
  }

  function splitWeightedSub(text, startSec, endSec, highlight) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    if (words.length <= 5) {
      return [{
        startSec: Number(startSec.toFixed(2)),
        endSec: Number(Math.max(startSec + 0.30, endSec).toFixed(2)),
        text: words.join(' '),
        highlight
      }];
    }
    const parts = Math.ceil(words.length / 5);
    const perPart = Math.ceil(words.length / parts);
    const weights = words.map(wordWeight);
    const totalW = weights.reduce((a, b) => a + b, 0) || 1;
    const totalDur = Math.max(0.45, endSec - startSec);
    const out = [];
    let cursor = startSec;

    for (let i = 0; i < words.length; i += perPart) {
      const slice = words.slice(i, i + perPart);
      const sliceW = weights.slice(i, i + perPart).reduce((a, b) => a + b, 0);
      const dur = totalDur * (sliceW / totalW);
      const segEnd = i + perPart >= words.length ? endSec : cursor + dur;
      out.push({
        startSec: Number(cursor.toFixed(2)),
        endSec: Number(Math.max(cursor + 0.28, segEnd).toFixed(2)),
        text: slice.join(' '),
        highlight
      });
      cursor = segEnd;
    }
    return out;
  }

  function applyMouthSyncOffset(subs, totalOutDur) {
    if (!Array.isArray(subs) || !subs.length) return [];
    const shift = Number(subDelaySec) || 0;
    const maxT = Math.max(1, Number(totalOutDur) || 60);
    const shifted = subs.map((s) => {
      const st = Math.max(0, Math.min(maxT - 0.25, (Number(s.startSec) || 0) + shift));
      const en = Math.min(maxT, Math.max(st + 0.28, (Number(s.endSec) || st + 1.2) + shift + 0.08));
      return { ...s, startSec: Number(st.toFixed(2)), endSec: Number(en.toFixed(2)) };
    });

    // Giữ các câu nối tiếp sạch gọn, không đè mốc giây lên nhau
    for (let i = 0; i < shifted.length - 1; i++) {
      if (shifted[i].endSec > shifted[i + 1].startSec - 0.02) {
        shifted[i].endSec = Number(Math.max(shifted[i].startSec + 0.22, shifted[i + 1].startSec - 0.02).toFixed(2));
      }
    }
    return shifted;
  }

  function projectTranscriptToSegments(realLines, segments) {
    if (!Array.isArray(realLines) || !realLines.length || !Array.isArray(segments) || !segments.length) return [];
    const out = [];
    let outCursor = 0;

    for (const seg of segments) {
      const ci = Number(seg.clipIndex) || 0;
      const sStart = Number(seg.startSec) || 0;
      const sEnd = Math.max(sStart + 0.25, Number(seg.endSec) || sStart + 2.0);
      const spd = Math.min(1.8, Math.max(0.6, Number(seg.speed) || 1.0));
      const segOutDur = (sEnd - sStart) / spd;

      const matched = realLines.filter((l) => {
        if (l.status === 'cut' || Number(l.clipIndex || 0) !== ci) return false;
        const ls = Number(l.startSec) || 0;
        const le = Math.max(ls + 0.2, Number(l.endSec) || ls + 1.5);
        return le > sStart + 0.08 && ls < sEnd - 0.08;
      });

      for (const line of matched) {
        const ls = Number(line.startSec) || 0;
        const le = Math.max(ls + 0.2, Number(line.endSec) || ls + 1.5);
        const ovStart = Math.max(sStart, ls);
        const ovEnd = Math.min(sEnd, le);
        if (ovEnd - ovStart < 0.14) continue;

        const words = String(line.cleanText || line.text || '').trim().split(/\s+/).filter(Boolean);
        if (!words.length) continue;

        const lineDur = Math.max(0.2, le - ls);
        const stR = Math.max(0, (ovStart - ls) / lineDur);
        const enR = Math.min(1, (ovEnd - ls) / lineDur);
        const wFrom = Math.min(words.length - 1, Math.floor(stR * words.length));
        const wTo = Math.max(wFrom + 1, Math.ceil(enR * words.length));
        const txt = (stR < 0.14 && enR > 0.86) ? words.join(' ') : words.slice(wFrom, wTo).join(' ');
        if (!txt) continue;

        const outSt = outCursor + (ovStart - sStart) / spd;
        const outEn = outCursor + (ovEnd - sStart) / spd;
        splitWeightedSub(txt, outSt, outEn, String(line.highlight || '').trim()).forEach((s) => out.push(s));
      }
      outCursor += segOutDur;
    }
    return applyMouthSyncOffset(out, outCursor);
  }

  // 4. ĐÍNH KÈM LỜI THOẠI THẬT VÀO FETCH & ÉP PHỤ ĐỀ KHỚP KHẨU HÌNH
  const prevFetch = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    const isProxyPost = url.includes('autocut-ai-proxy') && init && String(init.method || 'GET').toUpperCase() === 'POST' && typeof init.body === 'string';
    if (!isProxyPost) return prevFetch(input, init);

    let payload = null;
    try { payload = JSON.parse(init.body); } catch (_) { return prevFetch(input, init); }

    if (payload?.action === 'copilot_refine' && pendingSubSwap) {
      const swap = pendingSubSwap;
      pendingSubSwap = null;
      return new Response(JSON.stringify({ ok: true, reply: swap.reply, plan: swap.plan, provider: 'Real-Speech Lock' }), {
        status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }

    let realLines = [];
    if (lockEnabled && (payload?.action === 'auto_scan_and_edit' || payload?.action === 'motion_director_plan')) {
      realLines = Array.isArray(payload.realTranscript) && payload.realTranscript.length
        ? payload.realTranscript
        : await collectRealTranscript(15000);
      if (realLines.length && payload.action === 'auto_scan_and_edit') {
        payload.realTranscript = realLines;
        init = { ...init, body: JSON.stringify(payload) };
      }
    }

    const res = await prevFetch(input, init);
    if (!lockEnabled || !res.ok || !['auto_scan_and_edit', 'motion_director_plan'].includes(payload?.action)) return res;

    try {
      const data = await res.clone().json();
      if (data && data.plan && Array.isArray(data.plan.segments) && data.plan.segments.length) {
        if (realLines.length) {
          const projected = projectTranscriptToSegments(realLines, data.plan.segments);
          if (projected.length) {
            data.plan.subtitles = projected;
            data.plan.voiceoverScript = projected.map((s) => s.text).join(' ');
            updateLockStatusText(`✓ Đã khóa ${projected.length} câu (nhịp ${subDelaySec >= 0 ? '+' : ''}${subDelaySec.toFixed(2)}s)`, '#4ade80');
            return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
          }
        } else if (Array.isArray(data.plan.subtitles)) {
          data.plan.subtitles = data.plan.subtitles.filter((s) => s && s.text && !FAKE_SUB_RX.test(s.text));
          return new Response(JSON.stringify(data), { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
        }
      }
    } catch (_) {}
    return res;
  };

  function updateLockStatusText(msg, color = '#94a3b8') {
    const el = document.getElementById('acrsl-status');
    if (el) { el.textContent = msg; el.style.color = color; }
  }

  async function forceSyncRealSubsNow() {
    updateLockStatusText('⏳ Đang khớp lại nhịp phụ đề theo khẩu hình...', '#38bdf8');
    let plan = null;
    try {
      const cache = JSON.parse(localStorage.getItem(V6_CACHE_KEY) || 'null');
      plan = cache?.savedProjects?.[0]?.plan || null;
    } catch (_) {}
    if (!plan || !Array.isArray(plan.segments) || !plan.segments.length) {
      updateLockStatusText('⚠️ Chưa có bản dựng nào đang mở để đồng bộ.', '#fbbf24');
      return;
    }
    const realLines = await collectRealTranscript(20000);
    if (!realLines.length) {
      updateLockStatusText('⚠️ Chưa có dữ liệu bóc băng 16kHz — hãy chọn video ở Bước 1 trước.', '#fbbf24');
      return;
    }
    const projected = projectTranscriptToSegments(realLines, plan.segments);
    if (!projected.length) {
      updateLockStatusText('⚠️ Không có lời thoại nào trùng mốc giây các cảnh hiện tại.', '#fbbf24');
      return;
    }
    plan.subtitles = projected;
    plan.voiceoverScript = projected.map((s) => s.text).join(' ');

    const cpInp = document.getElementById('ac-copilot-input');
    const cpBtn = document.getElementById('ac-send-copilot');
    if (cpInp && cpBtn) {
      pendingSubSwap = {
        reply: `🔒 Đã đồng bộ ${projected.length} câu lời nói thật (nhịp chữ ${subDelaySec >= 0 ? '+' : ''}${subDelaySec.toFixed(2)}s)!`,
        plan
      };
      cpInp.value = '[Real-Speech Lock] Đồng bộ nhịp phụ đề';
      cpBtn.click();
      updateLockStatusText(`✓ Đã áp nhịp ${subDelaySec >= 0 ? '+' : ''}${subDelaySec.toFixed(2)}s cho ${projected.length} câu!`, '#4ade80');
    }
  }

  function mountLockBar() {
    const cbCard = document.getElementById('accb-card');
    if (!cbCard || document.getElementById('acrsl-bar')) return false;

    const bar = document.createElement('div');
    bar.id = 'acrsl-bar';
    bar.style.cssText = 'margin:6px 0 8px; padding:8px 9px; border-radius:9px; background:#091426; border:1px solid #0284c7;';
    bar.innerHTML = `
      <label style="display:flex; align-items:center; gap:6px; font-size:11px; font-weight:700; color:#7dd3fc; cursor:pointer;">
        <input type="checkbox" id="acrsl-chk" ${lockEnabled ? 'checked' : ''} />
        🔒 Khóa 100% phụ đề lời nói thật & căn khẩu hình
      </label>
      <div style="margin-top:6px; font-size:10.5px; color:#cbd5e1;">
        <div style="display:flex; justify-content:space-between;">
          <span>⏱️ Căn độ trễ chữ (chữ nhanh → kéo tăng +):</span>
          <b id="acrsl-delay-lbl" style="color:#fde047;">${subDelaySec >= 0 ? '+' : ''}${subDelaySec.toFixed(2)}s</b>
        </div>
        <input type="range" id="acrsl-delay" min="-0.5" max="1.2" step="0.05" value="${subDelaySec}" style="width:100%;" />
      </div>
      <div style="display:flex; align-items:center; justify-content:space-between; gap:6px; margin-top:4px;">
        <span id="acrsl-status" style="font-size:10px; color:#94a3b8;">Mặc định lùi +0.50s chống chữ chạy nhanh</span>
        <button type="button" class="acp-btn" id="acrsl-sync-btn" style="padding:3px 8px; font-size:10px; background:#0369a1;">🔄 Áp nhịp ngay</button>
      </div>
    `;
    const karChk = document.getElementById('accb-kar-chk')?.closest('label');
    if (karChk) karChk.insertAdjacentElement('afterend', bar);
    else cbCard.prepend(bar);

    document.getElementById('acrsl-chk').onchange = (e) => {
      lockEnabled = e.target.checked;
      localStorage.setItem(LOCK_PREF_KEY, lockEnabled ? '1' : '0');
    };
    document.getElementById('acrsl-delay').oninput = (e) => {
      subDelaySec = Number(e.target.value) || 0;
      localStorage.setItem(DELAY_PREF_KEY, String(subDelaySec));
      document.getElementById('acrsl-delay-lbl').textContent = `${subDelaySec >= 0 ? '+' : ''}${subDelaySec.toFixed(2)}s`;
    };
    document.getElementById('acrsl-sync-btn').onclick = forceSyncRealSubsNow;

    const autoResult = document.getElementById('ac-auto-result');
    if (autoResult) {
      new MutationObserver(syncProgressRelay).observe(autoResult, { childList: true, subtree: true });
      syncProgressRelay();
    }
    return true;
  }

  document.addEventListener('change', (e) => {
    const t = e.target;
    if (!t || t.type !== 'file') return;
    if (t.id === 'ac-raw-input') {
      Array.from(t.files || []).slice(0, Math.max(0, 8 - trackedFiles.length)).forEach((f) => {
        const idx = trackedFiles.length;
        trackedFiles.push(f);
        bindTurboFile(f, idx);
      });
    } else if (t.id === 'rawVideoInput' && t.files?.[0]) {
      trackedFiles = [t.files[0]];
      clipTranscripts.clear();
      bindTurboFile(t.files[0], 0);
    }
  }, true);

  document.addEventListener('click', (e) => {
    const rm = e.target?.closest?.('[data-rm-clip]');
    if (!rm) return;
    const idx = Number(rm.getAttribute('data-rm-clip'));
    if (!Number.isNaN(idx) && idx >= 0 && idx < trackedFiles.length) {
      trackedFiles.splice(idx, 1);
      clipTranscripts.clear();
    }
  }, true);

  let tries = 0;
  const t = setInterval(() => {
    if (mountLockBar() || ++tries > 60) clearInterval(t);
  }, 250);
})();
