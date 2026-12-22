/**
 * ============================================================================
 * [DÁN LÊN GITHUB] — TỆP: patch_v4_3.js (nằm cùng thư mục với saas_pro_v4.html)
 * AI FB GROUP STUDIO — BẢN VÁ ĐẦY ĐỦ v4.7 (TỰ CẬP NHẬT DUYỆT BÀI + QUẢN LÝ BÀI & COMMENT)
 * ----------------------------------------------------------------------------
 * Tính năng trọn bộ:
 *  1. Quản lý Đa Hồ Sơ Tài Khoản Facebook (Multi-Profile Chrome Manager).
 *  2. Tích hợp Telegram Bot Báo Cáo & Phanh An Toàn chống Checkpoint.
 *  3. Mục độc lập "💬 Seeding Bài Nhóm" (Gắn Link đính kèm + Ảnh/Video + Lịch giờ).
 *  4. Trung Tâm Tải App Đa Nền Tảng (Windows .EXE + Android + iPhone PWA + Mã QR).
 *  5. MỚI (v4.7): Trung Tâm "📋 Quản Lý Bài & Comment" — tự động theo dõi trạng thái
 *     duyệt bài của Admin, quản lý bình luận riêng từng bài & tự thả comment khi bài duyệt.
 * ============================================================================
 */
