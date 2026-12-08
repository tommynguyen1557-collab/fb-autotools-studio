/**
 * ============================================================================
 * [DÁN LÊN GITHUB] — TỆP: patch_v4_3.js (nằm cùng thư mục với saas_pro_v4.html)
 * AI FB GROUP STUDIO — BẢN VÁ ĐẦY ĐỦ v4.5.2 (ĐA NICK + TELEGRAM + AUTO SEEDING LINK/ẢNH/VIDEO)
 * ----------------------------------------------------------------------------
 * Tính năng trọn bộ:
 *  1. Quản lý Đa Hồ Sơ Tài Khoản Facebook (Multi-Profile Chrome Manager).
 *  2. Tích hợp Telegram Bot Báo Cáo & Phanh An Toàn chống Checkpoint.
 *  3. Mục độc lập "💬 Seeding Bài Nhóm" trên thanh menu trái & thanh công cụ đầu trang:
 *     - Mục A: Dán Link Nhóm (hoặc Link Bài Viết cụ thể).
 *     - Mục B: Ô riêng "🔗 Gắn Link Đính Kèm Vào Bình Luận" (Shopee, TikTok, Zalo, Web...).
 *     - Mục C: Nội dung bình luận xoay vòng {A|B|C} + AI viết 5 mẫu.
 *     - Mục D: Tải Ảnh/Video đính kèm bình luận & chọn lịch chạy tự động theo phút/giờ cố định.
 * ============================================================================
 */
