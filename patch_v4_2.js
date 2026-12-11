/**
 * ============================================================================
 * [DÁN LÊN GITHUB] — TỆP: patch_v4_2.js (nằm cùng thư mục với saas_pro_v4.html)
 * AI FB GROUP STUDIO — BẢN VÁ NÂNG CẤP GIAI ĐOẠN 2 (v4.2.1 CLOUD SECURITY)
 * ----------------------------------------------------------------------------
 * Cơ chế: Bản vá nhẹ (Plug-in Patch) chạy phủ trên bản chính `saas_pro_v4.html`
 * Không làm thay đổi hay ảnh hưởng mã nguồn cốt lõi của bản gốc.
 *
 * Nâng cấp bản v4.2.1 (Chống tạo nhầm mã Nội bộ):
 *  - Tự động ghi nhớ phiên Chủ Tool Cloud ngay cả khi tắt mở lại file .EXE.
 *  - Khi phiên Cloud hết hạn (sang ngày mới), CHẶN tuyệt đối việc tạo nhầm mã
 *    "💻 Nội bộ" và hiện sẵn khung "Kết nối lại ☁️ Cloud" ngay trong bảng Cấp Quyền.
 * ============================================================================
 */
(function initStage2CommercialPatch() {
    'use strict';

    // =========================================================================
    // ĐÃ GẮN SẴN LINK CLOUDFLARE WORKER CỦA BẠN (MỌI KHÁCH MỞ WEB TỰ NỐI CLOUD)
    // =========================================================================
    const DEFAULT_CLOUD_API_URL = 'https://ngoquocworkersdev.tommynguyen1557.workers.dev';

    const PATCH_VERSION = 'v4.2.1 Cloud Security';
    const CLOUD_CFG_KEY = 'FB_AI_STAGE2_CLOUD_CFG_V1';
    const DEVICE_SALT_KEY = 'FB_AI_STAGE2_DEVICE_SALT_V1';
    const OWNER_TOKEN_KEY = 'FB_AI_STAGE2_OWNER_CLOUD_TOKEN';
    const LOCAL_REVOKED_KEY = 'FB_AI_STAGE2_LOCAL_REVOKED_V1';
    const HEARTBEAT_INTERVAL_MS = 120000; // Kiểm tra thu hồi/gia hạn từ xa mỗi 2 phút

    // Ma trận phân quyền gói cước thương mại
    const PLAN_QUOTAS = {
        Starter: {
            label: 'Starter',
            badgeClass: 'bg-slate-100 text-slate-700 border-slate-300',
            maxGroups: 10,
            maxDevices: 1,
            allowGoldenHours: false,
            allowWhiteLabel: false
        },
        Pro: {
            label: 'Pro',
            badgeClass: 'bg-blue-100 text-blue-800 border-blue-300',
            maxGroups: 50,
            maxDevices: 2,
            allowGoldenHours: true,
            allowWhiteLabel: false
        },
        Agency: {
            label: 'Agency',
            badgeClass: 'bg-purple-100 text-purple-800 border-purple-300',
            maxGroups: 9999,
            maxDevices: 5,
            allowGoldenHours: true,
            allowWhiteLabel: true
        },
        Owner: {
            label: '👑 Owner',
            badgeClass: 'bg-amber-100 text-amber-900 border-amber-300',
            maxGroups: 99999,
            maxDevices: 999,
            allowGoldenHours: true,
            allowWhiteLabel: true
        }
    };

    const patchState = {
        deviceId: 'DEV-LOADING',
        cloudUrl: '',
        cloudOnline: false,
        activePlan: 'Pro',
        currentAuthMode: 'login',
        heartbeatTimer: null,
        cloudLicensesCache: []
    };

    function getOwnerCloudToken() {
        try {
            return (localStorage.getItem(OWNER_TOKEN_KEY) || sessionStorage.getItem(OWNER_TOKEN_KEY) || '').trim();
        } catch (_) {
            return '';
        }
    }

    function setOwnerCloudToken(token) {
        const clean = (token || '').trim();
        try {
            if (clean) {
                localStorage.setItem(OWNER_TOKEN_KEY, clean);
                sessionStorage.setItem(OWNER_TOKEN_KEY, clean);
            } else {
                localStorage.removeItem(OWNER_TOKEN_KEY);
                sessionStorage.removeItem(OWNER_TOKEN_KEY);
            }
        } catch (_) {}
    }

    function clearOwnerCloudToken() {
        setOwnerCloudToken('');
    }

    // Đồng bộ chính xác tab Đăng nhập / Đăng ký từ bản chính
    if (typeof window.switchAuthTab === 'function') {
        const origSwitchAuthTab = window.switchAuthTab;
        window.switchAuthTab = function patchedSwitchAuthTab(mode) {
            patchState.currentAuthMode = mode || 'login';
            return origSwitchAuthTab(mode);
        };
    }

    function detectCurrentAuthMode() {
        const confirmWrap = document.getElementById('confirmPasswordWrapper');
        if (confirmWrap && !confirmWrap.classList.contains('hidden')) return 'register';
        return patchState.currentAuthMode === 'register' ? 'register' : 'login';
    }

    // =========================================================================
    // 1. ĐỊNH DANH THIẾT BỊ (DEVICE BINDING / HWID FINGERPRINT)
    // =========================================================================
    async function computeDeviceHWID() {
        try {
            let salt = localStorage.getItem(DEVICE_SALT_KEY);
            if (!salt) {
                const rand = new Uint8Array(12);
                crypto.getRandomValues(rand);
                salt = Array.from(rand).map(b => b.toString(16).padStart(2, '0')).join('');
                localStorage.setItem(DEVICE_SALT_KEY, salt);
            }

            const canvas = document.createElement('canvas');
            const ctx = canvas.getContext('2d');
            let canvasSig = 'nocanvas';
            if (ctx) {
                ctx.textBaseline = 'top';
                ctx.font = '14px Arial';
                ctx.fillText('FB_STUDIO_HWID_V42', 2, 2);
                canvasSig = canvas.toDataURL().slice(-40);
            }

            const rawSpec = [
                navigator.platform || '',
                navigator.hardwareConcurrency || '',
                screen.width + 'x' + screen.height + 'x' + screen.colorDepth,
                Intl.DateTimeFormat().resolvedOptions().timeZone || '',
                canvasSig,
                salt
            ].join('|');

            const hash = await window.hashStringSHA256(rawSpec);
            return 'DEV-' + hash.slice(0, 12).toUpperCase();
        } catch (_) {
            return 'DEV-FALLBACK-' + Math.random().toString(36).slice(2, 10).toUpperCase();
        }
    }

    // =========================================================================
    // 2. QUẢN LÝ CẤU HÌNH CLOUD API & TRẠNG THÁI THU HỒI NỘI BỘ (HYBRID)
    // =========================================================================
    function getCloudApiUrl() {
        try {
            const saved = localStorage.getItem(CLOUD_CFG_KEY);
            if (saved) {
                const parsed = JSON.parse(saved);
                if (parsed && typeof parsed.apiUrl === 'string' && parsed.apiUrl.trim()) {
                    return parsed.apiUrl.trim().replace(/\/+$/, '');
                }
            }
        } catch (_) {}
        return (DEFAULT_CLOUD_API_URL || '').trim().replace(/\/+$/, '');
    }

    function saveCloudApiUrl(url) {
        const clean = (url || '').trim().replace(/\/+$/, '');
        patchState.cloudUrl = clean;
        try {
            localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify({ apiUrl: clean }));
        } catch (_) {}
        updateCloudStatusBadges();
    }

    function getLocalRevokedMap() {
        try {
            return JSON.parse(localStorage.getItem(LOCAL_REVOKED_KEY) || '{}') || {};
        } catch (_) {
            return {};
        }
    }

    function saveLocalRevokedMap(mapObj) {
        try {
            localStorage.setItem(LOCAL_REVOKED_KEY, JSON.stringify(mapObj));
        } catch (_) {}
    }

    async function cloudFetch(path, method = 'GET', bodyObj = null, bearerToken = '') {
        const base = getCloudApiUrl();
        if (!base) throw new Error('NO_CLOUD_URL');
        const headers = { 'Content-Type': 'application/json' };
        if (bearerToken) headers['Authorization'] = `Bearer ${bearerToken}`;

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        try {
            const res = await fetch(`${base}${path}`, {
                method,
                headers,
                body: bodyObj ? JSON.stringify(bodyObj) : undefined,
                signal: controller.signal
            });
            const data = await res.json().catch(() => ({}));
            return { ok: res.ok, status: res.status, data };
        } finally {
            clearTimeout(timer);
        }
    }

    async function checkCloudServerHealth(verbose = false) {
        const base = getCloudApiUrl();
        if (!base) {
            patchState.cloudOnline = false;
            updateCloudStatusBadges();
            if (verbose) window.showToast('Chưa điền URL Cloud Server — Đang chạy chế độ Nội Bộ Nâng Cao.', 'info');
            return false;
        }
        try {
            const res = await cloudFetch('/api/health', 'GET');
            patchState.cloudOnline = Boolean(res.ok && res.data && res.data.ok && res.data.kvBound !== false);
            updateCloudStatusBadges();
            if (verbose) {
                window.showToast(
                    patchState.cloudOnline
                        ? 'Kết nối Cloud License Server thành công (100% Bảo mật Máy chủ)!'
                        : (res.data?.kvBound === false
                            ? 'Cloudflare Worker đã chạy nhưng chưa gắn KV Namespace LICENSES_KV!'
                            : 'Không phản hồi từ Cloud Server — Hãy kiểm tra lại URL Cloudflare Worker!'),
                    patchState.cloudOnline ? 'success' : 'error'
                );
            }
            return patchState.cloudOnline;
        } catch (err) {
            patchState.cloudOnline = false;
            updateCloudStatusBadges();
            if (verbose) window.showToast('Không thể kết nối Cloud Server: ' + err.message, 'error');
            return false;
        }
    }

    // =========================================================================
    // 3. QUẢN LÝ PHIÊN & PHÂN QUYỀN GÓI CƯỚC (STARTER / PRO / AGENCY / OWNER)
    // =========================================================================
    function getSessionObj() {
        try {
            const raw = localStorage.getItem('FB_AI_STUDIO_SAAS_V4_SESSION');
            return raw ? JSON.parse(raw) : null;
        } catch (_) {
            return null;
        }
    }

    function saveSessionObj(obj) {
        try {
            localStorage.setItem('FB_AI_STUDIO_SAAS_V4_SESSION', JSON.stringify(obj));
        } catch (_) {}
    }

    function getActivePlanQuota() {
        const s = getSessionObj();
        if (!s) return PLAN_QUOTAS.Starter;
        if (s.isOwner) return PLAN_QUOTAS.Owner;
        const planName = s.plan || patchState.activePlan || 'Pro';
        return PLAN_QUOTAS[planName] || PLAN_QUOTAS.Pro;
    }

    function refreshPlanBadgeUI() {
        const s = getSessionObj();
        const quota = getActivePlanQuota();
        const badge = document.getElementById('stage2PlanBadge');
        if (badge) {
            if (!s) {
                badge.classList.add('hidden');
            } else {
                badge.textContent = `Gói ${quota.label}`;
                badge.className = `inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold border ${quota.badgeClass}`;
                badge.classList.remove('hidden');
            }
        }
        const wlLockBanner = document.getElementById('stage2WhiteLabelLockBanner');
        const wlInputs = ['wlBrandNameInput', 'wlBrandSubInput', 'wlSupportContactInput'];
        const allowWL = quota.allowWhiteLabel;
        if (wlLockBanner) wlLockBanner.classList.toggle('hidden', allowWL);
        wlInputs.forEach(id => {
            const el = document.getElementById(id);
            if (el) {
                el.disabled = !allowWL;
                el.classList.toggle('opacity-50', !allowWL);
                el.classList.toggle('cursor-not-allowed', !allowWL);
            }
        });
    }

    // =========================================================================
    // 4. NÂNG CẤP XÁC THỰC ĐĂNG NHẬP, KHÓA THIẾT BỊ & THU HỒI TỪ XA (HEARTBEAT)
    // =========================================================================
    function startRemoteHeartbeat() {
        if (patchState.heartbeatTimer) clearInterval(patchState.heartbeatTimer);
        patchState.heartbeatTimer = setInterval(async () => {
            const s = getSessionObj();
            if (!s || s.isOwner) return;

            const base = getCloudApiUrl();
            if (base && s.identifier && s.licenseKey) {
                try {
                    const res = await cloudFetch('/api/auth/heartbeat', 'POST', {
                        identifier: s.identifier,
                        licenseKey: s.licenseKey,
                        deviceId: patchState.deviceId
                    });
                    if (!res.ok || !res.data?.valid) {
                        const reason = res.data?.reason || 'Bản quyền đã bị Chủ sở hữu tạm khóa hoặc hết hạn!';
                        window.showToast(`🔒 Phiên bị ngắt từ xa: ${reason}`, 'error');
                        window.logoutUser();
                        window.showAuthError(reason);
                        return;
                    }
                    let changed = false;
                    if (res.data.formattedDate && res.data.formattedDate !== s.expiryLabel) {
                        s.expiryLabel = res.data.formattedDate;
                        s.expiresAt = res.data.expiresAt;
                        changed = true;
                    }
                    if (res.data.plan && res.data.plan !== s.plan) {
                        s.plan = res.data.plan;
                        changed = true;
                    }
                    if (changed) {
                        saveSessionObj(s);
                        const expBadge = document.getElementById('licenseExpiryBadge');
                        if (expBadge) expBadge.textContent = `HSD: ${s.expiryLabel}`;
                        refreshPlanBadgeUI();
                        window.showToast(`✨ Chủ sở hữu vừa cập nhật gói ${s.plan} (HSD: ${s.expiryLabel})!`, 'success');
                    }
                } catch (_) {}
            } else if (s.identifier) {
                const revoked = getLocalRevokedMap();
                if (revoked[s.identifier]) {
                    window.showToast('🔒 Tài khoản này đã bị Chủ sở hữu tạm khóa quyền hoạt động!', 'error');
                    window.logoutUser();
                    window.showAuthError('Tài khoản đã bị tạm khóa bởi Chủ sở hữu.');
                }
            }
        }, HEARTBEAT_INTERVAL_MS);
    }

    const origLogoutUser = window.logoutUser;
    window.logoutUser = function patchedLogoutUser() {
        clearOwnerCloudToken();
        if (typeof origLogoutUser === 'function') origLogoutUser();
        refreshPlanBadgeUI();
    };

    function notifyAuthFailure(msg) {
        document.querySelectorAll('#authErrorBox').forEach(box => {
            box.textContent = msg;
            box.classList.remove('hidden');
        });
        if (typeof window.showToast === 'function') {
            window.showToast(msg, 'error');
        }
    }

    function hideAllAuthOverlays() {
        document.querySelectorAll('#authGateOverlay').forEach(el => el.classList.add('hidden'));
    }

    const origHandleAuthSubmit = window.handleAuthSubmit;
    window.handleAuthSubmit = async function patchedHandleAuthSubmit(e) {
        e.preventDefault();
        const form = e && e.target ? e.target : null;
        const getVal = (id) => {
            const el = (form && form.querySelector(`#${id}`)) || document.getElementById(id);
            return el ? el.value : '';
        };

        const identifier = getVal('authIdentifierInput').trim().toLowerCase().replace(/\s+/g, '');
        const password = getVal('authPasswordInput');
        const confirmPassword = getVal('authConfirmPasswordInput');
        const licenseKey = getVal('authLicenseKeyInput').trim().toUpperCase();
        const currentMode = detectCurrentAuthMode();

        if (!window.validateIdentifier(identifier)) {
            notifyAuthFailure('Vui lòng nhập đúng định dạng Gmail hoặc Số điện thoại!');
            return;
        }
        if (currentMode === 'register' && password !== confirmPassword) {
            notifyAuthFailure('Mật khẩu xác nhận không khớp!');
            return;
        }

        const cloudUrl = getCloudApiUrl();

        // LUỒNG A: XÁC THỰC TRỰC TIẾP TRÊN CLOUD BACKEND (CHỐNG F12 100%)
        if (cloudUrl) {
            const submitBtn = (form && form.querySelector('#authSubmitBtn, button[type="submit"]')) || document.getElementById('authSubmitBtn');
            const oldText = submitBtn ? submitBtn.textContent : '';
            try {
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = '☁️ Đang xác thực Cloud & Mã thiết bị...';
                }

                const passHash = await window.hashStringSHA256('FB_AI_STAGE2_CLOUD_PASS|' + identifier + '|' + password);
                const res = await cloudFetch('/api/auth/verify', 'POST', {
                    mode: currentMode,
                    identifier,
                    passHash,
                    licenseKey,
                    deviceId: patchState.deviceId
                });

                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = oldText;
                }

                if (!res.ok || !res.data?.valid) {
                    notifyAuthFailure(res.data?.reason || 'Xác thực Cloud thất bại! Kiểm tra lại tài khoản hoặc mã bản quyền.');
                    return;
                }

                const d = res.data;
                const token = await window.hashStringSHA256('CLOUD_USER_TOKEN|' + identifier);
                window.unlockAppSession(token, d.maskedId || identifier, false, d.formattedDate, d.expiresAt);
                hideAllAuthOverlays();

                const s = getSessionObj() || {};
                s.identifier = identifier;
                s.licenseKey = d.licenseKey || licenseKey;
                s.plan = d.plan || 'Pro';
                s.maxDevices = d.maxDevices || 2;
                s.cloudVerified = true;
                saveSessionObj(s);

                patchState.activePlan = s.plan;
                refreshPlanBadgeUI();
                startRemoteHeartbeat();
                window.showToast(`☁️ Kích hoạt Cloud thành công! Gói ${s.plan} • Thiết bị ${patchState.deviceId} • HSD ${d.formattedDate}.`, 'success');
                return;
            } catch (err) {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = oldText || (currentMode === 'register' ? 'Đăng Ký & Kích Hoạt Bản Quyền' : 'Xác Thực Quyền & Mở Khóa Tool');
                }
                notifyAuthFailure('Không thể kết nối máy chủ bản quyền Cloud! Vui lòng kiểm tra mạng hoặc liên hệ Chủ sở hữu.');
                return;
            }
        }

        // LUỒNG B: CHẾ ĐỘ DỰ PHÒNG NỘI BỘ NÂNG CAO
        const revoked = getLocalRevokedMap();
        if (revoked[identifier]) {
            notifyAuthFailure('Tài khoản này đang bị tạm khóa quyền sử dụng bởi Chủ sở hữu!');
            return;
        }

        const vault = window.getCoreVault();
        const licRec = (vault.issuedLicenses || []).find(i => i.identifier === identifier);
        if (licRec) {
            const maxDev = Number(licRec.maxDevices) || (PLAN_QUOTAS[licRec.plan || 'Pro']?.maxDevices || 2);
            licRec.boundDevices = Array.isArray(licRec.boundDevices) ? licRec.boundDevices : [];
            if (!licRec.boundDevices.includes(patchState.deviceId)) {
                if (licRec.boundDevices.length >= maxDev) {
                    notifyAuthFailure(`Mã bản quyền này đã đạt giới hạn tối đa ${maxDev} thiết bị (${licRec.boundDevices.join(', ')}). Liên hệ Chủ sở hữu để gỡ máy cũ!`);
                    return;
                }
                licRec.boundDevices.push(patchState.deviceId);
                window.saveCoreVault(vault);
            }
        }

        await origHandleAuthSubmit(e);
        const s = getSessionObj();
        if (s && !s.isOwner) {
            hideAllAuthOverlays();
            s.identifier = identifier;
            s.plan = (licRec && licRec.plan) ? licRec.plan : 'Pro';
            s.licenseKey = licenseKey || s.licenseKey || '';
            saveSessionObj(s);
            patchState.activePlan = s.plan;
            refreshPlanBadgeUI();
            startRemoteHeartbeat();
        }
    };

    // Đăng nhập Chủ sở hữu qua Cloud Server
    const origHandleOwnerLogin = window.handleOwnerLogin;
    window.handleOwnerLogin = async function patchedHandleOwnerLogin(e) {
        e.preventDefault();
        const form = e && e.target ? e.target : null;
        const secretEl = (form && form.querySelector('#ownerMasterSecretInput, input[type="password"]'))
            || document.getElementById('ownerMasterSecretInput');
        const secret = (secretEl ? secretEl.value : '').trim();

        if (!secret) {
            notifyAuthFailure('Vui lòng nhập Mã Bí Mật Chủ Sở Hữu!');
            return;
        }

        const cloudUrl = getCloudApiUrl();
        if (cloudUrl) {
            const submitBtn = form ? form.querySelector('button[type="submit"]') : null;
            const oldText = submitBtn ? submitBtn.textContent : '';
            try {
                if (submitBtn) {
                    submitBtn.disabled = true;
                    submitBtn.textContent = '☁️ Đang xác thực Chủ Tool trên Cloud...';
                }

                const res = await cloudFetch('/api/owner/login', 'POST', { secret });

                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = oldText;
                }

                if (res.ok && res.data?.ok && res.data?.ownerToken) {
                    setOwnerCloudToken(res.data.ownerToken);
                    const ownerTokenHash = await window.hashStringSHA256('CLOUD_MASTER_OWNER');
                    window.unlockAppSession(ownerTokenHash, '👑 Chủ Sở Hữu (Cloud)', true, 'Vĩnh viễn', null);
                    hideAllAuthOverlays();
                    refreshPlanBadgeUI();
                    window.showToast('☁️ Đăng nhập Chủ sở hữu qua Cloud Server thành công!', 'success');
                    return;
                }

                notifyAuthFailure(res.data?.reason || `Cloud từ chối đăng nhập (HTTP ${res.status}). Kiểm tra lại OWNER_SECRET & KV trên Cloudflare!`);
                return;
            } catch (err) {
                if (submitBtn) {
                    submitBtn.disabled = false;
                    submitBtn.textContent = oldText;
                }
                window.showToast('Cloud Server chưa phản hồi (' + err.message + '), chuyển sang xác thực cục bộ...', 'warning');
            }
        }

        await origHandleOwnerLogin(e);
        const s = getSessionObj();
        if (s && s.isOwner) hideAllAuthOverlays();
        refreshPlanBadgeUI();
    };

    // =========================================================================
    // 5. ÁP DỤNG GIỚI HẠN GÓI CƯỚC THƯƠNG MẠI (STARTER / PRO / AGENCY)
    // =========================================================================
    const origStartCampaign = window.startCampaign;
    window.startCampaign = async function patchedStartCampaign() {
        const quota = getActivePlanQuota();
        const groups = window.parseGroupUrls();
        if (groups.length > quota.maxGroups) {
            window.showToast(
                `⚠️ Gói ${quota.label} cho phép tối đa ${quota.maxGroups} nhóm/chiến dịch (bạn đang nhập ${groups.length} nhóm). Hãy nâng cấp gói Pro/Agency!`,
                'warning'
            );
            window.addLog(`[Phân quyền Gói ${quota.label}] Đã chặn chạy vì vượt giới hạn ${quota.maxGroups} nhóm.`, 'warning');
            return;
        }
        return origStartCampaign();
    };

    const origSetScheduleMode = window.setScheduleMode;
    window.setScheduleMode = function patchedSetScheduleMode(mode) {
        const quota = getActivePlanQuota();
        if (mode === 'golden' && !quota.allowGoldenHours) {
            window.showToast('🔒 Lịch "Khung Giờ Vàng" chỉ mở từ Gói Pro trở lên! Liên hệ Chủ sở hữu để nâng cấp.', 'warning');
            return;
        }
        return origSetScheduleMode(mode);
    };

    const origApplyAndSaveWhiteLabel = window.applyAndSaveWhiteLabel;
    window.applyAndSaveWhiteLabel = function patchedApplyAndSaveWhiteLabel() {
        const quota = getActivePlanQuota();
        if (!quota.allowWhiteLabel) {
            window.showToast('🔒 Tùy chỉnh thương hiệu White-Label chỉ dành cho Gói Agency hoặc Chủ sở hữu!', 'warning');
            return;
        }
        return origApplyAndSaveWhiteLabel();
    };

    // =========================================================================
    // 6. NÂNG CẤP TRUNG TÂM QUẢN TRỊ CHỦ SỞ HỮU (CLOUD REMOTE CONTROL)
    // =========================================================================
    function collectLocalLegacyLicenses() {
        const merged = new Map();
        const addList = (arr) => {
            if (!Array.isArray(arr)) return;
            arr.forEach(item => {
                if (!item || !item.identifier) return;
                const key = String(item.identifier).trim().toLowerCase();
                if (key && !merged.has(key)) {
                    merged.set(key, item);
                }
            });
        };

        try {
            if (typeof window.getCoreVault === 'function') {
                addList(window.getCoreVault()?.issuedLicenses);
            }
        } catch (_) {}

        ['FB_AI_STUDIO_SAAS_V4_VAULT', 'FB_AI_STUDIO_CORE_VAULT_V1'].forEach(storageKey => {
            try {
                const raw = localStorage.getItem(storageKey);
                if (raw) addList(JSON.parse(raw)?.issuedLicenses);
            } catch (_) {}
        });

        return Array.from(merged.values());
    }

    async function migrateLocalLicensesToCloud(triggerBtn = null) {
        const ownerToken = getOwnerCloudToken();
        if (!getCloudApiUrl() || !ownerToken) {
            window.showToast('Vui lòng xác thực lại phiên Chủ Tool Cloud trước khi đồng bộ!', 'warning');
            return;
        }

        const cloudIds = new Set((patchState.cloudLicensesCache || []).map(i => (i.identifier || '').toLowerCase()));
        const pendingLocal = collectLocalLegacyLicenses().filter(i => i.identifier && !cloudIds.has(i.identifier.toLowerCase()));

        if (!pendingLocal.length) {
            window.showToast('Toàn bộ khách hàng cũ đã có mặt đầy đủ trên Cloud Server!', 'info');
            return;
        }

        const oldBtnText = triggerBtn ? triggerBtn.textContent : '';
        if (triggerBtn) {
            triggerBtn.disabled = true;
            triggerBtn.textContent = `☁️ Đang chuyển 0/${pendingLocal.length} khách lên Cloud...`;
        }

        let successCount = 0;
        for (let i = 0; i < pendingLocal.length; i++) {
            const item = pendingLocal[i];
            const plan = ['Starter', 'Pro', 'Agency'].includes(item.plan) ? item.plan : 'Pro';
            const maxDevices = Number(item.maxDevices) || (PLAN_QUOTAS[plan]?.maxDevices || 2);
            let expiryDate = (item.expiryDate || '').trim();
            if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate) && item.formattedExpiry) {
                const parts = item.formattedExpiry.split('/');
                if (parts.length === 3) expiryDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
            if (!/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) expiryDate = '2027-12-31';

            try {
                const res = await cloudFetch('/api/owner/licenses/issue', 'POST', {
                    identifier: item.identifier,
                    plan,
                    note: item.note || `Khách gói ${plan}`,
                    expiryDate,
                    maxDevices
                }, ownerToken);
                if (res.ok && res.data?.ok) successCount += 1;
            } catch (_) {}

            if (triggerBtn) {
                triggerBtn.textContent = `☁️ Đang chuyển ${i + 1}/${pendingLocal.length} khách lên Cloud...`;
            }
        }

        if (triggerBtn) {
            triggerBtn.disabled = false;
            triggerBtn.textContent = oldBtnText;
        }

        await loadAndRenderAdminLicenses();
        if (successCount > 0) {
            window.showToast(`☁️ Đã chuyển thành công ${successCount}/${pendingLocal.length} khách hàng lên Cloudflare Cloud! Hãy bấm "📋 Copy Key" mới gửi cho khách.`, 'success');
        } else {
            window.showToast('Không đẩy được dữ liệu lên Cloud. Hãy kiểm tra lại kết nối Worker!', 'error');
        }
    }
    window.migrateLocalLicensesToCloud = migrateLocalLicensesToCloud;

    /**
     * Khung xác thực nhanh lại phiên Cloud Chủ Tool ngay trong bảng Cấp Quyền
     * (chống việc âm thầm tụt về chế độ Nội bộ gây tạo sai mã cho khách).
     */
    function renderCloudReconnectPrompt(reasonMsg = '') {
        const listEl = document.getElementById('issuedLicensesList');
        const badge = document.getElementById('issuedLicensesCountBadge');
        if (!listEl || !badge) return;

        badge.textContent = '🔒 Cần mở lại phiên ☁️ Cloud';
        const localCount = collectLocalLegacyLicenses().length;

        listEl.innerHTML = '';
        const box = document.createElement('div');
        box.className = 'p-4 rounded-2xl bg-rose-50 border-2 border-rose-300 space-y-3 text-xs';
        box.innerHTML = `
            <div class="space-y-1">
                <div class="font-extrabold text-rose-900">🔐 Phiên Chủ Tool trên Cloud đã hết hạn (tự làm mới mỗi ngày)</div>
                <p class="text-[11px] text-rose-800 leading-relaxed">
                    ${reasonMsg || 'Để tránh tạo nhầm mã Nội bộ khiến khách hàng không đăng nhập được, vui lòng nhập lại Mã Bí Mật Chủ Tool để kết nối lại máy chủ <b>☁️ Cloud</b>:'}
                </p>
            </div>
            <div class="flex items-center gap-2">
                <input type="password" id="stage2QuickReconnectSecret" placeholder="Nhập Mã Bí Mật Chủ Tool..."
                    class="flex-1 px-3 py-2 text-xs bg-white border border-rose-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-rose-500">
                <button type="button" id="stage2QuickReconnectBtn"
                    class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold shrink-0 shadow transition">
                    ☁️ Kết nối Cloud
                </button>
            </div>
            ${localCount > 0 ? `<div class="text-[11px] text-amber-900 bg-amber-100/80 border border-amber-200 rounded-xl px-3 py-2">💡 Đang có <b>${localCount} khách</b> lưu ở máy này — ngay khi kết nối lại Cloud bạn sẽ thấy nút chuyển lên Cloud 1-Click!</div>` : ''}
        `;
        listEl.appendChild(box);

        const inputEl = box.querySelector('#stage2QuickReconnectSecret');
        const btnEl = box.querySelector('#stage2QuickReconnectBtn');

        const doReconnect = async () => {
            const secret = (inputEl?.value || '').trim();
            if (!secret) {
                window.showToast('Vui lòng nhập Mã Bí Mật Chủ Tool!', 'warning');
                return;
            }
            const oldTxt = btnEl.textContent;
            btnEl.disabled = true;
            btnEl.textContent = '⏳ Đang xác thực...';
            try {
                const res = await cloudFetch('/api/owner/login', 'POST', { secret });
                if (res.ok && res.data?.ok && res.data?.ownerToken) {
                    setOwnerCloudToken(res.data.ownerToken);
                    window.showToast('☁️ Đã kết nối lại phiên Chủ Tool Cloud thành công!', 'success');
                    await loadAndRenderAdminLicenses();
                    return;
                }
                window.showToast(res.data?.reason || 'Mã Bí Mật Chủ Tool không đúng!', 'error');
            } catch (err) {
                window.showToast('Lỗi kết nối Cloud: ' + err.message, 'error');
            } finally {
                btnEl.disabled = false;
                btnEl.textContent = oldTxt;
            }
        };

        btnEl.onclick = doReconnect;
        inputEl.addEventListener('keydown', (ev) => {
            if (ev.key === 'Enter') {
                ev.preventDefault();
                doReconnect();
            }
        });
    }

    async function loadAndRenderAdminLicenses() {
        const cloudUrl = getCloudApiUrl();
        const ownerToken = getOwnerCloudToken();
        const listEl = document.getElementById('issuedLicensesList');
        const badge = document.getElementById('issuedLicensesCountBadge');
        if (!listEl || !badge) return;

        if (cloudUrl) {
            if (!ownerToken) {
                renderCloudReconnectPrompt();
                return;
            }
            try {
                const res = await cloudFetch('/api/owner/licenses', 'GET', null, ownerToken);
                if (res.ok && res.data?.ok) {
                    patchState.cloudLicensesCache = res.data.licenses || [];
                    renderEnhancedLicensesList(patchState.cloudLicensesCache, true);
                    return;
                }
                if (res.status === 401) {
                    clearOwnerCloudToken();
                    renderCloudReconnectPrompt('Phiên Chủ Tool đã hết hạn theo ngày. Nhập lại Mã Bí Mật Chủ Tool để tiếp tục quản lý trên ☁️ Cloud:');
                    return;
                }
                renderCloudReconnectPrompt(`Không thể tải danh sách từ Cloud (HTTP ${res.status}). Kiểm tra lại kết nối mạng hoặc bấm kết nối lại:`);
                return;
            } catch (err) {
                renderCloudReconnectPrompt(`Mất kết nối tạm thời tới Cloud Server (${err.message}). Kiểm tra mạng rồi thử kết nối lại:`);
                return;
            }
        }

        const vault = window.getCoreVault();
        const revoked = getLocalRevokedMap();
        const localItems = (vault.issuedLicenses || []).map(item => ({
            ...item,
            revoked: Boolean(revoked[item.identifier]),
            maxDevices: item.maxDevices || (PLAN_QUOTAS[item.plan || 'Pro']?.maxDevices || 2),
            boundDevices: Array.isArray(item.boundDevices) ? item.boundDevices : []
        }));
        renderEnhancedLicensesList(localItems, false);
    }

    function renderEnhancedLicensesList(items, isCloudMode) {
        const listEl = document.getElementById('issuedLicensesList');
        const badge = document.getElementById('issuedLicensesCountBadge');
        badge.textContent = `${items.length} khách • ${isCloudMode ? '☁️ Cloud' : '💻 Nội bộ'}`;

        listEl.innerHTML = '';

        // Tự động phát hiện khách cũ đang lưu trong máy chưa chuyển lên Cloud
        if (isCloudMode) {
            const cloudIds = new Set(items.map(i => (i.identifier || '').toLowerCase()));
            const pendingLocal = collectLocalLegacyLicenses().filter(i => i.identifier && !cloudIds.has(i.identifier.toLowerCase()));
            if (pendingLocal.length > 0) {
                const migrateBox = document.createElement('div');
                migrateBox.className = 'p-3 rounded-xl bg-amber-50 border border-amber-300 space-y-2 mb-2';
                migrateBox.innerHTML = `
                    <div class="text-xs font-extrabold text-amber-950">
                        📦 Tìm thấy ${pendingLocal.length} khách hàng cũ đang lưu ở máy này (chưa lên Cloud):
                    </div>
                    <div class="pending-names text-[11px] text-amber-800 break-words"></div>
                    <button type="button" class="btn-migrate-cloud w-full py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold shadow-sm transition">
                        ⬆️ Chuyển Ngay ${pendingLocal.length} Khách Cũ Lên Cloud (1-Click)
                    </button>
                `;
                migrateBox.querySelector('.pending-names').textContent = pendingLocal
                    .map(x => `${x.identifier} (${x.plan || 'Pro'} • HSD ${x.formattedExpiry || x.expiryDate})`)
                    .join('  |  ');
                const btn = migrateBox.querySelector('.btn-migrate-cloud');
                btn.onclick = () => migrateLocalLicensesToCloud(btn);
                listEl.appendChild(migrateBox);
            }
        }

        if (!items.length) {
            const emptyMsg = document.createElement('p');
            emptyMsg.className = 'text-xs text-slate-400 italic py-3 text-center';
            emptyMsg.textContent = isCloudMode
                ? 'Kho Cloud hiện đang trống. Bấm nút màu xanh phía trên để chuyển khách cũ lên hoặc tạo khách mới!'
                : 'Chưa có khách hàng nào được cấp quyền.';
            listEl.appendChild(emptyMsg);
            return;
        }

        const now = Date.now();

        items.forEach(item => {
            const [y, m, d] = (item.expiryDate || '2026-12-31').split('-').map(Number);
            const expired = now > new Date(y, m - 1, d, 23, 59, 59, 999).getTime();
            const isRevoked = Boolean(item.revoked);
            const devices = Array.isArray(item.boundDevices) ? item.boundDevices : [];
            const maxDev = Number(item.maxDevices) || 2;

            let statusTag = '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-700">Hoạt động</span>';
            if (isRevoked) statusTag = '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">🔒 Đã khóa từ xa</span>';
            else if (expired) statusTag = '<span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-100 text-rose-700">Hết hạn</span>';

            const row = document.createElement('div');
            row.className = `p-3 rounded-xl border text-xs space-y-2 ${isRevoked ? 'bg-rose-50/60 border-rose-200' : 'bg-slate-50 border-slate-200'}`;
            row.innerHTML = `
                <div class="flex items-start justify-between gap-2">
                    <div class="min-w-0 flex-1">
                        <div class="flex items-center gap-1.5 flex-wrap">
                            <span class="cust-id font-extrabold text-slate-900 truncate"></span>
                            <span class="px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-100 text-indigo-700">${item.plan || 'Pro'}</span>
                            ${statusTag}
                        </div>
                        <div class="cust-meta text-[11px] text-slate-500 mt-0.5"></div>
                    </div>
                    <button type="button" class="act-copy px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-blue-50 text-blue-700 font-bold text-[11px] shrink-0">📋 Copy Key</button>
                </div>
                <div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-200/70">
                    <button type="button" class="act-toggle-revoke px-2.5 py-1 rounded-lg text-[10px] font-bold border transition ${isRevoked ? 'bg-emerald-600 text-white border-emerald-600 hover:bg-emerald-700' : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'}">
                        ${isRevoked ? '🔓 Mở khóa ngay' : '🔒 Khóa từ xa'}
                    </button>
                    <button type="button" class="act-extend px-2.5 py-1 rounded-lg text-[10px] font-bold bg-blue-50 hover:bg-blue-100 text-blue-700 border border-blue-200 transition">
                        ⏱️ +30 Ngày
                    </button>
                    <button type="button" class="act-reset-dev px-2.5 py-1 rounded-lg text-[10px] font-bold bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition">
                        📱 Gỡ máy (${devices.length}/${maxDev})
                    </button>
                    <button type="button" class="act-delete ml-auto px-2 py-1 rounded-lg text-[10px] font-bold bg-white hover:bg-rose-50 text-rose-600 border border-slate-200 transition">
                        🗑️ Xóa
                    </button>
                </div>
            `;

            row.querySelector('.cust-id').textContent = item.identifier;
            row.querySelector('.cust-meta').textContent = `${item.note || 'Khách hàng'} • HSD: ${item.formattedExpiry} • Thiết bị: ${devices.length ? devices.join(', ') : 'Chưa gắn máy'}`;
            row.querySelector('.act-copy').onclick = () => window.copyRawText(item.licenseKey, `Đã copy Key của ${item.identifier}!`);

            row.querySelector('.act-toggle-revoke').onclick = () => handleOwnerLicenseAction(item.identifier, isRevoked ? 'unrevoke' : 'revoke', isCloudMode);
            row.querySelector('.act-extend').onclick = () => handleOwnerLicenseAction(item.identifier, 'extend_30', isCloudMode);
            row.querySelector('.act-reset-dev').onclick = () => handleOwnerLicenseAction(item.identifier, 'reset_devices', isCloudMode);
            row.querySelector('.act-delete').onclick = () => {
                window.openConfirmModal(`Xóa vĩnh viễn giấy phép của "${item.identifier}"?`, () => {
                    handleOwnerLicenseAction(item.identifier, 'delete', isCloudMode);
                });
            };

            listEl.appendChild(row);
        });
    }

    async function handleOwnerLicenseAction(identifier, action, isCloudMode) {
        if (isCloudMode) {
            const ownerToken = getOwnerCloudToken();
            try {
                const res = await cloudFetch('/api/owner/licenses/action', 'POST', { identifier, action }, ownerToken);
                if (res.status === 401) {
                    clearOwnerCloudToken();
                    renderCloudReconnectPrompt('Phiên Chủ Tool đã hết hạn — hãy nhập lại Mã Bí Mật Chủ Tool để thực hiện thao tác trên Cloud.');
                    return;
                }
                if (res.ok && res.data?.ok) {
                    window.showToast(`☁️ Đã cập nhật từ xa thành công cho ${identifier}!`, 'success');
                    await loadAndRenderAdminLicenses();
                    return;
                }
                window.showToast(res.data?.reason || 'Không thực hiện được thao tác Cloud!', 'error');
            } catch (err) {
                window.showToast('Lỗi Cloud: ' + err.message, 'error');
            }
            return;
        }

        const vault = window.getCoreVault();
        const revoked = getLocalRevokedMap();
        const idx = vault.issuedLicenses.findIndex(i => i.identifier === identifier);

        if (action === 'revoke') {
            revoked[identifier] = true;
            saveLocalRevokedMap(revoked);
            window.showToast(`🔒 Đã tạm khóa tài khoản ${identifier}!`, 'warning');
        } else if (action === 'unrevoke') {
            delete revoked[identifier];
            saveLocalRevokedMap(revoked);
            window.showToast(`🔓 Đã mở khóa lại tài khoản ${identifier}!`, 'success');
        } else if (action === 'reset_devices' && idx >= 0) {
            vault.issuedLicenses[idx].boundDevices = [];
            window.saveCoreVault(vault);
            window.showToast(`📱 Đã gỡ toàn bộ thiết bị gắn với ${identifier}!`, 'success');
        } else if (action === 'extend_30' && idx >= 0) {
            const cur = vault.issuedLicenses[idx];
            const [y, m, d] = cur.expiryDate.split('-').map(Number);
            const baseDate = new Date(Math.max(Date.now(), new Date(y, m - 1, d).getTime()));
            baseDate.setDate(baseDate.getDate() + 30);
            const ny = baseDate.getFullYear();
            const nm = String(baseDate.getMonth() + 1).padStart(2, '0');
            const nd = String(baseDate.getDate()).padStart(2, '0');
            cur.expiryDate = `${ny}-${nm}-${nd}`;
            cur.formattedExpiry = `${nd}/${nm}/${ny}`;
            const sig = await window.computeLicenseSignature(identifier, `${ny}${nm}${nd}`);
            cur.licenseKey = `FBA-${ny}${nm}${nd}-${sig}`;
            window.saveCoreVault(vault);
            window.showToast(`⏱️ Đã gia hạn thêm 30 ngày cho ${identifier} (đến ${cur.formattedExpiry})!`, 'success');
        } else if (action === 'delete' && idx >= 0) {
            vault.issuedLicenses.splice(idx, 1);
            delete revoked[identifier];
            saveLocalRevokedMap(revoked);
            window.saveCoreVault(vault);
            window.showToast(`🗑️ Đã xóa giấy phép của ${identifier}.`, 'info');
        }
        loadAndRenderAdminLicenses();
    }

    const origGenerateUserLicenseKey = window.generateUserLicenseKey;
    window.generateUserLicenseKey = async function patchedGenerateUserLicenseKey() {
        const rawTarget = document.getElementById('adminTargetUserInput').value.trim().toLowerCase().replace(/\s+/g, '');
        const plan = document.getElementById('adminTargetPlanSelect').value || 'Pro';
        const note = document.getElementById('adminTargetNoteInput').value.trim();
        const expiryInput = document.getElementById('adminExpiryDateInput').value;
        const maxDevices = parseInt(document.getElementById('stage2MaxDevicesSelect')?.value || '2', 10) || 2;

        if (!window.validateIdentifier(rawTarget)) {
            window.showToast('Vui lòng nhập đúng Gmail hoặc Số điện thoại khách hàng!', 'error');
            return;
        }
        if (!expiryInput) {
            window.showToast('Vui lòng chọn ngày hết hạn!', 'warning');
            return;
        }

        const cloudUrl = getCloudApiUrl();
        const ownerToken = getOwnerCloudToken();

        if (cloudUrl) {
            if (!ownerToken) {
                renderCloudReconnectPrompt('Hãy nhập Mã Bí Mật Chủ Tool tại đây để kết nối lại ☁️ Cloud trước khi bấm Cấp Quyền cho khách!');
                window.showToast('🔒 Phiên Chủ Tool Cloud đã hết hạn — hãy nhập Mã Bí Mật ở khung bên phải để kết nối lại Cloud trước!', 'error');
                return;
            }
            try {
                const res = await cloudFetch('/api/owner/licenses/issue', 'POST', {
                    identifier: rawTarget,
                    plan,
                    note: note || `Khách gói ${plan}`,
                    expiryDate: expiryInput,
                    maxDevices
                }, ownerToken);

                if (res.status === 401) {
                    clearOwnerCloudToken();
                    renderCloudReconnectPrompt('Phiên Chủ Tool vừa hết hạn (sang ngày mới). Hãy nhập lại Mã Bí Mật ở đây rồi bấm Cấp Quyền lại!');
                    window.showToast('🔒 Phiên Chủ Tool Cloud đã hết hạn — vui lòng nhập lại Mã Bí Mật ở khung bên phải!', 'error');
                    return;
                }

                if (res.ok && res.data?.ok) {
                    const lic = res.data.license;
                    document.getElementById('generatedLicenseOutput').value = lic.licenseKey;
                    document.getElementById('generatedLicenseSummary').textContent =
                        `☁️ Đã lưu trên Cloud Server • Gói ${lic.plan} (Tối đa ${lic.maxDevices} máy) • HSD: ${lic.formattedExpiry}`;
                    document.getElementById('generatedLicenseResultBox').classList.remove('hidden');
                    await loadAndRenderAdminLicenses();
                    window.showToast(`☁️ Đã cấp mã Cloud cho ${rawTarget} thành công!`, 'success');
                    return;
                }
                window.showToast(res.data?.reason || 'Lỗi tạo mã trên Cloud Server!', 'error');
                return;
            } catch (err) {
                window.showToast('Lỗi gọi Cloud Server: ' + err.message, 'error');
                return;
            }
        }

        await origGenerateUserLicenseKey();
        const vault = window.getCoreVault();
        const rec = vault.issuedLicenses.find(i => i.identifier === rawTarget);
        if (rec) {
            rec.maxDevices = maxDevices;
            rec.boundDevices = rec.boundDevices || [];
            window.saveCoreVault(vault);
        }
        loadAndRenderAdminLicenses();
    };

    window.renderIssuedLicensesList = function patchedRenderIssuedLicensesList() {
        loadAndRenderAdminLicenses();
    };

    // =========================================================================
    // 7. TIÊM GIAO DIỆN NÂNG CẤP GIAI ĐOẠN 2 VÀO BẢN CHÍNH (KHÔNG SỬA HTML GỐC)
    // =========================================================================
    function updateCloudStatusBadges() {
        const hasUrl = Boolean(getCloudApiUrl());
        const badge = document.getElementById('stage2CloudStatusPill');
        const settingsBadge = document.getElementById('stage2SettingsCloudBadge');
        const label = patchState.cloudOnline
            ? '🟢 Cloud Server: Đang bảo vệ'
            : hasUrl
            ? '🟠 Cloud Server: Chờ kết nối'
            : '🟡 Chế độ Nội Bộ (Chưa gắn Worker)';
        const cls = patchState.cloudOnline
            ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
            : 'bg-amber-500/20 text-amber-200 border-amber-500/40';

        if (badge) {
            badge.textContent = label;
            badge.className = `px-2 py-0.5 rounded-md text-[10px] font-bold border ${cls}`;
        }
        if (settingsBadge) {
            settingsBadge.textContent = label;
        }
    }

    function injectStage2UI() {
        const sidebarVer = document.querySelector('#appSidebar .bg-emerald-500\\/20');
        if (sidebarVer) sidebarVer.textContent = 'SAAS PRO v4.2 CLOUD';

        const sidebarFooter = document.querySelector('#appSidebar .border-t.border-slate-800\\/80');
        if (sidebarFooter && !document.getElementById('stage2SidebarDeviceCard')) {
            const card = document.createElement('div');
            card.id = 'stage2SidebarDeviceCard';
            card.className = 'p-2.5 rounded-xl bg-slate-900/90 border border-slate-800 space-y-1.5';
            card.innerHTML = `
                <div class="flex items-center justify-between text-[10px]">
                    <span class="text-slate-400 font-semibold">Mã máy (HWID):</span>
                    <button type="button" id="stage2CopyHwidSidebarBtn" class="text-blue-400 hover:text-blue-300 font-bold">Copy</button>
                </div>
                <div id="stage2SidebarHwidVal" class="text-[11px] font-mono font-bold text-emerald-300 truncate">${patchState.deviceId}</div>
                <div id="stage2CloudStatusPill" class="px-2 py-0.5 rounded-md text-[10px] font-bold border bg-amber-500/20 text-amber-200 border-amber-500/40 text-center"></div>
            `;
            sidebarFooter.prepend(card);
            card.querySelector('#stage2CopyHwidSidebarBtn').onclick = () => window.copyRawText(patchState.deviceId, `Đã copy Mã Thiết Bị: ${patchState.deviceId}`);
        }

        const expBadge = document.getElementById('licenseExpiryBadge');
        if (expBadge && !document.getElementById('stage2PlanBadge')) {
            const pBadge = document.createElement('span');
            pBadge.id = 'stage2PlanBadge';
            pBadge.className = 'hidden inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-extrabold border';
            expBadge.parentNode.insertBefore(pBadge, expBadge);
        }

        const authForm = document.getElementById('userAuthForm');
        if (authForm && !document.getElementById('stage2AuthDeviceBanner')) {
            const devBanner = document.createElement('div');
            devBanner.id = 'stage2AuthDeviceBanner';
            devBanner.className = 'px-3 py-2 rounded-xl bg-slate-100 border border-slate-200 flex items-center justify-between text-[11px]';
            devBanner.innerHTML = `
                <span class="text-slate-600">Mã thiết bị: <strong id="stage2AuthHwidVal" class="font-mono text-slate-900">${patchState.deviceId}</strong></span>
                <button type="button" id="stage2CopyHwidAuthBtn" class="px-2 py-0.5 rounded bg-white border border-slate-300 text-blue-700 font-bold hover:bg-blue-50">Copy</button>
            `;
            authForm.appendChild(devBanner);
            devBanner.querySelector('#stage2CopyHwidAuthBtn').onclick = () => window.copyRawText(patchState.deviceId, 'Đã copy Mã Thiết Bị!');
        }

        const planSelect = document.getElementById('adminTargetPlanSelect');
        if (planSelect && !document.getElementById('stage2MaxDevicesWrapper')) {
            const wrap = document.createElement('div');
            wrap.id = 'stage2MaxDevicesWrapper';
            wrap.className = 'grid grid-cols-2 gap-2';
            wrap.innerHTML = `
                <div>
                    <label class="block text-xs font-semibold text-slate-700 mb-1">Giới hạn thiết bị (HWID)</label>
                    <select id="stage2MaxDevicesSelect" class="w-full px-3 py-2 text-xs font-bold bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500">
                        <option value="1">1 Máy tính (Starter)</option>
                        <option value="2" selected>2 Máy tính (Pro)</option>
                        <option value="5">5 Máy tính (Agency)</option>
                        <option value="99">Không giới hạn</option>
                    </select>
                </div>
                <div class="flex flex-col justify-end">
                    <button type="button" onclick="window.renderIssuedLicensesList()" class="w-full py-2 px-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition">
                        🔄 Đồng bộ Cloud
                    </button>
                </div>
            `;
            planSelect.closest('.grid').insertAdjacentElement('afterend', wrap);
            planSelect.addEventListener('change', () => {
                const devSel = document.getElementById('stage2MaxDevicesSelect');
                if (!devSel) return;
                if (planSelect.value === 'Starter') devSel.value = '1';
                else if (planSelect.value === 'Pro') devSel.value = '2';
                else if (planSelect.value === 'Agency') devSel.value = '5';
            });
        }

        const settingsSection = document.getElementById('view-settings');
        if (settingsSection && !document.getElementById('stage2CloudSettingsCard')) {
            const cloudCard = document.createElement('div');
            cloudCard.id = 'stage2CloudSettingsCard';
            cloudCard.className = 'bg-slate-950 text-slate-100 rounded-2xl border border-slate-800 p-5 shadow-sm space-y-4';
            cloudCard.innerHTML = `
                <div class="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
                    <div>
                        <h3 class="text-sm font-extrabold text-white">☁️ Giai Đoạn 2: Máy Chủ Bản Quyền Cloud (Cloudflare Workers)</h3>
                        <p class="text-xs text-slate-400">Giấu 100% mã bí mật trên máy chủ • Khóa HWID • Thu hồi & gia hạn khách từ xa tức thì</p>
                    </div>
                    <span id="stage2SettingsCloudBadge" class="px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-500/20 text-amber-300 border border-amber-400/40"></span>
                </div>
                <div class="grid grid-cols-1 lg:grid-cols-12 gap-4 items-end">
                    <div class="lg:col-span-8">
                        <label class="block text-xs font-semibold text-slate-300 mb-1.5">Đường dẫn Cloudflare Worker API (Backend bản quyền)</label>
                        <input type="url" id="stage2CloudUrlInput" placeholder="https://ngoquocworkersdev.tommynguyen1557.workers.dev"
                            class="w-full px-3.5 py-2.5 text-xs font-mono bg-slate-900 text-white border border-slate-700 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-500">
                    </div>
                    <div class="lg:col-span-4 flex gap-2">
                        <button type="button" id="stage2SaveCloudUrlBtn" class="flex-1 py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-extrabold transition">
                            💾 Lưu & Kết Nối
                        </button>
                        <button type="button" id="stage2ClearCloudUrlBtn" class="py-2.5 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold border border-slate-700 transition">
                            Gỡ
                        </button>
                    </div>
                </div>
                <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 text-xs">
                    <div class="p-3 rounded-xl bg-slate-900 border border-slate-800">
                        <div class="font-extrabold text-slate-200">Gói Starter</div>
                        <div class="text-[11px] text-slate-400 mt-1">• Tối đa 10 nhóm / chiến dịch<br>• Khóa cứng 1 máy tính (HWID)<br>• Đăng bài & Seeding chu kỳ phút</div>
                    </div>
                    <div class="p-3 rounded-xl bg-blue-950/60 border border-blue-800/70">
                        <div class="font-extrabold text-blue-300">Gói Pro (Phổ biến)</div>
                        <div class="text-[11px] text-slate-300 mt-1">• Tối đa 50 nhóm / chiến dịch<br>• Tối đa 2 máy tính (HWID)<br>• Mở Khung giờ vàng & Anti-Shadowban</div>
                    </div>
                    <div class="p-3 rounded-xl bg-purple-950/60 border border-purple-800/70">
                        <div class="font-extrabold text-purple-300">Gói Agency / Đội nhóm</div>
                        <div class="text-[11px] text-slate-300 mt-1">• Không giới hạn số lượng nhóm<br>• Tối đa 5 máy tính (HWID)<br>• Mở toàn quyền White-Label riêng</div>
                    </div>
                </div>
            `;
            settingsSection.prepend(cloudCard);

            const urlIn = document.getElementById('stage2CloudUrlInput');
            urlIn.value = getCloudApiUrl();
            document.getElementById('stage2SaveCloudUrlBtn').onclick = async () => {
                saveCloudApiUrl(urlIn.value);
                await checkCloudServerHealth(true);
            };
            document.getElementById('stage2ClearCloudUrlBtn').onclick = () => {
                urlIn.value = '';
                saveCloudApiUrl('');
                patchState.cloudOnline = false;
                updateCloudStatusBadges();
                window.showToast('Đã chuyển về chế độ Nội Bộ Nâng Cao.', 'info');
            };
        }

        const wlBrandInput = document.getElementById('wlBrandNameInput');
        if (wlBrandInput && !document.getElementById('stage2WhiteLabelLockBanner')) {
            const banner = document.createElement('div');
            banner.id = 'stage2WhiteLabelLockBanner';
            banner.className = 'hidden p-2.5 rounded-xl bg-purple-50 border border-purple-200 text-[11px] font-semibold text-purple-800';
            banner.textContent = '🔒 Tính năng đổi thương hiệu White-Label chỉ mở khóa cho Gói Agency hoặc Chủ sở hữu.';
            wlBrandInput.closest('.space-y-3').prepend(banner);
        }

        updateCloudStatusBadges();
        refreshPlanBadgeUI();
    }

    // =========================================================================
    // 8. KHỞI CHẠY BẢN VÁ KHI BẢN CHÍNH SẴN SÀNG
    // =========================================================================
    async function bootstrapStage2Patch() {
        patchState.deviceId = await computeDeviceHWID();
        patchState.cloudUrl = getCloudApiUrl();

        injectStage2UI();

        const hwidSide = document.getElementById('stage2SidebarHwidVal');
        const hwidAuth = document.getElementById('stage2AuthHwidVal');
        if (hwidSide) hwidSide.textContent = patchState.deviceId;
        if (hwidAuth) hwidAuth.textContent = patchState.deviceId;

        if (patchState.cloudUrl) {
            await checkCloudServerHealth(false);
        }

        refreshPlanBadgeUI();
        startRemoteHeartbeat();

        if (typeof window.addLog === 'function') {
            window.addLog(`[Bản Vá ${PATCH_VERSION}] Đã nạp thành công • Mã thiết bị: ${patchState.deviceId} • Chế độ: ${patchState.cloudUrl ? 'Cloud Server' : 'Nội bộ Nâng cao'}.`, 'success');
        }
    }

    if (document.readyState === 'loading') {
        window.addEventListener('DOMContentLoaded', () => setTimeout(bootstrapStage2Patch, 150));
    } else {
        setTimeout(bootstrapStage2Patch, 150);
    }
})();