(function initStage3CommercialPatch() {
    'use strict';

    // =========================================================================
    // 🔗 DÁN LINK GOOGLE DRIVE TẢI FILE "AI_FB_AutoPilot_Pro.zip/.rar" VÀO ĐÂY
    // (Sau khi dán vào giữa 2 dấu nháy đơn, mọi khách hàng bấm Tải Windows sẽ tải được ngay!)
    // =========================================================================
    const DEFAULT_WINDOWS_DOWNLOAD_URL = 'https://github.com/tommynguyen1557-collab/fb-autotools-studio/releases/download/v4.7/AI_FB_AutoPilot_Pro.zip';
    const PUBLIC_WEB_APP_URL = 'https://tommynguyen1557-collab.github.io/fb-autotools-studio/saas_pro_v4.html';

    const STAGE3_VERSION = 'v4.7 Post & Comment Manager';
    const STAGE3_CFG_KEY = 'FB_AI_STAGE3_COMMERCIAL_CFG_V1';
    const AUTO_SEED_CFG_KEY = 'FB_AI_STAGE45_AUTO_SEED_CFG_V1';
    const DOWNLOAD_CFG_KEY = 'FB_AI_STAGE46_DOWNLOAD_CFG_V1';
    const ROBOT_BRIDGE_ORIGIN = 'http://127.0.0.1:8765';
    const SAFETY_POLL_MS = 10000;

    // Lưu bản gốc của window.fetch trước khi gắn bộ chặn bổ sung cấu hình
    const nativeFetch = window.fetch.bind(window);

    // Giới hạn số nick Facebook theo gói cước thương mại
    const PROFILE_QUOTAS = {
        Starter: 1,
        Pro: 3,
        Agency: 99,
        Owner: 999
    };

    const defaultConfig = {
        telegram: {
            botToken: '',
            chatId: '',
            notifyPost: true,
            notifySeeding: false,
            notifySafety: true
        },
        safety: {
            delayMinSec: 25,
            delayMaxSec: 55,
            autoScrollFeed: true,
            safetyBrakeEnabled: true
        },
        profiles: [
            {
                id: 'profile_main_1',
                name: 'Nick Bán Hàng Chính #1',
                fbUrl: 'https://www.facebook.com',
                note: 'Hồ sơ mặc định sạch'
            }
        ],
        activeProfileId: 'profile_main_1'
    };

    const defaultAutoSeedConfig = {
        linksText: '',
        attachLinksText: '',
        attachLinkPrefix: '👉 Xem chi tiết tại đây:',
        commentsText: '',
        postsPerGroup: 2,
        delayMinSec: 20,
        delayMaxSec: 45,
        skipCommented: true,
        scheduleMode: 'interval', // 'interval' | 'slots'
        intervalMinutes: 15,
        timeSlots: ['08:30', '11:30', '15:00', '20:30']
    };

    // =========================================================================
    // 1. TIỆN ÍCH AN TOÀN, LƯU CẤU HÌNH ĐA NICK & AUTO SEEDING
    // =========================================================================
    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function safeToast(msg, type = 'info') {
        try {
            if (typeof window.showToast === 'function') {
                window.showToast(msg, type);
                return;
            }
        } catch (_) {}
        console.log(`[Toast:${type}] ${msg}`);
    }

    function safeLog(msg, type = 'info') {
        try {
            if (typeof window.addLog === 'function') {
                window.addLog(msg, type);
                return;
            }
        } catch (_) {}
        console.log(`[Log:${type}] ${msg}`);
    }

    function loadStage3Config() {
        const clone = JSON.parse(JSON.stringify(defaultConfig));
        try {
            const raw = localStorage.getItem(STAGE3_CFG_KEY);
            if (!raw) return clone;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return clone;
            return {
                telegram: { ...clone.telegram, ...(parsed.telegram || {}) },
                safety: { ...clone.safety, ...(parsed.safety || {}) },
                profiles: Array.isArray(parsed.profiles) && parsed.profiles.length
                    ? parsed.profiles
                    : clone.profiles,
                activeProfileId: parsed.activeProfileId || clone.activeProfileId
            };
        } catch (_) {
            return clone;
        }
    }

    let stage3Cfg = loadStage3Config();

    function saveStage3Config() {
        try {
            localStorage.setItem(STAGE3_CFG_KEY, JSON.stringify(stage3Cfg));
        } catch (_) {}
    }

    function loadAutoSeedConfig() {
        const clone = JSON.parse(JSON.stringify(defaultAutoSeedConfig));
        try {
            const raw = localStorage.getItem(AUTO_SEED_CFG_KEY);
            if (!raw) return clone;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return clone;
            return {
                ...clone,
                ...parsed,
                timeSlots: Array.isArray(parsed.timeSlots) && parsed.timeSlots.length
                    ? parsed.timeSlots
                    : clone.timeSlots
            };
        } catch (_) {
            return clone;
        }
    }

    let autoSeedCfg = loadAutoSeedConfig();

    function saveAutoSeedConfig() {
        try {
            localStorage.setItem(AUTO_SEED_CFG_KEY, JSON.stringify(autoSeedCfg));
        } catch (_) {}
    }

    function getCurrentPlanName() {
        try {
            const raw = localStorage.getItem('FB_AI_STUDIO_SAAS_V4_SESSION');
            if (raw) {
                const s = JSON.parse(raw);
                if (s && s.isOwner) return 'Owner';
                if (s && s.plan) return s.plan;
            }
        } catch (_) {}
        return 'Pro';
    }

    function getMaxProfilesAllowed() {
        const plan = getCurrentPlanName();
        return PROFILE_QUOTAS[plan] || PROFILE_QUOTAS.Pro;
    }

    function getActiveProfileObj() {
        return stage3Cfg.profiles.find(p => p.id === stage3Cfg.activeProfileId)
            || stage3Cfg.profiles[0]
            || defaultConfig.profiles[0];
    }

    // =========================================================================
    // 2. CẦU NỐI GIAO TIẾP VỚI AUTO-PILOT (.EXE) & BỘ CHẶN FETCH TỰ ĐỒNG BỘ
    // =========================================================================
    async function bridgePostJson(path, payloadObj) {
        const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payloadObj || {})
        });
        const data = await res.json().catch(() => ({}));
        return { ok: res.ok, status: res.status, data };
    }

    async function pushStage3ConfigToAutoPilot(verbose = false) {
        try {
            const activeProfile = getActiveProfileObj();
            const res = await bridgePostJson('/config-stage3', {
                safety: stage3Cfg.safety,
                telegram: stage3Cfg.telegram,
                activeProfile: {
                    id: activeProfile.id,
                    name: activeProfile.name
                }
            });
            if (verbose) {
                safeToast(
                    res.ok
                        ? '✅ Đã lưu và đồng bộ cấu hình Đa Nick / Phanh An Toàn sang Auto-Pilot!'
                        : 'Đã lưu cấu hình trên Web (Auto-Pilot chưa phản hồi).',
                    res.ok ? 'success' : 'warning'
                );
            }
            return res.ok;
        } catch (_) {
            if (verbose) {
                safeToast('Đã lưu cấu hình trên Web! Mở file AI_FB_AutoPilot_Pro.exe để tự đồng bộ.', 'info');
            }
            return false;
        }
    }

    function installBridgeFetchInterceptor() {
        if (window.__s3FetchIntercepted) return;
        window.__s3FetchIntercepted = true;

        window.fetch = async function patchedStage3Fetch(input, init) {
            try {
                const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
                if (urlStr.startsWith(ROBOT_BRIDGE_ORIGIN)) {
                    const activeProf = getActiveProfileObj();
                    if (urlStr.includes('/post') && init && init.body instanceof FormData) {
                        if (!init.body.has('profile_id')) init.body.append('profile_id', activeProf.id);
                        if (!init.body.has('safety_config')) init.body.append('safety_config', JSON.stringify(stage3Cfg.safety));
                        if (!init.body.has('telegram_config')) init.body.append('telegram_config', JSON.stringify(stage3Cfg.telegram));
                    } else if (urlStr.includes('/comment') && init && typeof init.body === 'string') {
                        try {
                            const parsed = JSON.parse(init.body);
                            parsed.profile_id = parsed.profile_id || activeProf.id;
                            parsed.safety_config = stage3Cfg.safety;
                            parsed.telegram_config = stage3Cfg.telegram;
                            init = { ...init, body: JSON.stringify(parsed) };
                        } catch (_) {}
                    }
                }
            } catch (_) {}
            return nativeFetch(input, init);
        };
    }

    // =========================================================================
    // 3. QUẢN LÝ ĐA HỒ SƠ NICK FACEBOOK & TELEGRAM BOT
    // =========================================================================
    async function addNewFacebookProfile() {
        const nameEl = document.getElementById('s3NewProfileName');
        const urlEl = document.getElementById('s3NewProfileUrl');
        const noteEl = document.getElementById('s3NewProfileNote');
        const name = (nameEl?.value || '').trim();
        if (!name) {
            safeToast('Vui lòng nhập tên gợi nhớ cho nick Facebook mới!', 'warning');
            return;
        }

        const maxAllowed = getMaxProfilesAllowed();
        if (stage3Cfg.profiles.length >= maxAllowed) {
            safeToast(`🔒 Gói ${getCurrentPlanName()} cho phép tối đa ${maxAllowed} nick Facebook. Liên hệ nâng cấp gói cao hơn!`, 'warning');
            return;
        }

        const id = 'profile_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 6);
        stage3Cfg.profiles.push({
            id,
            name,
            fbUrl: (urlEl?.value || '').trim() || 'https://www.facebook.com',
            note: (noteEl?.value || '').trim() || 'Hồ sơ độc lập'
        });
        saveStage3Config();

        if (nameEl) nameEl.value = '';
        if (urlEl) urlEl.value = '';
        if (noteEl) noteEl.value = '';

        renderProfilesManagerUI();
        updateCampaignProfileBar();
        safeToast(`✅ Đã thêm hồ sơ "${name}"! Bấm "Chuyển Nick" để mở Chrome sạch cho nick này.`, 'success');
    }

    async function switchActiveFacebookProfile(profileId, openChromeNow = true) {
        const prof = stage3Cfg.profiles.find(p => p.id === profileId);
        if (!prof) return;

        stage3Cfg.activeProfileId = prof.id;
        saveStage3Config();
        renderProfilesManagerUI();
        updateCampaignProfileBar();

        if (!openChromeNow) {
            await pushStage3ConfigToAutoPilot(false);
            safeToast(`Đã chọn hồ sơ "${prof.name}".`, 'info');
            return;
        }

        try {
            const res = await bridgePostJson('/switch-profile', {
                profileId: prof.id,
                profileName: prof.name,
                fbUrl: prof.fbUrl || 'https://www.facebook.com'
            });
            if (res.ok) {
                safeToast(`🚀 Đang mở Chrome sạch cho "${prof.name}"!`, 'success');
            } else {
                safeToast('Không mở được Chrome — hãy kiểm tra Auto-Pilot (.exe) đã bật chưa!', 'warning');
            }
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe) để mở Chrome cho nick này!', 'warning');
        }
    }

    function deleteFacebookProfile(profileId) {
        if (stage3Cfg.profiles.length <= 1) {
            safeToast('Cần giữ lại ít nhất 1 hồ sơ nick Facebook mặc định!', 'warning');
            return;
        }
        const doDelete = () => {
            stage3Cfg.profiles = stage3Cfg.profiles.filter(p => p.id !== profileId);
            if (stage3Cfg.activeProfileId === profileId) {
                stage3Cfg.activeProfileId = stage3Cfg.profiles[0].id;
            }
            saveStage3Config();
            renderProfilesManagerUI();
            updateCampaignProfileBar();
            safeToast('🗑️ Đã xóa hồ sơ nick Facebook khỏi danh sách.', 'info');
        };
        if (typeof window.openConfirmModal === 'function') {
            window.openConfirmModal('Xóa hồ sơ nick Facebook này khỏi danh sách quản lý?', doDelete);
        } else {
            doDelete();
        }
    }

    async function testTelegramConnection() {
        readStage3InputsToConfig();
        const { botToken, chatId } = stage3Cfg.telegram;
        if (!botToken || !chatId) {
            safeToast('Vui lòng nhập đầy đủ Telegram Bot Token và Chat ID trước khi Test!', 'warning');
            return;
        }
        try {
            const res = await bridgePostJson('/telegram-send', {
                botToken,
                chatId,
                text: `✅ <b>AI FB GROUP STUDIO PRO — KẾT NỐI TELEGRAM THÀNH CÔNG!</b>\n• Phiên bản: ${STAGE3_VERSION}`
            });
            if (res.ok && res.data?.ok) {
                safeToast('📩 Đã gửi tin nhắn Test thành công về Telegram của bạn!', 'success');
            } else {
                safeToast(`Lỗi gửi Telegram: ${res.data?.reason || 'Kiểm tra lại Bot Token / Chat ID hoặc bấm Start với Bot!'}`, 'error');
            }
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe) để gửi thử Telegram!', 'warning');
        }
    }

    // =========================================================================
    // 4. GIÁM SÁT PHANH AN TOÀN CHỐNG CHECKPOINT (SAFETY BRAKE MONITOR)
    // =========================================================================
    let safetyPollTimer = null;

    async function checkSafetyBrakeStatus() {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/safety-status`, { method: 'GET' });
            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            const banner = document.getElementById('s3SafetyAlertBanner');
            const textEl = document.getElementById('s3SafetyAlertText');
            if (!banner) return;

            if (data && data.safetyTripped) {
                banner.classList.remove('hidden');
                if (textEl) textEl.textContent = data.reason || 'Facebook yêu cầu xác minh bảo mật — Auto-Pilot đã tự dừng để bảo vệ nick.';
                if (typeof window.stopCampaign === 'function' && window.state && window.state.isRunning) {
                    window.stopCampaign();
                }
            } else {
                banner.classList.add('hidden');
            }
        } catch (_) {}
    }

    function startSafetyBrakeMonitor() {
        if (safetyPollTimer) clearInterval(safetyPollTimer);
        safetyPollTimer = setInterval(checkSafetyBrakeStatus, SAFETY_POLL_MS);
    }

    async function resetSafetyBrakeState() {
        try {
            const res = await bridgePostJson('/safety-reset', {});
            if (res.ok) {
                const banner = document.getElementById('s3SafetyAlertBanner');
                if (banner) banner.classList.add('hidden');
                safeToast('✅ Đã gỡ Phanh An Toàn — bạn có thể tiếp tục chạy chiến dịch!', 'success');
            }
        } catch (_) {
            safeToast('Không thể kết nối Auto-Pilot để gỡ phanh!', 'warning');
        }
    }

    // =========================================================================
    // 5A. ĐỘNG CƠ LỊCH & XỬ LÝ MỤC "💬 SEEDING BÀI NHÓM" (LINK + ẢNH/VIDEO)
    // =========================================================================
    const autoSeedRuntime = {
        isRunning: false,
        mediaFiles: [], // { file, name, type, previewUrl }
        secondsRemaining: 900,
        cycleCount: 0,
        lastSlotTriggeredKey: '',
        tickTimer: null,
        historyPollTimer: null
    };

    function formatMMSS(totalSec) {
        const s = Math.max(0, Math.floor(totalSec));
        const m = String(Math.floor(s / 60)).padStart(2, '0');
        const r = String(s % 60).padStart(2, '0');
        return `${m}:${r}`;
    }

    function parseLineList(raw) {
        return String(raw || '')
            .split(/\r?\n/)
            .map(l => l.trim())
            .filter(Boolean);
    }

    function readAutoSeedInputsToConfig() {
        const g = (id) => document.getElementById(id);
        if (g('s45SeedLinksInput')) autoSeedCfg.linksText = g('s45SeedLinksInput').value;
        if (g('s45AttachLinksInput')) autoSeedCfg.attachLinksText = g('s45AttachLinksInput').value;
        if (g('s45AttachLinkPrefixInput')) autoSeedCfg.attachLinkPrefix = g('s45AttachLinkPrefixInput').value;
        if (g('s45SeedCommentsInput')) autoSeedCfg.commentsText = g('s45SeedCommentsInput').value;
        if (g('s45PostsPerGroupInput')) autoSeedCfg.postsPerGroup = Math.max(1, Math.min(20, parseInt(g('s45PostsPerGroupInput').value, 10) || 2));
        if (g('s45DelayMinInput')) autoSeedCfg.delayMinSec = Math.max(8, Math.min(600, parseInt(g('s45DelayMinInput').value, 10) || 20));
        if (g('s45DelayMaxInput')) autoSeedCfg.delayMaxSec = Math.max(autoSeedCfg.delayMinSec + 5, Math.min(900, parseInt(g('s45DelayMaxInput').value, 10) || 45));
        if (g('s45SkipCommentedToggle')) autoSeedCfg.skipCommented = Boolean(g('s45SkipCommentedToggle').checked);
        if (g('s45IntervalMinInput')) autoSeedCfg.intervalMinutes = Math.max(1, Math.min(1440, parseInt(g('s45IntervalMinInput').value, 10) || 15));
        saveAutoSeedConfig();
    }

    function renderAutoSeedMediaGrid() {
        const grid = document.getElementById('s45MediaPreviewGrid');
        const badge = document.getElementById('s45MediaBadge');
        const clearBtn = document.getElementById('s45ClearMediaBtn');
        const list = autoSeedRuntime.mediaFiles;

        if (badge) badge.textContent = `${list.length}/6 tệp`;
        if (clearBtn) clearBtn.classList.toggle('hidden', list.length === 0);
        if (!grid) return;

        if (!list.length) {
            grid.classList.add('hidden');
            grid.innerHTML = '';
            return;
        }
        grid.classList.remove('hidden');
        grid.innerHTML = '';

        list.forEach((item, idx) => {
            const isVideo = (item.type || '').startsWith('video/');
            const card = document.createElement('div');
            card.className = 'relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-900';
            card.innerHTML = isVideo
                ? `<video src="${item.previewUrl}" class="w-full h-full object-cover" muted></video>
                   <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-bold">🎬 VID</span>`
                : `<img src="${item.previewUrl}" alt="Media ${idx + 1}" class="w-full h-full object-cover">
                   <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-bold">#${idx + 1}</span>`;
            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'absolute top-1 right-1 w-5 h-5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold flex items-center justify-center shadow';
            delBtn.textContent = '×';
            delBtn.onclick = () => {
                URL.revokeObjectURL(item.previewUrl);
                autoSeedRuntime.mediaFiles.splice(idx, 1);
                renderAutoSeedMediaGrid();
            };
            card.appendChild(delBtn);
            grid.appendChild(card);
        });
    }

    function handleAutoSeedMediaUpload(e) {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        const remain = 6 - autoSeedRuntime.mediaFiles.length;
        if (remain <= 0) {
            safeToast('Đã đạt giới hạn tối đa 6 tệp Ảnh / Video!', 'warning');
            e.target.value = '';
            return;
        }
        files.slice(0, remain).forEach(file => {
            autoSeedRuntime.mediaFiles.push({
                file,
                name: file.name,
                type: file.type || '',
                previewUrl: URL.createObjectURL(file)
            });
        });
        renderAutoSeedMediaGrid();
        e.target.value = '';
    }

    function clearAllAutoSeedMedia() {
        autoSeedRuntime.mediaFiles.forEach(item => {
            if (item.previewUrl) URL.revokeObjectURL(item.previewUrl);
        });
        autoSeedRuntime.mediaFiles = [];
        renderAutoSeedMediaGrid();
    }

    function setAutoSeedScheduleMode(mode) {
        autoSeedCfg.scheduleMode = mode === 'slots' ? 'slots' : 'interval';
        saveAutoSeedConfig();
        const intBtn = document.getElementById('s45ModeIntervalBtn');
        const slotBtn = document.getElementById('s45ModeSlotsBtn');
        const intBox = document.getElementById('s45IntervalConfigBox');
        const slotBox = document.getElementById('s45SlotsConfigBox');

        if (intBtn) {
            intBtn.className = autoSeedCfg.scheduleMode === 'interval'
                ? 'flex-1 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white shadow-sm transition'
                : 'flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
        }
        if (slotBtn) {
            slotBtn.className = autoSeedCfg.scheduleMode === 'slots'
                ? 'flex-1 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white shadow-sm transition'
                : 'flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
        }
        if (intBox) intBox.classList.toggle('hidden', autoSeedCfg.scheduleMode !== 'interval');
        if (slotBox) slotBox.classList.toggle('hidden', autoSeedCfg.scheduleMode !== 'slots');
        updateAutoSeedCountdownDisplay();
    }

    function renderAutoSeedTimeSlots() {
        const wrap = document.getElementById('s45TimeSlotsChips');
        if (!wrap) return;
        wrap.innerHTML = '';
        autoSeedCfg.timeSlots.sort().forEach((slot, idx) => {
            const chip = document.createElement('span');
            chip.className = 'inline-flex items-center gap-1.5 px-3 py-1 rounded-xl bg-white border border-indigo-200 text-indigo-800 text-xs font-extrabold shadow-xs';
            chip.innerHTML = `<span>⏰ ${escapeHtml(slot)}</span><button type="button" class="text-rose-500 hover:text-rose-700 font-black">×</button>`;
            chip.querySelector('button').onclick = () => {
                autoSeedCfg.timeSlots.splice(idx, 1);
                saveAutoSeedConfig();
                renderAutoSeedTimeSlots();
                updateAutoSeedCountdownDisplay();
            };
            wrap.appendChild(chip);
        });
    }

    function addAutoSeedTimeSlot() {
        const inp = document.getElementById('s45AddSlotInput');
        const val = (inp?.value || '').trim();
        if (!val) {
            safeToast('Vui lòng chọn khung giờ trước khi bấm Thêm!', 'warning');
            return;
        }
        if (!autoSeedCfg.timeSlots.includes(val)) {
            autoSeedCfg.timeSlots.push(val);
            saveAutoSeedConfig();
            renderAutoSeedTimeSlots();
            updateAutoSeedCountdownDisplay();
        }
    }

    function updateAutoSeedControlButtons() {
        const startBtn = document.getElementById('s45StartSeedBtn');
        const stopBtn = document.getElementById('s45StopSeedBtn');
        const liveDot = document.getElementById('s45SidebarSeedLiveDot');
        if (startBtn) startBtn.classList.toggle('hidden', autoSeedRuntime.isRunning);
        if (stopBtn) stopBtn.classList.toggle('hidden', !autoSeedRuntime.isRunning);
        if (liveDot) liveDot.classList.toggle('hidden', !autoSeedRuntime.isRunning);
    }

    function updateAutoSeedCountdownDisplay() {
        const disp = document.getElementById('s45CountdownDisplay');
        const sub = document.getElementById('s45CountdownSubtext');
        const cyc = document.getElementById('s45CycleCountDisplay');
        if (cyc) cyc.textContent = `#${autoSeedRuntime.cycleCount}`;
        if (!disp || !sub) return;

        if (autoSeedCfg.scheduleMode === 'slots') {
            disp.textContent = autoSeedCfg.timeSlots.length ? `${autoSeedCfg.timeSlots.length} khung giờ` : '--:--';
            sub.textContent = autoSeedRuntime.isRunning
                ? `Đang canh giờ: ${autoSeedCfg.timeSlots.join(', ')}`
                : 'Chờ bật lịch khung giờ';
        } else {
            const sec = autoSeedRuntime.isRunning
                ? autoSeedRuntime.secondsRemaining
                : (autoSeedCfg.intervalMinutes || 15) * 60;
            disp.textContent = formatMMSS(sec);
            sub.textContent = autoSeedRuntime.isRunning
                ? `Tự lặp lại mỗi ${autoSeedCfg.intervalMinutes} phút`
                : 'Chờ bật lịch';
        }
    }

    async function dispatchAutoSeedBatch(triggerLabel = 'Theo lịch') {
        readAutoSeedInputsToConfig();
        const links = parseLineList(autoSeedCfg.linksText).filter(u => /^https?:\/\//i.test(u));
        const attachLinks = parseLineList(autoSeedCfg.attachLinksText).filter(u => /^https?:\/\//i.test(u));
        const comments = parseLineList(autoSeedCfg.commentsText);

        if (!links.length) {
            safeToast('Vui lòng dán ít nhất 1 Link Nhóm hoặc Link Bài Viết ở Mục A!', 'warning');
            return false;
        }
        if (!comments.length && !attachLinks.length && !autoSeedRuntime.mediaFiles.length) {
            safeToast('Vui lòng nhập ít nhất 1 Link đính kèm, mẫu bình luận hoặc chọn Ảnh/Video!', 'warning');
            return false;
        }

        const fd = new FormData();
        fd.append('links', JSON.stringify(links));
        fd.append('attach_links', JSON.stringify(attachLinks));
        fd.append('attach_link_prefix', autoSeedCfg.attachLinkPrefix || '');
        fd.append('comments', JSON.stringify(comments));
        fd.append('posts_per_group', String(autoSeedCfg.postsPerGroup || 2));
        fd.append('delay_min', String(autoSeedCfg.delayMinSec || 20));
        fd.append('delay_max', String(autoSeedCfg.delayMaxSec || 45));
        fd.append('skip_commented', String(Boolean(autoSeedCfg.skipCommented)));
        fd.append('profile_id', getActiveProfileObj().id);
        fd.append('trigger_label', triggerLabel);

        autoSeedRuntime.mediaFiles.forEach((m, idx) => {
            if (m.file) fd.append('media', m.file, m.name || `seed_media_${idx + 1}`);
        });

        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/auto-seed-group`, {
                method: 'POST',
                body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                safeToast(`Lỗi gửi lệnh Seeding: ${data.error || 'Auto-Pilot từ chối yêu cầu'}`, 'error');
                return false;
            }
            autoSeedRuntime.cycleCount += 1;
            updateAutoSeedCountdownDisplay();
            safeToast(`🚀 Đã gửi lượt Seeding (${triggerLabel}) cho ${links.length} mục tiêu sang Auto-Pilot!`, 'success');
            safeLog(`[Seeding Bài Nhóm] Đã gửi lượt #${autoSeedRuntime.cycleCount} (${links.length} link nhóm/bài, ${attachLinks.length} link đính kèm, ${autoSeedRuntime.mediaFiles.length} ảnh/video).`, 'success');
            setTimeout(refreshAutoSeedHistory, 2500);
            return true;
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe)! Hãy mở phần mềm AI_FB_AutoPilot_Pro.exe trước.', 'warning');
            return false;
        }
    }

    async function startAutoSeedScheduler() {
        readAutoSeedInputsToConfig();
        const links = parseLineList(autoSeedCfg.linksText).filter(u => /^https?:\/\//i.test(u));
        if (!links.length) {
            safeToast('Vui lòng dán ít nhất 1 Link Nhóm hoặc Link Bài Viết ở Mục A trước!', 'warning');
            return;
        }
        if (autoSeedCfg.scheduleMode === 'slots' && !autoSeedCfg.timeSlots.length) {
            safeToast('Vui lòng thêm ít nhất 1 khung giờ chạy trong ngày!', 'warning');
            return;
        }

        autoSeedRuntime.isRunning = true;
        autoSeedRuntime.secondsRemaining = (autoSeedCfg.intervalMinutes || 15) * 60;
        updateAutoSeedControlButtons();
        updateAutoSeedCountdownDisplay();

        if (autoSeedCfg.scheduleMode === 'interval') {
            await dispatchAutoSeedBatch('Lượt khởi chạy');
        } else {
            safeToast(`⏰ Đã bật lịch Seeding theo khung giờ: ${autoSeedCfg.timeSlots.join(', ')}`, 'success');
        }

        if (autoSeedRuntime.tickTimer) clearInterval(autoSeedRuntime.tickTimer);
        autoSeedRuntime.tickTimer = setInterval(async () => {
            if (!autoSeedRuntime.isRunning) return;

            if (autoSeedCfg.scheduleMode === 'interval') {
                autoSeedRuntime.secondsRemaining -= 1;
                if (autoSeedRuntime.secondsRemaining <= 0) {
                    autoSeedRuntime.secondsRemaining = (autoSeedCfg.intervalMinutes || 15) * 60;
                    await dispatchAutoSeedBatch(`Chu kỳ ${autoSeedCfg.intervalMinutes} phút`);
                }
                updateAutoSeedCountdownDisplay();
            } else {
                const now = new Date();
                const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
                const dayKey = `${now.toISOString().slice(0, 10)}_${hhmm}`;
                if (autoSeedCfg.timeSlots.includes(hhmm) && autoSeedRuntime.lastSlotTriggeredKey !== dayKey) {
                    autoSeedRuntime.lastSlotTriggeredKey = dayKey;
                    await dispatchAutoSeedBatch(`Khung giờ ${hhmm}`);
                }
            }
        }, 1000);
    }

    async function stopAutoSeedScheduler(notify = true) {
        autoSeedRuntime.isRunning = false;
        if (autoSeedRuntime.tickTimer) {
            clearInterval(autoSeedRuntime.tickTimer);
            autoSeedRuntime.tickTimer = null;
        }
        updateAutoSeedControlButtons();
        updateAutoSeedCountdownDisplay();
        try {
            await bridgePostJson('/seed-stop', {});
        } catch (_) {}
        if (notify) safeToast('⏹️ Đã dừng lịch Tự Động Seeding Bài Nhóm.', 'info');
    }

    async function refreshAutoSeedHistory() {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/seed-history`, { method: 'GET' });
            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            const list = Array.isArray(data.history) ? data.history : [];
            const totalMem = Number(data.totalSeededCount || 0);

            const totalEl = document.getElementById('s45TotalSeededDisplay');
            const memEl = document.getElementById('s45MemoryCountLabel');
            const listEl = document.getElementById('s45HistoryList');

            const okCount = list.filter(x => x.status === 'success').length;
            if (totalEl) totalEl.textContent = String(okCount);
            if (memEl) memEl.textContent = `Đã ghi nhớ ${totalMem} bài`;
            if (!listEl) return;

            if (!list.length) {
                listEl.innerHTML = '<p class="text-xs text-slate-400 italic text-center py-6">Chưa có lượt seeding bài nhóm nào.</p>';
                return;
            }

            listEl.innerHTML = '';
            list.forEach(item => {
                const isOk = item.status === 'success';
                const row = document.createElement('div');
                row.className = `p-3 rounded-xl border text-xs space-y-1 ${isOk ? 'bg-emerald-50/70 border-emerald-200' : 'bg-slate-50 border-slate-200'}`;
                row.innerHTML = `
                    <div class="flex items-center justify-between gap-2">
                        <span class="font-extrabold ${isOk ? 'text-emerald-700' : 'text-amber-700'}">${isOk ? '✅ Seeding thành công' : '⏭️ Bỏ qua / Lỗi'}</span>
                        <span class="text-[10px] text-slate-400 font-mono">${escapeHtml(item.time || '')}</span>
                    </div>
                    ${item.comment ? `<div class="text-slate-700 line-clamp-2 whitespace-pre-wrap">${escapeHtml(item.comment)}</div>` : ''}
                    ${item.message ? `<div class="text-[11px] text-amber-700">${escapeHtml(item.message)}</div>` : ''}
                    <div class="flex items-center justify-between gap-2 pt-0.5">
                        <span class="text-[10px] text-indigo-700 font-bold truncate">${item.mediaName ? '📎 ' + escapeHtml(item.mediaName) : ''}</span>
                        ${item.postUrl ? `<a href="${escapeHtml(item.postUrl)}" target="_blank" rel="noopener noreferrer" class="text-[11px] font-bold text-blue-600 hover:underline shrink-0">🔗 Xem bài viết</a>` : ''}
                    </div>
                `;
                listEl.appendChild(row);
            });
        } catch (_) {}
    }

    async function clearSeededPostsMemory() {
        const doReset = async () => {
            try {
                await bridgePostJson('/seed-clear-history', {});
                await refreshAutoSeedHistory();
                safeToast('🧹 Đã xóa sạch bộ nhớ bài đã seeding!', 'success');
            } catch (_) {
                safeToast('Chưa kết nối Auto-Pilot (.exe) để xóa bộ nhớ!', 'warning');
            }
        };
        if (typeof window.openConfirmModal === 'function') {
            window.openConfirmModal('Xóa bộ nhớ các bài đã từng seeding để cho phép comment lại từ đầu?', doReset);
        } else {
            doReset();
        }
    }

    function generateAISeedComments() {
        const samples = [
            '{Chào cả nhà|Xin chào mọi người}, bên mình đang có mẫu mới cực ưng, ai cần xem chi tiết bấm link bên dưới nhé!',
            '{Góc chia sẻ nhẹ|Mình để đây cho ai cần}: đợt này đang có ưu đãi tốt lắm, mọi người tham khảo thêm tại link này nha!',
            'Bài viết hay quá ạ! Ai cần tìm hiểu thêm về dòng sản phẩm này cứ ghé xem mẫu thực tế ở link dưới nhé!',
            '{Hữu ích quá ạ|Đúng cái nhiều người đang tìm}, tiện đây mình gửi thêm thông tin chi tiết cho cả nhà tham khảo nhé!',
            'Ai đang quan tâm chủ đề này có thể xem thêm bảng giá & phản hồi thực tế ngay tại đây nha mọi người!'
        ].join('\n');
        const ta = document.getElementById('s45SeedCommentsInput');
        if (ta) {
            ta.value = samples;
            readAutoSeedInputsToConfig();
            safeToast('✨ Đã tạo sẵn 5 mẫu bình luận Seeding xoay vòng {A|B|C} cực tự nhiên!', 'success');
        }
    }

    // =========================================================================
    // 5B. TRUNG TÂM TẢI XUỐNG ĐA NỀN TẢNG (WINDOWS .EXE + ANDROID + IOS PWA)
    // =========================================================================
    let deferredPwaPrompt = null;
    let activeDownloadGuideTab = 'windows';

    const defaultDownloadCfg = {
        windowsUrl: DEFAULT_WINDOWS_DOWNLOAD_URL,
        versionLabel: 'v4.6 All-in-One',
        fileSizeLabel: '~52 MB • Windows 10/11 (64-bit)',
        releaseNote: 'Bản Full tự động 100%: Mở 1-Click không màn hình đen, hỗ trợ Seeding kèm Link/Ảnh/Video & qua 2FA mượt mà.'
    };

    function loadDownloadConfig() {
        const base = { ...defaultDownloadCfg };
        try {
            const raw = localStorage.getItem(DOWNLOAD_CFG_KEY);
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return base;
            return {
                ...base,
                ...parsed,
                // Ưu tiên link đã cấu hình cố định trong file nếu trên máy khách chưa có link riêng
                windowsUrl: (parsed.windowsUrl || '').trim() || DEFAULT_WINDOWS_DOWNLOAD_URL
            };
        } catch (_) {
            return base;
        }
    }

    function saveDownloadConfig(cfg) {
        try {
            localStorage.setItem(DOWNLOAD_CFG_KEY, JSON.stringify(cfg));
        } catch (_) {}
    }

    let downloadCfg = loadDownloadConfig();

    function isOwnerLoggedIn() {
        try {
            const raw = localStorage.getItem('FB_AI_STUDIO_SAAS_V4_SESSION');
            if (!raw) return false;
            const s = JSON.parse(raw);
            return Boolean(s && s.isOwner);
        } catch (_) {
            return false;
        }
    }

    function detectUserPlatform() {
        const ua = (navigator.userAgent || '').toLowerCase();
        if (/iphone|ipad|ipod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)) {
            return { os: 'ios', label: 'iPhone / iPad (iOS)', icon: '🍎', isMobile: true };
        }
        if (/android/.test(ua)) {
            return { os: 'android', label: 'Điện thoại Android', icon: '🤖', isMobile: true };
        }
        if (/windows|win32|win64/.test(ua)) {
            return { os: 'windows', label: 'Máy tính Windows', icon: '💻', isMobile: false };
        }
        if (/macintosh|mac os/.test(ua)) {
            return { os: 'mac', label: 'Máy tính macOS', icon: '🖥️', isMobile: false };
        }
        return { os: 'windows', label: 'Thiết bị của bạn', icon: '✨', isMobile: false };
    }

    function getPublicShareUrl() {
        try {
            const href = window.location.href || '';
            if (/^https?:\/\/(127\.0\.0\.1|localhost)/i.test(href) || href.startsWith('file:')) {
                return PUBLIC_WEB_APP_URL;
            }
            return href.split('#')[0];
        } catch (_) {
            return PUBLIC_WEB_APP_URL;
        }
    }

    function normalizeDownloadLink(rawUrl) {
        const clean = (rawUrl || '').trim();
        if (!clean) return '';
        // Tự động chuyển link chia sẻ Google Drive sang đường dẫn tải trực tiếp tiện lợi
        const gdriveMatch = clean.match(/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/i);
        if (gdriveMatch && gdriveMatch[1]) {
            return `https://drive.google.com/uc?export=download&id=${gdriveMatch[1]}`;
        }
        return clean;
    }

    function copyTextFallback(text, okMsg) {
        if (typeof window.copyRawText === 'function') {
            window.copyRawText(text, okMsg);
            return;
        }
        try {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.style.position = 'fixed';
            ta.style.opacity = '0';
            document.body.appendChild(ta);
            ta.select();
            document.execCommand('copy');
            document.body.removeChild(ta);
            safeToast(okMsg || 'Đã sao chép!', 'success');
        } catch (_) {
            safeToast('Không thể sao chép tự động, vui lòng bôi đen và nhấn Ctrl + C!', 'warning');
        }
    }

    function initMobilePWASupport() {
        try {
            const head = document.head;
            if (!head || document.getElementById('s46PwaManifestLink')) return;

            const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#2563eb"/><stop offset="100%" stop-color="#7c3aed"/></linearGradient></defs><rect width="512" height="512" rx="112" fill="url(#g)"/><text x="50%" y="56%" text-anchor="middle" dominant-baseline="middle" font-size="270">🚀</text></svg>`;
            const iconDataUrl = 'data:image/svg+xml,' + encodeURIComponent(iconSvg);

            const metas = [
                ['apple-mobile-web-app-capable', 'yes'],
                ['apple-mobile-web-app-status-bar-style', 'black-translucent'],
                ['apple-mobile-web-app-title', 'AI FB Studio'],
                ['mobile-web-app-capable', 'yes'],
                ['theme-color', '#0f172a']
            ];
            metas.forEach(([name, content]) => {
                if (!document.querySelector(`meta[name="${name}"]`)) {
                    const m = document.createElement('meta');
                    m.name = name;
                    m.content = content;
                    head.appendChild(m);
                }
            });

            const appleIcon = document.createElement('link');
            appleIcon.rel = 'apple-touch-icon';
            appleIcon.href = iconDataUrl;
            head.appendChild(appleIcon);

            // Chỉ gắn Web App Manifest (PWA) khi chạy trên tên miền Web thật (https://)
            // Tránh cảnh báo "start_url ignored, should be same origin" khi mở qua .EXE (127.0.0.1)
            const currentHref = (window.location.href || '').split('#')[0];
            const isLocalOrFile = window.location.protocol === 'file:'
                || /^https?:\/\/(127\.0\.0\.1|localhost)\b/i.test(currentHref);

            if (!isLocalOrFile && /^https?:\/\//i.test(currentHref)) {
                const manifestObj = {
                    name: 'AI FB Group Studio Pro',
                    short_name: 'AI FB Studio',
                    description: 'Công cụ AI tự động đăng bài & Seeding hội nhóm Facebook chuyên nghiệp',
                    start_url: currentHref,
                    display: 'standalone',
                    background_color: '#0f172a',
                    theme_color: '#2563eb',
                    icons: [
                        { src: iconDataUrl, sizes: '192x192', type: 'image/svg+xml' },
                        { src: iconDataUrl, sizes: '512x512', type: 'image/svg+xml' }
                    ]
                };
                const blob = new Blob([JSON.stringify(manifestObj)], { type: 'application/manifest+json' });
                const manifestLink = document.createElement('link');
                manifestLink.id = 's46PwaManifestLink';
                manifestLink.rel = 'manifest';
                manifestLink.href = URL.createObjectURL(blob);
                head.appendChild(manifestLink);
            }

            window.addEventListener('beforeinstallprompt', (e) => {
                e.preventDefault();
                deferredPwaPrompt = e;
                document.querySelectorAll('.s46-android-install-label').forEach(el => {
                    el.textContent = '📲 Cài App Ngay (1 Chạm)';
                });
            });

            window.addEventListener('appinstalled', () => {
                deferredPwaPrompt = null;
                safeToast('🎉 Đã cài đặt AI FB Group Studio ra màn hình chính điện thoại thành công!', 'success');
            });
        } catch (_) {}
    }

    function triggerWindowsAppDownload() {
        const rawUrl = (downloadCfg.windowsUrl || '').trim();
        if (!rawUrl) {
            if (isOwnerLoggedIn()) {
                safeToast('💡 Bạn chưa gắn link Google Drive tải file .EXE! Kéo xuống khung màu vàng bên dưới để dán link nhé.', 'warning');
                const ownerBox = document.getElementById('s46OwnerDownloadConfigBox');
                if (ownerBox) {
                    ownerBox.classList.remove('hidden');
                    ownerBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }
            } else {
                safeToast('📩 Link tải file cài đặt Windows đang được cập nhật. Vui lòng nhắn Zalo CSKH ở góc dưới trái để nhận file .EXE ngay!', 'info');
            }
            return;
        }

        const finalUrl = normalizeDownloadLink(rawUrl);
        window.open(finalUrl, '_blank', 'noopener,noreferrer');
        safeToast('⬇️ Đang bắt đầu tải AI_FB_AutoPilot_Pro cho Windows! Tải xong hãy mở file và làm theo hướng dẫn 3 bước bên dưới.', 'success');
        switchDownloadGuideTab('windows');
    }

    async function triggerAndroidPwaInstall() {
        if (deferredPwaPrompt) {
            try {
                deferredPwaPrompt.prompt();
                const choice = await deferredPwaPrompt.userChoice;
                if (choice && choice.outcome === 'accepted') {
                    safeToast('🎉 Đang thêm biểu tượng AI FB Group Studio ra màn hình chính Android...', 'success');
                }
                deferredPwaPrompt = null;
                return;
            } catch (_) {}
        }

        switchDownloadGuideTab('android');
        const guideBox = document.getElementById('s46InstallGuideCard');
        if (guideBox) guideBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        safeToast('📱 Trên Chrome Android: Bấm dấu 3 chấm (⋮) góc trên phải → chọn "Cài đặt ứng dụng" hoặc "Thêm vào màn hình chính"!', 'info');
    }

    function triggerIosPwaGuide() {
        switchDownloadGuideTab('ios');
        const guideBox = document.getElementById('s46InstallGuideCard');
        if (guideBox) guideBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
        safeToast('🍎 Trên Safari iPhone: Bấm nút Chia sẻ (⬆️) ở đáy màn hình → chọn "Thêm vào MH chính" → bấm "Thêm"!', 'info');
    }

    function switchDownloadGuideTab(tab) {
        activeDownloadGuideTab = tab;
        ['windows', 'android', 'ios'].forEach(key => {
            const btn = document.getElementById(`s46GuideTabBtn_${key}`);
            const pane = document.getElementById(`s46GuidePane_${key}`);
            const isActive = key === tab;
            if (btn) {
                btn.className = isActive
                    ? 'flex-1 py-2 px-3 rounded-xl text-xs font-extrabold bg-slate-900 text-white shadow-sm transition'
                    : 'flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
            }
            if (pane) pane.classList.toggle('hidden', !isActive);
        });
    }

    function refreshDownloadCenterDynamicUI() {
        const ownerBox = document.getElementById('s46OwnerDownloadConfigBox');
        if (ownerBox) ownerBox.classList.toggle('hidden', !isOwnerLoggedIn());

        const verEls = document.querySelectorAll('.s46-win-version-label');
        verEls.forEach(el => { el.textContent = downloadCfg.versionLabel || defaultDownloadCfg.versionLabel; });
        const sizeEls = document.querySelectorAll('.s46-win-size-label');
        sizeEls.forEach(el => { el.textContent = downloadCfg.fileSizeLabel || defaultDownloadCfg.fileSizeLabel; });
        const noteEl = document.getElementById('s46WinReleaseNoteText');
        if (noteEl) noteEl.textContent = downloadCfg.releaseNote || defaultDownloadCfg.releaseNote;

        const statusPill = document.getElementById('s46WinLinkStatusPill');
        if (statusPill) {
            if ((downloadCfg.windowsUrl || '').trim()) {
                statusPill.textContent = '✅ Sẵn sàng tải ngay';
                statusPill.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-200';
            } else {
                statusPill.textContent = '⚙️ Chưa gắn link Drive';
                statusPill.className = 'px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-amber-100 text-amber-800 border border-amber-200';
            }
        }
    }

    function openQuickDownloadModal() {
        const modal = document.getElementById('s46QuickDownloadModal');
        if (modal) {
            modal.classList.remove('hidden');
            refreshDownloadCenterDynamicUI();
        }
    }

    function closeQuickDownloadModal() {
        const modal = document.getElementById('s46QuickDownloadModal');
        if (modal) modal.classList.add('hidden');
    }

    function injectDownloadCenterUI() {
        const platform = detectUserPlatform();
        const shareUrl = getPublicShareUrl();
        const qrImgUrl = `https://api.qrserver.com/v1/create-qr-code/?size=180x180&margin=6&color=0f172a&bgcolor=ffffff&data=${encodeURIComponent(shareUrl)}`;

        // 1. Nút menu bên cột trái: "⬇️ Tải App (PC & Mobile)"
        const seedingNavBtn = document.querySelector('#appSidebar [data-nav="auto-seeding"]')
            || document.querySelector('#appSidebar [data-nav="campaign"]');
        if (seedingNavBtn && !document.querySelector('#appSidebar [data-nav="download-center"]')) {
            const dlBtn = document.createElement('button');
            dlBtn.type = 'button';
            dlBtn.setAttribute('data-nav', 'download-center');
            dlBtn.className = 'nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition';
            dlBtn.innerHTML = `
                <span class="flex items-center gap-3">⬇️ <span>Tải App (PC / Mobile)</span></span>
                <span class="px-1.5 py-0.5 rounded bg-gradient-to-r from-sky-500 to-indigo-500 text-white text-[9px] font-extrabold shadow-sm">APP</span>
            `;
            dlBtn.onclick = () => window.switchSaaSView('download-center');
            seedingNavBtn.insertAdjacentElement('afterend', dlBtn);
        }

        // 2. Nút nhanh ngay tại màn hình Đăng Nhập (để khách mới tải được luôn trước khi đăng nhập)
        const authOverlayCard = document.querySelector('#authGateOverlay .border-t.border-slate-100');
        if (authOverlayCard && !document.getElementById('s46AuthQuickDownloadBtn')) {
            const btnWrap = document.createElement('div');
            btnWrap.className = 'mt-2.5';
            btnWrap.innerHTML = `
                <button type="button" id="s46AuthQuickDownloadBtn" class="w-full py-2.5 px-4 rounded-xl bg-gradient-to-r from-sky-500 via-blue-600 to-indigo-600 hover:from-sky-600 hover:to-indigo-700 text-white text-xs font-extrabold shadow-md shadow-blue-500/20 flex items-center justify-center gap-2 transition">
                    <span>⬇️ Tải App Về Máy Tính (.EXE) Hoặc Điện Thoại</span>
                </button>
            `;
            authOverlayCard.appendChild(btnWrap);
            btnWrap.querySelector('#s46AuthQuickDownloadBtn').onclick = openQuickDownloadModal;
        }

        // 3. Modal tải nhanh (dùng khi bấm từ màn hình Đăng nhập)
        if (!document.getElementById('s46QuickDownloadModal')) {
            const modal = document.createElement('div');
            modal.id = 's46QuickDownloadModal';
            modal.className = 'hidden fixed inset-0 z-[60] bg-slate-950/80 backdrop-blur-md flex items-center justify-center p-4 overflow-y-auto';
            modal.innerHTML = `
                <div class="bg-white w-full max-w-2xl rounded-3xl shadow-2xl border border-slate-200 overflow-hidden my-auto">
                    <div class="px-6 py-4 bg-gradient-to-r from-slate-900 via-indigo-950 to-blue-950 text-white flex items-center justify-between gap-3">
                        <div>
                            <div class="flex items-center gap-2">
                                <span class="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 border border-sky-400/40 text-[10px] font-extrabold">ĐA NỀN TẢNG</span>
                                <h3 class="text-base font-extrabold">Tải AI FB Group Studio Pro</h3>
                            </div>
                            <p class="text-[11px] text-slate-300 mt-0.5">Thiết bị của bạn: <strong class="text-emerald-300">${platform.icon} ${escapeHtml(platform.label)}</strong></p>
                        </div>
                        <button type="button" id="s46CloseQuickModalBtn" class="w-8 h-8 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold flex items-center justify-center transition">✕</button>
                    </div>
                    <div class="p-5 grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div class="p-4 rounded-2xl bg-gradient-to-b from-blue-50 to-white border-2 ${platform.os === 'windows' ? 'border-blue-500 shadow-md' : 'border-slate-200'} flex flex-col justify-between gap-3">
                            <div class="space-y-1.5">
                                <div class="text-2xl">💻</div>
                                <div class="text-sm font-extrabold text-slate-900">Máy tính Windows</div>
                                <div class="text-[11px] text-slate-500">Bản Full Auto-Pilot 100% (File .EXE mở 1-Click, không cần Python).</div>
                            </div>
                            <button type="button" id="s46ModalWinBtn" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-extrabold shadow transition">
                                ⬇️ Tải Bản .EXE
                            </button>
                        </div>
                        <div class="p-4 rounded-2xl bg-gradient-to-b from-emerald-50 to-white border-2 ${platform.os === 'android' ? 'border-emerald-500 shadow-md' : 'border-slate-200'} flex flex-col justify-between gap-3">
                            <div class="space-y-1.5">
                                <div class="text-2xl">🤖</div>
                                <div class="text-sm font-extrabold text-slate-900">Điện thoại Android</div>
                                <div class="text-[11px] text-slate-500">Cài thẳng ra màn hình chính Chrome 1 chạm — AI viết bài mọi lúc.</div>
                            </div>
                            <button type="button" id="s46ModalAndroidBtn" class="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white text-xs font-extrabold shadow transition">
                                <span class="s46-android-install-label">📲 Cài Lên Android</span>
                            </button>
                        </div>
                        <div class="p-4 rounded-2xl bg-gradient-to-b from-slate-100 to-white border-2 ${platform.os === 'ios' ? 'border-slate-900 shadow-md' : 'border-slate-200'} flex flex-col justify-between gap-3">
                            <div class="space-y-1.5">
                                <div class="text-2xl">🍎</div>
                                <div class="text-sm font-extrabold text-slate-900">iPhone / iPad</div>
                                <div class="text-[11px] text-slate-500">Mở bằng Safari → bấm Chia sẻ (⬆️) → Thêm vào MH chính.</div>
                            </div>
                            <button type="button" id="s46ModalIosBtn" class="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold shadow transition">
                                🍎 Xem Cách Cài
                            </button>
                        </div>
                    </div>
                    <div class="px-5 pb-5">
                        <div class="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-3">
                            <div class="text-xs text-slate-600">
                                <strong class="text-slate-900">📱 Mở nhanh trên điện thoại:</strong> Quét mã QR bằng Camera hoặc copy link gửi sang Zalo.
                            </div>
                            <button type="button" id="s46ModalCopyWebLinkBtn" class="px-3.5 py-2 rounded-xl bg-white hover:bg-blue-50 text-blue-700 border border-blue-200 text-xs font-extrabold transition shrink-0">
                                📋 Copy Link Mobile
                            </button>
                        </div>
                    </div>
                </div>
            `;
            document.body.appendChild(modal);

            modal.addEventListener('click', (e) => {
                if (e.target === modal) closeQuickDownloadModal();
            });
            document.getElementById('s46CloseQuickModalBtn').onclick = closeQuickDownloadModal;
            document.getElementById('s46ModalWinBtn').onclick = triggerWindowsAppDownload;
            document.getElementById('s46ModalAndroidBtn').onclick = triggerAndroidPwaInstall;
            document.getElementById('s46ModalIosBtn').onclick = () => {
                safeToast('🍎 Trên iPhone: Mở link bằng Safari → bấm nút Chia sẻ (⬆️) ở giữa dưới màn hình → chọn "Thêm vào MH chính" → bấm "Thêm"!', 'info');
            };
            document.getElementById('s46ModalCopyWebLinkBtn').onclick = () => {
                copyTextFallback(shareUrl, '📋 Đã copy đường link mở App trên điện thoại!');
            };
        }

        // 4. Trang Trung Tâm Tải Xuống Đẹp Mắt (#view-download-center)
        const campaignView = document.getElementById('view-campaign');
        if (campaignView && campaignView.parentElement && !document.getElementById('view-download-center')) {
            const section = document.createElement('section');
            section.id = 'view-download-center';
            section.className = 'saas-view hidden space-y-6';

            const winHighlight = platform.os === 'windows';
            const andHighlight = platform.os === 'android';
            const iosHighlight = platform.os === 'ios';

            section.innerHTML = `
                <!-- HERO BANNER BẮT MẮT -->
                <div class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-indigo-950 to-blue-900 text-white p-6 sm:p-8 shadow-xl border border-indigo-500/30">
                    <div class="pointer-events-none absolute -top-20 -right-20 w-72 h-72 rounded-full bg-blue-500/20 blur-3xl"></div>
                    <div class="pointer-events-none absolute -bottom-24 -left-16 w-72 h-72 rounded-full bg-purple-500/20 blur-3xl"></div>

                    <div class="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
                        <div class="space-y-3 max-w-2xl">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[11px] font-extrabold">
                                    ✨ Tự nhận diện: ${platform.icon} ${escapeHtml(platform.label)}
                                </span>
                                <span class="s46-win-version-label px-3 py-1 rounded-full bg-white/10 text-sky-200 border border-white/15 text-[11px] font-bold">
                                    ${escapeHtml(downloadCfg.versionLabel)}
                                </span>
                                <span class="px-3 py-1 rounded-full bg-amber-400/20 text-amber-200 border border-amber-400/30 text-[11px] font-bold">
                                    ☁️ Tự động cập nhật mới nhất
                                </span>
                            </div>

                            <h2 class="text-2xl sm:text-3xl font-extrabold tracking-tight leading-tight">
                                Tải <span class="text-transparent bg-clip-text bg-gradient-to-r from-sky-300 via-blue-200 to-emerald-300">AI FB Group Studio Pro</span> Về Máy Tính & Điện Thoại
                            </h2>
                            <p id="s46WinReleaseNoteText" class="text-xs sm:text-sm text-slate-300 leading-relaxed">
                                ${escapeHtml(downloadCfg.releaseNote)}
                            </p>

                            <div class="flex flex-wrap items-center gap-2.5 pt-1">
                                <button type="button" id="s46HeroPrimaryBtn" class="px-5 py-3 rounded-2xl bg-gradient-to-r from-sky-400 via-blue-500 to-indigo-500 hover:from-sky-500 hover:to-indigo-600 text-white font-extrabold text-xs sm:text-sm shadow-lg shadow-blue-500/30 flex items-center gap-2 transition transform active:scale-[0.98]">
                                    <span>${platform.os === 'android' ? '📲 Cài App Lên Android Ngay' : platform.os === 'ios' ? '🍎 Cài App Lên iPhone Ngay' : '⬇️ Tải Ngay Bản Windows (.EXE)'}</span>
                                </button>
                                <button type="button" id="s46HeroCopyShareBtn" class="px-4 py-3 rounded-2xl bg-white/10 hover:bg-white/20 text-white border border-white/20 font-bold text-xs sm:text-sm transition">
                                    🔗 Copy Link Gửi Khách Hàng
                                </button>
                            </div>
                        </div>

                        <!-- THẺ MÃ QR QUÉT NHANH SANG ĐIỆN THOẠI -->
                        <div class="shrink-0 bg-white/10 backdrop-blur-md border border-white/20 rounded-2xl p-4 flex items-center gap-4 self-start lg:self-center">
                            <div class="bg-white p-2 rounded-xl shadow-lg shrink-0">
                                <img id="s46MobileQrImage" src="${qrImgUrl}" alt="Mã QR tải trên điện thoại"
                                    class="w-24 h-24 sm:w-28 sm:h-28 rounded-lg object-contain"
                                    onerror="this.onerror=null;this.src='https://placehold.co/120x120/0f172a/ffffff?text=QR+MOBILE';">
                            </div>
                            <div class="space-y-1.5 max-w-[165px]">
                                <div class="text-xs font-extrabold text-white">📱 Quét QR Bằng Điện Thoại</div>
                                <p class="text-[11px] text-slate-300 leading-snug">Mở Camera iPhone hoặc Zalo quét mã này để cài thẳng App ra màn hình điện thoại trong 5 giây.</p>
                                <span class="inline-block px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-bold">Android & iOS</span>
                            </div>
                        </div>
                    </div>
                </div>

                <!-- 3 THẺ TẢI XUỐNG NỀN TẢNG CHÍNH -->
                <div class="grid grid-cols-1 md:grid-cols-3 gap-5">

                    <!-- CARD 1: WINDOWS PC (.EXE ALL-IN-ONE) -->
                    <div class="relative bg-white rounded-3xl border-2 ${winHighlight ? 'border-blue-600 shadow-xl shadow-blue-500/10' : 'border-slate-200 shadow-sm'} p-6 flex flex-col justify-between gap-5 transition hover:-translate-y-0.5 hover:shadow-lg">
                        ${winHighlight ? '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 text-white text-[10px] font-extrabold shadow">⭐ PHÙ HỢP NHẤT VỚI MÁY BẠN</span>' : '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-blue-600 text-white text-[10px] font-extrabold shadow">🔥 BẢN FULL TỰ ĐỘNG 100%</span>'}

                        <div class="space-y-4 pt-1">
                            <div class="flex items-start justify-between gap-2">
                                <div class="w-14 h-14 rounded-2xl bg-gradient-to-tr from-blue-600 to-sky-400 text-white flex items-center justify-center text-3xl shadow-lg shadow-blue-500/25">💻</div>
                                <span id="s46WinLinkStatusPill" class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-700 border border-emerald-200">✅ Sẵn sàng tải ngay</span>
                            </div>
                            <div>
                                <h3 class="text-lg font-extrabold text-slate-900">Máy Tính Windows</h3>
                                <p class="s46-win-size-label text-xs font-semibold text-blue-600 mt-0.5">${escapeHtml(downloadCfg.fileSizeLabel)}</p>
                            </div>
                            <ul class="space-y-2 text-xs text-slate-600">
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Chạy Auto-Pilot 100% rảnh tay:</b> Tự động đăng bài, Seeding kèm Link + Ảnh/Video theo lịch.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Mở 1-Click All-in-One:</b> Không cần cài Python, không hiện màn hình đen CMD.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Đa Nick Chrome sạch:</b> Đăng nhập Facebook qua 2FA mượt mà, có Phanh An Toàn.</span></li>
                            </ul>
                        </div>

                        <div class="space-y-2">
                            <button type="button" id="s46CardWinDownloadBtn" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-xs shadow-lg shadow-blue-500/25 flex items-center justify-center gap-2 transition">
                                <span>⬇️ Tải Ngay Cho Windows (.EXE)</span>
                            </button>
                            <button type="button" id="s46CardWinCopyBtn" class="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 font-bold text-[11px] transition">
                                📋 Copy Link Tải File .EXE
                            </button>
                        </div>
                    </div>

                    <!-- CARD 2: ĐIỆN THOẠI ANDROID (CÀI APP 1 CHẠM) -->
                    <div class="relative bg-white rounded-3xl border-2 ${andHighlight ? 'border-emerald-500 shadow-xl shadow-emerald-500/10' : 'border-slate-200 shadow-sm'} p-6 flex flex-col justify-between gap-5 transition hover:-translate-y-0.5 hover:shadow-lg">
                        ${andHighlight ? '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-[10px] font-extrabold shadow">⭐ PHÙ HỢP NHẤT VỚI MÁY BẠN</span>' : '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 text-[10px] font-extrabold">⚡ KHÔNG CẦN CH PLAY</span>'}

                        <div class="space-y-4 pt-1">
                            <div class="flex items-start justify-between gap-2">
                                <div class="w-14 h-14 rounded-2xl bg-gradient-to-tr from-emerald-600 to-teal-400 text-white flex items-center justify-center text-3xl shadow-lg shadow-emerald-500/25">🤖</div>
                                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-50 text-emerald-700 border border-emerald-200">Siêu nhẹ &lt; 1MB</span>
                            </div>
                            <div>
                                <h3 class="text-lg font-extrabold text-slate-900">Điện Thoại Android</h3>
                                <p class="text-xs font-semibold text-emerald-600 mt-0.5">Web App Toàn Màn Hình (PWA • Chrome)</p>
                            </div>
                            <ul class="space-y-2 text-xs text-slate-600">
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Tạo biểu tượng App riêng</b> ngoài màn hình chính điện thoại chỉ với 1 chạm.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>AI viết bài & tạo 5 bình luận</b> bán hàng mọi lúc mọi nơi, copy đăng nhóm trong 3 giây.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Quản lý bản quyền Cloud từ xa:</b> Cấp key, gia hạn, khóa khách ngay trên điện thoại.</span></li>
                            </ul>
                        </div>

                        <div class="space-y-2">
                            <button type="button" id="s46CardAndroidBtn" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-700 hover:to-teal-700 text-white font-extrabold text-xs shadow-lg shadow-emerald-500/25 flex items-center justify-center gap-2 transition">
                                <span class="s46-android-install-label">📲 Cài App Lên Android</span>
                            </button>
                            <button type="button" id="s46CardAndroidGuideBtn" class="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-emerald-50 text-slate-700 hover:text-emerald-700 font-bold text-[11px] transition">
                                📖 Xem Hướng Dẫn Cài 2 Bước
                            </button>
                        </div>
                    </div>

                    <!-- CARD 3: ĐIỆN THOẠI IPHONE / IPAD (IOS) -->
                    <div class="relative bg-white rounded-3xl border-2 ${iosHighlight ? 'border-slate-900 shadow-xl shadow-slate-500/10' : 'border-slate-200 shadow-sm'} p-6 flex flex-col justify-between gap-5 transition hover:-translate-y-0.5 hover:shadow-lg">
                        ${iosHighlight ? '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-slate-900 text-white text-[10px] font-extrabold shadow">⭐ PHÙ HỢP NHẤT VỚI MÁY BẠN</span>' : '<span class="absolute -top-3 left-6 px-3 py-1 rounded-full bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-extrabold">🍎 SAFARI WEB APP</span>'}

                        <div class="space-y-4 pt-1">
                            <div class="flex items-start justify-between gap-2">
                                <div class="w-14 h-14 rounded-2xl bg-gradient-to-tr from-slate-900 to-slate-600 text-white flex items-center justify-center text-3xl shadow-lg">🍎</div>
                                <span class="px-2.5 py-0.5 rounded-full text-[10px] font-extrabold bg-slate-100 text-slate-700 border border-slate-200">iOS 14+ / iPadOS</span>
                            </div>
                            <div>
                                <h3 class="text-lg font-extrabold text-slate-900">iPhone & iPad (iOS)</h3>
                                <p class="text-xs font-semibold text-slate-600 mt-0.5">Cài trực tiếp từ Safari • Không cần App Store</p>
                            </div>
                            <ul class="space-y-2 text-xs text-slate-600">
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Chạy tràn màn hình cực mượt</b> như ứng dụng gốc, không tốn dung lượng bộ nhớ máy.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Đồng bộ 100% tài khoản Cloud</b> & kho sản phẩm, hỗ trợ bán hàng di động siêu nhanh.</span></li>
                                <li class="flex items-start gap-2"><span class="text-emerald-500 font-black">✓</span><span><b>Tự động nhận bản cập nhật mới</b> ngay khi mở lại mà không cần tải lại file.</span></li>
                            </ul>
                        </div>

                        <div class="space-y-2">
                            <button type="button" id="s46CardIosBtn" class="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 hover:from-black hover:to-slate-900 text-white font-extrabold text-xs shadow-lg flex items-center justify-center gap-2 transition">
                                <span>🍎 Cài Lên Màn Hình iPhone</span>
                            </button>
                            <button type="button" id="s46CardCopyMobileBtn" class="w-full py-2 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] transition">
                                🔗 Copy Link Mở Bằng Safari
                            </button>
                        </div>
                    </div>
                </div>

                <!-- HƯỚNG DẪN CÀI ĐẶT NHANH TRỰC QUAN 3 TAB -->
                <div id="s46InstallGuideCard" class="bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="text-sm font-extrabold text-slate-900">🧭 Hướng Dẫn Cài Đặt Chi Tiết Trong 30 Giây</h3>
                            <p class="text-xs text-slate-500">Chọn thiết bị bạn đang sử dụng để xem 3 bước mở App dễ hiểu nhất</p>
                        </div>
                        <div class="flex gap-2 w-full sm:w-auto">
                            <button type="button" id="s46GuideTabBtn_windows" class="flex-1 py-2 px-3 rounded-xl text-xs font-extrabold bg-slate-900 text-white shadow-sm transition">💻 Windows (.EXE)</button>
                            <button type="button" id="s46GuideTabBtn_android" class="flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition">🤖 Android</button>
                            <button type="button" id="s46GuideTabBtn_ios" class="flex-1 py-2 px-3 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition">🍎 iPhone / iOS</button>
                        </div>
                    </div>

                    <div id="s46GuidePane_windows" class="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-blue-600 text-white font-extrabold items-center justify-center">1</span>
                            <div class="font-extrabold text-slate-900">Tải & Giải nén (nếu là .zip/.rar)</div>
                            <p class="text-slate-600 leading-relaxed">Bấm nút <b>Tải Ngay Cho Windows</b> ở trên. Nếu file tải về là file nén, nhấp chuột phải chọn <b>Giải nén (Extract Here)</b> để lấy file <code>AI_FB_AutoPilot_Pro.exe</code>.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-blue-600 text-white font-extrabold items-center justify-center">2</span>
                            <div class="font-extrabold text-slate-900">Bấm đúp chạy & bỏ qua bảng xanh</div>
                            <p class="text-slate-600 leading-relaxed">Bấm đúp mở file <code>.EXE</code>. Nếu Windows hiện bảng xanh bảo vệ, bấm chữ <b>More info (Thông tin khác)</b> → bấm <b>Run anyway (Vẫn chạy)</b>.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-blue-50/70 border border-blue-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-blue-600 text-white font-extrabold items-center justify-center">3</span>
                            <div class="font-extrabold text-slate-900">Đăng nhập & Chạy Tự Động 100%</div>
                            <p class="text-slate-600 leading-relaxed">Phần mềm tự mở giao diện và sáng sẵn <b>🟢 Auto-Pilot</b>. Bấm <b>🔐 Đăng Nhập FB (Qua 2FA)</b> 1 lần duy nhất để lưu nick là chạy rảnh tay mãi mãi!</p>
                        </div>
                    </div>

                    <div id="s46GuidePane_android" class="hidden grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-emerald-600 text-white font-extrabold items-center justify-center">1</span>
                            <div class="font-extrabold text-slate-900">Mở đường link bằng Google Chrome</div>
                            <p class="text-slate-600 leading-relaxed">Quét mã QR phía trên bằng Zalo/Camera, sau đó chọn <b>Mở bằng trình duyệt Chrome</b> trên điện thoại Android.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-emerald-600 text-white font-extrabold items-center justify-center">2</span>
                            <div class="font-extrabold text-slate-900">Bấm "Cài đặt ứng dụng"</div>
                            <p class="text-slate-600 leading-relaxed">Bấm nút <b>📲 Cài App Lên Android</b> ở trên, hoặc bấm dấu <b>3 chấm dọc (⋮)</b> góc trên cùng bên phải Chrome → chọn <b>Cài đặt ứng dụng</b> (hoặc <i>Thêm vào MH chính</i>).</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-emerald-600 text-white font-extrabold items-center justify-center">3</span>
                            <div class="font-extrabold text-slate-900">Mở biểu tượng 🚀 ngoài màn hình</div>
                            <p class="text-slate-600 leading-relaxed">Biểu tượng <b>AI FB Studio</b> sẽ xuất hiện ngay ngoài màn hình chính điện thoại — mở lên sử dụng mượt như ứng dụng tải từ cửa hàng!</p>
                        </div>
                    </div>

                    <div id="s46GuidePane_ios" class="hidden grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                        <div class="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-slate-900 text-white font-extrabold items-center justify-center">1</span>
                            <div class="font-extrabold text-slate-900">Mở link bằng trình duyệt Safari</div>
                            <p class="text-slate-600 leading-relaxed">Trên iPhone/iPad, quét mã QR phía trên bằng <b>Camera gốc</b> để mở thẳng trang Web trong trình duyệt <b>Safari</b>.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-slate-900 text-white font-extrabold items-center justify-center">2</span>
                            <div class="font-extrabold text-slate-900">Bấm nút Chia sẻ (⬆️) ở đáy màn hình</div>
                            <p class="text-slate-600 leading-relaxed">Chạm vào biểu tượng <b>ô vuông có mũi tên hướng lên (⬆️)</b> ở chính giữa thanh công cụ dưới cùng của Safari.</p>
                        </div>
                        <div class="p-4 rounded-2xl bg-slate-100 border border-slate-200 space-y-1.5">
                            <span class="inline-flex w-7 h-7 rounded-xl bg-slate-900 text-white font-extrabold items-center justify-center">3</span>
                            <div class="font-extrabold text-slate-900">Chọn "Thêm vào MH chính"</div>
                            <p class="text-slate-600 leading-relaxed">Vuốt nhẹ lên chọn dòng <b>Thêm vào MH chính (Add to Home Screen)</b> → bấm <b>Thêm</b> ở góc trên phải là xong!</p>
                        </div>
                    </div>
                </div>

                <!-- KHUNG CẤU HÌNH LINK TẢI FILE .EXE DÀNH RIÊNG CHO CHỦ SỞ HỮU -->
                <div id="s46OwnerDownloadConfigBox" class="hidden bg-amber-50/90 rounded-3xl border-2 border-amber-300 p-5 shadow-sm space-y-3.5">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200 pb-2.5">
                        <div class="flex items-center gap-2">
                            <span class="text-lg">👑</span>
                            <div>
                                <h4 class="text-sm font-extrabold text-amber-950">Khu Vực Chủ Tool: Gắn Link Tải File Windows (.EXE / .ZIP)</h4>
                                <p class="text-[11px] text-amber-800">Chỉ hiển thị với tài khoản Chủ Sở Hữu — dùng để thử nghiệm link Google Drive / GitHub Release trước khi gắn cố định lên GitHub.</p>
                            </div>
                        </div>
                    </div>
                    <div class="grid grid-cols-1 lg:grid-cols-12 gap-3">
                        <div class="lg:col-span-7">
                            <label class="block text-xs font-bold text-amber-950 mb-1">Link tải file AI_FB_AutoPilot_Pro (.zip / .rar / .exe trên Google Drive)</label>
                            <input type="url" id="s46OwnerWinUrlInput" placeholder="https://drive.google.com/file/d/..." class="w-full px-3.5 py-2.5 text-xs font-mono bg-white border border-amber-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500">
                        </div>
                        <div class="lg:col-span-2">
                            <label class="block text-xs font-bold text-amber-950 mb-1">Phiên bản</label>
                            <input type="text" id="s46OwnerWinVerInput" placeholder="v4.6 All-in-One" class="w-full px-3 py-2.5 text-xs font-bold bg-white border border-amber-300 rounded-xl">
                        </div>
                        <div class="lg:col-span-3">
                            <label class="block text-xs font-bold text-amber-950 mb-1">Dung lượng hiển thị</label>
                            <input type="text" id="s46OwnerWinSizeInput" placeholder="~52 MB • Win 10/11" class="w-full px-3 py-2.5 text-xs bg-white border border-amber-300 rounded-xl">
                        </div>
                    </div>
                    <div class="flex flex-wrap items-center gap-2">
                        <button type="button" id="s46OwnerSaveDlBtn" class="px-4 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-xs font-extrabold shadow transition">
                            💾 Lưu & Chạy Thử Link Tải
                        </button>
                        <button type="button" id="s46OwnerCopyConstBtn" class="px-4 py-2 rounded-xl bg-white hover:bg-amber-100 text-amber-900 border border-amber-300 text-xs font-extrabold transition">
                            📋 Copy Dòng Code Dán Lên GitHub (Cho Mọi Khách)
                        </button>
                    </div>
                </div>
            `;
            campaignView.parentElement.appendChild(section);

            // Gắn sự kiện tương tác cho các nút trên Trang Tải Xuống
            document.getElementById('s46HeroPrimaryBtn').onclick = () => {
                if (platform.os === 'android') triggerAndroidPwaInstall();
                else if (platform.os === 'ios') triggerIosPwaGuide();
                else triggerWindowsAppDownload();
            };
            document.getElementById('s46HeroCopyShareBtn').onclick = () => {
                copyTextFallback(shareUrl, '🔗 Đã copy đường link tải & mở App gửi cho khách hàng!');
            };
            document.getElementById('s46CardWinDownloadBtn').onclick = triggerWindowsAppDownload;
            document.getElementById('s46CardWinCopyBtn').onclick = () => {
                const u = (downloadCfg.windowsUrl || '').trim();
                if (!u) {
                    safeToast('Chưa có link tải file .EXE! Hãy gắn link Google Drive vào ô Cấu Hình Chủ Tool bên dưới trước.', 'warning');
                    return;
                }
                copyTextFallback(normalizeDownloadLink(u), '📋 Đã copy link tải file Windows (.EXE)!');
            };
            document.getElementById('s46CardAndroidBtn').onclick = triggerAndroidPwaInstall;
            document.getElementById('s46CardAndroidGuideBtn').onclick = () => {
                switchDownloadGuideTab('android');
                document.getElementById('s46InstallGuideCard')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
            };
            document.getElementById('s46CardIosBtn').onclick = triggerIosPwaGuide;
            document.getElementById('s46CardCopyMobileBtn').onclick = () => {
                copyTextFallback(shareUrl, '🔗 Đã copy link mở trên Safari iPhone!');
            };

            document.getElementById('s46GuideTabBtn_windows').onclick = () => switchDownloadGuideTab('windows');
            document.getElementById('s46GuideTabBtn_android').onclick = () => switchDownloadGuideTab('android');
            document.getElementById('s46GuideTabBtn_ios').onclick = () => switchDownloadGuideTab('ios');

            // Khởi tạo giá trị cho khu vực Chủ Tool
            const urlInp = document.getElementById('s46OwnerWinUrlInput');
            const verInp = document.getElementById('s46OwnerWinVerInput');
            const sizeInp = document.getElementById('s46OwnerWinSizeInput');
            if (urlInp) urlInp.value = downloadCfg.windowsUrl || '';
            if (verInp) verInp.value = downloadCfg.versionLabel || defaultDownloadCfg.versionLabel;
            if (sizeInp) sizeInp.value = downloadCfg.fileSizeLabel || defaultDownloadCfg.fileSizeLabel;

            document.getElementById('s46OwnerSaveDlBtn').onclick = () => {
                downloadCfg.windowsUrl = (urlInp?.value || '').trim();
                downloadCfg.versionLabel = (verInp?.value || '').trim() || defaultDownloadCfg.versionLabel;
                downloadCfg.fileSizeLabel = (sizeInp?.value || '').trim() || defaultDownloadCfg.fileSizeLabel;
                saveDownloadConfig(downloadCfg);
                refreshDownloadCenterDynamicUI();
                safeToast('✅ Đã lưu link tải file Windows! Bạn có thể bấm nút "⬇️ Tải Ngay Cho Windows" để kiểm tra.', 'success');
            };

            document.getElementById('s46OwnerCopyConstBtn').onclick = () => {
                const u = (urlInp?.value || downloadCfg.windowsUrl || '').trim();
                if (!u) {
                    safeToast('Hãy dán link Google Drive vào ô trên trước khi bấm Copy!', 'warning');
                    return;
                }
                const line = `    const DEFAULT_WINDOWS_DOWNLOAD_URL = '${u.replace(/'/g, "\\'")}';`;
                copyTextFallback(line, '📋 Đã copy dòng code! Dán đè vào dòng 20 của tệp patch_v4_3.js trên GitHub để mọi khách hàng đều tải được.');
            };

            switchDownloadGuideTab(platform.os === 'android' ? 'android' : platform.os === 'ios' ? 'ios' : 'windows');
            refreshDownloadCenterDynamicUI();
        }
    }

    // =========================================================================
    // 5C. TRUNG TÂM QUẢN LÝ BÀI ĐĂNG & COMMENT THEO TỪNG BÀI (v4.7 AUTO-APPROVAL)
    // =========================================================================
    const postsMgrState = {
        posts: [],
        config: { autoCheckEnabled: true, intervalMinutes: 3, lastSweepAt: 0 },
        stats: { total: 0, published: 0, pending: 0, totalCommentsSent: 0, totalCommentsWaiting: 0 },
        filter: 'all', // 'all' | 'published' | 'pending_approval' | 'other'
        searchQuery: '',
        expandedPostIds: new Set(),
        editUrlPostIds: new Set(),
        draftComments: {}, // { postId: string }
        draftMediaFiles: {}, // { postId: File }
        knownPostStatuses: {}, // { postId: status } để bắn thông báo ngay khi Admin duyệt bài
        lastRenderSignature: '',
        pollTimer: null
    };

    function formatVNDateTime(ts) {
        if (!ts) return '--:--';
        try {
            const d = new Date(Number(ts));
            if (isNaN(d.getTime())) return '--:--';
            const hh = String(d.getHours()).padStart(2, '0');
            const mm = String(d.getMinutes()).padStart(2, '0');
            const dd = String(d.getDate()).padStart(2, '0');
            const mo = String(d.getMonth() + 1).padStart(2, '0');
            return `${hh}:${mm} (${dd}/${mo})`;
        } catch (_) {
            return '--:--';
        }
    }

    function updatePostsManagerSidebarBadge() {
        const badge = document.getElementById('s47SidebarPendingBadge');
        if (!badge) return;
        const pendingCount = Number(postsMgrState.stats.pending || 0);
        const totalCount = Number(postsMgrState.stats.total || 0);
        if (pendingCount > 0) {
            badge.textContent = `⏳ ${pendingCount}`;
            badge.className = 'px-1.5 py-0.5 rounded bg-amber-500/25 text-amber-300 border border-amber-400/40 text-[9px] font-extrabold animate-pulse';
        } else if (totalCount > 0) {
            badge.textContent = `${totalCount}`;
            badge.className = 'px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold';
        } else {
            badge.textContent = 'MỚI';
            badge.className = 'px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[9px] font-extrabold';
        }
    }

    function renderPostsManagerKPIs() {
        const setTxt = (id, val) => {
            const el = document.getElementById(id);
            if (el) el.textContent = String(val);
        };
        setTxt('s47KpiTotal', postsMgrState.stats.total || 0);
        setTxt('s47KpiPublished', postsMgrState.stats.published || 0);
        setTxt('s47KpiPending', postsMgrState.stats.pending || 0);
        setTxt('s47KpiComments', `${postsMgrState.stats.totalCommentsSent || 0} / ${(postsMgrState.stats.totalCommentsSent || 0) + (postsMgrState.stats.totalCommentsWaiting || 0)}`);

        const toggleEl = document.getElementById('s47AutoCheckToggle');
        const intervalEl = document.getElementById('s47AutoCheckIntervalSelect');
        if (toggleEl) toggleEl.checked = Boolean(postsMgrState.config.autoCheckEnabled);
        if (intervalEl && document.activeElement !== intervalEl) {
            intervalEl.value = String(postsMgrState.config.intervalMinutes || 3);
        }
        updatePostsManagerSidebarBadge();
    }

    function renderPostsManagerFilterButtons() {
        ['all', 'published', 'pending_approval', 'other'].forEach(key => {
            const btn = document.getElementById(`s47FilterBtn_${key}`);
            if (!btn) return;
            const active = postsMgrState.filter === key;
            btn.className = active
                ? 'px-3 py-1.5 rounded-xl text-xs font-extrabold bg-slate-900 text-white shadow-sm transition'
                : 'px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200 hover:bg-slate-100 transition';
        });
    }

    function getStatusBadgeMarkup(post) {
        const st = post.status || 'queued';
        if (st === 'published') {
            return {
                cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
                label: '✅ Admin đã duyệt (Công khai)',
                cardBorder: 'border-emerald-200'
            };
        }
        if (st === 'pending_approval') {
            return {
                cls: 'bg-amber-100 text-amber-900 border-amber-300',
                label: '⏳ Đang chờ Admin duyệt',
                cardBorder: 'border-amber-300'
            };
        }
        if (st === 'posting' || st === 'queued') {
            return {
                cls: 'bg-blue-100 text-blue-800 border-blue-200',
                label: '🚀 Đang đăng lên nhóm...',
                cardBorder: 'border-blue-200'
            };
        }
        if (st === 'declined') {
            return {
                cls: 'bg-rose-100 text-rose-800 border-rose-200',
                label: '⚠️ Không thấy bài (Có thể bị từ chối)',
                cardBorder: 'border-rose-200'
            };
        }
        return {
            cls: 'bg-rose-100 text-rose-800 border-rose-200',
            label: '❌ Lỗi đăng bài',
            cardBorder: 'border-rose-200'
        };
    }

    function getCommentBadgeMarkup(status) {
        if (status === 'sent') return { cls: 'bg-emerald-100 text-emerald-800', label: '✅ Đã bình luận' };
        if (status === 'waiting_approval') return { cls: 'bg-amber-100 text-amber-900', label: '⏳ Chờ Admin duyệt bài sẽ tự thả' };
        if (status === 'queued') return { cls: 'bg-blue-100 text-blue-800', label: '🚀 Đang gửi bình luận...' };
        return { cls: 'bg-rose-100 text-rose-800', label: '❌ Gửi thất bại' };
    }

    function renderPostsManagerList(force = false) {
        const container = document.getElementById('s47PostsManagerList');
        if (!container) return;

        // Tránh vẽ lại phá mất ô đang gõ khi người dùng đang nhập comment trừ khi ép buộc
        const activeEl = document.activeElement;
        if (!force && activeEl && container.contains(activeEl) && (activeEl.tagName === 'TEXTAREA' || activeEl.tagName === 'INPUT')) {
            return;
        }

        const q = (postsMgrState.searchQuery || '').trim().toLowerCase();
        const filtered = postsMgrState.posts.filter(p => {
            if (postsMgrState.filter === 'published' && p.status !== 'published') return false;
            if (postsMgrState.filter === 'pending_approval' && p.status !== 'pending_approval') return false;
            if (postsMgrState.filter === 'other' && (p.status === 'published' || p.status === 'pending_approval')) return false;
            if (q) {
                const hay = `${p.groupName || ''} ${p.groupUrl || ''} ${p.content || ''}`.toLowerCase();
                if (!hay.includes(q)) return false;
            }
            return true;
        });

        if (!filtered.length) {
            container.innerHTML = `
                <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                    <div class="text-3xl">📋</div>
                    <div class="text-sm font-extrabold text-slate-800">Chưa có bài đăng nào khớp bộ lọc</div>
                    <p class="text-xs text-slate-500 max-w-md mx-auto">
                        Mỗi khi bạn chạy <b>Chiến Dịch Tự Động</b> đăng bài lên các nhóm Facebook, từng bài viết sẽ tự động xuất hiện tại đây để theo dõi duyệt bài & quản lý comment riêng biệt!
                    </p>
                </div>
            `;
            return;
        }

        container.innerHTML = '';

        filtered.forEach(post => {
            const stMeta = getStatusBadgeMarkup(post);
            const comments = Array.isArray(post.comments) ? post.comments : [];
            const sentCount = comments.filter(c => c.status === 'sent').length;
            const waitCount = comments.filter(c => c.status === 'waiting_approval' || c.status === 'queued').length;
            const isExpanded = postsMgrState.expandedPostIds.has(post.id);
            const isEditingUrl = postsMgrState.editUrlPostIds.has(post.id);
            const draftVal = postsMgrState.draftComments[post.id] || '';
            const draftFile = postsMgrState.draftMediaFiles[post.id] || null;

            const card = document.createElement('div');
            card.className = `bg-white rounded-2xl border-2 ${stMeta.cardBorder} shadow-sm overflow-hidden transition`;

            const targetOpenUrl = post.postUrl || (post.status === 'pending_approval' ? post.pendingUrl : post.groupUrl) || post.groupUrl;

            card.innerHTML = `
                <div class="p-4 sm:p-5 space-y-3">
                    <!-- Hàng tiêu đề bài đăng -->
                    <div class="flex flex-wrap items-start justify-between gap-2.5">
                        <div class="min-w-0 flex-1 space-y-1">
                            <div class="flex flex-wrap items-center gap-2">
                                <span class="text-xs font-extrabold text-slate-900">📌 ${escapeHtml(post.groupName || 'Nhóm Facebook')}</span>
                                <span class="px-2.5 py-0.5 rounded-full text-[11px] font-extrabold border ${stMeta.cls}">${stMeta.label}</span>
                                ${post.mediaCount > 0 ? `<span class="px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 text-[10px] font-bold">🖼️ ${post.mediaCount} media</span>` : ''}
                            </div>
                            <div class="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11px] text-slate-500">
                                <span>🕒 Đăng: <b>${formatVNDateTime(post.createdAt)}</b></span>
                                ${post.approvedAt ? `<span class="text-emerald-700 font-bold">🎉 Admin duyệt: ${formatVNDateTime(post.approvedAt)}</span>` : ''}
                                ${post.lastCheckedAt ? `<span>🔍 Kiểm tra gần nhất: ${formatVNDateTime(post.lastCheckedAt)}</span>` : ''}
                            </div>
                        </div>

                        <div class="flex flex-wrap items-center gap-1.5 shrink-0">
                            <a href="${escapeHtml(targetOpenUrl)}" target="_blank" rel="noopener noreferrer"
                                class="px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition ${post.postUrl ? 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs' : 'bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200'}">
                                ${post.postUrl ? '🔗 Mở Bài Đã Đăng' : '⏳ Xem Chờ Duyệt'}
                            </a>
                            <button type="button" class="btn-check-one px-3 py-1.5 rounded-xl bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[11px] font-bold transition">
                                🔄 Kiểm tra duyệt
                            </button>
                            <button type="button" class="btn-toggle-cmt px-3 py-1.5 rounded-xl text-[11px] font-extrabold transition ${isExpanded ? 'bg-indigo-600 text-white shadow-xs' : 'bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200'}">
                                💬 Comment (${sentCount}${waitCount ? ` • ⏳${waitCount}` : ''})
                            </button>
                            <button type="button" class="btn-edit-url px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition" title="Gắn hoặc sửa link bài viết thủ công">
                                ✏️ Link
                            </button>
                            <button type="button" class="btn-del-post px-2 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 text-[11px] font-bold transition" title="Xóa khỏi danh sách quản lý">
                                🗑️
                            </button>
                        </div>
                    </div>

                    <!-- Nội dung tóm tắt bài viết -->
                    <div class="p-3 rounded-xl bg-slate-50 border border-slate-200/80 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed max-h-24 overflow-y-auto custom-scrollbar">${escapeHtml(post.content || '(Không có văn bản)')}</div>

                    ${post.statusMessage ? `<div class="text-[11px] font-semibold ${post.status === 'published' ? 'text-emerald-700' : post.status === 'pending_approval' ? 'text-amber-800' : 'text-rose-700'}">📡 Trạng thái chi tiết: ${escapeHtml(post.statusMessage)}</div>` : ''}

                    <!-- Khung gắn link bài viết thủ công (nếu người dùng bấm ✏️ Link) -->
                    <div class="${isEditingUrl ? '' : 'hidden'} p-3 rounded-xl bg-blue-50/70 border border-blue-200 flex flex-wrap items-center gap-2">
                        <input type="url" class="inp-manual-url flex-1 min-w-[220px] px-3 py-1.5 text-xs font-mono bg-white border border-blue-300 rounded-lg"
                            value="${escapeHtml(post.postUrl || '')}" placeholder="Dán link trực tiếp của bài viết sau khi Admin duyệt (https://www.facebook.com/groups/.../posts/...)">
                        <button type="button" class="btn-save-url px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold">💾 Lưu Link & Đánh Dấu Đã Duyệt</button>
                    </div>
                </div>

                <!-- KHUNG QUẢN LÝ COMMENT RIÊNG CỦA BÀI VIẾT NÀY -->
                <div class="${isExpanded ? '' : 'hidden'} border-t border-slate-200 bg-slate-50/80 p-4 sm:p-5 space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2">
                        <div>
                            <h5 class="text-xs font-extrabold text-indigo-900">💬 Quản Lý Bình Luận Trên Bài Viết Này</h5>
                            <p class="text-[11px] text-slate-500">
                                ${post.status === 'published'
                                    ? 'Bài đã được Admin duyệt công khai — bình luận bạn thêm sẽ được Auto-Pilot thả thẳng vào bài này.'
                                    : 'Bài đang chờ Admin duyệt — bình luận bạn thêm sẽ tự xếp hàng & tự thả ngay lập tức khi Admin bấm duyệt!'}
                            </p>
                        </div>
                        <button type="button" class="btn-import-ai-cmt px-3 py-1.5 rounded-xl bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition">
                            ✨ Nạp 5 Mồi Câu AI Đang Có
                        </button>
                    </div>

                    <!-- Danh sách bình luận đã thả / đang chờ của bài này -->
                    <div class="space-y-2">
                        ${comments.length ? comments.map((c, idx) => {
                            const cm = getCommentBadgeMarkup(c.status);
                            return `
                                <div class="p-3 rounded-xl bg-white border border-slate-200 text-xs flex items-start justify-between gap-2.5">
                                    <div class="min-w-0 flex-1 space-y-1">
                                        <div class="flex flex-wrap items-center gap-1.5">
                                            <span class="font-extrabold text-slate-800">#${idx + 1}</span>
                                            <span class="px-2 py-0.5 rounded-full text-[10px] font-bold ${cm.cls}">${cm.label}</span>
                                            ${c.mediaName ? `<span class="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 text-[10px] font-bold">📎 ${escapeHtml(c.mediaName)}</span>` : ''}
                                            <span class="text-[10px] text-slate-400">${c.sentAt ? 'Đã thả lúc ' + formatVNDateTime(c.sentAt) : 'Tạo lúc ' + formatVNDateTime(c.createdAt)}</span>
                                        </div>
                                        <div class="text-slate-700 whitespace-pre-wrap break-words">${escapeHtml(c.text || '(Chỉ đính kèm ảnh/video)')}</div>
                                        ${c.note ? `<div class="text-[10px] text-slate-500 italic">${escapeHtml(c.note)}</div>` : ''}
                                    </div>
                                    <div class="flex items-center gap-1 shrink-0">
                                        ${(c.status === 'failed' || c.status === 'waiting_approval') ? `<button type="button" data-cmt-id="${escapeHtml(c.id)}" class="btn-retry-cmt px-2 py-1 rounded-lg bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 text-[10px] font-bold">🔁 Thả ngay</button>` : ''}
                                        <button type="button" data-cmt-id="${escapeHtml(c.id)}" class="btn-del-cmt px-2 py-1 rounded-lg bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 text-[10px] font-bold">×</button>
                                    </div>
                                </div>
                            `;
                        }).join('') : '<p class="text-xs text-slate-400 italic text-center py-3 bg-white rounded-xl border border-dashed border-slate-200">Bài viết này chưa có bình luận quản lý nào. Hãy thêm bình luận bên dưới!</p>'}
                    </div>

                    <!-- Khung soạn thêm bình luận cho bài viết này -->
                    <div class="p-3.5 rounded-2xl bg-white border border-indigo-200 space-y-2.5">
                        <label class="block text-xs font-bold text-slate-800">Thêm bình luận mới cho bài này (Mỗi dòng là 1 bình luận, hỗ trợ {A|B|C}):</label>
                        <textarea rows="2" class="ta-new-cmt w-full px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500"
                            placeholder="Nhập nội dung bình luận muốn thả vào bài này...">${escapeHtml(draftVal)}</textarea>
                        <div class="flex flex-wrap items-center justify-between gap-2">
                            <label class="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-indigo-50 text-slate-700 hover:text-indigo-700 border border-slate-200 text-[11px] font-bold cursor-pointer transition">
                                <span>🖼️ ${draftFile ? 'Đã chọn: ' + escapeHtml(draftFile.name.slice(0, 22)) : 'Đính kèm Ảnh/Video (tùy chọn)'}</span>
                                <input type="file" accept="image/*,video/mp4,video/quicktime,video/webm" class="inp-cmt-media hidden">
                            </label>
                            <div class="flex items-center gap-2 ml-auto">
                                ${draftFile ? '<button type="button" class="btn-clear-cmt-media text-[11px] font-bold text-rose-600 hover:underline">Gỡ ảnh</button>' : ''}
                                <button type="button" class="btn-submit-cmt px-4 py-2 rounded-xl text-white text-xs font-extrabold shadow-sm transition ${post.status === 'published' ? 'bg-gradient-to-r from-indigo-600 to-blue-600 hover:from-indigo-700 hover:to-blue-700' : 'bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-600 hover:to-orange-600'}">
                                    ${post.status === 'published' ? '💬 Thả Comment Ngay Lên Bài Này' : '⏳ Xếp Hàng Comment (Tự Thả Khi Duyệt)'}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            `;

            // Gắn sự kiện cho các nút trên thẻ bài đăng
            card.querySelector('.btn-check-one').onclick = () => triggerCheckPostsApprovalNow(post.id);
            card.querySelector('.btn-toggle-cmt').onclick = () => {
                if (postsMgrState.expandedPostIds.has(post.id)) postsMgrState.expandedPostIds.delete(post.id);
                else postsMgrState.expandedPostIds.add(post.id);
                renderPostsManagerList(true);
            };
            card.querySelector('.btn-edit-url').onclick = () => {
                if (postsMgrState.editUrlPostIds.has(post.id)) postsMgrState.editUrlPostIds.delete(post.id);
                else postsMgrState.editUrlPostIds.add(post.id);
                renderPostsManagerList(true);
            };
            card.querySelector('.btn-save-url').onclick = async () => {
                const val = (card.querySelector('.inp-manual-url')?.value || '').trim();
                if (!val || !/^https?:\/\//i.test(val)) {
                    safeToast('Vui lòng dán đường link bài viết Facebook hợp lệ (bắt đầu bằng https://)!', 'warning');
                    return;
                }
                await performPostsManagerAction({ postId: post.id, action: 'set_post_url', postUrl: val }, '✅ Đã cập nhật link bài viết & đánh dấu Admin đã duyệt!');
                postsMgrState.editUrlPostIds.delete(post.id);
            };
            card.querySelector('.btn-del-post').onclick = () => {
                const doDel = () => performPostsManagerAction({ postId: post.id, action: 'delete_post' }, '🗑️ Đã xóa bài khỏi danh sách quản lý.');
                if (typeof window.openConfirmModal === 'function') {
                    window.openConfirmModal(`Xóa bài đăng tại "${post.groupName || 'nhóm này'}" khỏi bảng quản lý?`, doDel);
                } else {
                    doDel();
                }
            };

            const ta = card.querySelector('.ta-new-cmt');
            if (ta) {
                ta.addEventListener('input', () => {
                    postsMgrState.draftComments[post.id] = ta.value;
                });
            }

            const mediaInp = card.querySelector('.inp-cmt-media');
            if (mediaInp) {
                mediaInp.addEventListener('change', (ev) => {
                    const f = (ev.target.files || [])[0];
                    if (f) {
                        postsMgrState.draftMediaFiles[post.id] = f;
                        renderPostsManagerList(true);
                    }
                });
            }
            const clearMediaBtn = card.querySelector('.btn-clear-cmt-media');
            if (clearMediaBtn) {
                clearMediaBtn.onclick = () => {
                    delete postsMgrState.draftMediaFiles[post.id];
                    renderPostsManagerList(true);
                };
            }

            const importAiBtn = card.querySelector('.btn-import-ai-cmt');
            if (importAiBtn) {
                importAiBtn.onclick = () => {
                    const aiQueue = (window.state && Array.isArray(window.state.curiousCommentsQueue))
                        ? window.state.curiousCommentsQueue
                        : [];
                    if (!aiQueue.length) {
                        safeToast('Chưa có 5 mồi câu AI nào trong mục Chiến Dịch Tự Động! Hãy tạo bài AI trước hoặc gõ tay bình luận.', 'warning');
                        return;
                    }
                    postsMgrState.draftComments[post.id] = aiQueue.join('\n');
                    renderPostsManagerList(true);
                    safeToast(`✨ Đã nạp ${aiQueue.length} bình luận mồi câu AI vào ô soạn của bài này!`, 'success');
                };
            }

            const submitCmtBtn = card.querySelector('.btn-submit-cmt');
            if (submitCmtBtn) {
                submitCmtBtn.onclick = () => submitCommentForTrackedPost(post.id);
            }

            card.querySelectorAll('.btn-retry-cmt').forEach(btn => {
                btn.onclick = () => performPostsManagerAction({
                    postId: post.id,
                    action: 'retry_comment',
                    commentId: btn.getAttribute('data-cmt-id')
                }, '🚀 Đã gửi lệnh thả bình luận ngay lên bài viết!');
            });

            card.querySelectorAll('.btn-del-cmt').forEach(btn => {
                btn.onclick = () => performPostsManagerAction({
                    postId: post.id,
                    action: 'delete_comment',
                    commentId: btn.getAttribute('data-cmt-id')
                }, 'Đã xóa bình luận khỏi bài viết.');
            });

            container.appendChild(card);
        });
    }

    async function pollPostsManagerState(forceRender = false) {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/posts-manager`, { method: 'GET' });
            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            if (!data || !data.ok) return;

            const incomingPosts = Array.isArray(data.posts) ? data.posts : [];

            // Phát hiện tức thì các bài vừa chuyển từ "Chờ Admin duyệt" -> "Đã duyệt công khai"
            incomingPosts.forEach(p => {
                const prev = postsMgrState.knownPostStatuses[p.id];
                if (prev === 'pending_approval' && p.status === 'published') {
                    safeToast(`🎉 Tin vui! Quản trị viên nhóm "${p.groupName || 'Facebook'}" vừa DUYỆT bài đăng của bạn!`, 'success');
                    safeLog(`[Duyệt Bài Tự Động] 🎉 Bài đăng tại "${p.groupName}" đã được Admin duyệt! Link: ${p.postUrl || ''}`, 'success');
                    try {
                        if (typeof window.playSoftNotificationBeep === 'function') window.playSoftNotificationBeep();
                        if (typeof window.refreshPostTrackingStatus === 'function') window.refreshPostTrackingStatus(false);
                    } catch (_) {}
                }
                postsMgrState.knownPostStatuses[p.id] = p.status;
            });

            postsMgrState.posts = incomingPosts;
            if (data.config) postsMgrState.config = { ...postsMgrState.config, ...data.config };
            if (data.stats) postsMgrState.stats = { ...postsMgrState.stats, ...data.stats };

            renderPostsManagerKPIs();

            const sig = JSON.stringify({
                posts: incomingPosts.map(p => [p.id, p.status, p.postUrl, p.approvedAt, p.lastCheckedAt, (p.comments || []).map(c => [c.id, c.status, c.sentAt])]),
                filter: postsMgrState.filter
            });

            if (forceRender || sig !== postsMgrState.lastRenderSignature) {
                postsMgrState.lastRenderSignature = sig;
                renderPostsManagerList(forceRender);
            }
        } catch (_) {}
    }

    async function savePostsManagerConfig() {
        const enabled = Boolean(document.getElementById('s47AutoCheckToggle')?.checked);
        const mins = Math.max(1, Math.min(60, parseInt(document.getElementById('s47AutoCheckIntervalSelect')?.value || '3', 10) || 3));
        try {
            const res = await bridgePostJson('/posts-manager/config', {
                autoCheckEnabled: enabled,
                intervalMinutes: mins
            });
            if (res.ok) {
                postsMgrState.config.autoCheckEnabled = enabled;
                postsMgrState.config.intervalMinutes = mins;
                safeToast(
                    enabled
                        ? `✅ Đã bật tự động kiểm tra Admin duyệt bài mỗi ${mins} phút!`
                        : 'Đã tạm tắt tự động kiểm tra duyệt bài định kỳ.',
                    'success'
                );
            }
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe) để lưu cài đặt kiểm tra duyệt bài!', 'warning');
        }
    }

    async function triggerCheckPostsApprovalNow(postId = '') {
        try {
            const res = await bridgePostJson('/posts-manager/check-now', { postId });
            if (res.ok) {
                safeToast(
                    postId
                        ? '🔍 Auto-Pilot đang kiểm tra trạng thái duyệt của bài viết này...'
                        : '🔍 Auto-Pilot đang kiểm tra toàn bộ bài đang chờ Admin duyệt!',
                    'info'
                );
                setTimeout(() => pollPostsManagerState(true), 4500);
            } else {
                safeToast(res.data?.error || 'Không gửi được lệnh kiểm tra duyệt bài!', 'warning');
            }
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe)! Hãy mở phần mềm AI_FB_AutoPilot_Pro.exe trước.', 'warning');
        }
    }

    async function submitCommentForTrackedPost(postId) {
        const rawText = (postsMgrState.draftComments[postId] || '').trim();
        const mediaFile = postsMgrState.draftMediaFiles[postId] || null;
        const lines = parseLineList(rawText);

        if (!lines.length && !mediaFile) {
            safeToast('Vui lòng nhập nội dung bình luận hoặc chọn ảnh/video đính kèm trước!', 'warning');
            return;
        }

        const fd = new FormData();
        fd.append('postId', postId);
        fd.append('comments', JSON.stringify(lines.length ? lines : ['']));
        if (mediaFile) {
            fd.append('media', mediaFile, mediaFile.name || 'comment_media.jpg');
        }

        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/posts-manager/comment`, {
                method: 'POST',
                body: fd
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || !data.ok) {
                safeToast(`Lỗi thêm bình luận: ${data.error || 'Auto-Pilot từ chối'}`, 'error');
                return;
            }
            postsMgrState.draftComments[postId] = '';
            delete postsMgrState.draftMediaFiles[postId];
            safeToast(data.message || '✅ Đã thêm bình luận vào bài viết!', 'success');
            await pollPostsManagerState(true);
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe) để gửi bình luận!', 'warning');
        }
    }

    async function performPostsManagerAction(payload, okMsg) {
        try {
            const res = await bridgePostJson('/posts-manager/action', payload);
            if (res.ok && res.data?.ok) {
                if (okMsg) safeToast(okMsg, 'success');
                await pollPostsManagerState(true);
            } else {
                safeToast(res.data?.error || 'Không thực hiện được thao tác!', 'warning');
            }
        } catch (_) {
            safeToast('Chưa kết nối Auto-Pilot (.exe)!', 'warning');
        }
    }

    function injectPostsManagerUI() {
        // 1. Nút menu mới bên cột trái: "📋 Quản Lý Bài & Comment"
        const seedingNavBtn = document.querySelector('#appSidebar [data-nav="auto-seeding"]')
            || document.querySelector('#appSidebar [data-nav="campaign"]');
        if (seedingNavBtn && !document.querySelector('#appSidebar [data-nav="posts-manager"]')) {
            const pmBtn = document.createElement('button');
            pmBtn.type = 'button';
            pmBtn.setAttribute('data-nav', 'posts-manager');
            pmBtn.className = 'nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-200 hover:bg-slate-800/80 hover:text-white transition';
            pmBtn.innerHTML = `
                <span class="flex items-center gap-3">📋 <span>Quản Lý Bài & Comment</span></span>
                <span id="s47SidebarPendingBadge" class="px-1.5 py-0.5 rounded bg-blue-500/20 text-blue-300 text-[9px] font-extrabold">MỚI</span>
            `;
            pmBtn.onclick = () => window.switchSaaSView('posts-manager');
            seedingNavBtn.insertAdjacentElement('afterend', pmBtn);
        }

        // 2. Nút truy cập nhanh ngay trong bảng "Trạng Thái Bài Đăng Trên Các Nhóm" ở trang Chiến Dịch
        const trackingHeader = document.querySelector('#postTrackingSection .flex');
        if (trackingHeader && !document.getElementById('s47OpenManagerFromTrackingBtn')) {
            const jumpBtn = document.createElement('button');
            jumpBtn.id = 's47OpenManagerFromTrackingBtn';
            jumpBtn.type = 'button';
            jumpBtn.className = 'px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold transition shrink-0';
            jumpBtn.textContent = '📋 Quản lý từng bài & Comment →';
            jumpBtn.onclick = () => window.switchSaaSView('posts-manager');
            trackingHeader.appendChild(jumpBtn);
        }

        // 3. Trang giao diện chính "#view-posts-manager"
        const campaignView = document.getElementById('view-campaign');
        if (campaignView && campaignView.parentElement && !document.getElementById('view-posts-manager')) {
            const section = document.createElement('section');
            section.id = 'view-posts-manager';
            section.className = 'saas-view hidden space-y-5';
            section.innerHTML = `
                <!-- Banner điều khiển tự động kiểm tra duyệt bài -->
                <div class="p-5 rounded-3xl bg-gradient-to-r from-slate-950 via-indigo-950 to-blue-950 text-white border border-indigo-500/30 shadow-lg flex flex-wrap items-center justify-between gap-4">
                    <div class="space-y-1 max-w-2xl">
                        <div class="flex flex-wrap items-center gap-2">
                            <span class="px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-extrabold">AUTO-APPROVAL TRACKER</span>
                            <h3 class="text-base font-extrabold">Quản Lý Bài Đăng & Comment Theo Từng Bài Viết</h3>
                        </div>
                        <p class="text-xs text-slate-300 leading-relaxed">
                            Tự động theo dõi các bài <b>⏳ Chờ Quản trị viên duyệt</b> — ngay khi Admin bấm duyệt, phần mềm tự cập nhật link công khai & tự thả toàn bộ bình luận đang xếp hàng cho bài đó!
                        </p>
                    </div>
                    <div class="flex flex-wrap items-center gap-2.5">
                        <label class="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold cursor-pointer">
                            <input type="checkbox" id="s47AutoCheckToggle" checked class="rounded text-emerald-500">
                            <span>Tự kiểm tra mỗi</span>
                            <select id="s47AutoCheckIntervalSelect" class="bg-slate-900 text-emerald-300 border border-slate-700 rounded-lg px-2 py-0.5 text-xs font-extrabold focus:outline-none">
                                <option value="2">2 phút</option>
                                <option value="3" selected>3 phút</option>
                                <option value="5">5 phút</option>
                                <option value="10">10 phút</option>
                            </select>
                        </label>
                        <button type="button" id="s47CheckAllNowBtn" class="px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-500 hover:to-amber-600 text-slate-950 font-extrabold text-xs shadow transition">
                            🔍 Kiểm Tra Duyệt Ngay
                        </button>
                    </div>
                </div>

                <!-- 4 Thẻ Thống Kê Nhanh -->
                <div class="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                        <div class="text-[11px] font-bold text-slate-500">Tổng Bài Đang Quản Lý</div>
                        <div id="s47KpiTotal" class="text-2xl font-extrabold text-slate-900 mt-1">0</div>
                    </div>
                    <div class="bg-white rounded-2xl border border-emerald-200 p-4 shadow-sm">
                        <div class="text-[11px] font-bold text-emerald-700">✅ Admin Đã Duyệt</div>
                        <div id="s47KpiPublished" class="text-2xl font-extrabold text-emerald-600 mt-1">0</div>
                    </div>
                    <div class="bg-white rounded-2xl border border-amber-200 p-4 shadow-sm">
                        <div class="text-[11px] font-bold text-amber-800">⏳ Chờ Admin Duyệt</div>
                        <div id="s47KpiPending" class="text-2xl font-extrabold text-amber-600 mt-1">0</div>
                    </div>
                    <div class="bg-white rounded-2xl border border-indigo-200 p-4 shadow-sm">
                        <div class="text-[11px] font-bold text-indigo-700">💬 Comment (Đã thả / Tổng)</div>
                        <div id="s47KpiComments" class="text-2xl font-extrabold text-indigo-600 mt-1">0 / 0</div>
                    </div>
                </div>

                <!-- Thanh lọc & tìm kiếm -->
                <div class="flex flex-wrap items-center justify-between gap-3">
                    <div class="flex flex-wrap items-center gap-1.5">
                        <button type="button" id="s47FilterBtn_all" class="px-3 py-1.5 rounded-xl text-xs font-extrabold bg-slate-900 text-white shadow-sm">Tất cả</button>
                        <button type="button" id="s47FilterBtn_published" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200">✅ Đã duyệt</button>
                        <button type="button" id="s47FilterBtn_pending_approval" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200">⏳ Chờ Admin duyệt</button>
                        <button type="button" id="s47FilterBtn_other" class="px-3 py-1.5 rounded-xl text-xs font-bold bg-white text-slate-600 border border-slate-200">⚠️ Lỗi / Khác</button>
                    </div>
                    <div class="flex items-center gap-2 flex-1 sm:flex-initial">
                        <input type="text" id="s47SearchInput" placeholder="🔎 Tìm tên nhóm hoặc nội dung bài..."
                            class="w-full sm:w-64 px-3.5 py-2 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <button type="button" id="s47RefreshListBtn" class="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 text-slate-700 border border-slate-200 text-xs font-bold shrink-0">
                            🔄 Làm mới
                        </button>
                    </div>
                </div>

                <!-- Danh sách từng bài viết & khung quản lý comment -->
                <div id="s47PostsManagerList" class="space-y-3.5"></div>
            `;
            campaignView.parentElement.appendChild(section);

            document.getElementById('s47AutoCheckToggle').onchange = savePostsManagerConfig;
            document.getElementById('s47AutoCheckIntervalSelect').onchange = savePostsManagerConfig;
            document.getElementById('s47CheckAllNowBtn').onclick = () => triggerCheckPostsApprovalNow('');
            document.getElementById('s47RefreshListBtn').onclick = () => pollPostsManagerState(true);

            ['all', 'published', 'pending_approval', 'other'].forEach(key => {
                document.getElementById(`s47FilterBtn_${key}`).onclick = () => {
                    postsMgrState.filter = key;
                    renderPostsManagerFilterButtons();
                    renderPostsManagerList(true);
                };
            });

            document.getElementById('s47SearchInput').addEventListener('input', (e) => {
                postsMgrState.searchQuery = e.target.value || '';
                renderPostsManagerList(true);
            });

            renderPostsManagerFilterButtons();
            pollPostsManagerState(true);

            if (postsMgrState.pollTimer) clearInterval(postsMgrState.pollTimer);
            postsMgrState.pollTimer = setInterval(() => pollPostsManagerState(false), 12000);
        }
    }

    // =========================================================================
    // 6. TIÊM GIAO DIỆN GIAI ĐOẠN 3 + MỤC MỚI "💬 SEEDING BÀI NHÓM"
    // =========================================================================
    function readStage3InputsToConfig() {
        const v = (id) => document.getElementById(id);
        if (v('s3TgTokenInput')) stage3Cfg.telegram.botToken = v('s3TgTokenInput').value.trim();
        if (v('s3TgChatIdInput')) stage3Cfg.telegram.chatId = v('s3TgChatIdInput').value.trim();
        if (v('s3TgNotifyPost')) stage3Cfg.telegram.notifyPost = v('s3TgNotifyPost').checked;
        if (v('s3TgNotifySeeding')) stage3Cfg.telegram.notifySeeding = v('s3TgNotifySeeding').checked;
        if (v('s3TgNotifySafety')) stage3Cfg.telegram.notifySafety = v('s3TgNotifySafety').checked;

        if (v('s3DelayMinInput')) {
            stage3Cfg.safety.delayMinSec = Math.max(5, Math.min(600, parseInt(v('s3DelayMinInput').value, 10) || 25));
        }
        if (v('s3DelayMaxInput')) {
            stage3Cfg.safety.delayMaxSec = Math.max(stage3Cfg.safety.delayMinSec + 5, Math.min(900, parseInt(v('s3DelayMaxInput').value, 10) || 55));
        }
        if (v('s3AutoScrollToggle')) stage3Cfg.safety.autoScrollFeed = v('s3AutoScrollToggle').checked;
        if (v('s3SafetyBrakeToggle')) stage3Cfg.safety.safetyBrakeEnabled = v('s3SafetyBrakeToggle').checked;
        saveStage3Config();
    }

    function renderProfilesManagerUI() {
        const listEl = document.getElementById('s3ProfilesList');
        const quotaBadge = document.getElementById('s3ProfileQuotaBadge');
        if (!listEl) return;

        const maxAllowed = getMaxProfilesAllowed();
        if (quotaBadge) {
            quotaBadge.textContent = `${stage3Cfg.profiles.length} / ${maxAllowed >= 99 ? 'Không giới hạn' : maxAllowed + ' nick'} (Gói ${getCurrentPlanName()})`;
        }

        listEl.innerHTML = '';
        stage3Cfg.profiles.forEach(prof => {
            const isActive = prof.id === stage3Cfg.activeProfileId;
            const row = document.createElement('div');
            row.className = `p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs transition ${
                isActive ? 'bg-blue-50 border-blue-300 ring-1 ring-blue-200' : 'bg-white border-slate-200'
            }`;
            row.innerHTML = `
                <div class="min-w-0 flex-1">
                    <div class="flex items-center gap-1.5 flex-wrap">
                        <span class="prof-name font-extrabold text-slate-900"></span>
                        ${isActive ? '<span class="px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-600 text-white">● Đang sử dụng</span>' : ''}
                    </div>
                    <div class="prof-meta text-[11px] text-slate-500 truncate mt-0.5"></div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" class="btn-switch px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                        isActive ? 'bg-emerald-600 hover:bg-emerald-700 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white'
                    }">
                        ${isActive ? '🚀 Mở Chrome Nick Này' : '🔄 Chuyển Nick'}
                    </button>
                    <button type="button" class="btn-del px-2 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 font-bold text-[11px]">🗑️</button>
                </div>
            `;
            row.querySelector('.prof-name').textContent = prof.name;
            row.querySelector('.prof-meta').textContent = `${prof.note || ''} • ID: ${prof.id}`;
            row.querySelector('.btn-switch').onclick = () => switchActiveFacebookProfile(prof.id, true);
            row.querySelector('.btn-del').onclick = () => deleteFacebookProfile(prof.id);
            listEl.appendChild(row);
        });
    }

    function updateCampaignProfileBar() {
        const selectEl = document.getElementById('s3QuickProfileSelect');
        if (!selectEl) return;
        selectEl.innerHTML = '';
        stage3Cfg.profiles.forEach(p => {
            const opt = document.createElement('option');
            opt.value = p.id;
            opt.textContent = `👤 ${p.name}`;
            if (p.id === stage3Cfg.activeProfileId) opt.selected = true;
            selectEl.appendChild(opt);
        });
    }

    function updatePacingStatusPill() {
        const pill = document.getElementById('s3TopPacingPill');
        if (!pill) return;
        pill.textContent = stage3Cfg.safety.safetyBrakeEnabled
            ? `🛡️ Phanh an toàn: Bật (${stage3Cfg.safety.delayMinSec}-${stage3Cfg.safety.delayMaxSec}s)`
            : `⚠️ Phanh an toàn: Tắt`;
    }

    function hookNavigationForAutoSeeding() {
        const origSwitch = window.switchSaaSView;
        window.switchSaaSView = function patchedSwitchSaaSView(viewName) {
            const seedSection = document.getElementById('view-auto-seeding');
            const dlSection = document.getElementById('view-download-center');
            const pmSection = document.getElementById('view-posts-manager');

            if (viewName === 'auto-seeding' || viewName === 'download-center' || viewName === 'posts-manager') {
                document.querySelectorAll('.saas-view, [id^="view-"]').forEach(sec => sec.classList.add('hidden'));
                document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('nav-item-active'));
                const navBtn = document.querySelector(`[data-nav="${viewName}"]`);
                if (navBtn) navBtn.classList.add('nav-item-active');

                const titleEl = document.getElementById('pageHeaderTitle') || document.querySelector('header h2');
                const subEl = document.getElementById('pageHeaderSubtitle') || document.querySelector('header h2 + p');

                if (viewName === 'auto-seeding') {
                    if (seedSection) seedSection.classList.remove('hidden');
                    if (titleEl) titleEl.textContent = 'Seeding Bài Viết Trong Nhóm';
                    if (subEl) subEl.textContent = 'Gắn link nhóm/bài viết, link sản phẩm đính kèm, ảnh/video & tự động thả bình luận theo lịch';
                    refreshAutoSeedHistory();
                } else if (viewName === 'posts-manager') {
                    if (pmSection) pmSection.classList.remove('hidden');
                    if (titleEl) titleEl.textContent = 'Quản Lý Bài Đăng & Comment Theo Từng Bài';
                    if (subEl) subEl.textContent = 'Tự động phát hiện Admin duyệt bài, quản lý danh sách bài đăng và thả bình luận riêng trên từng bài';
                    pollPostsManagerState(true);
                } else {
                    if (dlSection) dlSection.classList.remove('hidden');
                    if (titleEl) titleEl.textContent = 'Trung Tâm Tải App (PC & Điện Thoại)';
                    if (subEl) subEl.textContent = 'Tải bản cài đặt Windows (.EXE) tự động 100% hoặc cài App ra màn hình chính Android / iPhone';
                    refreshDownloadCenterDynamicUI();
                }

                if (typeof window.toggleMobileSidebar === 'function') window.toggleMobileSidebar(false);
                return;
            }

            if (seedSection) seedSection.classList.add('hidden');
            if (dlSection) dlSection.classList.add('hidden');
            if (pmSection) pmSection.classList.add('hidden');
            if (typeof origSwitch === 'function') {
                return origSwitch(viewName);
            }
        };
    }

    function injectAutoSeedingModuleUI() {
        // 1. Nút menu bên cột trái (ngay dưới "Chiến Dịch Tự Động")
        const campaignNavBtn = document.querySelector('#appSidebar [data-nav="campaign"]');
        if (campaignNavBtn && !document.querySelector('#appSidebar [data-nav="auto-seeding"]')) {
            const seedBtn = document.createElement('button');
            seedBtn.type = 'button';
            seedBtn.setAttribute('data-nav', 'auto-seeding');
            seedBtn.className = 'nav-btn w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold text-slate-300 hover:bg-slate-800/80 hover:text-white transition';
            seedBtn.innerHTML = `
                <span class="flex items-center gap-3">💬 <span>Seeding Bài Nhóm</span></span>
                <span class="flex items-center gap-1">
                    <span class="px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[9px] font-extrabold">MỚI</span>
                    <span id="s45SidebarSeedLiveDot" class="hidden w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                </span>
            `;
            seedBtn.onclick = () => window.switchSaaSView('auto-seeding');
            campaignNavBtn.insertAdjacentElement('afterend', seedBtn);
        }

        // 2. Trang giao diện chính "💬 Seeding Bài Nhóm"
        const campaignView = document.getElementById('view-campaign');
        if (campaignView && campaignView.parentElement && !document.getElementById('view-auto-seeding')) {
            const section = document.createElement('section');
            section.id = 'view-auto-seeding';
            section.className = 'saas-view hidden space-y-5';
            section.innerHTML = `
                <div class="p-4 rounded-2xl bg-gradient-to-r from-indigo-950 via-slate-900 to-blue-950 text-white border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div class="space-y-0.5">
                        <div class="flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded-md bg-emerald-500/20 text-emerald-300 border border-emerald-400/40 text-[10px] font-extrabold">TỰ ĐỘNG 100%</span>
                            <h3 class="text-sm font-extrabold">Auto Seeding Bình Luận Vào Bài Viết Trong Nhóm</h3>
                        </div>
                        <p class="text-xs text-slate-300">Chỉ cần dán link nhóm (hoặc link bài viết), gắn link đính kèm, ảnh/video & chọn giờ — Tool tự đi bình luận không trùng bài!</p>
                    </div>
                    <div class="flex items-center gap-2">
                        <button type="button" id="s45TestRunNowBtn" class="px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-500 text-slate-950 font-extrabold text-xs shadow transition">
                            ⚡ Chạy Thử 1 Lượt Ngay
                        </button>
                    </div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                    <!-- CỘT TRÁI: NHẬP LINK, LINK ĐÍNH KÈM, ẢNH/VIDEO, NỘI DUNG & LỊCH -->
                    <div class="lg:col-span-7 space-y-5">
                        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                <h4 class="text-xs font-extrabold uppercase tracking-wider text-blue-700">1. Gắn Link Nhóm, Link Đính Kèm, Ảnh & Video</h4>
                                <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700">Hỗ trợ xoay vòng {A|B|C}</span>
                            </div>

                            <!-- MỤC A: LINK NHÓM HOẶC LINK BÀI VIẾT -->
                            <div>
                                <div class="flex items-center justify-between mb-1.5 gap-2">
                                    <label class="text-xs font-semibold text-slate-700">A. Danh sách Link Nhóm hoặc Link Bài Viết cần vào Seeding (Mỗi dòng 1 link) <span class="text-rose-500">*</span></label>
                                    <button type="button" id="s45ImportGroupsBtn" class="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-blue-50 text-slate-700 hover:text-blue-700 border border-slate-200 text-[10px] font-bold shrink-0 transition">
                                        📥 Lấy link từ Chiến Dịch
                                    </button>
                                </div>
                                <textarea id="s45SeedLinksInput" rows="3" placeholder="https://www.facebook.com/groups/ten_nhom_1&#10;https://www.facebook.com/groups/ten_nhom_2/posts/123456789"
                                    class="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"></textarea>
                                <p class="text-[11px] text-slate-400 mt-1">💡 Dán Link Nhóm → Tool tự quét các bài mới nhất trong nhóm để bình luận. Dán Link Bài → Tool vào thẳng bài đó.</p>
                            </div>

                            <!-- MỤC B: Ô RIÊNG GẮN LINK SẢN PHẨM / AFFILIATE / ZALO VÀO BÌNH LUẬN -->
                            <div class="p-3.5 rounded-2xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                                <div class="flex items-center justify-between gap-2">
                                    <label class="text-xs font-extrabold text-emerald-900">B. 🔗 Gắn Link Đính Kèm Vào Bình Luận (Shopee, TikTok, Zalo, Web, Bài bán hàng)</label>
                                    <span class="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 shrink-0">Tự xoay vòng</span>
                                </div>
                                <textarea id="s45AttachLinksInput" rows="2" placeholder="https://shopee.vn/san-pham-cua-ban&#10;https://zalo.me/0912345678"
                                    class="w-full px-3.5 py-2 text-sm font-mono bg-white border border-emerald-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500"></textarea>
                                <div class="flex flex-wrap items-center gap-2">
                                    <label class="text-[11px] font-semibold text-emerald-900 shrink-0">Câu dẫn trước link:</label>
                                    <input type="text" id="s45AttachLinkPrefixInput" placeholder="vd: 👉 Xem chi tiết tại đây:"
                                        class="flex-1 min-w-[180px] px-3 py-1.5 text-xs bg-white border border-emerald-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-emerald-500">
                                </div>
                                <p class="text-[11px] text-emerald-800/80">Mỗi dòng 1 link — Tool sẽ tự động chèn kèm link này vào cuối mỗi bình luận seeding (có thể để trống chữ bên dưới nếu chỉ muốn thả Link + Ảnh/Video).</p>
                            </div>

                            <!-- MỤC C: NỘI DUNG BÌNH LUẬN -->
                            <div>
                                <div class="flex items-center justify-between mb-1.5">
                                    <label class="text-xs font-semibold text-slate-700">C. Nội dung bình luận Seeding (Mỗi dòng 1 mẫu xoay vòng — tùy chọn)</label>
                                    <button type="button" id="s45AiGenSeedBtn" class="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition">
                                        ✨ AI Viết 5 Mẫu
                                    </button>
                                </div>
                                <textarea id="s45SeedCommentsInput" rows="3" placeholder="{Chào cả nhà|Xin chào mọi người}, bên mình đang có mẫu mới cực xinh, ai cần xem mẫu bấm link dưới nhé!&#10;Nhìn ưng quá, ai cần tư vấn thêm cứ nhắn mình hỗ trợ nhanh nha!"
                                    class="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500"></textarea>
                            </div>

                            <!-- MỤC D: ĐÍNH KÈM ẢNH / VIDEO -->
                            <div class="space-y-2 pt-1">
                                <div class="flex items-center justify-between">
                                    <label class="text-xs font-semibold text-slate-700">D. Đính kèm Ảnh / Video vào bình luận (Tùy chọn, tối đa 6 tệp)</label>
                                    <div class="flex items-center gap-2">
                                        <span id="s45MediaBadge" class="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700">0/6 tệp</span>
                                        <button type="button" id="s45ClearMediaBtn" class="hidden text-[11px] font-bold text-rose-600 hover:underline">Xóa hết</button>
                                    </div>
                                </div>
                                <label for="s45MediaFileInput" class="flex flex-col items-center justify-center w-full h-24 px-3 border-2 border-dashed border-indigo-200 rounded-2xl cursor-pointer bg-indigo-50/40 hover:bg-indigo-50 hover:border-indigo-400 transition text-center">
                                    <span class="text-xl mb-0.5">🖼️ 🎬</span>
                                    <span class="text-xs font-bold text-indigo-900">Bấm chọn Ảnh (JPG/PNG) hoặc Video ngắn (MP4/MOV)</span>
                                    <span class="text-[10px] text-slate-500">Nếu chọn nhiều tệp, Tool tự xoay vòng đính kèm 1 ảnh/video vào mỗi bình luận</span>
                                    <input id="s45MediaFileInput" type="file" accept="image/*,video/mp4,video/quicktime,video/webm" multiple class="hidden">
                                </label>
                                <div id="s45MediaPreviewGrid" class="hidden grid grid-cols-3 sm:grid-cols-6 gap-2 pt-1"></div>
                            </div>
                        </div>

                        <!-- Khối 2: Cài đặt Thời gian & An toàn -->
                        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                            <h4 class="text-xs font-extrabold uppercase tracking-wider text-indigo-700 border-b border-slate-100 pb-2.5">2. Chọn Thời Gian Chạy Tự Động & An Toàn</h4>

                            <div class="flex gap-2">
                                <button type="button" id="s45ModeIntervalBtn" class="flex-1 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white shadow-sm transition">
                                    🔁 Lặp Theo Chu Kỳ Phút
                                </button>
                                <button type="button" id="s45ModeSlotsBtn" class="flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition">
                                    ⏰ Chọn Khung Giờ Cố Định Trong Ngày
                                </button>
                            </div>

                            <div id="s45IntervalConfigBox" class="p-3.5 rounded-xl bg-blue-50/60 border border-blue-200 flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <div class="text-xs font-bold text-blue-950">Chạy lặp lại sau mỗi (Phút):</div>
                                    <div class="text-[11px] text-blue-700">Lượt đầu chạy ngay khi bấm Bắt Đầu, sau đó tự lặp lại đều đặn.</div>
                                </div>
                                <input type="number" id="s45IntervalMinInput" min="1" max="1440" value="15"
                                    class="w-24 px-3 py-2 text-sm font-extrabold text-center text-blue-800 bg-white border border-blue-300 rounded-xl">
                            </div>

                            <div id="s45SlotsConfigBox" class="hidden p-3.5 rounded-xl bg-indigo-50/60 border border-indigo-200 space-y-3">
                                <div class="text-xs font-bold text-indigo-950">Các khung giờ tự động Seeding mỗi ngày:</div>
                                <div id="s45TimeSlotsChips" class="flex flex-wrap gap-2"></div>
                                <div class="flex items-center gap-2 pt-1">
                                    <input type="time" id="s45AddSlotInput" class="px-3 py-1.5 text-xs font-bold bg-white border border-indigo-300 rounded-xl">
                                    <button type="button" id="s45AddSlotBtn" class="px-3.5 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition">
                                        + Thêm Khung Giờ
                                    </button>
                                </div>
                            </div>

                            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div>
                                    <label class="block text-xs font-semibold text-slate-700 mb-1">Số bài/nhóm mỗi lượt</label>
                                    <input type="number" id="s45PostsPerGroupInput" min="1" max="20" value="2"
                                        class="w-full px-3 py-2 text-xs font-bold text-center bg-slate-50 border border-slate-200 rounded-xl">
                                </div>
                                <div>
                                    <label class="block text-xs font-semibold text-slate-700 mb-1">Nghỉ tối thiểu (Giây)</label>
                                    <input type="number" id="s45DelayMinInput" min="8" max="600" value="20"
                                        class="w-full px-3 py-2 text-xs font-bold text-center bg-slate-50 border border-slate-200 rounded-xl">
                                </div>
                                <div>
                                    <label class="block text-xs font-semibold text-slate-700 mb-1">Nghỉ tối đa (Giây)</label>
                                    <input type="number" id="s45DelayMaxInput" min="12" max="900" value="45"
                                        class="w-full px-3 py-2 text-xs font-bold text-center bg-slate-50 border border-slate-200 rounded-xl">
                                </div>
                            </div>

                            <label class="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer text-xs">
                                <span class="flex items-center gap-2">
                                    <input type="checkbox" id="s45SkipCommentedToggle" checked class="rounded text-blue-600">
                                    <span><b>Tự động bỏ qua bài đã từng Seeding</b> (không comment trùng 2 lần vào 1 bài)</span>
                                </span>
                                <button type="button" id="s45ClearMemoryBtn" class="px-2.5 py-1 rounded-lg bg-white hover:bg-rose-50 text-slate-600 hover:text-rose-600 border border-slate-200 text-[10px] font-bold shrink-0">
                                    🧹 Reset bộ nhớ
                                </button>
                            </label>

                            <div class="flex gap-3 pt-1">
                                <button type="button" id="s45StartSeedBtn" class="flex-1 py-3.5 px-5 rounded-2xl bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white font-extrabold text-sm shadow-lg shadow-blue-500/25 transition">
                                    🚀 Bắt Đầu Tự Động Seeding Theo Lịch
                                </button>
                                <button type="button" id="s45StopSeedBtn" class="hidden flex-1 py-3.5 px-5 rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm shadow-lg transition">
                                    ⏹️ Dừng Tự Động Seeding
                                </button>
                            </div>
                        </div>
                    </div>

                    <!-- CỘT PHẢI: ĐỒNG HỒ ĐẾM NGƯỢC & LỊCH SỬ SEEDING THỜI GIAN THỰC -->
                    <div class="lg:col-span-5 space-y-5">
                        <div class="grid grid-cols-2 gap-3">
                            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
                                <div class="text-[11px] font-bold text-blue-600">Lượt Seeding Tiếp Theo</div>
                                <div id="s45CountdownDisplay" class="text-2xl font-extrabold text-slate-900 mt-1">15:00</div>
                                <div id="s45CountdownSubtext" class="text-[10px] text-slate-400 mt-1">Chờ bật lịch</div>
                            </div>
                            <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
                                <div class="flex items-center justify-between">
                                    <span class="text-[11px] font-bold text-emerald-700">Đã Seeding</span>
                                    <span id="s45CycleCountDisplay" class="text-[11px] font-extrabold px-2 py-0.5 rounded bg-blue-50 text-blue-700">#0</span>
                                </div>
                                <div id="s45TotalSeededDisplay" class="text-2xl font-extrabold text-emerald-600 mt-1">0</div>
                                <div id="s45MemoryCountLabel" class="text-[10px] text-slate-400 mt-1">Đã ghi nhớ 0 bài</div>
                            </div>
                        </div>

                        <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3">
                            <div class="flex items-center justify-between border-b border-slate-100 pb-2.5">
                                <div>
                                    <h4 class="text-sm font-extrabold text-slate-900">📜 Nhật Ký Bài Đã Seeding</h4>
                                    <p class="text-[11px] text-slate-500">Tự động cập nhật link bài viết ngay khi Auto-Pilot bình luận xong</p>
                                </div>
                                <button type="button" id="s45RefreshHistoryBtn" class="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-[11px] font-bold transition">
                                    🔄 Làm mới
                                </button>
                            </div>
                            <div id="s45HistoryList" class="space-y-2.5 max-h-[470px] overflow-y-auto custom-scrollbar pr-1">
                                <p class="text-xs text-slate-400 italic text-center py-6">Chưa có lượt seeding bài nhóm nào.</p>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            campaignView.parentElement.appendChild(section);

            // Khôi phục dữ liệu đã lưu
            document.getElementById('s45SeedLinksInput').value = autoSeedCfg.linksText || '';
            document.getElementById('s45AttachLinksInput').value = autoSeedCfg.attachLinksText || '';
            document.getElementById('s45AttachLinkPrefixInput').value = autoSeedCfg.attachLinkPrefix !== undefined ? autoSeedCfg.attachLinkPrefix : '👉 Xem chi tiết tại đây:';
            document.getElementById('s45SeedCommentsInput').value = autoSeedCfg.commentsText || '';
            document.getElementById('s45PostsPerGroupInput').value = autoSeedCfg.postsPerGroup;
            document.getElementById('s45DelayMinInput').value = autoSeedCfg.delayMinSec;
            document.getElementById('s45DelayMaxInput').value = autoSeedCfg.delayMaxSec;
            document.getElementById('s45SkipCommentedToggle').checked = Boolean(autoSeedCfg.skipCommented);
            document.getElementById('s45IntervalMinInput').value = autoSeedCfg.intervalMinutes;

            ['s45SeedLinksInput', 's45AttachLinksInput', 's45AttachLinkPrefixInput', 's45SeedCommentsInput', 's45PostsPerGroupInput', 's45DelayMinInput', 's45DelayMaxInput', 's45IntervalMinInput'].forEach(id => {
                document.getElementById(id).addEventListener('input', () => {
                    readAutoSeedInputsToConfig();
                    updateAutoSeedCountdownDisplay();
                });
            });
            document.getElementById('s45SkipCommentedToggle').addEventListener('change', readAutoSeedInputsToConfig);

            document.getElementById('s45ImportGroupsBtn').onclick = () => {
                const mainGroups = (document.getElementById('groupUrlsInput')?.value || '').trim();
                if (!mainGroups) {
                    safeToast('Mục Chiến Dịch Tự Động hiện chưa có link nhóm nào để lấy sang!', 'warning');
                    return;
                }
                const targetTa = document.getElementById('s45SeedLinksInput');
                if (targetTa) {
                    targetTa.value = mainGroups;
                    readAutoSeedInputsToConfig();
                    safeToast('✅ Đã nạp danh sách link nhóm từ mục Chiến Dịch sang!', 'success');
                }
            };

            document.getElementById('s45MediaFileInput').addEventListener('change', handleAutoSeedMediaUpload);
            document.getElementById('s45ClearMediaBtn').onclick = clearAllAutoSeedMedia;
            document.getElementById('s45ModeIntervalBtn').onclick = () => setAutoSeedScheduleMode('interval');
            document.getElementById('s45ModeSlotsBtn').onclick = () => setAutoSeedScheduleMode('slots');
            document.getElementById('s45AddSlotBtn').onclick = addAutoSeedTimeSlot;
            document.getElementById('s45StartSeedBtn').onclick = startAutoSeedScheduler;
            document.getElementById('s45StopSeedBtn').onclick = () => stopAutoSeedScheduler(true);
            document.getElementById('s45TestRunNowBtn').onclick = () => dispatchAutoSeedBatch('Chạy thử thủ công');
            document.getElementById('s45RefreshHistoryBtn').onclick = refreshAutoSeedHistory;
            document.getElementById('s45ClearMemoryBtn').onclick = clearSeededPostsMemory;
            document.getElementById('s45AiGenSeedBtn').onclick = generateAISeedComments;

            renderAutoSeedTimeSlots();
            setAutoSeedScheduleMode(autoSeedCfg.scheduleMode);
            updateAutoSeedControlButtons();
            updateAutoSeedCountdownDisplay();

            if (autoSeedRuntime.historyPollTimer) clearInterval(autoSeedRuntime.historyPollTimer);
            autoSeedRuntime.historyPollTimer = setInterval(() => {
                const sec = document.getElementById('view-auto-seeding');
                if (autoSeedRuntime.isRunning || (sec && !sec.classList.contains('hidden'))) {
                    refreshAutoSeedHistory();
                }
            }, 5000);
        }
    }

    function injectStage3UI() {
        const sidebarVer = document.querySelector('#appSidebar .bg-emerald-500\\/20');
        if (sidebarVer) sidebarVer.textContent = 'SAAS PRO v4.7 EXE';

        const campaignView = document.getElementById('view-campaign');
        if (campaignView && !document.getElementById('s3CampaignTopBar')) {
            const topBar = document.createElement('div');
            topBar.id = 's3CampaignTopBar';
            topBar.className = 'mb-4 space-y-3';
            topBar.innerHTML = `
                <div id="s3SafetyAlertBanner" class="hidden p-4 rounded-2xl bg-rose-600 text-white shadow-lg flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-3 min-w-0">
                        <span class="text-2xl">🛑</span>
                        <div>
                            <div class="text-xs font-extrabold uppercase tracking-wider">Phanh An Toàn Auto-Pilot Đã Dừng Khẩn Cấp!</div>
                            <div id="s3SafetyAlertText" class="text-xs text-rose-100 mt-0.5"></div>
                        </div>
                    </div>
                    <button type="button" id="s3ResetSafetyBtn" class="px-3.5 py-2 rounded-xl bg-white text-rose-700 font-extrabold text-xs hover:bg-rose-50 shrink-0">
                        ✅ Đã Kiểm Tra Nick — Gỡ Phanh
                    </button>
                </div>

                <div class="p-3.5 rounded-2xl bg-gradient-to-r from-slate-900 to-indigo-950 text-white border border-slate-800 flex flex-wrap items-center justify-between gap-3">
                    <div class="flex items-center gap-2.5 flex-wrap">
                        <span class="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 text-[11px] font-extrabold">⚡ Giai Đoạn 3 Pro</span>
                        <span class="text-xs text-slate-300 font-semibold">Nick đang chạy:</span>
                        <select id="s3QuickProfileSelect" class="px-3 py-1.5 rounded-xl bg-slate-800 text-white border border-slate-700 text-xs font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"></select>
                        <button type="button" id="s3QuickLaunchProfileBtn" class="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition">
                            🚀 Mở Chrome Nick Này
                        </button>
                    </div>
                    <div class="flex items-center gap-2 text-[11px] text-slate-300 flex-wrap">
                        <span id="s3TopPacingPill" class="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700">🛡️ Phanh an toàn: Bật</span>
                        <button type="button" id="s3TopOpenSeedingBtn" class="px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-400/40 font-bold transition">
                            💬 Seeding Bài Nhóm
                        </button>
                        <button type="button" id="s3TopOpenPostsMgrBtn" class="px-2.5 py-1 rounded-lg bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-400/40 font-bold transition">
                            📋 Bài & Comment
                        </button>
                        <button type="button" id="s3TopOpenDownloadBtn" class="px-2.5 py-1 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-400/40 font-bold transition">
                            ⬇️ Tải App
                        </button>
                        <button type="button" onclick="window.switchSaaSView && window.switchSaaSView('settings')" class="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/40 font-bold transition">
                            ⚙️ Telegram & Đa Nick
                        </button>
                    </div>
                </div>
            `;
            campaignView.prepend(topBar);

            document.getElementById('s3ResetSafetyBtn').onclick = resetSafetyBrakeState;
            document.getElementById('s3TopOpenSeedingBtn').onclick = () => window.switchSaaSView && window.switchSaaSView('auto-seeding');
            document.getElementById('s3TopOpenPostsMgrBtn').onclick = () => window.switchSaaSView && window.switchSaaSView('posts-manager');
            document.getElementById('s3TopOpenDownloadBtn').onclick = () => window.switchSaaSView && window.switchSaaSView('download-center');
            document.getElementById('s3QuickProfileSelect').onchange = (e) => {
                switchActiveFacebookProfile(e.target.value, false);
            };
            document.getElementById('s3QuickLaunchProfileBtn').onclick = () => {
                const sel = document.getElementById('s3QuickProfileSelect');
                if (sel) switchActiveFacebookProfile(sel.value, true);
            };
        }

        const settingsView = document.getElementById('view-settings');
        if (settingsView && !document.getElementById('s3CommercialControlPanel')) {
            const panel = document.createElement('div');
            panel.id = 's3CommercialControlPanel';
            panel.className = 'space-y-5 mt-5';
            panel.innerHTML = `
                <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="text-sm font-extrabold text-slate-900">👥 Quản Lý Đa Hồ Sơ Nick Facebook (Chrome Sạch Tách Biệt)</h3>
                            <p class="text-xs text-slate-500">Mỗi nick chạy 1 thư mục dữ liệu Chrome riêng biệt — không xung đột cookie</p>
                        </div>
                        <span id="s3ProfileQuotaBadge" class="px-2.5 py-1 rounded-full text-[11px] font-extrabold bg-blue-50 text-blue-700 border border-blue-200"></span>
                    </div>

                    <div class="grid grid-cols-1 md:grid-cols-12 gap-2.5">
                        <input type="text" id="s3NewProfileName" placeholder="Tên nick (vd: Nick Mỹ Phẩm #2)" class="md:col-span-4 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <input type="url" id="s3NewProfileUrl" placeholder="Link Facebook/Fanpage (tùy chọn)" class="md:col-span-4 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <input type="text" id="s3NewProfileNote" placeholder="Ghi chú ngành hàng" class="md:col-span-2 px-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        <button type="button" id="s3AddProfileBtn" class="md:col-span-2 py-2 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition">
                            + Thêm Nick
                        </button>
                    </div>

                    <div id="s3ProfilesList" class="space-y-2"></div>
                </div>

                <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
                        <div class="border-b border-slate-100 pb-2.5">
                            <h3 class="text-sm font-extrabold text-slate-900">📩 Kết Nối Telegram Bot Báo Cáo (Tùy chọn)</h3>
                            <p class="text-xs text-slate-500">Nhận thông báo điện thoại ngay khi đăng bài / seeding xong hoặc gặp cảnh báo</p>
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-700 mb-1">Telegram Bot Token (từ @BotFather)</label>
                            <input type="password" id="s3TgTokenInput" placeholder="vd: 7123456789:AAHxxx..." class="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl">
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-700 mb-1">Telegram Chat ID (từ @userinfobot)</label>
                            <input type="text" id="s3TgChatIdInput" placeholder="vd: 6123456789" class="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl">
                        </div>
                        <div class="space-y-1.5 pt-1 text-xs text-slate-700">
                            <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" id="s3TgNotifyPost" class="rounded text-blue-600"><span>Báo cáo khi hoàn tất đăng bài lên nhóm</span></label>
                            <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" id="s3TgNotifySeeding" class="rounded text-blue-600"><span>Báo cáo khi hoàn tất Seeding bình luận</span></label>
                            <label class="flex items-center gap-2 cursor-pointer"><input type="checkbox" id="s3TgNotifySafety" class="rounded text-rose-600"><span><b>Cảnh báo khẩn cấp</b> khi Phanh An Toàn kích hoạt</span></label>
                        </div>
                        <div class="flex gap-2 pt-1">
                            <button type="button" id="s3SaveStage3Btn" class="flex-1 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition">💾 Lưu & Đồng Bộ Auto-Pilot</button>
                            <button type="button" id="s3TestTelegramBtn" class="py-2.5 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold transition">📩 Test Telegram</button>
                        </div>
                    </div>

                    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
                        <div class="border-b border-slate-100 pb-2.5">
                            <h3 class="text-sm font-extrabold text-slate-900">🛡️ Phanh An Toàn & Giả Lập Người Thật</h3>
                            <p class="text-xs text-slate-500">Giảm tối đa rủi ro Checkpoint khi chạy Auto-Pilot Pro (.exe) liên tục</p>
                        </div>
                        <div class="grid grid-cols-2 gap-3">
                            <div>
                                <label class="block text-xs font-semibold text-slate-700 mb-1">Nghỉ tối thiểu giữa 2 nhóm (Giây)</label>
                                <input type="number" id="s3DelayMinInput" min="5" max="600" class="w-full px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50/50 border border-blue-200 rounded-xl">
                            </div>
                            <div>
                                <label class="block text-xs font-semibold text-slate-700 mb-1">Nghỉ tối đa giữa 2 nhóm (Giây)</label>
                                <input type="number" id="s3DelayMaxInput" min="10" max="900" class="w-full px-3 py-2 text-xs font-bold text-blue-700 bg-blue-50/50 border border-blue-200 rounded-xl">
                            </div>
                        </div>
                        <div class="space-y-2 pt-1 text-xs text-slate-700">
                            <label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
                                <input type="checkbox" id="s3AutoScrollToggle" class="mt-0.5 rounded text-blue-600">
                                <span><b>Tự cuộn lướt bảng tin nhóm trước khi đăng:</b> Robot cuộn đọc 3–6 giây như người thật.</span>
                            </label>
                            <label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-rose-50/60 border border-rose-200 cursor-pointer">
                                <input type="checkbox" id="s3SafetyBrakeToggle" class="mt-0.5 rounded text-rose-600">
                                <span><b>Phanh An Toàn tự động (Khuyên bật):</b> Tự dừng chiến dịch tức thì nếu Facebook cảnh báo bảo mật.</span>
                            </label>
                        </div>
                    </div>
                </div>
            `;
            settingsView.appendChild(panel);

            document.getElementById('s3TgTokenInput').value = stage3Cfg.telegram.botToken || '';
            document.getElementById('s3TgChatIdInput').value = stage3Cfg.telegram.chatId || '';
            document.getElementById('s3TgNotifyPost').checked = Boolean(stage3Cfg.telegram.notifyPost);
            document.getElementById('s3TgNotifySeeding').checked = Boolean(stage3Cfg.telegram.notifySeeding);
            document.getElementById('s3TgNotifySafety').checked = Boolean(stage3Cfg.telegram.notifySafety);

            document.getElementById('s3DelayMinInput').value = stage3Cfg.safety.delayMinSec;
            document.getElementById('s3DelayMaxInput').value = stage3Cfg.safety.delayMaxSec;
            document.getElementById('s3AutoScrollToggle').checked = Boolean(stage3Cfg.safety.autoScrollFeed);
            document.getElementById('s3SafetyBrakeToggle').checked = Boolean(stage3Cfg.safety.safetyBrakeEnabled);

            document.getElementById('s3AddProfileBtn').onclick = addNewFacebookProfile;
            document.getElementById('s3TestTelegramBtn').onclick = testTelegramConnection;
            document.getElementById('s3SaveStage3Btn').onclick = async () => {
                readStage3InputsToConfig();
                updatePacingStatusPill();
                await pushStage3ConfigToAutoPilot(true);
            };
        }

        renderProfilesManagerUI();
        updateCampaignProfileBar();
        updatePacingStatusPill();
        injectAutoSeedingModuleUI();
        injectPostsManagerUI();
        injectDownloadCenterUI();
    }

    function bootstrapStage3() {
        try {
            initMobilePWASupport();
            installBridgeFetchInterceptor();
            hookNavigationForAutoSeeding();
            injectStage3UI();
            pushStage3ConfigToAutoPilot(false);
            startSafetyBrakeMonitor();
            safeLog(`[Bản Vá ${STAGE3_VERSION}] Đã kích hoạt Tự Động Cập Nhật Duyệt Bài & Quản Lý Comment Theo Từng Bài!`, 'success');
        } catch (err) {
            console.error('[Stage 3/4.7 Patch Error]', err);
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => setTimeout(bootstrapStage3, 350));
    } else {
        setTimeout(bootstrapStage3, 350);
    }
})();