(function initStage3CommercialPatch() {
    'use strict';

    const STAGE3_VERSION = 'v4.5.2 Auto-Seeding Link/Media';
    const STAGE3_CFG_KEY = 'FB_AI_STAGE3_COMMERCIAL_CFG_V1';
    const AUTO_SEED_CFG_KEY = 'FB_AI_STAGE45_AUTO_SEED_CFG_V1';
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
    // 1. CÁC HÀM TIỆN ÍCH & QUẢN LÝ LƯU TRỮ CẤU HÌNH (KHÔNG ĐƯỢC THIẾU)
    // =========================================================================
    function cloneDefaultStage3Config() {
        return {
            telegram: { ...defaultConfig.telegram },
            safety: { ...defaultConfig.safety },
            profiles: defaultConfig.profiles.map(p => ({ ...p })),
            activeProfileId: defaultConfig.activeProfileId
        };
    }

    function loadStage3Config() {
        const base = cloneDefaultStage3Config();
        try {
            const raw = localStorage.getItem(STAGE3_CFG_KEY);
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return base;

            const mergedProfiles = Array.isArray(parsed.profiles) && parsed.profiles.length
                ? parsed.profiles
                : base.profiles;

            const activeId = mergedProfiles.some(p => p.id === parsed.activeProfileId)
                ? parsed.activeProfileId
                : mergedProfiles[0].id;

            return {
                telegram: { ...base.telegram, ...(parsed.telegram || {}) },
                safety: { ...base.safety, ...(parsed.safety || {}) },
                profiles: mergedProfiles,
                activeProfileId: activeId
            };
        } catch (_) {
            return base;
        }
    }

    function saveStage3Config() {
        try {
            localStorage.setItem(STAGE3_CFG_KEY, JSON.stringify(stage3Cfg));
        } catch (_) {}
    }

    function loadAutoSeedConfig() {
        const base = {
            ...defaultAutoSeedConfig,
            timeSlots: [...defaultAutoSeedConfig.timeSlots]
        };
        try {
            const raw = localStorage.getItem(AUTO_SEED_CFG_KEY);
            if (!raw) return base;
            const parsed = JSON.parse(raw);
            if (!parsed || typeof parsed !== 'object') return base;
            return {
                ...base,
                ...parsed,
                timeSlots: Array.isArray(parsed.timeSlots) ? parsed.timeSlots : base.timeSlots
            };
        } catch (_) {
            return base;
        }
    }

    function saveAutoSeedConfig() {
        try {
            localStorage.setItem(AUTO_SEED_CFG_KEY, JSON.stringify(autoSeedCfg));
        } catch (_) {}
    }

    function safeToast(message, type = 'info') {
        if (typeof window.showToast === 'function') {
            window.showToast(message, type);
        } else {
            console.log(`[Toast:${type}] ${message}`);
        }
    }

    function safeLog(message, level = 'info') {
        if (typeof window.addLog === 'function') {
            window.addLog(message, level);
        } else {
            console.log(`[Log:${level}] ${message}`);
        }
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    }

    function formatMMSS(totalSeconds) {
        const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
        const mm = String(Math.floor(safe / 60)).padStart(2, '0');
        const ss = String(safe % 60).padStart(2, '0');
        return `${mm}:${ss}`;
    }

    function getCurrentPlanName() {
        try {
            const raw = localStorage.getItem('FB_AI_STUDIO_SAAS_V4_SESSION');
            if (!raw) return 'Pro';
            const s = JSON.parse(raw);
            if (s && s.isOwner) return 'Owner';
            return (s && s.plan) ? s.plan : 'Pro';
        } catch (_) {
            return 'Pro';
        }
    }

    function getMaxProfilesAllowed() {
        const plan = getCurrentPlanName();
        return PROFILE_QUOTAS[plan] || PROFILE_QUOTAS.Pro;
    }

    function getActiveProfile() {
        return stage3Cfg.profiles.find(p => p.id === stage3Cfg.activeProfileId) || stage3Cfg.profiles[0];
    }

    let stage3Cfg = loadStage3Config();
    let autoSeedCfg = loadAutoSeedConfig();
    let safetyPollTimer = null;
    let lastTrippedTimestamp = 0;

    // Trạng thái chạy lịch Seeding Bài Nhóm
    const autoSeedRuntime = {
        isRunning: false,
        isDispatching: false,
        secondsRemaining: 0,
        completedCycles: 0,
        lastTriggeredSlotKey: '',
        schedulerTimer: null,
        historyPollTimer: null,
        mediaItems: [] // [{ file, name, isVideo, sizeMB, previewUrl }]
    };

    // =========================================================================
    // 2. KẾT NỐI AUTO-PILOT, ĐỒNG BỘ CẤU HÌNH & TELEGRAM BOT
    // =========================================================================
    async function pushStage3ConfigToAutoPilot(verbose = false) {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/config-stage3`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    safety: stage3Cfg.safety,
                    telegram: stage3Cfg.telegram,
                    activeProfile: getActiveProfile()
                })
            });
            if (res.ok && verbose) {
                safeToast('💾 Đã lưu & đồng bộ cấu hình Đa Nick / Phanh An Toàn sang Auto-Pilot!', 'success');
            }
            return res.ok;
        } catch (err) {
            if (verbose) {
                safeToast('Đã lưu cấu hình trên Web (Auto-Pilot sẽ tự đồng bộ khi mở lên).', 'info');
            }
            return false;
        }
    }

    async function testTelegramConnection() {
        readStage3InputsToConfig();
        const { botToken, chatId } = stage3Cfg.telegram;
        if (!botToken || !chatId) {
            safeToast('Vui lòng nhập đầy đủ Bot Token và Chat ID trước khi bấm Test!', 'warning');
            return;
        }

        const testMsg = `✅ <b>KẾT NỐI TELEGRAM THÀNH CÔNG!</b>\n• Phần mềm: <b>AI FB Group Studio Pro</b>\n• Hồ sơ đang chọn: <b>${getActiveProfile()?.name || 'Nick Chính'}</b>`;

        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/telegram-send`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ botToken, chatId, text: testMsg })
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
                safeToast('📩 Đã gửi tin nhắn Test về Telegram thành công!', 'success');
                return;
            }
            throw new Error(data.reason || 'Lỗi gửi qua Auto-Pilot');
        } catch (_) {
            // Dự phòng gửi trực tiếp lên Telegram API nếu chưa chạy Auto-Pilot
            try {
                const directRes = await nativeFetch(`https://api.telegram.org/bot${encodeURIComponent(botToken)}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: chatId, text: testMsg, parse_mode: 'HTML' })
                });
                const directData = await directRes.json().catch(() => ({}));
                if (directRes.ok && directData.ok) {
                    safeToast('📩 Đã gửi tin nhắn Test về Telegram thành công!', 'success');
                } else {
                    safeToast('❌ Telegram báo lỗi: ' + (directData.description || 'Kiểm tra lại Token & Chat ID!'), 'error');
                }
            } catch (err2) {
                safeToast('❌ Không gửi được tin nhắn Telegram: ' + err2.message, 'error');
            }
        }
    }

    // Tự động gắn thêm profile_id, safety_config, telegram_config vào mọi lệnh /post & /comment của bản chính
    function installBridgeFetchInterceptor() {
        if (window.__s3FetchIntercepted) return;
        window.__s3FetchIntercepted = true;

        window.fetch = function patchedStage3Fetch(input, init) {
            try {
                const urlStr = typeof input === 'string' ? input : (input && input.url) || '';
                const isBridgePost = urlStr.startsWith(`${ROBOT_BRIDGE_ORIGIN}/post`) && !urlStr.includes('post-statuses');
                const isBridgeComment = urlStr.startsWith(`${ROBOT_BRIDGE_ORIGIN}/comment`);

                if ((isBridgePost || isBridgeComment) && init && init.method && init.method.toUpperCase() === 'POST') {
                    const activeProf = getActiveProfile();
                    if (init.body instanceof FormData) {
                        if (!init.body.has('profile_id')) init.body.append('profile_id', activeProf?.id || 'profile_main_1');
                        init.body.set('safety_config', JSON.stringify(stage3Cfg.safety));
                        init.body.set('telegram_config', JSON.stringify(stage3Cfg.telegram));
                    } else if (typeof init.body === 'string') {
                        try {
                            const parsed = JSON.parse(init.body);
                            parsed.profile_id = parsed.profile_id || activeProf?.id || 'profile_main_1';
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
    // 3. QUẢN LÝ ĐA HỒ SƠ NICK FACEBOOK (MULTI-PROFILE MANAGER)
    // =========================================================================
    function addNewFacebookProfile() {
        const maxAllowed = getMaxProfilesAllowed();
        if (stage3Cfg.profiles.length >= maxAllowed) {
            safeToast(`⚠️ Gói ${getCurrentPlanName()} cho phép tối đa ${maxAllowed} nick Facebook! Nâng cấp gói để thêm không giới hạn.`, 'warning');
            return;
        }

        const nameEl = document.getElementById('s3NewProfileName');
        const urlEl = document.getElementById('s3NewProfileUrl');
        const noteEl = document.getElementById('s3NewProfileNote');
        const name = (nameEl?.value || '').trim();
        if (!name) {
            safeToast('Vui lòng nhập Tên nick Facebook muốn thêm!', 'warning');
            return;
        }

        const newId = 'profile_' + Date.now().toString(36);
        stage3Cfg.profiles.push({
            id: newId,
            name,
            fbUrl: (urlEl?.value || '').trim() || 'https://www.facebook.com',
            note: (noteEl?.value || '').trim() || 'Hồ sơ Chrome riêng biệt'
        });

        saveStage3Config();
        if (nameEl) nameEl.value = '';
        if (urlEl) urlEl.value = '';
        if (noteEl) noteEl.value = '';

        renderProfilesManagerUI();
        updateCampaignProfileBar();
        safeToast(`✅ Đã thêm hồ sơ "${name}"! Bấm "Chuyển Nick" để mở trình duyệt Chrome riêng cho nick này.`, 'success');
    }

    function deleteFacebookProfile(profileId) {
        if (stage3Cfg.profiles.length <= 1) {
            safeToast('Phải giữ lại ít nhất 1 hồ sơ nick Facebook mặc định!', 'warning');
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
            pushStage3ConfigToAutoPilot(false);
            safeToast('🗑️ Đã xóa hồ sơ nick khỏi danh sách.', 'info');
        };

        if (typeof window.openConfirmModal === 'function') {
            window.openConfirmModal('Xóa hồ sơ nick Facebook này khỏi danh sách?', doDelete);
        } else {
            doDelete();
        }
    }

    async function switchActiveFacebookProfile(profileId, launchChrome = false) {
        const target = stage3Cfg.profiles.find(p => p.id === profileId);
        if (!target) return;

        stage3Cfg.activeProfileId = target.id;
        saveStage3Config();
        renderProfilesManagerUI();
        updateCampaignProfileBar();
        await pushStage3ConfigToAutoPilot(false);

        if (launchChrome) {
            try {
                const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/switch-profile`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        profileId: target.id,
                        profileName: target.name,
                        fbUrl: target.fbUrl || 'https://www.facebook.com'
                    })
                });
                if (res.ok) {
                    safeToast(`🚀 Đang mở Chrome sạch cho "${target.name}"...`, 'success');
                    safeLog(`[Đa Nick] Đã gửi lệnh mở hồ sơ Chrome: ${target.name} (${target.id})`, 'info');
                } else {
                    safeToast('Không mở được Chrome nick này. Hãy kiểm tra phần mềm Auto-Pilot đang chạy!', 'warning');
                }
            } catch (_) {
                safeToast('Chưa kết nối được với Auto-Pilot trên máy tính!', 'warning');
            }
        } else {
            safeToast(`Đã chọn hồ sơ đang chạy: ${target.name}`, 'info');
        }
    }

    // =========================================================================
    // 4. PHANH AN TOÀN TỰ ĐỘNG (SAFETY BRAKE MONITOR)
    // =========================================================================
    function startSafetyBrakeMonitor() {
        if (safetyPollTimer) clearInterval(safetyPollTimer);
        safetyPollTimer = setInterval(async () => {
            try {
                const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/safety-status`, { method: 'GET' });
                if (!res.ok) return;
                const data = await res.json().catch(() => ({}));
                const banner = document.getElementById('s3SafetyAlertBanner');
                const txt = document.getElementById('s3SafetyAlertText');

                if (data && data.safetyTripped) {
                    if (banner) banner.classList.remove('hidden');
                    if (txt) txt.textContent = data.reason || 'Phát hiện cảnh báo bảo mật từ Facebook — đã dừng khẩn cấp!';
                    if (data.trippedAt && data.trippedAt !== lastTrippedTimestamp) {
                        lastTrippedTimestamp = data.trippedAt;
                        if (typeof window.stopCampaign === 'function') {
                            try { window.stopCampaign(); } catch (_) {}
                        }
                        if (autoSeedRuntime.isRunning) {
                            stopAutoSeedScheduler(false);
                        }
                        safeToast('🛑 PHANH AN TOÀN ĐÃ DỪNG KHẨN CẤP ĐỂ BẢO VỆ NICK FACEBOOK!', 'error');
                    }
                } else if (banner) {
                    banner.classList.add('hidden');
                }
            } catch (_) {}
        }, SAFETY_POLL_MS);
    }

    async function resetSafetyBrakeState() {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/safety-reset`, { method: 'POST' });
            if (res.ok) {
                const banner = document.getElementById('s3SafetyAlertBanner');
                if (banner) banner.classList.add('hidden');
                safeToast('✅ Đã gỡ Phanh An Toàn! Bạn có thể tiếp tục chạy chiến dịch.', 'success');
            }
        } catch (err) {
            safeToast('Không kết nối được Auto-Pilot để gỡ phanh: ' + err.message, 'error');
        }
    }

    // =========================================================================
    // 5. MỤC ĐỘC LẬP "💬 SEEDING BÀI NHÓM" KÈM LINK + ẢNH/VIDEO & LỊCH TỰ ĐỘNG
    // =========================================================================
    function readAutoSeedInputsToConfig() {
        const el = (id) => document.getElementById(id);
        if (el('s45SeedLinksInput')) autoSeedCfg.linksText = el('s45SeedLinksInput').value;
        if (el('s45AttachLinksInput')) autoSeedCfg.attachLinksText = el('s45AttachLinksInput').value;
        if (el('s45AttachLinkPrefixInput')) autoSeedCfg.attachLinkPrefix = el('s45AttachLinkPrefixInput').value;
        if (el('s45SeedCommentsInput')) autoSeedCfg.commentsText = el('s45SeedCommentsInput').value;
        if (el('s45PostsPerGroupInput')) {
            autoSeedCfg.postsPerGroup = Math.max(1, Math.min(20, parseInt(el('s45PostsPerGroupInput').value, 10) || 2));
        }
        if (el('s45DelayMinInput')) {
            autoSeedCfg.delayMinSec = Math.max(8, Math.min(600, parseInt(el('s45DelayMinInput').value, 10) || 20));
        }
        if (el('s45DelayMaxInput')) {
            autoSeedCfg.delayMaxSec = Math.max(autoSeedCfg.delayMinSec + 5, Math.min(900, parseInt(el('s45DelayMaxInput').value, 10) || 45));
        }
        if (el('s45SkipCommentedToggle')) autoSeedCfg.skipCommented = el('s45SkipCommentedToggle').checked;
        if (el('s45IntervalMinInput')) {
            autoSeedCfg.intervalMinutes = Math.max(1, Math.min(1440, parseInt(el('s45IntervalMinInput').value, 10) || 15));
        }
        saveAutoSeedConfig();
    }

    function parseAutoSeedLinks() {
        return (autoSeedCfg.linksText || '')
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(line => /^https?:\/\//i.test(line));
    }

    function parseAutoSeedAttachLinks() {
        return (autoSeedCfg.attachLinksText || '')
            .split(/\r?\n/)
            .map(line => line.trim())
            .filter(Boolean);
    }

    function parseAutoSeedComments() {
        const raw = (autoSeedCfg.commentsText || '').trim();
        if (!raw) return [];
        if (raw.includes('\n---')) {
            return raw.split(/\r?\n---+\r?\n?/).map(s => s.trim()).filter(Boolean);
        }
        return raw.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    }

    function handleAutoSeedMediaUpload(event) {
        const files = Array.from(event.target.files || []);
        if (!files.length) return;

        const maxFiles = 6;
        const remaining = maxFiles - autoSeedRuntime.mediaItems.length;
        if (remaining <= 0) {
            safeToast(`Đã đạt tối đa ${maxFiles} tệp ảnh/video! Hãy xóa bớt nếu muốn đổi tệp khác.`, 'warning');
            event.target.value = '';
            return;
        }

        files.slice(0, remaining).forEach(file => {
            const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|mkv)$/i.test(file.name);
            const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif)$/i.test(file.name);
            if (!isVideo && !isImage) return;
            if (isVideo && file.size > 200 * 1024 * 1024) {
                safeToast(`Video "${file.name}" vượt quá 200MB! Hãy chọn video ngắn nhẹ hơn để bình luận nhanh.`, 'warning');
                return;
            }
            autoSeedRuntime.mediaItems.push({
                file,
                name: file.name,
                isVideo,
                sizeMB: (file.size / (1024 * 1024)).toFixed(1),
                previewUrl: URL.createObjectURL(file)
            });
        });

        renderAutoSeedMediaGrid();
        event.target.value = '';
    }

    function clearAllAutoSeedMedia() {
        autoSeedRuntime.mediaItems.forEach(item => {
            try { URL.revokeObjectURL(item.previewUrl); } catch (_) {}
        });
        autoSeedRuntime.mediaItems = [];
        renderAutoSeedMediaGrid();
    }

    function renderAutoSeedMediaGrid() {
        const grid = document.getElementById('s45MediaPreviewGrid');
        const badge = document.getElementById('s45MediaBadge');
        const clearBtn = document.getElementById('s45ClearMediaBtn');
        const count = autoSeedRuntime.mediaItems.length;

        if (badge) badge.textContent = `${count}/6 tệp`;
        if (clearBtn) clearBtn.classList.toggle('hidden', count === 0);
        if (!grid) return;

        if (!count) {
            grid.classList.add('hidden');
            grid.innerHTML = '';
            return;
        }

        grid.classList.remove('hidden');
        grid.innerHTML = '';
        autoSeedRuntime.mediaItems.forEach((item, idx) => {
            const card = document.createElement('div');
            card.className = 'relative rounded-xl overflow-hidden border border-slate-200 bg-slate-900 aspect-square flex items-center justify-center';
            if (item.isVideo) {
                card.innerHTML = `
                    <video src="${item.previewUrl}" class="w-full h-full object-cover opacity-80" muted></video>
                    <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[9px] font-extrabold">🎬 ${item.sizeMB}MB</span>
                    <button type="button" class="s45-del-media absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center shadow hover:bg-rose-700">×</button>
                `;
            } else {
                card.innerHTML = `
                    <img src="${item.previewUrl}" alt="Ảnh ${idx + 1}" class="w-full h-full object-cover">
                    <span class="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[9px] font-bold">🖼️ #${idx + 1}</span>
                    <button type="button" class="s45-del-media absolute top-1 right-1 w-6 h-6 rounded-full bg-rose-600 text-white text-xs font-extrabold flex items-center justify-center shadow hover:bg-rose-700">×</button>
                `;
            }
            card.querySelector('.s45-del-media').onclick = () => {
                try { URL.revokeObjectURL(item.previewUrl); } catch (_) {}
                autoSeedRuntime.mediaItems.splice(idx, 1);
                renderAutoSeedMediaGrid();
            };
            grid.appendChild(card);
        });
    }

    function setAutoSeedScheduleMode(mode) {
        autoSeedCfg.scheduleMode = mode === 'slots' ? 'slots' : 'interval';
        saveAutoSeedConfig();

        const btnInt = document.getElementById('s45ModeIntervalBtn');
        const btnSlot = document.getElementById('s45ModeSlotsBtn');
        const boxInt = document.getElementById('s45IntervalConfigBox');
        const boxSlot = document.getElementById('s45SlotsConfigBox');

        if (btnInt && btnSlot) {
            if (autoSeedCfg.scheduleMode === 'interval') {
                btnInt.className = 'flex-1 py-2 rounded-xl text-xs font-extrabold bg-blue-600 text-white shadow-sm transition';
                btnSlot.className = 'flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
            } else {
                btnInt.className = 'flex-1 py-2 rounded-xl text-xs font-bold bg-slate-100 text-slate-600 hover:bg-slate-200 transition';
                btnSlot.className = 'flex-1 py-2 rounded-xl text-xs font-extrabold bg-indigo-600 text-white shadow-sm transition';
            }
        }
        if (boxInt) boxInt.classList.toggle('hidden', autoSeedCfg.scheduleMode !== 'interval');
        if (boxSlot) boxSlot.classList.toggle('hidden', autoSeedCfg.scheduleMode !== 'slots');
        updateAutoSeedCountdownDisplay();
    }

    function renderAutoSeedTimeSlots() {
        const container = document.getElementById('s45TimeSlotsChips');
        if (!container) return;
        container.innerHTML = '';

        const sorted = Array.from(new Set(autoSeedCfg.timeSlots)).sort();
        autoSeedCfg.timeSlots = sorted;

        if (!sorted.length) {
            container.innerHTML = '<span class="text-xs text-slate-400 italic">Chưa chọn khung giờ nào. Hãy thêm giờ bên dưới!</span>';
            return;
        }

        sorted.forEach(slot => {
            const chip = document.createElement('span');
            chip.className = 'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-50 text-indigo-800 border border-indigo-200 text-xs font-extrabold';
            chip.innerHTML = `<span>⏰ ${escapeHtml(slot)}</span><button type="button" class="text-rose-500 hover:text-rose-700 font-black ml-0.5">×</button>`;
            chip.querySelector('button').onclick = () => {
                autoSeedCfg.timeSlots = autoSeedCfg.timeSlots.filter(s => s !== slot);
                saveAutoSeedConfig();
                renderAutoSeedTimeSlots();
                updateAutoSeedCountdownDisplay();
            };
            container.appendChild(chip);
        });
    }

    function addAutoSeedTimeSlot() {
        const inp = document.getElementById('s45AddSlotInput');
        const val = (inp?.value || '').trim();
        if (!/^\d{2}:\d{2}$/.test(val)) {
            safeToast('Vui lòng chọn khung giờ hợp lệ (ví dụ: 09:30)!', 'warning');
            return;
        }
        if (!autoSeedCfg.timeSlots.includes(val)) {
            autoSeedCfg.timeSlots.push(val);
            autoSeedCfg.timeSlots.sort();
            saveAutoSeedConfig();
            renderAutoSeedTimeSlots();
            updateAutoSeedCountdownDisplay();
        }
        if (inp) inp.value = '';
    }

    async function dispatchAutoSeedBatch(triggerLabel = 'Theo lịch') {
        if (autoSeedRuntime.isDispatching) return false;
        readAutoSeedInputsToConfig();

        const links = parseAutoSeedLinks();
        const attachLinks = parseAutoSeedAttachLinks();
        const comments = parseAutoSeedComments();

        if (!links.length) {
            safeToast('Vui lòng dán ít nhất 1 Link Nhóm hoặc Link Bài Viết Facebook mục tiêu!', 'error');
            return false;
        }
        if (!comments.length && !attachLinks.length && !autoSeedRuntime.mediaItems.length) {
            safeToast('Vui lòng nhập nội dung bình luận, gắn Link đính kèm hoặc chọn Ảnh/Video!', 'error');
            return false;
        }

        autoSeedRuntime.isDispatching = true;
        const activeProf = getActiveProfile();

        try {
            const fd = new FormData();
            fd.append('links', JSON.stringify(links));
            fd.append('attach_links', JSON.stringify(attachLinks));
            fd.append('attach_link_prefix', (autoSeedCfg.attachLinkPrefix || '').trim());
            fd.append('comments', JSON.stringify(comments));
            fd.append('posts_per_group', String(autoSeedCfg.postsPerGroup));
            fd.append('delay_min', String(autoSeedCfg.delayMinSec));
            fd.append('delay_max', String(autoSeedCfg.delayMaxSec));
            fd.append('skip_commented', autoSeedCfg.skipCommented ? 'true' : 'false');
            fd.append('profile_id', activeProf?.id || 'profile_main_1');
            fd.append('profile_name', activeProf?.name || 'Nick Chính');
            fd.append('trigger_label', triggerLabel);

            autoSeedRuntime.mediaItems.forEach((item, idx) => {
                if (item.file) {
                    fd.append('media', item.file, item.name || `seed_media_${idx + 1}`);
                }
            });

            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/auto-seed-group`, {
                method: 'POST',
                body: fd
            });
            const data = await res.json().catch(() => ({}));

            if (!res.ok || !data.ok) {
                throw new Error(data.error || `Auto-Pilot trả về lỗi HTTP ${res.status}`);
            }

            autoSeedRuntime.completedCycles += 1;
            const cycEl = document.getElementById('s45CycleCountDisplay');
            if (cycEl) cycEl.textContent = `#${autoSeedRuntime.completedCycles}`;

            safeToast(
                `🚀 Auto-Pilot đã nhận lệnh Seeding (${links.length} nhóm/bài • ${attachLinks.length} link gắn kèm • ${autoSeedRuntime.mediaItems.length} ảnh/video)!`,
                'success'
            );
            safeLog(
                `[Seeding Bài Nhóm - ${triggerLabel}] Đã gửi ${links.length} link mục tiêu + ${attachLinks.length} link đính kèm + ${autoSeedRuntime.mediaItems.length} media sang Auto-Pilot.`,
                'success'
            );
            refreshAutoSeedHistory();
            return true;
        } catch (err) {
            safeToast(`❌ Không gửi được lệnh Seeding sang Auto-Pilot: ${err.message}`, 'error');
            safeLog(`[Seeding Bài Nhóm] Lỗi kết nối Auto-Pilot: ${err.message}`, 'error');
            return false;
        } finally {
            autoSeedRuntime.isDispatching = false;
        }
    }

    function findNextScheduledSlotLabel() {
        if (!autoSeedCfg.timeSlots.length) return '';
        const now = new Date();
        const curHHMM = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        const upcoming = autoSeedCfg.timeSlots.find(s => s > curHHMM);
        return upcoming || autoSeedCfg.timeSlots[0];
    }

    function updateAutoSeedCountdownDisplay() {
        const timerDisp = document.getElementById('s45CountdownDisplay');
        const timerSub = document.getElementById('s45CountdownSubtext');
        if (!timerDisp) return;

        if (!autoSeedRuntime.isRunning) {
            if (autoSeedCfg.scheduleMode === 'interval') {
                timerDisp.textContent = formatMMSS((autoSeedCfg.intervalMinutes || 15) * 60);
                if (timerSub) timerSub.textContent = `Chờ bật lịch (lặp mỗi ${autoSeedCfg.intervalMinutes} phút)`;
            } else {
                const nextSlot = findNextScheduledSlotLabel();
                timerDisp.textContent = nextSlot || '--:--';
                if (timerSub) timerSub.textContent = 'Chờ bật lịch theo Khung giờ đã chọn';
            }
            return;
        }

        if (autoSeedCfg.scheduleMode === 'interval') {
            timerDisp.textContent = formatMMSS(autoSeedRuntime.secondsRemaining);
            if (timerSub) timerSub.textContent = `Đang chạy tự động • Lặp mỗi ${autoSeedCfg.intervalMinutes} phút`;
        } else {
            const nextSlot = findNextScheduledSlotLabel();
            timerDisp.textContent = nextSlot || '--:--';
            if (timerSub) timerSub.textContent = `Đang canh giờ vàng (${autoSeedCfg.timeSlots.length} khung giờ/ngày)`;
        }
    }

    async function startAutoSeedScheduler() {
        readAutoSeedInputsToConfig();
        const links = parseAutoSeedLinks();
        const attachLinks = parseAutoSeedAttachLinks();
        const comments = parseAutoSeedComments();

        if (!links.length) {
            safeToast('Vui lòng dán ít nhất 1 Link Nhóm hoặc Bài Viết mục tiêu trước khi chạy!', 'error');
            return;
        }
        if (!comments.length && !attachLinks.length && !autoSeedRuntime.mediaItems.length) {
            safeToast('Vui lòng nhập nội dung bình luận, gắn Link đính kèm hoặc chọn Ảnh/Video!', 'error');
            return;
        }
        if (autoSeedCfg.scheduleMode === 'slots' && !autoSeedCfg.timeSlots.length) {
            safeToast('Vui lòng chọn ít nhất 1 khung giờ trong ngày!', 'warning');
            return;
        }

        autoSeedRuntime.isRunning = true;
        autoSeedRuntime.secondsRemaining = autoSeedCfg.intervalMinutes * 60;
        updateAutoSeedControlButtons();

        if (autoSeedCfg.scheduleMode === 'interval') {
            const ok = await dispatchAutoSeedBatch('Lượt mở đầu');
            if (!ok) {
                stopAutoSeedScheduler(false);
                return;
            }
        } else {
            safeToast(`⏰ Đã bật lịch Seeding theo ${autoSeedCfg.timeSlots.length} khung giờ trong ngày!`, 'success');
            safeLog(`[Seeding Bài Nhóm] Đã bật lịch tự động theo khung giờ: ${autoSeedCfg.timeSlots.join(', ')}`, 'success');
        }

        if (autoSeedRuntime.schedulerTimer) clearInterval(autoSeedRuntime.schedulerTimer);
        autoSeedRuntime.schedulerTimer = setInterval(async () => {
            if (!autoSeedRuntime.isRunning) return;

            if (autoSeedCfg.scheduleMode === 'interval') {
                autoSeedRuntime.secondsRemaining -= 1;
                if (autoSeedRuntime.secondsRemaining <= 0) {
                    autoSeedRuntime.secondsRemaining = autoSeedCfg.intervalMinutes * 60;
                    await dispatchAutoSeedBatch(`Chu kỳ ${autoSeedCfg.intervalMinutes} phút`);
                }
            } else {
                const now = new Date();
                const yyyy = now.getFullYear();
                const mm = String(now.getMonth() + 1).padStart(2, '0');
                const dd = String(now.getDate()).padStart(2, '0');
                const hh = String(now.getHours()).padStart(2, '0');
                const mi = String(now.getMinutes()).padStart(2, '0');
                const hhmm = `${hh}:${mi}`;
                const slotKey = `${yyyy}-${mm}-${dd} ${hhmm}`;

                if (autoSeedCfg.timeSlots.includes(hhmm) && autoSeedRuntime.lastTriggeredSlotKey !== slotKey) {
                    autoSeedRuntime.lastTriggeredSlotKey = slotKey;
                    await dispatchAutoSeedBatch(`Khung giờ ${hhmm}`);
                }
            }
            updateAutoSeedCountdownDisplay();
        }, 1000);

        updateAutoSeedCountdownDisplay();
    }

    async function stopAutoSeedScheduler(sendStopToBridge = true) {
        autoSeedRuntime.isRunning = false;
        if (autoSeedRuntime.schedulerTimer) {
            clearInterval(autoSeedRuntime.schedulerTimer);
            autoSeedRuntime.schedulerTimer = null;
        }
        updateAutoSeedControlButtons();
        updateAutoSeedCountdownDisplay();

        if (sendStopToBridge) {
            try {
                await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/seed-stop`, { method: 'POST' });
            } catch (_) {}
            safeToast('⏹️ Đã dừng lịch Tự Động Seeding Bài Nhóm.', 'info');
            safeLog('[Seeding Bài Nhóm] Người dùng đã bấm dừng chiến dịch Seeding.', 'warning');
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

    async function refreshAutoSeedHistory() {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/seed-history`, { method: 'GET' });
            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            if (data && Array.isArray(data.history)) {
                renderAutoSeedHistoryList(data.history, data.totalSeededCount || 0);
            }
        } catch (_) {}
    }

    function renderAutoSeedHistoryList(items, totalMemoryCount) {
        const listEl = document.getElementById('s45HistoryList');
        const statEl = document.getElementById('s45TotalSeededDisplay');
        if (statEl) statEl.textContent = String(items.filter(x => x.status === 'success').length);
        const memEl = document.getElementById('s45MemoryCountLabel');
        if (memEl) memEl.textContent = `Đã ghi nhớ ${totalMemoryCount} bài đã seeding`;
        if (!listEl) return;

        if (!items.length) {
            listEl.innerHTML = '<p class="text-xs text-slate-400 italic text-center py-6">Chưa có lượt seeding bài nhóm nào. Dán link, chọn ảnh/video rồi bấm "Chạy Thử 1 Lượt Ngay" hoặc "Bắt Đầu Tự Động Seeding"!</p>';
            return;
        }

        listEl.innerHTML = '';
        items.slice(0, 40).forEach(entry => {
            const isOk = entry.status === 'success';
            const row = document.createElement('div');
            row.className = `p-3 rounded-xl border text-xs space-y-1 ${isOk ? 'bg-emerald-50/60 border-emerald-200' : 'bg-amber-50/60 border-amber-200'}`;
            row.innerHTML = `
                <div class="flex items-center justify-between gap-2">
                    <span class="font-extrabold ${isOk ? 'text-emerald-800' : 'text-amber-800'}">${isOk ? '✅ Seeding thành công' : '⚠️ Bỏ qua / Lỗi'}</span>
                    <span class="text-[10px] font-mono text-slate-500">${escapeHtml(entry.time || '')}</span>
                </div>
                <div class="text-[11px] text-slate-700 break-words whitespace-pre-line s45-h-cmt"></div>
                <div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-slate-500">
                    <span class="s45-h-media font-semibold text-indigo-700"></span>
                    <a target="_blank" rel="noopener noreferrer" class="s45-h-link text-blue-600 hover:underline font-bold">🔗 Mở bài viết →</a>
                </div>
            `;
            row.querySelector('.s45-h-cmt').textContent = entry.comment || entry.message || '';
            row.querySelector('.s45-h-media').textContent = entry.mediaName ? `📎 Đính kèm: ${entry.mediaName}` : '📝 Chỉ văn bản / link';
            const linkEl = row.querySelector('.s45-h-link');
            if (entry.postUrl) {
                linkEl.href = entry.postUrl;
            } else {
                linkEl.classList.add('hidden');
            }
            listEl.appendChild(row);
        });
    }

    async function clearSeededPostsMemory() {
        try {
            const res = await nativeFetch(`${ROBOT_BRIDGE_ORIGIN}/seed-clear-history`, { method: 'POST' });
            if (res.ok) {
                safeToast('🧹 Đã xóa bộ nhớ bài đã seeding! Tool có thể seeding lại các bài cũ.', 'success');
                refreshAutoSeedHistory();
            }
        } catch (err) {
            safeToast('Không kết nối được Auto-Pilot để xóa bộ nhớ: ' + err.message, 'error');
        }
    }

    async function generateAISeedComments() {
        const apiKeyRaw = (document.getElementById('geminiApiKeyInput')?.value || '').trim();
        const apiKey = apiKeyRaw.split(/\r?\n/).map(s => s.trim()).filter(Boolean)[0] || '';
        const seedHint = (document.getElementById('s45SeedCommentsInput')?.value || '').trim()
            || (document.getElementById('productInfoInput')?.value || '').trim();

        if (!apiKey) {
            safeToast('Hãy nhập Google Gemini API Key trong mục Cài Đặt trước để dùng AI viết mẫu bình luận!', 'warning');
            return;
        }
        if (!seedHint) {
            safeToast('Hãy gõ vài chữ mô tả sản phẩm hoặc nội dung bạn muốn seeding vào ô Nội dung bình luận trước!', 'warning');
            return;
        }

        const btn = document.getElementById('s45AiGenSeedBtn');
        const oldTxt = btn ? btn.textContent : '';
        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳ AI đang viết...';
        }

        try {
            const prompt = `Bạn là chuyên gia Seeding Facebook Group tự nhiên tại Việt Nam.
Hãy viết đúng 5 mẫu bình luận seeding ngắn gọn (1-2 câu mỗi mẫu), tự nhiên như người dùng thật, không sặc mùi spam quảng cáo, để thả bình luận vào các bài viết trong hội nhóm nhằm thu hút sự chú ý về nội dung/sản phẩm sau:
"${seedHint}"
CHỈ TRẢ VỀ ĐÚNG 5 DÒNG (mỗi dòng 1 bình luận, không đánh số thứ tự, không giải thích thêm).`;

            const res = await nativeFetch(
                `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
                {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        contents: [{ parts: [{ text: prompt }] }],
                        generationConfig: { temperature: 0.9 }
                    })
                }
            );
            const data = await res.json();
            const txt = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
            const cleanLines = txt
                .split(/\r?\n/)
                .map(l => l.replace(/^[\d\-\*\•\.]+\s*/, '').trim())
                .filter(Boolean)
                .slice(0, 5);

            if (!cleanLines.length) throw new Error(data?.error?.message || 'AI không trả về kết quả.');
            const ta = document.getElementById('s45SeedCommentsInput');
            if (ta) {
                ta.value = cleanLines.join('\n');
                readAutoSeedInputsToConfig();
            }
            safeToast('✨ AI đã tạo xong 5 mẫu bình luận Seeding xoay vòng tự nhiên!', 'success');
        } catch (err) {
            safeToast('Lỗi gọi Gemini AI: ' + err.message, 'error');
        } finally {
            if (btn) {
                btn.disabled = false;
                btn.textContent = oldTxt;
            }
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
            if (viewName === 'auto-seeding') {
                document.querySelectorAll('.saas-view, [id^="view-"]').forEach(sec => sec.classList.add('hidden'));
                document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('nav-item-active'));
                const navBtn = document.querySelector('[data-nav="auto-seeding"]');
                if (navBtn) navBtn.classList.add('nav-item-active');
                if (seedSection) seedSection.classList.remove('hidden');

                const titleEl = document.getElementById('pageHeaderTitle') || document.querySelector('header h2');
                const subEl = document.getElementById('pageHeaderSubtitle') || document.querySelector('header h2 + p');
                if (titleEl) titleEl.textContent = 'Seeding Bài Viết Trong Nhóm';
                if (subEl) subEl.textContent = 'Gắn link nhóm/bài viết, link sản phẩm đính kèm, ảnh/video & tự động thả bình luận theo lịch';

                if (typeof window.toggleMobileSidebar === 'function') window.toggleMobileSidebar(false);
                refreshAutoSeedHistory();
                return;
            }

            if (seedSection) seedSection.classList.add('hidden');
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
        if (sidebarVer) sidebarVer.textContent = 'SAAS PRO v4.5 EXE';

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
                        <button type="button" onclick="window.switchSaaSView && window.switchSaaSView('settings')" class="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/40 font-bold transition">
                            ⚙️ Telegram & Đa Nick
                        </button>
                    </div>
                </div>
            `;
            campaignView.prepend(topBar);

            document.getElementById('s3ResetSafetyBtn').onclick = resetSafetyBrakeState;
            document.getElementById('s3TopOpenSeedingBtn').onclick = () => window.switchSaaSView && window.switchSaaSView('auto-seeding');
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
    }

    function bootstrapStage3() {
        try {
            installBridgeFetchInterceptor();
            hookNavigationForAutoSeeding();
            injectStage3UI();
            pushStage3ConfigToAutoPilot(false);
            startSafetyBrakeMonitor();
            safeLog(`[Bản Vá ${STAGE3_VERSION}] Đã kích hoạt mục "💬 Seeding Bài Nhóm" (Link đính kèm + Ảnh/Video + Lịch giờ) & Đa Nick!`, 'success');
        } catch (err) {
            console.error('[Stage 3/4.5 Patch Error]', err);
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => setTimeout(bootstrapStage3, 350));
    } else {
        setTimeout(bootstrapStage3, 350);
    }
})();
