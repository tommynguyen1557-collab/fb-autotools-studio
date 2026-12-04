/**
 * ============================================================================
 * AI FB GROUP STUDIO — BẢN VÁ NÂNG CẤP GIAI ĐOẠN 2 (v4.2 CLOUD SECURITY)
 * ----------------------------------------------------------------------------
 * Cơ chế: Bản vá nhẹ (Plug-in Patch) chạy phủ trên bản chính `saas_pro_v4.html`
 * Không làm thay đổi hay ảnh hưởng mã nguồn cốt lõi của bản gốc.
 *
 * Tính năng nâng cấp trong Giai đoạn 2:
 *  1. Kết nối Cloud License Server (Cloudflare Workers + KV) giấu mật khẩu &
 *     khóa ký trên máy chủ (chống soi F12 / chống crack).
 *  2. Khóa theo thiết bị (Device Binding / HWID): Giới hạn 1-5 máy/key.
 *  3. Thu hồi & Gia hạn tức thì từ xa (Heartbeat kiểm tra ngầm mỗi 2 phút).
 *  4. Phân tầng gói cước thương mại thực tế (Starter / Pro / Agency):
 *     - Starter: Tối đa 10 nhóm, 1 máy, chu kỳ phút (khóa Giờ vàng & White-Label).
 *     - Pro:     Tối đa 50 nhóm, 2 máy, mở Khung giờ vàng & Anti-Shadowban.
 *     - Agency:  Không giới hạn nhóm, 5 máy, mở toàn bộ + White-Label riêng.
 *  5. Chế độ Lai (Hybrid): Chạy Cloud 100% khi có URL Server, hoặc tự động
 *     kích hoạt chế độ kiểm thử nội bộ nâng cao (có HWID + Khóa gói + Thu hồi)
 *     khi chưa gắn Cloudflare Worker.
 * ============================================================================
 */
(function initStage2CommercialPatch() {
    'use strict';

    // =========================================================================
    // ĐÃ GẮN SẴN LINK CLOUDFLARE WORKER CỦA BẠN (MỌI KHÁCH MỞ WEB TỰ NỐI CLOUD)
    // =========================================================================
    const DEFAULT_CLOUD_API_URL = 'https://ngoquocworkersdev.tommynguyen1557.workers.dev';

    const PATCH_VERSION = 'v4.2 Cloud Security';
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
                ctx.textBaseline = 'top
