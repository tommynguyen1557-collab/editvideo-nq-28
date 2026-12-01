/**
 * AutoCut Studio AI — Add-on #12: Studio Glassmorphism UI & 4-Step Workflow Organizer
 * Làm đẹp đồng bộ toàn bộ giao diện ngăn kéo Pro v6 + 11 Add-on theo chuẩn CapCut Pro / Apple Glass.
 * CÁCH LY 100%: Không sửa auth.js, crm.html, editor.js, editor-ai-core.js, worker.js hay các add-on trước.
 */
(function () {
  'use strict';

  const STEP_STORAGE_KEY = 'autocut_ui_active_step';
  let activeStep = localStorage.getItem(STEP_STORAGE_KEY) || 'step1';
  let lastResultChildCount = 0;

  // ================= 1. HỆ THỐNG GIAO DIỆN DARK GLASSMORPHISM ĐỒNG BỘ =================
  function injectStudioThemeCSS() {
    if (document.getElementById('acui-polish-style')) return;
    const style = document.createElement('style');
    style.id = 'acui-polish-style';
    style.textContent = `
      /* 1. Khung ngăn kéo chính (Drawer) */
      #ac-pro-drawer {
        width: 540px !important;
        max-width: 96vw !important;
        background: linear-gradient(180deg, #090e1a 0%, #060913 100%) !important;
        border-left: 1px solid rgba(148, 163, 184, 0.16) !important;
        box-shadow: -24px 0 64px rgba(0, 0, 0, 0.85) !important;
        font-family: 'Inter', system-ui, -apple-system, BlinkMacSystemFont, sans-serif !important;
      }

      /* Header ngăn kéo */
      #ac-pro-drawer .acp-head {
        padding: 14px 18px !important;
        background: rgba(15, 23, 42, 0.85) !important;
        backdrop-filter: blur(12px) !important;
        border-bottom: 1px solid rgba(148, 163, 184, 0.14) !important;
      }

      /* Thanh Tab chính trên cùng */
      #ac-pro-drawer .acp-tabs {
        display: flex !important;
        gap: 4px !important;
        padding: 6px 10px !important;
        background: #0b1120 !important;
        border-bottom: 1px solid rgba(148, 163, 184, 0.14) !important;
      }
      #ac-pro-drawer .acp-tab {
        flex: 1 !important;
        padding: 8px 4px !important;
        border-radius: 8px !important;
        border-bottom: none !important;
        font-size: 11px !important;
        font-weight: 700 !important;
        color: #94a3b8 !important;
        white-space: nowrap !important;
        transition: all 0.18s ease !important;
      }
      #ac-pro-drawer .acp-tab:hover {
        color: #f8fafc !important;
        background: rgba(255, 255, 255, 0.05) !important;
      }
      #ac-pro-drawer .acp-tab.active {
        color: #ffffff !important;
        background: linear-gradient(135deg, rgba(99, 102, 241, 0.28), rgba(14, 165, 233, 0.24)) !important;
        box-shadow: inset 0 0 0 1px rgba(129, 140, 248, 0.45) !important;
      }

      /* Vùng nội dung cuộn & Thanh cuộn mảnh hiện đại */
      #ac-pro-drawer .acp-body {
        padding: 12px 16px 24px !important;
        scrollbar-width: thin;
        scrollbar-color: #334155 transparent;
      }
      #ac-pro-drawer .acp-body::-webkit-scrollbar,
      #ac-pro-drawer div::-webkit-scrollbar {
        width: 5px;
        height: 5px;
      }
      #ac-pro-drawer .acp-body::-webkit-scrollbar-thumb,
      #ac-pro-drawer div::-webkit-scrollbar-thumb {
        background: rgba(100, 116, 139, 0.45);
        border-radius: 99px;
      }

      /* Thanh điều hướng 4 bước gọn gàng trong Tab 1 */
      #acui-step-bar {
        display: grid;
        grid-template-columns: repeat(5, 1fr);
        gap: 4px;
        background: #0d1424;
        border: 1px solid rgba(148, 163, 184, 0.16);
        border-radius: 11px;
        padding: 4px;
        margin-bottom: 12px;
        position: sticky;
        top: -2px;
        z-index: 30;
        box-shadow: 0 8px 20px rgba(0, 0, 0, 0.45);
      }
      .acui-step-btn {
        border: none;
        background: transparent;
        color: #94a3b8;
        border-radius: 8px;
        padding: 7px 3px;
        font-size: 10.5px;
        font-weight: 700;
        cursor: pointer;
        transition: all 0.18s ease;
        text-align: center;
        line-height: 1.25;
      }
      .acui-step-btn:hover {
        color: #f1f5f9;
        background: rgba(255, 255, 255, 0.04);
      }
      .acui-step-btn.active {
        background: linear-gradient(135deg, #4f46e5, #0284c7);
        color: #ffffff;
        box-shadow: 0 3px 10px rgba(79, 70, 229, 0.4);
      }

      /* Đồng bộ toàn bộ thẻ chức năng (.acp-sec & 11 Add-on cards) */
      #ac-pro-drawer .acp-sec,
      #acpb-card, #acpg-card, #acbg-quick-card, #acsz-card,
      #acrr-card, #acmd-card, #accb-card, #acsfx-pro-sec {
        background: linear-gradient(180deg, rgba(18, 26, 44, 0.94) 0%, rgba(12, 18, 32, 0.96) 100%) !important;
        border: 1px solid rgba(148, 163, 184, 0.14) !important;
        border-radius: 13px !important;
        padding: 13px !important;
        margin-bottom: 11px !important;
        box-shadow: 0 6px 22px rgba(0, 0, 0, 0.28) !important;
      }

      /* Thanh nhấn màu tinh tế bên trái mỗi nhóm chức năng */
      #acpb-card       { border-left: 3px solid #f59e0b !important; }
      #acbg-quick-card { border-left: 3px solid #ec4899 !important; }
      #acrr-card       { border-left: 3px solid #f43f5e !important; }
      #acmd-card       { border-left: 3px solid #0ea5e9 !important; }
      #accb-card       { border-left: 3px solid #8b5cf6 !important; }
      #acpg-card       { border-left: 3px solid #eab308 !important; }
      #acsz-card       { border-left: 3px solid #10b981 !important; }
      #acsfx-pro-sec   { border-left: 3px solid #38bdf8 !important; }

      /* Khung hạn mức 300MB/2GB lồng gọn bên trong thẻ Clip thô */
      #aclm-card {
        background: rgba(8, 13, 25, 0.78) !important;
        border: 1px solid rgba(56, 189, 248, 0.22) !important;
        border-radius: 10px !important;
        padding: 10px !important;
        margin-top: 9px !important;
      }

      /* Hộp thả Clip thô sang trọng */
      #ac-pro-drawer .acp-drop {
        border: 1.5px dashed rgba(99, 102, 241, 0.55) !important;
        background: rgba(9, 14, 28, 0.72) !important;
        border-radius: 11px !important;
        padding: 13px !important;
        transition: all 0.2s ease !important;
      }
      #ac-pro-drawer .acp-drop:hover {
        border-color: #38bdf8 !important;
        background: rgba(14, 165, 233, 0.08) !important;
      }

      /* Ô nhập liệu, Select, Textarea đồng bộ */
      #ac-pro-drawer .acp-inp,
      #ac-pro-drawer .acp-sel,
      #ac-pro-drawer .acp-ta {
        background: #070b15 !important;
        border: 1px solid rgba(148, 163, 184, 0.2) !important;
        border-radius: 9px !important;
        padding: 8px 11px !important;
        color: #f8fafc !important;
        font-size: 12px !important;
        transition: border-color 0.16s ease, box-shadow 0.16s ease !important;
      }
      #ac-pro-drawer .acp-inp:focus,
      #ac-pro-drawer .acp-sel:focus,
      #ac-pro-drawer .acp-ta:focus {
        border-color: #38bdf8 !important;
        box-shadow: 0 0 0 2px rgba(56, 189, 248, 0.2) !important;
      }

      /* Nút bấm mượt, bo góc chuẩn */
      #ac-pro-drawer .acp-btn {
        border-radius: 9px !important;
        font-weight: 700 !important;
        transition: transform 0.12s ease, filter 0.16s ease !important;
      }
      #ac-pro-drawer .acp-btn:hover {
        filter: brightness(1.1) !important;
      }
      #ac-pro-drawer .acp-btn:active {
        transform: scale(0.98) !important;
      }

      /* Chip 13 Pro Skills gọn gàng */
      #ac-pro-drawer .acp-skill {
        border-radius: 8px !important;
        padding: 5px 9px !important;
        margin: 2.5px !important;
        border: 1px solid rgba(148, 163, 184, 0.18) !important;
        background: #080d1a !important;
        transition: all 0.15s ease !important;
      }
      #ac-pro-drawer .acp-skill.on {
        background: linear-gradient(135deg, rgba(79, 70, 229, 0.35), rgba(14, 165, 233, 0.28)) !important;
        border-color: rgba(129, 140, 248, 0.65) !important;
        color: #ffffff !important;
      }

      /* Thanh công cụ nổi góc dưới bên trái (Gộp Pro FAB + Nút bật/tắt Xem Thử) */
      #acui-floating-dock {
        position: fixed;
        left: 16px;
        bottom: 16px;
        z-index: 9995;
        display: flex;
        align-items: center;
        gap: 6px;
        padding: 5px;
        border-radius: 999px;
        background: rgba(9, 14, 28, 0.88);
        backdrop-filter: blur(12px);
        border: 1px solid rgba(148, 163, 184, 0.24);
        box-shadow: 0 12px 34px rgba(0, 0, 0, 0.65);
      }
      #acui-floating-dock #ac-pro-fab,
      #acui-floating-dock #accb-floating-toggle {
        position: static !important;
        left: auto !important;
        bottom: auto !important;
        margin: 0 !important;
        box-shadow: none !important;
        padding: 9px 15px !important;
        font-size: 12.5px !important;
      }

      /* Làm đẹp Bảng Mẫu Xem Thử ở chính giữa màn hình */
      #accb-center-stage {
        border: 1px solid rgba(56, 189, 248, 0.45) !important;
        border-radius: 18px !important;
        box-shadow: 0 28px 90px rgba(0, 0, 0, 0.9), 0 0 0 1px rgba(255, 255, 255, 0.05) inset !important;
      }
    `;
    document.head.appendChild(style);
  }

  // ================= 2. GOM NHÓM NÚT NỔI GÓC DƯỚI BÊN TRÁI =================
  function organizeFloatingDock() {
    const fab = document.getElementById('ac-pro-fab');
    if (!fab) return;

    let dock = document.getElementById('acui-floating-dock');
    if (!dock) {
      dock = document.createElement('div');
      dock.id = 'acui-floating-dock';
      document.body.appendChild(dock);
    }

    if (fab.parentElement !== dock) {
      dock.prepend(fab);
    }

    const stageToggle = document.getElementById('accb-floating-toggle');
    if (stageToggle && stageToggle.parentElement !== dock) {
      dock.appendChild(stageToggle);
    }
  }

  // ================= 3. SẮP XẾP TAB 1 THÀNH 4 BƯỚC DỰNG PHIM TRỰC QUAN =================
  function setActiveStep(stepId) {
    activeStep = stepId;
    localStorage.setItem(STEP_STORAGE_KEY, stepId);

    document.querySelectorAll('#acui-step-bar .acui-step-btn').forEach((b) => {
      b.classList.toggle('active', b.getAttribute('data-step') === stepId);
    });

    const panes = ['step1', 'step2', 'step3', 'step4'];
    panes.forEach((p) => {
      const el = document.getElementById('acui-pane-' + p);
      if (!el) return;
      el.style.display = (stepId === 'all' || stepId === p) ? 'block' : 'none';
    });
  }

  function organizeAutoTabIntoSteps() {
    const tabAuto = document.getElementById('ac-tab-auto');
    if (!tabAuto) return false;

    // 1. Tạo thanh điều hướng 4 bước + 4 vùng chứa nếu chưa có
    if (!document.getElementById('acui-step-bar')) {
      const bar = document.createElement('div');
      bar.id = 'acui-step-bar';
      bar.innerHTML = `
        <button type="button" class="acui-step-btn" data-step="step1">📥 1. Nguồn<br/><span style="font-size:9px;opacity:0.8;">Clip & Ngành</span></button>
        <button type="button" class="acui-step-btn" data-step="step2">✂️ 2. Lọc Lặp<br/><span style="font-size:9px;opacity:0.8;">Cắt & Skills</span></button>
        <button type="button" class="acui-step-btn" data-step="step3">✨ 3. Motion<br/><span style="font-size:9px;opacity:0.8;">Hiệu ứng & Chữ</span></button>
        <button type="button" class="acui-step-btn" data-step="step4">🚀 4. Xuất<br/><span style="font-size:9px;opacity:0.8;">An toàn & Video</span></button>
        <button type="button" class="acui-step-btn" data-step="all">📑 Tất cả<br/><span style="font-size:9px;opacity:0.8;">Xem toàn bộ</span></button>
      `;
      tabAuto.prepend(bar);

      ['step1', 'step2', 'step3', 'step4'].forEach((pid) => {
        const pane = document.createElement('div');
        pane.id = 'acui-pane-' + pid;
        tabAuto.appendChild(pane);
      });

      bar.querySelectorAll('.acui-step-btn').forEach((btn) => {
        btn.onclick = () => setActiveStep(btn.getAttribute('data-step'));
      });
    }

    const p1 = document.getElementById('acui-pane-step1');
    const p2 = document.getElementById('acui-pane-step2');
    const p3 = document.getElementById('acui-pane-step3');
    const p4 = document.getElementById('acui-pane-step4');
    if (!p1 || !p2 || !p3 || !p4) return false;

    const moveIfFound = (el, targetPane) => {
      if (el && el.parentElement !== targetPane) {
        targetPane.appendChild(el);
      }
    };

    // Tìm các khối gốc của v6 thông qua phần tử định danh bên trong
    const behaviorSec = document.getElementById('ac-behavior-summary')?.closest('.acp-sec');
    const clipSec = document.getElementById('ac-raw-drop')?.closest('.acp-sec');
    const modeSec = document.getElementById('ac-reasoning-mode')?.closest('.acp-sec');
    const skillsSec = document.getElementById('ac-skills-wrap')?.closest('.acp-sec');
    const actionSec = document.getElementById('ac-auto-hint')?.closest('.acp-sec');

    // Bước 1: Nguồn Clip, Ngành Hàng & Thương Hiệu
    moveIfFound(behaviorSec, p1);
    moveIfFound(clipSec, p1);
    moveIfFound(document.getElementById('acpb-card'), p1);
    moveIfFound(document.getElementById('acbg-quick-card'), p1);

    // Bước 2: Lọc Câu Lặp, Timeline Cắt & Cấu Hình Skills
    moveIfFound(document.getElementById('acrr-card'), p2);
    moveIfFound(modeSec, p2);
    moveIfFound(skillsSec, p2);

    // Bước 3: Claude Motion Graphics v2 & Phụ Đề Karaoke / B-Roll
    moveIfFound(document.getElementById('acmd-card'), p3);
    moveIfFound(document.getElementById('accb-card'), p3);

    // Bước 4: Policy Guard, Safe-Zone & Nút Xuất / Kết Quả
    moveIfFound(document.getElementById('acpg-card'), p4);
    moveIfFound(document.getElementById('acsz-card'), p4);
    moveIfFound(actionSec, p4);

    // Gom gọn banner hành vi thành 1 dòng thanh mảnh
    if (behaviorSec) {
      behaviorSec.style.padding = '8px 12px';
    }

    setActiveStep(activeStep);
    return true;
  }

  // Tự động chuyển sang Bước 4 khi có kết quả dựng mới xuất hiện trong #ac-auto-result
  function watchResultAutoSwitch() {
    const autoResult = document.getElementById('ac-auto-result');
    if (!autoResult || autoResult.__acuiWatched) return;
    autoResult.__acuiWatched = true;
    lastResultChildCount = autoResult.children.length;

    const obs = new MutationObserver(() => {
      const curCount = autoResult.children.length;
      if (curCount > 0 && curCount !== lastResultChildCount) {
        if (activeStep !== 'all' && activeStep !== 'step4') {
          setActiveStep('step4');
        }
      }
      lastResultChildCount = curCount;
    });
    obs.observe(autoResult, { childList: true });
  }

  function runPolishPass() {
    injectStudioThemeCSS();
    organizeFloatingDock();
    const ok = organizeAutoTabIntoSteps();
    if (ok) watchResultAutoSwitch();
  }

  // Chạy liên tục trong 12 giây đầu để đón cả các Add-on nạp chậm phía sau
  let ticks = 0;
  const polisher = setInterval(() => {
    ticks += 1;
    runPolishPass();
    if (ticks > 48) clearInterval(polisher);
  }, 250);

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', runPolishPass);
  } else {
    runPolishPass();
  }
})();
