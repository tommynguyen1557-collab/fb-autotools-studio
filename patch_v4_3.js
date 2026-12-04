/**
 * ============================================================================
 * [DÁN LÊN GITHUB] — TỆP: patch_v4_3.js (nằm cùng thư mục với saas_pro_v4.html)
 * AI FB GROUP STUDIO — BẢN VÁ GIAI ĐOẠN 3 (v4.3 MULTI-PROFILE, SAFETY & TELEGRAM)
 * ----------------------------------------------------------------------------
 * Cơ chế: Bản vá nhẹ (Plug-in Patch) chạy bổ sung ngay sau patch_v4_2.js.
 * Không sửa mã nguồn cốt lõi của saas_pro_v4.html hay patch_v4_2.js.
 *
 * Tính năng nâng cấp Giai đoạn 3:
 *  1. Quản lý Đa Hồ Sơ Tài Khoản Facebook (Multi-Profile Chrome Manager):
 *     - Starter: tối đa 1 nick | Pro: tối đa 3 nick | Agency/Owner: không giới hạn.
 *     - Chuyển đổi & mở từng nick Chrome tách biệt chỉ với 1 bấm.
 *  2. Tích hợp Telegram Bot Báo Cáo & Cảnh Báo Khẩn Cấp:
 *     - Tự động báo tin về Telegram khi đăng bài xong, seeding hoặc gặp sự cố.
 *     - Có nút gửi tin thử nghiệm trực tiếp để kiểm tra kết nối tức thì.
 *  3. Phanh An Toàn (Safety Brake) & Giả Lập Người Thật (Human Pacing):
 *     - Giãn cách ngẫu nhiên giữa các nhóm, tự cuộn đọc tin trước khi đăng.
 *     - Nếu phát hiện Checkpoint / Khóa tính năng: tự phanh dừng chiến dịch ngay
 *       lập tức, bật cảnh báo đỏ và gửi tin khẩn qua Telegram.
 * ============================================================================
 */
(function initStage3CommercialPatch() {
    'use strict';

    const STAGE3_VERSION = 'v4.3 Pro EXE';
    const STAGE3_CFG_KEY = 'FB_AI_STAGE3_COMMERCIAL_CFG_V1';
    const ROBOT_BRIDGE_ORIGIN = 'http://127.0.0.1:8765';
    const SAFETY_POLL_MS = 10000;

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

    let stage3Cfg = loadStage3Config();
    let safetyPollTimer = null;
    let lastTrippedTimestamp = 0;

    // =========================================================================
    // 1. LƯU & ĐỌC CẤU HÌNH GIAI ĐOẠN 3 + LẤY HẠN MỨC GÓI CƯỚC HIỆN TẠI
    // =========================================================================
    function loadStage3Config() {
        try {
            const raw = localStorage.getItem(STAGE3_CFG_KEY);
            if (!raw) return structuredCloneSafe(defaultConfig);
            const parsed = JSON.parse(raw);
            return {
                telegram: { ...defaultConfig.telegram, ...(parsed.telegram || {}) },
                safety: { ...defaultConfig.safety, ...(parsed.safety || {}) },
                profiles: Array.isArray(parsed.profiles) && parsed.profiles.length
                    ? parsed.profiles
                    : structuredCloneSafe(defaultConfig.profiles),
                activeProfileId: parsed.activeProfileId || (parsed.profiles?.[0]?.id || 'profile_main_1')
            };
        } catch (_) {
            return structuredCloneSafe(defaultConfig);
        }
    }

    function structuredCloneSafe(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    function saveStage3Config() {
        try {
            localStorage.setItem(STAGE3_CFG_KEY, JSON.stringify(stage3Cfg));
        } catch (_) {}
    }

    function getCurrentPlanName() {
        try {
            const raw = localStorage.getItem('FB_AI_STUDIO_SAAS_V4_SESSION');
            if (!raw) return 'Starter';
            const s = JSON.parse(raw);
            if (s.isOwner) return 'Owner';
            return s.plan || 'Pro';
        } catch (_) {
            return 'Pro';
        }
    }

    function getMaxProfilesAllowed() {
        const plan = getCurrentPlanName();
        return PROFILE_QUOTAS[plan] || 3;
    }

    function getActiveProfile() {
        return stage3Cfg.profiles.find(p => p.id === stage3Cfg.activeProfileId) || stage3Cfg.profiles[0];
    }

    function safeToast(msg, type = 'info') {
        if (typeof window.showToast === 'function') {
            window.showToast(msg, type);
        }
    }

    function safeLog(msg, type = 'info') {
        if (typeof window.addLog === 'function') {
            window.addLog(msg, type);
        }
    }

    // =========================================================================
    // 2. KẾT NỐI TELEGRAM BOT (GỬI THẲNG HOẶC CHUYỂN TIẾP QUA AUTO-PILOT)
    // =========================================================================
    async function sendTelegramAlert(messageText, forceEvenIfEmpty = false) {
        const token = (stage3Cfg.telegram.botToken || '').trim();
        const chatId = (stage3Cfg.telegram.chatId || '').trim();
        if (!token || !chatId) {
            if (forceEvenIfEmpty) {
                safeToast('Vui lòng nhập đủ Bot Token và Chat ID Telegram trước khi kiểm tra!', 'warning');
            }
            return { ok: false, reason: 'Chưa cấu hình Telegram' };
        }

        const payload = {
            chat_id: chatId,
            text: messageText,
            parse_mode: 'HTML',
            disable_web_page_preview: true
        };

        // Ưu tiên gọi trực tiếp Telegram Bot API (HTTPS chuẩn)
        try {
            const res = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload)
            });
            const data = await res.json().catch(() => ({}));
            if (res.ok && data.ok) {
                return { ok: true };
            }
            return { ok: false, reason: data.description || `HTTP ${res.status}` };
        } catch (err) {
            // Dự phòng chuyển tiếp qua Auto-Pilot Pro nếu trình duyệt bị chặn CORS mạng nội bộ
            try {
                const bridgeRes = await fetch(`${ROBOT_BRIDGE_ORIGIN}/telegram-send`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ botToken: token, chatId, text: messageText })
                });
                const bData = await bridgeRes.json().catch(() => ({}));
                if (bridgeRes.ok && bData.ok) return { ok: true };
                return { ok: false, reason: bData.reason || err.message };
            } catch (_) {
                return { ok: false, reason: err.message };
            }
        }
    }

    async function testTelegramConnection() {
        readStage3InputsToConfig();
        const activeProf = getActiveProfile();
        const nowStr = new Date().toLocaleString('vi-VN');
        const testMsg = [
            '🚀 <b>AI FB GROUP STUDIO v4.3 — KẾT NỐI THÀNH CÔNG!</b>',
            `• Hồ sơ đang chọn: <b>${escapeHtml(activeProf?.name || 'Mặc định')}</b>`,
            `• Phanh an toàn: <b>${stage3Cfg.safety.safetyBrakeEnabled ? 'ĐANG BẬT ✅' : 'ĐANG TẮT ⚠️'}</b>`,
            `• Giãn cách tự nhiên: <b>${stage3Cfg.safety.delayMinSec}s – ${stage3Cfg.safety.delayMaxSec}s</b>`,
            `• Thời gian: <code>${nowStr}</code>`
        ].join('\n');

        const btn = document.getElementById('s3TestTelegramBtn');
        const oldTxt = btn ? btn.textContent : '';
        if (btn) {
            btn.disabled = true;
            btn.textContent = '⏳ Đang gửi...';
        }

        const result = await sendTelegramAlert(testMsg, true);

        if (btn) {
            btn.disabled = false;
            btn.textContent = oldTxt;
        }

        if (result.ok) {
            safeToast('✅ Đã gửi tin nhắn thử nghiệm tới Telegram của bạn thành công!', 'success');
            safeLog('[Telegram Bot] Đã kiểm tra kết nối thành công.', 'success');
        } else {
            safeToast(`❌ Gửi Telegram thất bại: ${result.reason}`, 'error');
        }
    }

    function escapeHtml(str) {
        return String(str || '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;');
    }

    // =========================================================================
    // 3. ĐỒNG BỘ CẤU HÌNH ĐA NICK & PHANH AN TOÀN VỚI AUTO-PILOT PRO (.EXE)
    // =========================================================================
    async function pushStage3ConfigToAutoPilot(verbose = false) {
        const activeProf = getActiveProfile();
        try {
            const res = await fetch(`${ROBOT_BRIDGE_ORIGIN}/config-stage3`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    activeProfile: activeProf,
                    safety: stage3Cfg.safety,
                    telegram: stage3Cfg.telegram
                })
            });
            if (res.ok) {
                if (verbose) safeToast('🤖 Đã đồng bộ cấu hình Phanh An Toàn & Telegram sang Auto-Pilot Pro!', 'success');
                return true;
            }
        } catch (_) {}
        if (verbose) safeToast('Chưa thấy Auto-Pilot Pro đang mở (127.0.0.1:8765). Đã lưu cấu hình trên Web!', 'info');
        return false;
    }

    async function switchActiveFacebookProfile(profileId, openBrowser = true) {
        const found = stage3Cfg.profiles.find(p => p.id === profileId);
        if (!found) return;

        stage3Cfg.activeProfileId = found.id;
        saveStage3Config();

        // Đồng bộ link tài khoản nguồn vào ô gốc nếu có
        const srcInput = document.getElementById('sourceAccountUrlInput');
        if (srcInput && found.fbUrl) {
            srcInput.value = found.fbUrl;
            if (typeof window.saveUserConfigToVault === 'function') {
                window.saveUserConfigToVault();
            }
        }

        renderProfilesManagerUI();
        updateCampaignProfileBar();

        if (openBrowser) {
            try {
                const res = await fetch(`${ROBOT_BRIDGE_ORIGIN}/switch-profile`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        profileId: found.id,
                        profileName: found.name,
                        fbUrl: found.fbUrl || 'https://www.facebook.com'
                    })
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok && data.ok) {
                    safeToast(`🔄 Auto-Pilot đã chuyển sang hồ sơ sạch: ${found.name}!`, 'success');
                    safeLog(`[Đa Hồ Sơ] Đã chuyển sang Chrome Profile: ${found.name} (${found.id}).`, 'success');
                    return;
                }
            } catch (_) {}
            safeToast(`Đã chọn hồ sơ "${found.name}". Hãy mở AI_FB_AutoPilot_Pro.exe để khởi chạy trình duyệt riêng của nick này!`, 'info');
        }
    }

    function addNewFacebookProfile() {
        const maxAllowed = getMaxProfilesAllowed();
        if (stage3Cfg.profiles.length >= maxAllowed) {
            safeToast(
                `🔒 Gói ${getCurrentPlanName()} cho phép tối đa ${maxAllowed} nick Facebook! Hãy nâng cấp lên gói Pro (3 nick) hoặc Agency (Không giới hạn).`,
                'warning'
            );
            return;
        }

        const nameEl = document.getElementById('s3NewProfileName');
        const urlEl = document.getElementById('s3NewProfileUrl');
        const noteEl = document.getElementById('s3NewProfileNote');

        const name = (nameEl?.value || '').trim();
        const fbUrl = (urlEl?.value || '').trim() || 'https://www.facebook.com';
        const note = (noteEl?.value || '').trim() || 'Hồ sơ bán hàng độc lập';

        if (!name) {
            safeToast('Vui lòng nhập tên gợi nhớ cho nick Facebook mới!', 'warning');
            return;
        }

        const cleanSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16) || 'nick';
        const newProfile = {
            id: `prof_${cleanSlug}_${Date.now().toString(36).slice(-4)}`,
            name,
            fbUrl,
            note
        };

        stage3Cfg.profiles.push(newProfile);
        stage3Cfg.activeProfileId = newProfile.id;
        saveStage3Config();

        if (nameEl) nameEl.value = '';
        if (urlEl) urlEl.value = '';
        if (noteEl) noteEl.value = '';

        renderProfilesManagerUI();
        updateCampaignProfileBar();
        safeToast(`✅ Đã thêm hồ sơ mới "${name}" (${stage3Cfg.profiles.length}/${maxAllowed === 999 ? '∞' : maxAllowed})!`, 'success');
    }

    function deleteFacebookProfile(profileId) {
        if (stage3Cfg.profiles.length <= 1) {
            safeToast('Cần giữ lại ít nhất 1 hồ sơ Facebook mặc định!', 'warning');
            return;
        }
        const prof = stage3Cfg.profiles.find(p => p.id === profileId);
        const proceed = () => {
            stage3Cfg.profiles = stage3Cfg.profiles.filter(p => p.id !== profileId);
            if (stage3Cfg.activeProfileId === profileId) {
                stage3Cfg.activeProfileId = stage3Cfg.profiles[0].id;
            }
            saveStage3Config();
            renderProfilesManagerUI();
            updateCampaignProfileBar();
            safeToast(`🗑️ Đã xóa hồ sơ "${prof?.name || profileId}".`, 'info');
        };

        if (typeof window.openConfirmModal === 'function') {
            window.openConfirmModal(`Xóa hồ sơ Facebook "${prof?.name}" khỏi danh sách quản lý?`, proceed);
        } else {
            proceed();
        }
    }

    // =========================================================================
    // 4. PHANH AN TOÀN TỰ ĐỘNG (POLLING SAFETY BRAKE TỪ AUTO-PILOT PRO)
    // =========================================================================
    function startSafetyBrakeMonitor() {
        if (safetyPollTimer) clearInterval(safetyPollTimer);
        safetyPollTimer = setInterval(async () => {
            try {
                const res = await fetch(`${ROBOT_BRIDGE_ORIGIN}/safety-status`, { method: 'GET' });
                if (!res.ok) return;
                const data = await res.json().catch(() => ({}));
                if (data && data.safetyTripped && data.trippedAt && data.trippedAt !== lastTrippedTimestamp) {
                    lastTrippedTimestamp = data.trippedAt;
                    const reason = data.reason || 'Phát hiện cảnh báo bảo mật / Checkpoint trên Facebook!';
                    showSafetyBrakeAlertBanner(reason);

                    if (typeof window.stopCampaign === 'function') {
                        window.stopCampaign();
                    }
                    safeToast(`🛑 PHANH AN TOÀN ĐÃ KÍCH HOẠT: ${reason}`, 'error');
                    safeLog(`[🛑 PHANH AN TOÀN] Đã tự động dừng toàn bộ chiến dịch! Lý do: ${reason}`, 'error');

                    if (stage3Cfg.telegram.notifySafety) {
                        const activeProf = getActiveProfile();
                        sendTelegramAlert(
                            `🛑 <b>CẢNH BÁO PHANH AN TOÀN (AUTO-STOP)!</b>\n` +
                            `• Tài khoản: <b>${escapeHtml(activeProf?.name || 'Mặc định')}</b>\n` +
                            `• Lý do: <i>${escapeHtml(reason)}</i>\n` +
                            `• Hành động: Hệ thống đã TẠM DỪNG đăng bài để bảo vệ nick của bạn.`
                        );
                    }
                }
            } catch (_) {}
        }, SAFETY_POLL_MS);
    }

    function showSafetyBrakeAlertBanner(reason) {
        const banner = document.getElementById('s3SafetyAlertBanner');
        const txt = document.getElementById('s3SafetyAlertText');
        if (banner && txt) {
            txt.textContent = reason;
            banner.classList.remove('hidden');
        }
    }

    async function resetSafetyBrakeState() {
        const banner = document.getElementById('s3SafetyAlertBanner');
        if (banner) banner.classList.add('hidden');
        try {
            await fetch(`${ROBOT_BRIDGE_ORIGIN}/safety-reset`, { method: 'POST' });
        } catch (_) {}
        safeToast('✅ Đã gỡ trạng thái Phanh An Toàn. Bạn có thể tiếp tục chạy sau khi kiểm tra nick!', 'success');
    }

    // =========================================================================
    // 5. CHẶN GỌI FETCH TỚI AUTO-PILOT ĐỂ TỰ ĐỘNG BƠM CẤU HÌNH GIAI ĐOẠN 3
    // =========================================================================
    const nativeFetch = window.fetch.bind(window);
    window.fetch = async function patchedStage3Fetch(input, init = {}) {
        try {
            const urlStr = typeof input === 'string' ? input : (input && input.url ? input.url : '');
            if (urlStr.startsWith(ROBOT_BRIDGE_ORIGIN) && init && init.method === 'POST') {
                const activeProf = getActiveProfile();
                if (urlStr.includes('/post') && init.body instanceof FormData) {
                    init.body.set('profile_id', activeProf?.id || 'profile_main_1');
                    init.body.set('profile_name', activeProf?.name || 'Nick Chính');
                    init.body.set('safety_config', JSON.stringify(stage3Cfg.safety));
                    init.body.set('telegram_config', JSON.stringify(stage3Cfg.telegram));

                    if (stage3Cfg.telegram.notifyPost) {
                        const groupsRaw = init.body.get('groups') || '[]';
                        let gCount = 0;
                        try { gCount = JSON.parse(groupsRaw).length; } catch (_) {}
                        sendTelegramAlert(
                            `📣 <b>BẮT ĐẦU CHU KỲ ĐĂNG BÀI MỚI</b>\n` +
                            `• Hồ sơ nick: <b>${escapeHtml(activeProf?.name || 'Mặc định')}</b>\n` +
                            `• Số nhóm mục tiêu: <b>${gCount} nhóm</b>\n` +
                            `• Giãn cách an toàn: <b>${stage3Cfg.safety.delayMinSec}s–${stage3Cfg.safety.delayMaxSec}s/nhóm</b>`
                        );
                    }
                } else if (urlStr.includes('/comment') && typeof init.body === 'string') {
                    const parsedBody = JSON.parse(init.body || '{}');
                    parsedBody.profile_id = activeProf?.id || 'profile_main_1';
                    parsedBody.safety_config = stage3Cfg.safety;
                    parsedBody.telegram_config = stage3Cfg.telegram;
                    init = { ...init, body: JSON.stringify(parsedBody) };

                    if (stage3Cfg.telegram.notifySeeding) {
                        sendTelegramAlert(
                            `💬 <b>AUTO-SEEDING BÌNH LUẬN MỒI CÂU</b>\n` +
                            `• Hồ sơ: <b>${escapeHtml(activeProf?.name || 'Mặc định')}</b>\n` +
                            `• Nội dung: <i>${escapeHtml((parsedBody.comment || '').slice(0, 120))}...</i>`
                        );
                    }
                }
            }
        } catch (_) {}
        return nativeFetch(input, init);
    };

    // =========================================================================
    // 6. TIÊM GIAO DIỆN GIAI ĐOẠN 3 VÀO BẢN CHÍNH (KHÔNG SỬA HTML GỐC)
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
            const maxVal = Math.max(stage3Cfg.safety.delayMinSec + 5, Math.min(900, parseInt(v('s3DelayMaxInput').value, 10) || 55));
            stage3Cfg.safety.delayMaxSec = maxVal;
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

    function injectStage3UI() {
        // 1. Nâng huy hiệu phiên bản trên Sidebar
        const sidebarVer = document.querySelector('#appSidebar .bg-emerald-500\\/20');
        if (sidebarVer) sidebarVer.textContent = 'SAAS PRO v4.3 EXE';

        // 2. Thanh chuyển nhanh Đa Nick & Biểu ngữ Phanh An Toàn tại trang Chiến Dịch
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
                    <div class="flex items-center gap-2 text-[11px] text-slate-300">
                        <span id="s3TopPacingPill" class="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700">🛡️ Phanh an toàn: Bật</span>
                        <button type="button" onclick="window.switchSaaSView && window.switchSaaSView('settings')" class="px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-400/40 font-bold transition">
                            ⚙️ Telegram & Đa Nick
                        </button>
                    </div>
                </div>
            `;
            campaignView.prepend(topBar);

            document.getElementById('s3ResetSafetyBtn').onclick = resetSafetyBrakeState;
            document.getElementById('s3QuickProfileSelect').onchange = (e) => {
                switchActiveFacebookProfile(e.target.value, false);
            };
            document.getElementById('s3QuickLaunchProfileBtn').onclick = () => {
                const sel = document.getElementById('s3QuickProfileSelect');
                if (sel) switchActiveFacebookProfile(sel.value, true);
            };
        }

        // 3. Bảng Quản Lý Đa Nick, Phanh An Toàn & Telegram Bot trong trang Cài Đặt
        const settingsView = document.getElementById('view-settings');
        if (settingsView && !document.getElementById('s3CommercialControlPanel')) {
            const panel = document.createElement('div');
            panel.id = 's3CommercialControlPanel';
            panel.className = 'space-y-5 mt-5';
            panel.innerHTML = `
                <!-- KHỐI A: QUẢN LÝ ĐA HỒ SƠ NICK FACEBOOK (MULTI-PROFILE MANAGER) -->
                <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
                    <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                        <div>
                            <h3 class="text-sm font-extrabold text-slate-900">👥 Giai Đoạn 3: Quản Lý Đa Hồ Sơ Nick Facebook (Chrome Sạch Tách Biệt)</h3>
                            <p class="text-xs text-slate-500">Mỗi nick chạy 1 thư mục dữ liệu Chrome riêng biệt — không xung đột cookie, không phải đăng xuất qua lại</p>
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

                <!-- KHỐI B: TELEGRAM BOT BÁO CÁO & PHANH AN TOÀN CHỐNG KHÓA NICK -->
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
                        <div class="border-b border-slate-100 pb-2.5">
                            <h3 class="text-sm font-extrabold text-slate-900">📩 Kết Nối Telegram Bot Báo Cáo Thời Gian Thực</h3>
                            <p class="text-xs text-slate-500">Nhận thông báo điện thoại ngay khi đăng bài xong hoặc gặp cảnh báo bảo mật</p>
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-700 mb-1">Telegram Bot Token (từ @BotFather)</label>
                            <input type="password" id="s3TgTokenInput" placeholder="vd: 7123456789:AAHxxx..." class="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        </div>
                        <div>
                            <label class="block text-xs font-semibold text-slate-700 mb-1">Telegram Chat ID (từ @userinfobot)</label>
                            <input type="text" id="s3TgChatIdInput" placeholder="vd: 6123456789" class="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                        </div>
                        <div class="space-y-1.5 pt-1 text-xs text-slate-700">
                            <label class="flex items-center gap-2 cursor-pointer">
                                <input type="checkbox" id="s3TgNotifyPost" class="rounded text-blue-600">
                                <span>Báo cáo khi hoàn tất đăng bài lên từng nhóm</span>
                            </label>
                            <label class="flex items-center gap-2 cursor-pointer">
                                <input type="checkbox" id="s3TgNotifySeeding" class="rounded text-blue-600">
                                <span>Báo cáo mỗi khi thả bình luận seeding</span>
                            </label>
                            <label class="flex items-center gap-2 cursor-pointer">
                                <input type="checkbox" id="s3TgNotifySafety" class="rounded text-rose-600">
                                <span><b>Cảnh báo khẩn cấp</b> khi Phanh An Toàn phát hiện Checkpoint</span>
                            </label>
                        </div>
                        <div class="flex gap-2 pt-1">
                            <button type="button" id="s3SaveStage3Btn" class="flex-1 py-2.5 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-extrabold transition">
                                💾 Lưu & Đồng Bộ Auto-Pilot
                            </button>
                            <button type="button" id="s3TestTelegramBtn" class="py-2.5 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold transition">
                                📩 Test Telegram
                            </button>
                        </div>
                    </div>

                    <div class="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-3.5">
                        <div class="border-b border-slate-100 pb-2.5">
                            <h3 class="text-sm font-extrabold text-slate-900">🛡️ Phanh An Toàn & Giả Lập Hành Vi Người Thật</h3>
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
                                <span><b>Tự cuộn lướt bảng tin nhóm trước khi đăng:</b> Robot cuộn đọc 3–6 giây như người thật rồi mới mở ô đăng bài.</span>
                            </label>
                            <label class="flex items-start gap-2.5 p-2.5 rounded-xl bg-rose-50/60 border border-rose-200 cursor-pointer">
                                <input type="checkbox" id="s3SafetyBrakeToggle" class="mt-0.5 rounded text-rose-600">
                                <span><b>Phanh An Toàn tự động (Khuyên bật):</b> Tự dừng chiến dịch tức thì & gửi tin Telegram nếu Facebook hiện Checkpoint hoặc tạm chặn tính năng.</span>
                            </label>
                        </div>
                    </div>
                </div>
            `;
            settingsView.appendChild(panel);

            // Điền giá trị đã lưu vào giao diện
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
    }

    function updatePacingStatusPill() {
        const pill = document.getElementById('s3TopPacingPill');
        if (!pill) return;
        pill.textContent = stage3Cfg.safety.safetyBrakeEnabled
            ? `🛡️ Phanh an toàn: Bật (${stage3Cfg.safety.delayMinSec}-${stage3Cfg.safety.delayMaxSec}s)`
            : `⚠️ Phanh an toàn: Tắt`;
    }

    // =========================================================================
    // 7. KHỞI CHẠY BẢN VÁ GIAI ĐOẠN 3
    // =========================================================================
    function bootstrapStage3() {
        try {
            injectStage3UI();
            pushStage3ConfigToAutoPilot(false);
            startSafetyBrakeMonitor();
            safeLog(`[Bản Vá ${STAGE3_VERSION}] Đã kích hoạt Đa Hồ Sơ Nick Facebook, Phanh An Toàn & Báo Cáo Telegram!`, 'success');
        } catch (err) {
            console.error('[Stage 3 Patch Error]', err);
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => setTimeout(bootstrapStage3, 350));
    } else {
        setTimeout(bootstrapStage3, 350);
    }
})();
