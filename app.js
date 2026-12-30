/**
 * 劍靈：革命 靈石追蹤器
 * Soulstone Tracker for Blade & Soul Revolution
 */

// ==============================================================================
// 靈石重生時間核心邏輯 (Core Spawn Logic) - 終極實機確認版
// ==============================================================================
// [基本參數]
// 1. 靈石出現後，會存在 20 分鐘 (DESPAWN_WINDOW)。
// 2. 全部預設都以「撿完」為基準，從「出生」到「下次出生」的完整大循環改為 **120 分鐘** (DEFAULT_INTERVAL)。
//    => 所以靈石自然消失後，畫面的倒數計時會從 **100 分鐘** 開始倒數！
//       (20分存在 + 100分等待 = 120 分鐘)
// ==============================================================================

// ================================
// Configuration
// ================================

// Determine Server / Mode from Path (allow asia1, ct1, and blood)
const ALLOWED_SERVERS = ['asia1', 'ct1', 'blood'];

function getServerFromPath() {
    const path = window.location.pathname.replace(/\/+$/, '').substring(1).toLowerCase();
    
    // 沒有輸入後綴，或不在允許清單內 → 404
    if (!path || !ALLOWED_SERVERS.includes(path)) {
        document.body.innerHTML = '<div style="display:flex; height:100vh; align-items:center; justify-content:center; flex-direction:column; color:white;"><h1 style="font-size:3rem; margin:0;">404</h1><p>Server Not Found / 找不到伺服器</p></div>';
        throw new Error('Invalid server');
    }
    
    return path;
}
const currentServer = getServerFromPath();
const isBloodMode = currentServer === 'blood';
const currentServerLabel = currentServer === 'ct1' ? 'CT 1' : (isBloodMode ? '血風高原' : 'Asia 1');

const CONFIG = {
    // Default spawn interval: Soulstone = 140m (20m alive + 120m wait), Blood Boss = 200m (20m alive + 180m wait)
    DEFAULT_INTERVAL: (isBloodMode ? 200 : 140) * 60 * 1000,
    // When collected / boss killed: Soulstone = 120 min, Blood Boss = 180 min (3 hours)
    COLLECTED_INTERVAL: (isBloodMode ? 180 : 120) * 60 * 1000,
    // Warning time: 10 minutes before spawn (UI color change)
    WARNING_BEFORE: 10 * 60 * 1000,
    // Danger time: 1 minute before spawn (UI color change)
    DANGER_BEFORE: 1 * 60 * 1000,
    // Default alarm time before spawn (user-customizable, stored in localStorage)
    ALARM_BEFORE_OPTIONS: [1, 3, 5], // available options in minutes
    get ALARM_BEFORE() {
        const saved = parseInt(localStorage.getItem('soulstone-alarm-minutes'), 10);
        return (saved && CONFIG.ALARM_BEFORE_OPTIONS.includes(saved) ? saved : 3) * 60 * 1000;
    },
    // Supabase config (loaded from Cloudflare Pages via window.APP_CONFIG)
    SUPABASE_URL: window.APP_CONFIG?.SUPABASE_URL || '',
    SUPABASE_KEY: window.APP_CONFIG?.SUPABASE_KEY || '',
    // Despawn window: 20 minutes after spawn
    DESPAWN_WINDOW: 20 * 60 * 1000,
    // 快捷列「已死掉」按鈕的可點擊時段（以「這一輪的出現時間」為準）
    // 前 3 分鐘：容忍「王即將出現」的時間誤差
    // 後 20 分鐘：等於 BOSS 的存活窗（DESPAWN_WINDOW），畫面顯示「出現中」時一定點得動
    QUICK_CLICK_BEFORE: 3 * 60 * 1000,
    // Map definitions
    MAPS: isBloodMode ? [
        // 左側：血風高原 (5分流)
        { id: 'bloodwind-ch1', dbId: 'blood_bloodwind-ch1', server: 'blood', board: 'highland', name: '血風高原', region: 'highland', channel: 1, icon: '👹' },
        { id: 'bloodwind-ch2', dbId: 'blood_bloodwind-ch2', server: 'blood', board: 'highland', name: '血風高原', region: 'highland', channel: 2, icon: '👹' },
        { id: 'bloodwind-ch3', dbId: 'blood_bloodwind-ch3', server: 'blood', board: 'highland', name: '血風高原', region: 'highland', channel: 3, icon: '👹' },
        { id: 'bloodwind-ch4', dbId: 'blood_bloodwind-ch4', server: 'blood', board: 'highland', name: '血風高原', region: 'highland', channel: 4, icon: '👹' },
        { id: 'bloodwind-ch5', dbId: 'blood_bloodwind-ch5', server: 'blood', board: 'highland', name: '血風高原', region: 'highland', channel: 5, icon: '👹' },
        // 右側：血風平原 繁體1 (2分流)
        { id: 'bloodplain-ch1', dbId: 'ct1_bloodplain-ch1', server: 'ct1', board: 'plain-tw', name: '血風平原', region: 'plain', channel: 1, icon: '⚔️' },
        { id: 'bloodplain-ch2', dbId: 'ct1_bloodplain-ch2', server: 'ct1', board: 'plain-tw', name: '血風平原', region: 'plain', channel: 2, icon: '⚔️' },
        // 右側：血風平原 ASIA1 (2分流)
        { id: 'bloodplain-ch1-asia', dbId: 'asia1_bloodplain-ch1', server: 'asia1', board: 'plain-asia', name: '血風平原', region: 'plain', channel: 1, icon: '⚔️' },
        { id: 'bloodplain-ch2-asia', dbId: 'asia1_bloodplain-ch2', server: 'asia1', board: 'plain-asia', name: '血風平原', region: 'plain', channel: 2, icon: '⚔️' }
    ] : [
        // Top row: Ch.1
        { id: 'spirit-stone-valley-ch1', name: '靈石谷', channel: 1, icon: '🏔️' },
        { id: 'yu-hwang-fortress-ch1',   name: '玉皇要塞', channel: 1, icon: '🏯' },
        { id: 'blood-ruffian-base-ch1',  name: '糾土地帶', channel: 1, icon: '🩸' },
        { id: 'red-dragon-forge-ch1',    name: '赤龍火山', channel: 1, icon: '🌋' },
        // Bottom row: Ch.2
        { id: 'spirit-stone-valley-ch2', name: '靈石谷', channel: 2, icon: '🏔️' },
        { id: 'yu-hwang-fortress-ch2',   name: '玉皇要塞', channel: 2, icon: '🏯' },
        { id: 'blood-ruffian-base-ch2',  name: '糾土地帶', channel: 2, icon: '🩸' },
        { id: 'red-dragon-forge-ch2',    name: '赤龍火山', channel: 2, icon: '🌋' }
    ]
};

// ================================
// State Management
// ================================

// 停用狀態的設定列：存在 soulstone_timers，spawn_minutes 存放「被停用的分流編號」
// blood 模式完全不會使用 spawn_minutes 欄位，因此借用它來存停用清單（每個 board 一列）
const CHANNEL_SETTINGS_ROWS = {
    'highland': 'settings_blood_highland',
    'plain-tw': 'settings_blood_plain_tw',
    'plain-asia': 'settings_blood_plain_asia'
};

const I18N = {
    'zh': {
        'title': isBloodMode ? '血風高原 & 平原 BOSS 追蹤器' : '靈石追蹤器',
        'subtitle': isBloodMode ? '劍靈：革命 · 掌握血風高原(5分流)與血風平原(2分流) BOSS 重生動向' : '劍靈：革命 · 及時掌握靈石動向',
        'nowTime': '現在時間',
        'nextSpawn': '預計出現時間',
        'nextWave': '下波預計時間',
        'remaining': '距離出現還有',
        'pending': '等待出現中',
        'active': isBloodMode ? '出現中' : '靈石出現中',
        'spawning': isBloodMode ? '出現中' : '靈石出現中',
        'despawning': isBloodMode ? '出現狀態倒數' : '本波消失倒數',
        'statusUpcoming': '即將出現',
        'collected': isBloodMode ? '已死掉' : '手動撿完靈石',
        'notCollected': isBloodMode ? '等待出現' : '靈石自動消失',
        'btnSpawned': isBloodMode ? 'BOSS 已出現' : '已出現靈石',
        'btnUpcoming': isBloodMode ? '即將出現 (10分)' : '即將出現靈石',
        'btnCollected': isBloodMode ? '已死掉 (重置3小時)' : '已撿完',
        'editTimeHint': '點擊手動編輯出現時間',
        'btnSaveTime': '儲存',
        'btnCancelEdit': '取消',
        'unitMin': '分',
        'unitSec': '秒',
        'qkLabel': (n) => `血風${n}`,
        'qkPlainLabel': (n) => `平原${n}`,
        'qkStateWaiting': '等待設定',
        'qkStateWaitingBoss': '等待中',
        'qkStateUpcoming': '即將出現',
        'qkStateActive': '出現中',
        'qkStateDead': '已死掉',
        'qkStateWaitFirst': (...args) => `先點${args[0]}`,
        'qkHintLive': '點擊標記此分流 BOSS 已死掉（下次出現 = 當下 + 3 小時）',
        'qkHintWaitFirst': (...args) => `多個分流同時亮起時，請先點擊較早出現的「${args[0]}」`,
        'qkMsgWaitFirst': (...args) => `先點${args[0]}`,
        'qkHintIdle': 'BOSS 出現前 3 分鐘 ~ 出現後 20 分鐘才能點擊',
        'qkHintWait': (...args) => `距離可點擊還有 ${args[0]}`,
        'qkWaitText': (m) => m < 60 ? `${m} 分鐘` : (m < 1440 ? `${Math.floor(m / 60)} 小時` : `${Math.floor(m / 1440)} 天`),
        'qkWaitTextShort': (m) => m < 60 ? `${m} 分` : (m < 1440 ? `${Math.floor(m / 60)} 時` : `${Math.floor(m / 1440)} 天`),
        'qkMsgEarly': (...args) => `還差 ${args[0]}`,
        'qkMsgLate': '已過時段',
        'qkMsgNoTime': '未設定',
        'qkHintDead': '此分流 BOSS 已死掉，等待下一次出現',
        'qkStateDisabled': '已停用',
        'qkHintDisabled': '此分流已停用，點擊不會更新時間',
        'btnDisableChannel': '停用',
        'btnPinChannel': '固定',
        'btnUnpinChannel': '取消固定',
        'btnAdjusting': '調整中',
        'pinHint': '固定後此分流固定在此位置，不再自動換位',
        'unpinHint': '取消固定，恢復依時間自動排序',
        'adjustingHint': '微調中：此分流已暫時固定並高亮，停止操作 10 秒後自動解除',
        'btnEnableChannel': '啟用',
        'statusDisabled': '已停用',
        'toggleDisableHint': '停用後此分流固定排在最下面',
        'toggleEnableHint': '啟用後恢復依時間排序',
        'toggleSaveFailed': '停用狀態儲存失敗，請稍後再試一次',
        'btnBoardMuteOff': '🔔 提醒中',
        'btnBoardMuteOn': '🔕 已靜音',
        'boardMuteHintOff': '點擊關閉此伺服器平原的聲音與畫面提醒（僅自己網頁關閉，不影響其他人）',
        'boardMuteHintOn': '已關閉此伺服器平原的聲音與畫面提醒（點擊重新開啟）',
        'bloodBannerTitle': '血風高原 BOSS (5分流)',
        'bloodBannerDesc': '死掉後 3 小時（180 分鐘）再次出現 · 即將出現預告 10 分鐘',
        'bloodPlainBannerTitle': '血風平原 BOSS (2分流)',
        'bloodPlainBannerDesc': '死掉後 3 小時（180 分鐘）再次出現 · 即將出現預告 10 分鐘',
        // maps
        'spirit-stone-valley-ch1': '靈石谷 Ch.1',
        'spirit-stone-valley-ch2': '靈石谷 Ch.2',
        'yu-hwang-fortress-ch1': '玉皇要塞 Ch.1',
        'yu-hwang-fortress-ch2': '玉皇要塞 Ch.2',
        'blood-ruffian-base-ch1': '糾土地帶 Ch.1',
        'blood-ruffian-base-ch2': '糾土地帶 Ch.2',
        'red-dragon-forge-ch1': '赤龍火山 Ch.1',
        'red-dragon-forge-ch2': '赤龍火山 Ch.2',
        'bloodwind-ch1': '血風高原',
        'bloodwind-ch2': '血風高原',
        'bloodwind-ch3': '血風高原',
        'bloodwind-ch4': '血風高原',
        'bloodwind-ch5': '血風高原',
        'bloodplain-ch1': '血風平原',
        'bloodplain-ch2': '血風平原',
        'bloodplain-ch1-asia': '血風平原',
        'bloodplain-ch2-asia': '血風平原',
        // toasts & modals
        'toastShorten': '✅ 採集完成！已縮短 20 分鐘',
        'toastCollected': isBloodMode ? '✅ 已紀錄擊殺！下輪出現時間：180 分鐘（3小時）後' : '✅ 採集完成！下輪出現時間：120 分鐘後',
        'toastAdjusted': '✅ 時間已微調',
        'toastReset': '🔔 校正完成：將出現在',
        // modal 1
        'modalSpawnedTitle': isBloodMode ? '確定 BOSS 已出現了嗎？' : '確定靈石已出現了嗎？',
        'modalSpawnedSub': (base, next) => `將從現在 <strong style="color:var(--accent-orange)">${base}</strong> 開始出現。<br>下輪出現時間設定為 <strong style="color:var(--accent-gold)">${next}</strong>。`,
        // modal 2
        'modalUpcomingTitle': '確定出現即將出現的預告再點此按鈕？',
        'modalUpcomingSub': '將自動設定為 **10分鐘後** 出現，並開始倒數計時。確認執行嗎？',
        // toggle
        'langToggle': 'English',
        'modalConfirm': '確定',
        'modalCancel': '取消',
        'statusWaiting': '等待設定',
        'globalStatusFormat': (active, warning) => `目前狀態：${active} 個已設定，${warning} 個即將出現`,
        'lastUpdated': '最後同步：',
        'alarmOn': '警報開啟',
        'alarmOff': '警報已關閉',
        'alarmSetting': (min) => `提前 ${min} 分鐘提醒`
    },
    'en': {
        'title': isBloodMode ? 'Bloodstorm Boss Tracker' : 'Soulstone Tracker',
        'subtitle': isBloodMode ? 'B&S Revolution · Bloodstorm Highlands 5-Ch Boss Timer' : 'B&S Revolution · Realtime Tracker',
        'nowTime': 'Now',
        'nextSpawn': 'Next Spawn',
        'nextWave': 'Next Wave',
        'remaining': 'Spawns In',
        'pending': 'Pending',
        'active': isBloodMode ? 'Active' : 'Active',
        'spawning': isBloodMode ? 'Active' : 'Active',
        'despawning': 'Despawns In',
        'statusUpcoming': 'Upcoming',
        'collected': isBloodMode ? 'Dead' : 'Manually Collected',
        'notCollected': isBloodMode ? 'Waiting' : 'Auto Despawned',
        'btnSpawned': isBloodMode ? 'Boss Spawned' : 'Spawned',
        'btnUpcoming': isBloodMode ? 'Upcoming (10m)' : 'Upcoming',
        'btnCollected': isBloodMode ? 'Boss Killed (3h)' : 'Collected',
        'editTimeHint': 'Click to edit spawn time',
        'btnSaveTime': 'Save',
        'btnCancelEdit': 'Cancel',
        'unitMin': 'min',
        'unitSec': 'sec',
        'qkLabel': (n) => `BH${n}`,
        'qkPlainLabel': (n) => `BP${n}`,
        'qkStateWaiting': 'Pending',
        'qkStateWaitingBoss': 'Waiting',
        'qkStateUpcoming': 'Upcoming',
        'qkStateActive': 'Active',
        'qkStateDead': 'Dead',
        'qkStateWaitFirst': (...args) => `Tap ${args[0]}`,
        'qkHintLive': 'Click to mark this channel as killed (next spawn = now + 3 hours)',
        'qkHintWaitFirst': (...args) => `Multiple channels active: tap earlier channel "${args[0]}" first`,
        'qkMsgWaitFirst': (...args) => `Tap ${args[0]}`,
        'qkHintIdle': 'Clickable from 3 minutes before to 20 minutes after the boss spawns',
        'qkHintWait': (...args) => `Clickable in ${args[0]}`,
        'qkWaitText': (m) => m < 60 ? `${m} min` : (m < 1440 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} d`),
        'qkWaitTextShort': (m) => m < 60 ? `${m}m` : (m < 1440 ? `${Math.floor(m / 60)}h` : `${Math.floor(m / 1440)}d`),
        'qkMsgEarly': (...args) => `Wait ${args[0]}`,
        'qkMsgLate': 'Missed',
        'qkMsgNoTime': 'No time',
        'qkHintDead': 'Boss already dead, waiting for the next spawn',
        'qkStateDisabled': 'Disabled',
        'qkHintDisabled': 'This channel is disabled - clicking will not update the time',
        'btnDisableChannel': 'Disable',
        'btnPinChannel': 'Pin',
        'btnUnpinChannel': 'Unpin',
        'btnAdjusting': 'Editing',
        'pinHint': 'Pinned channels keep their position and no longer auto-reorder',
        'unpinHint': 'Unpin to resume sorting by time',
        'adjustingHint': 'Editing: this channel is temporarily pinned and highlighted, released after 10s idle',
        'btnEnableChannel': 'Enable',
        'statusDisabled': 'Disabled',
        'toggleDisableHint': 'Disabled channels are pinned to the bottom',
        'toggleEnableHint': 'Enable to resume sorting by time',
        'toggleSaveFailed': 'Failed to save the disabled state, please try again',
        'btnBoardMuteOff': '🔔 Alerts ON',
        'btnBoardMuteOn': '🔕 Muted',
        'boardMuteHintOff': 'Click to mute sound & visual alerts for this server board (only affects your browser)',
        'boardMuteHintOn': 'Sound & visual alerts muted for this server board (click to unmute)',
        'bloodBannerTitle': 'Bloodstorm Highlands BOSS (5 Ch)',
        'bloodBannerDesc': 'Respawns 3 hours (180m) after death · 10m upcoming warning',
        'bloodPlainBannerTitle': 'Bloodstorm Plains BOSS (2 Ch)',
        'bloodPlainBannerDesc': 'Respawns 3 hours (180m) after death · 10m upcoming warning',
        // maps
        'spirit-stone-valley-ch1': 'Spirit Stone Valley Ch.1',
        'spirit-stone-valley-ch2': 'Spirit Stone Valley Ch.2',
        'yu-hwang-fortress-ch1': 'Yu Hwang Fortress Ch.1',
        'yu-hwang-fortress-ch2': 'Yu Hwang Fortress Ch.2',
        'blood-ruffian-base-ch1': 'Blood Ruffian Base Ch.1',
        'blood-ruffian-base-ch2': 'Blood Ruffian Base Ch.2',
        'red-dragon-forge-ch1': 'Red Dragon Forge Ch.1',
        'red-dragon-forge-ch2': 'Red Dragon Forge Ch.2',
        'bloodwind-ch1': 'Bloodstorm Highlands',
        'bloodwind-ch2': 'Bloodstorm Highlands',
        'bloodwind-ch3': 'Bloodstorm Highlands',
        'bloodwind-ch4': 'Bloodstorm Highlands',
        'bloodwind-ch5': 'Bloodstorm Highlands',
        'bloodplain-ch1': 'Bloodstorm Plains',
        'bloodplain-ch2': 'Bloodstorm Plains',
        'bloodplain-ch1-asia': 'Bloodstorm Plains',
        'bloodplain-ch2-asia': 'Bloodstorm Plains',
        // toasts & modals
        'toastShorten': '✅ Collected! Timer shortened by 20m',
        'toastCollected': isBloodMode ? '✅ Boss Killed! Next spawn in 180m (3h)' : '✅ Collected! Next spawn in 120m',
        'toastAdjusted': '✅ Time adjusted',
        'toastReset': '🔔 Calibrated! Next spawn at',
        // modal 1
        'modalSpawnedTitle': isBloodMode ? 'Confirm Boss spawned?' : 'Confirm Soulstone spawned?',
        'modalSpawnedSub': (base, next) => `Spawning starting from <strong style="color:var(--accent-orange)">${base}</strong>.<br>Next spawn scheduled for <strong style="color:var(--accent-gold)">${next}</strong>.`,
        // modal 2
        'modalUpcomingTitle': 'Confirm upcoming warning?',
        'modalUpcomingSub': 'This will set the spawn time to exactly **10 minutes from now**. Confirm?',
        'langToggle': '繁體中文',
        'modalConfirm': 'Confirm',
        'modalCancel': 'Cancel',
        'statusWaiting': 'Pending',
        'globalStatusFormat': (active, warning) => `Status: ${active} active, ${warning} upcoming`,
        'lastUpdated': 'Last sync: ',
        'alarmOn': 'Alarm ON',
        'alarmOff': 'Alarm OFF',
        'alarmSetting': (min) => `Alert ${min}m before`
    }
};

let currentLang = localStorage.getItem('soulstone-lang') || 'zh';

function t(key, ...args) {
    const text = I18N[currentLang][key];
    if (typeof text === 'function') {
        return text(...args);
    }
    return text !== undefined ? text : key;
}

class SoulstoneTracker {
    constructor() {
        this.state = {};
        // 資料庫記錄的「原始」出現時間（不會被顯示層的自動外推改寫）
        // 快捷列判斷「現在能不能點」時用它當錨點
        this.rawNextSpawn = {};
        this.supabase = null;
        this.realtimeChannel = null;
        this.updateIntervals = {};
        this.alarmEnabled = localStorage.getItem('soulstone-alarm-enabled') === 'true';
        this.alarmMinutes = parseInt(localStorage.getItem('soulstone-alarm-minutes'), 10) || 3;
        this.alarmState = {}; // 紀錄「提前警報」已經響過的 mapId
        this.spawnAlarmState = {}; // 紀錄「已出現」音效已經響過的 mapId
        this.lastRemaining = {}; // 紀錄上一次的倒數時間，用來精準判斷跨越時間點
        this.serverTimeOffset = 0; // 伺服器與本地時間的毫秒差 (Supabase - Local)
        this.lastSyncTime = null;
        this.currentTimeZone = localStorage.getItem('soulstone-timezone') || 'Asia/Taipei';
        // 被停用的分流：board → Set(分流編號)
        this.disabledChannels = {};
        Object.keys(CHANNEL_SETTINGS_ROWS).forEach(board => this.disabledChannels[board] = new Set());

        // 被「固定」的分流（固定位置、不再自動換位）— 每人自己的版面偏好，存在 localStorage
        try {
            this.pinnedChannels = new Set(JSON.parse(localStorage.getItem('soulstone-pinned-channels') || '[]'));
        } catch (e) {
            this.pinnedChannels = new Set();
        }

        // 被「靜音 / 關閉提醒」的平原伺服器 board（如 plain-tw / plain-asia）— 僅存在個人 localStorage，不影響其他人
        try {
            this.mutedBoards = new Set(JSON.parse(localStorage.getItem('soulstone-muted-boards') || '[]'));
        } catch (e) {
            this.mutedBoards = new Set();
        }

        // 正在微調的分流：暫時固定並高亮，避免調整途中卡片換位導致按錯分流
        this.adjustingMapId = null;
        this.adjustingUntil = 0;
        this.ADJUST_PIN_DURATION = 10000; // 停止操作 10 秒後自動解除固定

        // Audio Context unlocker + Screen Wake Lock for mobile/tablet
        this.audioCtx = null;
        this.hasInteracted = false;
        this._audioBufferUnlocked = false;
        this.wakeLock = null;

        const onUserGesture = () => {
            this.ensureAudioUnlocked();
            this.requestWakeLock();
        };

        document.addEventListener('pointerdown', onUserGesture, { passive: true });
        document.addEventListener('touchstart', onUserGesture, { passive: true });
        document.addEventListener('click', onUserGesture, { passive: true });
        document.addEventListener('keydown', onUserGesture);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') {
                if (this.audioCtx && this.audioCtx.state !== 'running') {
                    this.audioCtx.resume().catch(() => {});
                }
                this.requestWakeLock();
            }
        });

        this.requestWakeLock();
        this.init();
    }

    /**
     * 本地 map id → 資料庫 map_id
     * 血風模式的平原分流分屬不同伺服器（繁體1 / ASIA1），前綴不同
     */
    getServerMapId(localMapId) {
        const map = CONFIG.MAPS.find(m => m.id === localMapId);
        return map && map.dbId ? map.dbId : `${currentServer}_${localMapId}`;
    }

    /**
     * 資料庫 map_id → 本地 map id（找不到回傳 null）
     */
    getLocalMapId(serverMapId) {
        const map = CONFIG.MAPS.find(m => m.dbId === serverMapId);
        if (map) return map.id;

        const prefix = `${currentServer}_`;
        return serverMapId.startsWith(prefix) ? serverMapId.slice(prefix.length) : null;
    }

    async init() {
        // Initialize maps state
        CONFIG.MAPS.forEach(map => {
            this.state[map.id] = {
                nextSpawn: null,
                lastUpdated: null,
                collectedUsed: false,
                baseTime: null    // 靈石真正出現的時間（用於消失倒數，不受微調影響）
            };
        });

        // Generate cards dynamically from CONFIG
        this.generateCards();

        // Try to initialize Supabase
        this.initSupabase();

        // Setup event listeners
        this.setupEventListeners();

        // Start update loop
        this.startUpdateLoop();

        // 切回分頁／斷線時立即同步
        this.setupResumeHandlers();

        // 右上角台灣目前時間（含秒數）
        this.startClock();

        // Check notification permission
        this.checkNotificationPermission();
    }

    /**
     * 右上角台灣目前時間（含秒數）
     * 使用校準後的伺服器時間，與畫面上的倒數一致
     */
    startClock() {
        this.updateClock();
        this.clockTimer = setInterval(() => this.updateClock(), 1000);
    }

    /**
     * 更新右上角時鐘：跟著目前選擇的時區顯示（含秒數）
     * 用瀏覽器本地時間 → 與使用者電腦的時鐘一致
     */
    updateClock() {
        const el = document.getElementById('tw-clock');
        if (!el) return;

        el.textContent = new Date().toLocaleTimeString('zh-TW', {
                timeZone: this.currentTimeZone,
                hour12: false,
                hourCycle: 'h23',
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit'
            });

        // 提示文字標示目前時區
        const box = document.getElementById('header-clock');
        if (box) {
            const sel = document.getElementById('timezone-select');
            const opt = sel && sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '';
            box.title = opt ? `${t('nowTime')} · ${opt}` : t('nowTime');
        }
    }

    /**
     * 從 CONFIG.MAPS 動態產生卡片
     */
    generateCards() {
        const grid = document.querySelector('.maps-grid');
        if (!grid) return;
        grid.innerHTML = '';

        if (isBloodMode) {
            document.body.classList.add('blood-mode');
            grid.classList.add('blood-grid');

            const logoIcon = document.querySelector('.logo-icon');
            if (logoIcon) logoIcon.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c2.5 3.2 5 5.4 5 9a5 5 0 0 1-10 0c0-3.6 2.5-5.8 5-9Z" fill="rgba(255,107,53,0.22)"/><path d="M12 11c1.2 1.4 2 2.4 2 4a2 2 0 0 1-4 0c0-1.6.8-2.6 2-4Z"/><path d="M5 5l2.5 2.5M19 5l-2.5 2.5"/></svg>';

            // 左邊：血風高原 (5分流)
            const highlandBoard = document.createElement('div');
            highlandBoard.className = 'blood-hero-board highland-board';
            highlandBoard.innerHTML = `
                <div class="blood-hero-header">
                    <div class="blood-hero-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 2c2.5 3.2 5 5.4 5 9a5 5 0 0 1-10 0c0-3.6 2.5-5.8 5-9Z" fill="rgba(255,107,53,0.25)"/><path d="M12 11c1.2 1.4 2 2.4 2 4a2 2 0 0 1-4 0c0-1.6.8-2.6 2-4Z"/><path d="M5 5l2.5 2.5M19 5l-2.5 2.5"/></svg></div>
                    <div class="blood-hero-text">
                        <h2 class="blood-hero-title" data-i18n="bloodBannerTitle">血風高原 BOSS (5分流)</h2>
                        <p class="blood-hero-desc" data-i18n="bloodBannerDesc">死掉後 3 小時（180 分鐘）再次出現 · 即將出現預告 10 分鐘</p>
                    </div>
                </div>
                <div class="blood-quick-bar" id="highland-quick-bar"></div>
                <div class="blood-channels-container" id="highland-channels"></div>
            `;

            // 右邊：血風平原 — 繁體1 / ASIA1 各一份 (各 2分流)
            const plainBoards = document.createElement('div');
            plainBoards.className = 'plain-boards';

            const plainServers = [
                { id: 'plain-tw', containerId: 'plain-channels', tag: '繁體1', tagClass: 'server-tag-tw' },
                { id: 'plain-asia', containerId: 'plain-channels-asia', tag: 'ASIA1', tagClass: 'server-tag-asia' }
            ];

            plainServers.forEach(server => {
                const board = document.createElement('div');
                board.className = 'blood-hero-board plain-board';
                board.dataset.board = server.id;
                board.innerHTML = `
                    <div class="blood-hero-header">
                        <div class="blood-hero-icon plain-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="14.5 17.5 3 6 3 3 6 3 17.5 14.5"/><line x1="13" y1="19" x2="19" y2="13"/><line x1="16" y1="16" x2="20" y2="20"/><line x1="19" y1="21" x2="21" y2="19"/><polyline points="14.5 6.5 18 3 21 3 21 6 17.5 9.5"/><line x1="5" y1="14" x2="9" y2="18"/><line x1="7" y1="17" x2="4" y2="20"/><line x1="3" y1="19" x2="5" y2="21"/></svg></div>
                        <div class="blood-hero-text">
                            <h2 class="blood-hero-title" data-i18n="bloodPlainBannerTitle">血風平原 BOSS (2分流)</h2>
                        </div>
                        <div class="plain-header-actions">
                            <button type="button" class="board-mute-btn" data-board="${server.id}">🔔 提醒中</button>
                            <span class="server-tag ${server.tagClass}">${server.tag}</span>
                        </div>
                    </div>
                    <div class="blood-quick-bar plain-quick-bar" id="plain-quick-bar-${server.id}"></div>
                    <div class="blood-channels-container" id="${server.containerId}"></div>
                `;
                plainBoards.appendChild(board);
            });

            grid.appendChild(highlandBoard);
            grid.appendChild(plainBoards);

            const highlandContainer = highlandBoard.querySelector('#highland-channels');
            const plainContainer = plainBoards.querySelector('#plain-channels');
            const plainAsiaContainer = plainBoards.querySelector('#plain-channels-asia');

            // 快捷列：每個 board 一組（血風1~5 / 平原1~2），位置固定，不受下方卡片自動排序影響
            const createQuickBar = (barEl, maps, labelKey) => {
                if (!barEl) return;
                maps.forEach(map => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'quick-kill-btn qk-idle';
                    btn.dataset.map = map.id;
                    btn.dataset.channel = map.channel;
                    btn.dataset.labelKey = labelKey;
                    btn.innerHTML = `
                        <span class="qk-name">${t(labelKey, map.channel)}</span>
                        <span class="qk-state">${t('qkStateWaiting')}</span>
                    `;
                    barEl.appendChild(btn);
                });
            };

            createQuickBar(
                highlandBoard.querySelector('#highland-quick-bar'),
                CONFIG.MAPS.filter(map => map.board === 'highland'),
                'qkLabel'
            );
            plainServers.forEach(server => {
                createQuickBar(
                    plainBoards.querySelector(`#plain-quick-bar-${server.id}`),
                    CONFIG.MAPS.filter(map => map.board === server.id),
                    'qkPlainLabel'
                );
            });

            CONFIG.MAPS.forEach(map => {
                const isPlain = map.region === 'plain';
                const card = document.createElement('div');
                card.className = `map-card blood-channel-card ${isPlain ? 'plain-channel-card' : 'highland-channel-card'}`;
                card.id = `card-${map.id}`;
                card.dataset.map = map.id;
                card.innerHTML = `
                    <div class="card-header">
                        <div class="header-left-group">
                            <div class="map-icon blood-ch-badge ${isPlain ? 'plain-badge' : ''}">Ch.${map.channel}</div>
                            <h2 class="map-name" data-i18n="${map.id}">${map.name}</h2>
                        </div>
                        <div class="header-right-group">
                            <span class="map-status" id="status-${map.id}" data-i18n="statusWaiting">等待設定</span>
                            <button type="button" class="channel-pin-btn" data-map="${map.id}">固定</button>
                            <button type="button" class="channel-toggle-btn" data-map="${map.id}">停用</button>
                        </div>
                    </div>
                    <div class="timer-display" id="timer-${map.id}">
                        <div class="timer-row">
                            <span class="timer-label" data-i18n="nextSpawn">下次出現</span>
                            <div class="timer-value-container">
                                <span class="timer-value" id="next-${map.id}">--:--:--</span>
                                ${this.buildAdjustBtnsHtml(map.id)}
                                ${this.buildTimeEditorHtml(map.id)}
                            </div>
                        </div>
                        <div class="timer-row">
                            <span class="timer-label" id="timer-label-${map.id}" data-i18n="remaining">剩餘</span>
                            <span class="timer-countdown" id="countdown-${map.id}">--:--:--</span>
                        </div>
                    </div>
                `;
                if (map.board === 'plain-asia') {
                    plainAsiaContainer.appendChild(card);
                } else if (map.board === 'plain-tw') {
                    plainContainer.appendChild(card);
                } else {
                    highlandContainer.appendChild(card);
                }
            });

            // 更新機制說明區塊為血風高原 & 血風平原 BOSS 專屬說明
            const expBox = document.querySelector('.explanation-box');
            if (expBox) {
                expBox.innerHTML = `
                    <h3 style="color: var(--accent-gold); margin-top: 0; margin-bottom: 1rem; font-size: 1.1rem; border-bottom: 1px solid rgba(255,255,255,0.1); padding-bottom: 8px;">機制說明 / Mechanism Explanation (血風高原 & 血風平原 BOSS / Bloodstorm Highlands & Bloodstorm Plains BOSS)</h3>
                    <div style="margin-bottom: 1.2rem;">
                        <div style="color: white; font-weight: bold; margin-bottom: 4px;">🇹🇼 [TW] 繁體中文</div>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li><strong>快捷列（血風1~血風5 / 平原1~平原2）：</strong>每個 board 上方都有位置固定的快捷列，就是各分流的「已死掉」按鈕；點擊後該分流的下次出現時間就設定為 <strong>當下時間的 180 分鐘（3小時）後</strong>，規則一律如此。只有 <strong>BOSS 預計出現時間的前 3 分鐘 ~ 出現後的 20 分鐘</strong>按鈕才會亮綠色可點擊，也就是 <strong>畫面顯示「出現中」的整段時間都一定點得動</strong>；還沒到時間就點，按鈕會直接寫出「還差幾分鐘」說明原因（不會再出現點了沒反應、還以為按鈕壞掉的情形）。<strong>防呆順序：</strong>若同一區有多個分流同時亮起，只能先點擊<strong>預計出現時間最早</strong>的那一顆，其餘分流會顯示「先點〇〇」直到最先出現的分流被點掉為止。</li>
                            <li><strong>時間微調（分：-1分, +1分 ／ 秒：-1秒, +1秒）：</strong>若晚了幾分鐘或幾秒才按按鈕，可使用對應的「分」或「秒」微調按鈕往前或往後修正，讓各分流的倒數完美貼近真實時間。點擊「下次出現」時間也可直接編輯至秒數（支援手機輸入）。</li>
                            <li><strong>固定：</strong>卡片右上角的「固定」可讓該分流固定在目前位置、不再跟著其他分流自動換位；進行時間微調時該卡會自動暫時固定並高亮，停止操作 10 秒後自動解除。按「取消固定」即可恢復依時間自動排序。此設定只影響自己看到的版面。</li>
                            <li><strong>停用 / 啟用：</strong>卡片右上角的「停用」可把目前沒在使用的分流（例如未開的 Ch.5）關閉，停用後該分流固定排在最下面、快捷列的那一格會整個變暗並標示「已停用」（格子不再直接消失，免得整排空白看起來像頁面壞掉）；再按一次「啟用」即可恢復。設定會同步到資料庫，所有人看到的都一樣。</li>
                        </ul>
                    </div>
                    <div style="margin-bottom: 0;">
                        <div style="color: white; font-weight: bold; margin-bottom: 4px;">🇬🇧 [EN] English</div>
                        <ul style="margin: 0; padding-left: 20px;">
                            <li><strong>Quick Bar (BH1~BH5 = Bloodstorm Highlands / BP1~BP2 = Bloodstorm Plains):</strong> Each board has a fixed quick row above the cards which acts as the "Boss Killed" button for that channel. Clicking it always sets the channel's next spawn to <strong>180 minutes (3 hours)</strong> from now. The button is green and clickable <strong>from 3 minutes before the recorded spawn time until 20 minutes after it</strong>, i.e. <strong>it is always clickable for the whole period the card shows "Active"</strong>. Clicking it too early now shows "Wait N min" on the button instead of doing nothing silently. <strong>Foolproof Order:</strong> When multiple channels in the same board are active at once, only the channel with the <strong>earliest spawn time</strong> can be clicked first; later channels show "Tap XX" until the earlier one is cleared.</li>
                            <li><strong>Adjust Buttons (Min: -1m, +1m / Sec: -1s, +1s):</strong> Use the minute or second row to fine-tune each channel's spawn timer if recorded slightly late. Tap the Next Spawn time to edit directly down to seconds on mobile or desktop.</li>
                            <li><strong>Pin:</strong> The "固定" button on each card keeps that channel at its current position so it no longer re-orders with the others. Adjusting a channel auto-pins and highlights it for 10s after you stop. Click "取消固定" to resume sorting by time. This setting is personal to you.</li>
                            <li><strong>Disable / Enable:</strong> The "停用" button on each card switches off an unused channel (e.g. Ch.5). Disabled channels are pinned to the bottom and their quick-bar cell stays in place but is dimmed and labelled "Disabled" (the cell no longer disappears, so the row never looks broken). Click "啟用" to bring it back. The setting is stored in the database, so everyone sees the same state.</li>
                        </ul>
                    </div>
                `;
            }
            return;
        }

        CONFIG.MAPS.forEach(map => {
            const chLabel = map.channel ? ` Ch.${map.channel}` : '';
            const card = document.createElement('div');
            card.className = 'map-card';
            card.id = `card-${map.id}`;
            card.dataset.map = map.id;
            card.innerHTML = `
                <div class="card-header">
                    <div class="map-icon">${map.icon}</div>
                    <div class="map-info">
                        <h2 class="map-name" data-i18n="${map.id}">${map.name}${chLabel}</h2>
                        <span class="map-status" id="status-${map.id}" data-i18n="statusWaiting">等待設定</span>
                    </div>
                </div>
                <div class="timer-display" id="timer-${map.id}">
                    <div class="timer-row">
                        <span class="timer-label" data-i18n="nextSpawn">下次出現</span>
                        <div class="timer-value-container">
                            <span class="timer-value" id="next-${map.id}">--:--:--</span>
                            ${this.buildAdjustBtnsHtml(map.id)}
                            ${this.buildTimeEditorHtml(map.id)}
                        </div>
                    </div>
                    <div class="timer-row">
                        <span class="timer-label" id="timer-label-${map.id}" data-i18n="remaining">剩餘</span>
                        <span class="timer-countdown" id="countdown-${map.id}">--:--:--</span>
                    </div>
                </div>
                <div class="card-actions">
                    <div class="actions-top">
                        <button class="btn btn-primary set-btn" data-action="set" data-map="${map.id}" data-i18n="btnSpawned">已出現靈石</button>
                        <button class="btn btn-info interval-btn" data-action="interval" data-map="${map.id}" data-i18n="btnUpcoming">即將出現靈石</button>
                    </div>
                    <div class="actions-bottom">
                        <button class="btn btn-success collected-btn" data-action="collected" data-map="${map.id}" data-i18n="btnCollected">已撿完</button>
                    </div>
                </div>
            `;
            grid.appendChild(card);
        });
    }

    // ================================
    // Supabase Integration
    // ================================

    initSupabase() {
        if (!CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY) {
            console.log('Supabase not configured, using localStorage only');
            this.loadFromLocalStorage();
            return;
        }

        const doInit = () => {
            try {
                // supabase-js UMD build exposes window.supabase
                const lib = window.supabase;
                if (!lib || !lib.createClient) {
                    throw new Error('Supabase library unavailable');
                }
                // realtime.worker：讓 WebSocket 心跳跑在 Web Worker，分頁在背景被瀏覽器降速時也不會斷線
                this.supabase = lib.createClient(CONFIG.SUPABASE_URL, CONFIG.SUPABASE_KEY, {
                    realtime: { worker: true }
                });
                this.connectRealtime();
            } catch (error) {
                console.error('Failed to initialize Supabase:', error);
                this.loadFromLocalStorage();
            }
        };

        if (window.supabase && window.supabase.createClient) {
            // Already loaded
            doInit();
        } else {
            // Wait for CDN script onload
            const script = document.getElementById('supabase-cdn');
            if (script) {
                script.addEventListener('load', doInit);
                script.addEventListener('error', () => {
                    console.warn('Supabase CDN failed to load, using localStorage');
                    this.loadFromLocalStorage();
                });
            } else {
                // Fallback: small delay
                setTimeout(doInit, 1000);
            }
        }
    }

    /**
     * 同步伺服器時間校準
     * 透過 Supabase RPC get_server_time() 取得資料庫的 NOW() 作為權威時間
     */
    async syncServerTime() {
        try {
            const start = Date.now();
            if (this.supabase) {
                const { data, error } = await this.supabase.rpc('get_server_time');
                if (!error && data && data.server_now) {
                    const serverTime = new Date(data.server_now).getTime();
                    const now = Date.now();
                    const rtt = now - start;
                    this.serverTimeOffset = (serverTime + rtt / 2) - now;
                    this.lastSyncTime = this.getCurrentServerTime();
                    console.log(`[ClockSync] 伺服器時間已同步 (Supabase RPC)。偏移: ${this.serverTimeOffset}ms, RTT: ${rtt}ms`);
                } else {
                    console.warn('[ClockSync] RPC get_server_time 失敗:', error);
                }
            } else {
                // Fallback: same-origin HEAD request
                const response = await fetch(window.location.origin, { method: 'HEAD', cache: 'no-store' });
                const serverDateStr = response.headers.get('Date');
                if (serverDateStr) {
                    const serverTime = new Date(serverDateStr).getTime();
                    const now = Date.now();
                    this.serverTimeOffset = (serverTime + (now - start) / 2) - now;
                    this.lastSyncTime = this.getCurrentServerTime();
                    console.log(`[ClockSync] 伺服器時間已同步 (Same-Origin)。偏移: ${this.serverTimeOffset}ms`);
                }
            }
        } catch (e) {
            console.warn('[ClockSync] 對時失敗，將沿用上次校準或本地時間。', e);
        }
        this.updateLastUpdated();
    }

    /**
     * 獲取校準後的伺服器時間（僅用於顯示倒數計時）
     */
    getCurrentServerTime() {
        return new Date(Date.now() + this.serverTimeOffset);
    }

    /**
     * 設定分流的出現時間
     *   state.nextSpawn  → 顯示用（會被顯示層自動外推改寫）
     *   rawNextSpawn     → 資料庫記錄的原始值（不會被外推改寫），快捷列的點擊時段用它當錨點
     */
    setSpawnTimeRaw(mapId, value) {
        const date = value ? new Date(value) : null;
        if (this.state[mapId]) {
            this.state[mapId].nextSpawn = date;
        }
        this.rawNextSpawn[mapId] = date;
        return date;
    }

    /**
     * 將 RPC 回傳的結果套用到本地狀態，並重新校準時鐘
     * @param {string} mapId - 地圖 ID
     * @param {object} result - RPC 回傳的 JSON
     * @param {number} requestStart - 請求開始的 Date.now()
     */
    applyRpcResult(mapId, result, requestStart) {
        if (!result) return;

        // 校準時鐘：用 RPC 回傳的 server_now 更新偏移量
        if (result.server_now) {
            const serverTime = new Date(result.server_now).getTime();
            const now = Date.now();
            const rtt = now - requestStart;
            this.serverTimeOffset = (serverTime + rtt / 2) - now;
            this.lastSyncTime = this.getCurrentServerTime();
        }

        // 更新本地狀態
        if (this.state[mapId]) {
            this.setSpawnTimeRaw(mapId, result.next_spawn);
            this.state[mapId].baseTime = result.base_time ? new Date(result.base_time) : null;
            this.state[mapId].collectedUsed = result.collected_used ?? false;
            this.state[mapId].lastUpdated = result.updated_at ? new Date(result.updated_at) : new Date();

            this.updateDisplay(mapId);
        }
        this.updateLastUpdated();
        // 自己操作完立刻廣播給其他人（廣播比等資料庫變更通知更快）
        this.broadcastSync(mapId, true);
    }

    /**
     * 立即廣播某個分流的最新狀態給其他使用者
     */
    broadcastSync(mapId, isManual = true) {
        const ch = this.realtimeChannel;
        const s = this.state[mapId];
        if (!ch || ch.state !== 'joined' || !s) return;
        const raw = this.rawNextSpawn[mapId] || s.nextSpawn;
        try {
            ch.send({
                type: 'broadcast',
                event: 'sync',
                payload: {
                    mapId: this.getServerMapId(mapId),
                    isManual,
                    data: {
                        nextSpawn: raw ? new Date(raw).toISOString() : null,
                        lastUpdated: s.lastUpdated ? s.lastUpdated.toISOString() : null,
                        collectedUsed: s.collectedUsed,
                        baseTime: s.baseTime ? s.baseTime.toISOString() : null
                    }
                }
            });
        } catch (e) { /* 廣播失敗不影響主流程，資料庫變更通知仍會送達 */ }
    }

    async connectRealtime(skipEnsure = false) {
        if (!this.supabase) return;

        try {
            if (!skipEnsure) await this.ensureTable();

            // 每次重連換一個世代編號：舊頻道被關掉時的 CLOSED 事件不會再觸發重連
            const gen = this.channelGen = (this.channelGen || 0) + 1;

            this.realtimeChannel = this.supabase
                .channel('soulstone-tracker')
                .on(
                    'postgres_changes',
                    {
                        event: '*',
                        schema: 'public',
                        table: 'soulstone_timers'
                    },
                    (payload) => this.handleRealtimeUpdate(payload)
                )
                .on('broadcast', { event: 'sync' }, (payload) => {
                    const rawPayload = payload.payload || payload;
                    const mapIdStr = rawPayload.mapId;
                    const localMapId = this.getLocalMapId(mapIdStr);
                    if (localMapId) {
                        if (this.state[localMapId] && rawPayload.data) {
                            this.setSpawnTimeRaw(localMapId, rawPayload.data.nextSpawn);
                            this.state[localMapId].lastUpdated = rawPayload.data.lastUpdated ? new Date(rawPayload.data.lastUpdated) : null;
                            this.state[localMapId].collectedUsed = rawPayload.data.collectedUsed ?? false;
                            this.state[localMapId].baseTime = rawPayload.data.baseTime ? new Date(rawPayload.data.baseTime) : null;
                            // 一次更新卡片 + 快捷按鈕 + 排序：
                            // 以前這裡只更新卡片，快捷鈕要等下一次每秒刷新才會變，
                            // 看起來就是「別人已經點了，我這邊按鈕還在」
                            this.updateAllDisplays();
                            this.updateLastUpdated();
                        }
                    }
                })
                .subscribe(async (status) => {
                    if (gen !== this.channelGen) return;
                    if (status === 'SUBSCRIBED') {
                        this.reconnectAttempts = 0;
                        this.updateConnectionStatus(true);
                        await this.fetchFromSupabase();
                    } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                        this.updateConnectionStatus(false);
                        this.scheduleReconnect();
                    }
                });

        } catch (error) {
            console.error('Failed to connect to Supabase:', error);
            this.updateConnectionStatus(false);
            this.loadFromLocalStorage();
            this.scheduleReconnect();
        }
    }

    /**
     * 斷線自動重連（指數退避 1s → 2s → 4s … 最多 30s）
     */
    scheduleReconnect() {
        if (!this.supabase || this.reconnectTimer) return;
        const attempts = this.reconnectAttempts = (this.reconnectAttempts || 0) + 1;
        const delay = Math.min(30000, 1000 * Math.pow(2, attempts - 1));
        console.warn(`[Realtime] 連線中斷，${delay / 1000} 秒後重連（第 ${attempts} 次）`);
        this.reconnectTimer = setTimeout(() => {
            this.reconnectTimer = null;
            this.reconnectNow();
        }, delay);
    }

    reconnectNow() {
        if (!this.supabase) return;
        clearTimeout(this.reconnectTimer);
        this.reconnectTimer = null;
        this.channelGen = (this.channelGen || 0) + 1;   // 讓舊頻道的事件失效
        const old = this.realtimeChannel;
        this.realtimeChannel = null;
        try { if (old) this.supabase.removeChannel(old); } catch (e) { /* ignore */ }
        this.connectRealtime(true);
    }

    /**
     * 切回分頁／視窗取得焦點／網路恢復時：
     * 立刻重新整理畫面、重抓最新資料，頻道死掉就馬上重連。
     * （分頁在背景時瀏覽器會把計時器與連線降速，回來時資料常常是舊的）
     */
    setupResumeHandlers() {
        const onResume = (reason) => {
            const now = Date.now();
            if (now - (this._lastResume || 0) < 400) return;
            this._lastResume = now;
            console.log(`[Resume] ${reason}：立即同步`);
            this.updateAllDisplays();
            if (!this.supabase) return;
            this.fetchFromSupabase();
            const state = this.realtimeChannel && this.realtimeChannel.state;
            if (state !== 'joined' && state !== 'joining') this.reconnectNow();
        };
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') onResume('切回分頁');
        });
        window.addEventListener('focus', () => onResume('視窗取得焦點'));
        window.addEventListener('pageshow', (e) => { if (e.persisted) onResume('頁面從快取還原'); });
        window.addEventListener('online', () => onResume('網路恢復'));

        // 安全網：分頁在前景時每 45 秒校正一次（萬一推播漏掉也不會一直錯下去）
        setInterval(() => {
            if (document.visibilityState === 'visible' && this.supabase) this.fetchFromSupabase();
        }, 45000);
    }

    async ensureTable() {
        try {
            const { error } = await this.supabase
                .from('soulstone_timers')
                .select('*')
                .limit(1);

            if (error && error.code === '42P01') {
                console.warn('soulstone_timers table does not exist.');
            }
        } catch (e) {
            console.warn('Could not verify table existence:', e);
        }
    }

    async fetchFromSupabase() {
        if (!this.supabase) return;
        // 同時間只跑一次：切回分頁、定時校正、重連同時觸發時合併成一個請求
        if (this._fetching) return this._fetching;
        this._fetching = this._doFetchFromSupabase().finally(() => { this._fetching = null; });
        return this._fetching;
    }

    async _doFetchFromSupabase() {
        try {
            // 校時與撈資料同時進行（以前是先等校時完才開始撈，多等一次往返）
            const dbIds = CONFIG.MAPS.map(m => this.getServerMapId(m.id));
            const settingsIds = Object.values(CHANNEL_SETTINGS_ROWS);
            const [, { data, error }] = await Promise.all([
                this.syncServerTime(),
                this.supabase
                    .from('soulstone_timers')
                    .select('*')
                    .in('map_id', [...dbIds, ...settingsIds])
            ]);

            if (error) {
                console.error('Error fetching from Supabase:', error);
                return;
            }

            if (data && data.length > 0) {
                data.forEach(row => {
                    const settingsBoard = this.getSettingsBoard(row.map_id);
                    if (settingsBoard) {
                        this.applyDisabledChannelsFromRow(settingsBoard, row.spawn_minutes);
                        return;
                    }

                    const localMapId = this.getLocalMapId(row.map_id);
                    if (!localMapId) return;
                    if (this.state[localMapId]) {
                        this.setSpawnTimeRaw(localMapId, row.next_spawn);
                        this.state[localMapId].lastUpdated = new Date(row.updated_at);
                        this.state[localMapId].collectedUsed = row.collected_used ?? false;
                        this.state[localMapId].baseTime = row.base_time ? new Date(row.base_time) : null;
                    }
                });

                this.updateAllDisplays();
                this.updateLastUpdated();
            }
        } catch (error) {
            console.error('Failed to fetch from Supabase:', error);
        }
    }

    handleRealtimeUpdate(payload) {
        const { eventType, new: newRecord } = payload;

        if (eventType === 'UPDATE' || eventType === 'INSERT') {
            const serverMapId = newRecord.map_id;

            // 停用狀態設定列
            const settingsBoard = this.getSettingsBoard(serverMapId);
            if (settingsBoard) {
                console.log(`[RealtimeSync] 收到停用狀態更新 (${settingsBoard})，同步中...`);
                this.applyDisabledChannelsFromRow(settingsBoard, newRecord.spawn_minutes);
                this.updateAllDisplays();
                this.updateLastUpdated();
                return;
            }

            const localMapId = this.getLocalMapId(serverMapId);
            if (localMapId && this.state[localMapId]) {
                console.log(`[RealtimeSync] 收到資料庫更新 (${localMapId})，同步中...`);
                this.setSpawnTimeRaw(localMapId, newRecord.next_spawn);
                this.state[localMapId].lastUpdated = new Date(newRecord.updated_at);
                this.state[localMapId].collectedUsed = newRecord.collected_used ?? false;
                this.state[localMapId].baseTime = newRecord.base_time ? new Date(newRecord.base_time) : null;
                
                this.updateAllDisplays();
                this.updateLastUpdated();
            }
        }
    }

    async saveToSupabase(mapId, isManual = false) {
        if (!this.supabase) {
            this.saveToLocalStorage();
            return;
        }

        const serverMapId = this.getServerMapId(mapId);
        // 寫回資料庫時使用「原始記錄值」，避免把顯示層自動外推後的時間蓋掉原始紀錄
        const rawSpawn = this.rawNextSpawn[mapId] || this.state[mapId].nextSpawn;
        const data = {
            map_id: serverMapId,
            next_spawn: rawSpawn ? new Date(rawSpawn).toISOString() : null,
            collected_used: this.state[mapId].collectedUsed,
            base_time: this.state[mapId].baseTime ? this.state[mapId].baseTime.toISOString() : null,
            updated_at: this.getCurrentServerTime().toISOString()
        };

        try {
            const { error } = await this.supabase
                .from('soulstone_timers')
                .upsert(data, { onConflict: 'map_id' });

            if (error) {
                console.error('Error saving to Supabase:', error);
                this.saveToLocalStorage();
            }

            // Broadcast
            if (this.realtimeChannel) {
                this.realtimeChannel.send({
                    type: 'broadcast',
                    event: 'sync',
                    payload: {
                        mapId: serverMapId,
                        isManual: isManual,
                        data: {
                            nextSpawn: this.state[mapId].nextSpawn?.toISOString(),
                            lastUpdated: this.state[mapId].lastUpdated?.toISOString(),
                            collectedUsed: this.state[mapId].collectedUsed,
                            baseTime: this.state[mapId].baseTime ? this.state[mapId].baseTime.toISOString() : null
                        }
                    }
                });
            }
        } catch (error) {
            console.error('Failed to save to Supabase:', error);
            this.saveToLocalStorage();
        }
    }

    // ================================
    // Local Storage Fallback
    // ================================

    loadFromLocalStorage() {
        try {
            const saved = localStorage.getItem('soulstone-tracker-data');
            if (saved) {
                const data = JSON.parse(saved);
                CONFIG.MAPS.forEach(map => {
                    const serverMapId = this.getServerMapId(map.id);
                    if (data.maps && data.maps[serverMapId]) {
                        this.state[map.id] = {
                            ...this.state[map.id],
                            ...data.maps[serverMapId],
                            nextSpawn: data.maps[serverMapId].nextSpawn ? new Date(data.maps[serverMapId].nextSpawn) : null,
                            lastUpdated: data.maps[serverMapId].lastUpdated ? new Date(data.maps[serverMapId].lastUpdated) : null,
                            baseTime: data.maps[serverMapId].baseTime ? new Date(data.maps[serverMapId].baseTime) : null
                        };
                        const rawSaved = data.rawNextSpawn ? data.rawNextSpawn[serverMapId] : null;
                        this.rawNextSpawn[map.id] = rawSaved ? new Date(rawSaved) : this.state[map.id].nextSpawn;
                    }
                });
                this.updateAllDisplays();
            }
        } catch (error) {
            console.error('Failed to load from localStorage:', error);
        }
    }

    saveToLocalStorage() {
        try {
            // Fetch existing so we don't overwrite other servers
            const existing = localStorage.getItem('soulstone-tracker-data');
            let data = { maps: {} };
            if (existing) {
                const parsed = JSON.parse(existing);
                if (parsed.maps) data = parsed;
            }
            if (!data.rawNextSpawn) data.rawNextSpawn = {};

            CONFIG.MAPS.forEach(map => {
                const serverMapId = this.getServerMapId(map.id);
                data.maps[serverMapId] = {
                    nextSpawn: this.state[map.id].nextSpawn,
                    spawnMinutes: this.state[map.id].spawnMinutes,
                    lastUpdated: this.state[map.id].lastUpdated,
                    collectedUsed: this.state[map.id].collectedUsed,
                    cycleEndTime: this.state[map.id].cycleEndTime,
                    baseTime: this.state[map.id].baseTime
                };
                data.rawNextSpawn[serverMapId] = this.rawNextSpawn[map.id] ? this.rawNextSpawn[map.id].toISOString() : null;
            });
            localStorage.setItem('soulstone-tracker-data', JSON.stringify(data));
        } catch (error) {
            console.error('Failed to save to localStorage:', error);
        }
    }

    // ================================
    // 時間計算與調整邏輯
    // ================================

    /**
     * 將時間對齊至最近的 20 分鐘標記 (:00, :20, :40) 且秒數歸零
     * 這符合遊戲中靈石谷/要塞的循環規律
     */
    snapToGamerCycle(date) {
        if (!date) return null;
        const snapped = new Date(date);
        snapped.setSeconds(0);
        snapped.setMilliseconds(0);
        
        const minutes = snapped.getMinutes();
        const remainder = minutes % 20;
        
        if (remainder < 10) {
            snapped.setMinutes(minutes - remainder);
        } else {
            snapped.setMinutes(minutes + (20 - remainder));
        }
        return snapped;
    }

    /**
     * 產生分鐘與秒數微調按鈕組 HTML
     */
    buildAdjustBtnsHtml(mapId) {
        return `
            <div class="adjust-btns">
                <div class="adjust-row adjust-row-min" aria-label="調整分鐘">
                    <span class="adjust-unit-tag adjust-unit-min" data-i18n="unitMin">分</span>
                    <button type="button" class="btn-adjust btn-adjust-min" data-action="adjust" data-unit="minute" data-amount="-1" data-map="${mapId}">-1分</button>
                    <button type="button" class="btn-adjust btn-adjust-min" data-action="adjust" data-unit="minute" data-amount="1" data-map="${mapId}">+1分</button>
                </div>
                <div class="adjust-row adjust-row-sec" aria-label="調整秒數">
                    <span class="adjust-unit-tag adjust-unit-sec" data-i18n="unitSec">秒</span>
                    <button type="button" class="btn-adjust btn-adjust-sec" data-action="adjust" data-unit="second" data-amount="-1" data-map="${mapId}">-1秒</button>
                    <button type="button" class="btn-adjust btn-adjust-sec" data-action="adjust" data-unit="second" data-amount="1" data-map="${mapId}">+1秒</button>
                </div>
            </div>
        `;
    }

    /**
     * 產生時間編輯器 HTML：桌面與手機統一使用點選即反白、打完 2 碼自動跳下一格的 時:分:秒 輸入框
     */
    buildTimeEditorHtml(mapId) {
        return `
            <div class="time-editor" hidden>
                <input type="date" class="time-editor-input time-editor-date" data-map="${mapId}" aria-label="日期">
                <div class="time-editor-hms" role="group" aria-label="時分秒">
                    <input type="text" inputmode="numeric" pattern="[0-9]*" class="time-editor-input time-editor-seg time-editor-hour" data-map="${mapId}" data-seg="hour" aria-label="時">
                    <span class="time-editor-sep">:</span>
                    <input type="text" inputmode="numeric" pattern="[0-9]*" class="time-editor-input time-editor-seg time-editor-min" data-map="${mapId}" data-seg="min" aria-label="分">
                    <span class="time-editor-sep">:</span>
                    <input type="text" inputmode="numeric" pattern="[0-9]*" class="time-editor-input time-editor-seg time-editor-sec" data-map="${mapId}" data-seg="sec" aria-label="秒">
                </div>
                <button type="button" class="btn btn-primary btn-sm time-editor-save" data-map="${mapId}" data-i18n="btnSaveTime">儲存</button>
                <button type="button" class="btn btn-ghost btn-sm time-editor-cancel" data-map="${mapId}" data-i18n="btnCancelEdit">取消</button>
                <span class="time-editor-hint"></span>
            </div>
        `;
    }

    /**
     * 微調時間：分鐘呼叫伺服器端 RPC，秒數直接更新並同步至資料庫
     */
    async adjustTime(mapId, amount, unit = 'minute') {
        const state = this.state[mapId];
        if (!state.nextSpawn) {
            return;
        }

        const deltaMs = unit === 'second' ? amount * 1000 : amount * 60 * 1000;

        // 調整期間暫時固定並高亮該分流，避免卡片換位造成誤觸
        this.markAdjusting(mapId);
        this.updateAllDisplays();

        if (!this.supabase) {
            // Fallback: 本地計算
            state.nextSpawn = new Date(state.nextSpawn.getTime() + deltaMs);
            this.rawNextSpawn[mapId] = new Date(state.nextSpawn.getTime());
            if (state.cycleEndTime) state.cycleEndTime = new Date(state.cycleEndTime.getTime() + deltaMs);
            this.saveToLocalStorage();
            this.updateDisplay(mapId);
        // No toast
            return;
        }

        if (unit === 'second') {
            const baseNextSpawn = this.rawNextSpawn[mapId] || state.nextSpawn;
            const nextSpawn = new Date(baseNextSpawn.getTime() + deltaMs);
            state.nextSpawn = nextSpawn;
            this.rawNextSpawn[mapId] = new Date(nextSpawn.getTime());
            if (state.cycleEndTime) {
                state.cycleEndTime = new Date(state.cycleEndTime.getTime() + deltaMs);
            }
            this.updateDisplay(mapId);
            await this.saveToSupabase(mapId, true);
            console.log(`[Adjust] adjustTime(${mapId}, ${amount}s) 成功`);
            return;
        }

        const serverMapId = this.getServerMapId(mapId);
        const start = Date.now();
        try {
            const { data, error } = await this.supabase.rpc('adjust_spawn_time', {
                p_map_id: serverMapId,
                p_minutes: amount
            });
            if (error) throw error;
            this.applyRpcResult(mapId, data, start);
            console.log(`[RPC] adjust_spawn_time(${mapId}, ${amount}) 成功`);
        } catch (e) {
            console.error('[RPC] adjust_spawn_time 失敗:', e);
            // Fallback
            state.nextSpawn = new Date(state.nextSpawn.getTime() + deltaMs);
            this.rawNextSpawn[mapId] = new Date(state.nextSpawn.getTime());
            this.saveToSupabase(mapId, true);
            this.updateDisplay(mapId);
        }
        // No toast
    }

    /**
     * 設定出現靈石：呼叫伺服器端 RPC，使用資料庫的 NOW()
     * 完全不依賴客戶端時鐘
     */
    async setSpawnTime(mapId) {
        if (!this.supabase) {
            const now = new Date();
            this.setSpawnTimeRaw(mapId, now);
            this.state[mapId].cycleEndTime = new Date(now.getTime() + CONFIG.DEFAULT_INTERVAL);
            this.state[mapId].collectedUsed = false;
            this.saveToLocalStorage();
            this.updateDisplay(mapId);
            return;
        }

        const serverMapId = this.getServerMapId(mapId);
        const start = Date.now();
        try {
            const { data, error } = await this.supabase.rpc('set_spawn_now', {
                p_map_id: serverMapId
            });
            if (error) throw error;
            this.applyRpcResult(mapId, data, start);
            console.log(`[RPC] set_spawn_now(${mapId}) 成功: next_spawn=${data.next_spawn}`);
        } catch (e) {
            console.error('[RPC] set_spawn_now 失敗:', e);
            // Fallback
            const now = this.getCurrentServerTime();
            this.setSpawnTimeRaw(mapId, now);
            this.state[mapId].cycleEndTime = new Date(now.getTime() + CONFIG.DEFAULT_INTERVAL);
            this.state[mapId].collectedUsed = false;
            this.saveToSupabase(mapId, true);
            this.updateDisplay(mapId);
        }
    }

    /**
     * ================================
     * 手動編輯預計出現時間
     * ================================
     */

    /**
     * 取得資料庫（Supabase）目前的時間
     */
    async getDatabaseTime() {
        try {
            const { data, error } = await this.supabase.rpc('get_server_time');
            if (!error && data && data.server_now) return new Date(data.server_now);
        } catch (e) {
            console.warn('[ManualTime] 取不到資料庫時間，改用已校準的本地時間');
        }
        return this.getCurrentServerTime();
    }

    /**
     * 取得某時區在指定時刻的 UTC 偏移（毫秒）
     */
    getTimeZoneOffset(date, timeZone) {
        const parts = {};
        new Intl.DateTimeFormat('en-US', {
            timeZone,
            hour12: false,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        }).formatToParts(date).forEach(p => { parts[p.type] = p.value; });

        const asUTC = Date.UTC(
            parseInt(parts.year, 10), parseInt(parts.month, 10) - 1, parseInt(parts.day, 10),
            parseInt(parts.hour, 10) % 24, parseInt(parts.minute, 10), parseInt(parts.second, 10)
        );
        return asUTC - date.getTime();
    }

    /**
     * 把 "YYYY-MM-DDTHH:MM:SS" 視為 timeZone 的當地時間，轉成 Date（嚴格防呆檢查年月日時分秒範圍）
     */
    parseLocalInput(value, timeZone) {
        const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/.exec((value || '').trim());
        if (!m) return null;

        const year = +m[1];
        const month = +m[2];
        const day = +m[3];
        const hour = +m[4];
        const minute = +m[5];
        const second = +(m[6] || 0);

        if (
            year < 2020 || year > 2099 ||
            month < 1 || month > 12 ||
            day < 1 || day > 31 ||
            hour < 0 || hour > 23 ||
            minute < 0 || minute > 59 ||
            second < 0 || second > 59
        ) {
            return null;
        }

        const wallDate = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
        if (
            wallDate.getUTCFullYear() !== year ||
            wallDate.getUTCMonth() + 1 !== month ||
            wallDate.getUTCDate() !== day
        ) {
            return null;
        }

        const wall = wallDate.getTime();
        // 兩段式校正，避免夏令時間造成誤差
        let ts = wall - this.getTimeZoneOffset(new Date(wall), timeZone);
        ts = wall - this.getTimeZoneOffset(new Date(ts), timeZone);
        return new Date(ts);
    }

    /**
     * 把 Date 格式化成 timeZone 的 "YYYY-MM-DDTHH:MM:SS"
     */
    formatLocalInput(date, timeZone) {
        const parts = {};
        new Intl.DateTimeFormat('en-US', {
            timeZone,
            hour12: false,
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit'
        }).formatToParts(date).forEach(p => { parts[p.type] = p.value; });

        const hour = parseInt(parts.hour, 10) % 24;
        return `${parts.year}-${parts.month}-${parts.day}T${String(hour).padStart(2, '0')}:${parts.minute}:${parts.second}`;
    }

    /**
     * 開啟時間編輯器
     */
    openTimeEditor(mapId) {
        this.markAdjusting(mapId);

        const card = document.getElementById(`card-${mapId}`);
        if (!card) return;

        const editor = card.querySelector('.time-editor');
        const dateInput = editor?.querySelector('.time-editor-date');
        const hourInput = editor?.querySelector('.time-editor-hour');
        const minInput = editor?.querySelector('.time-editor-min');
        const secInput = editor?.querySelector('.time-editor-sec');
        const hint = editor?.querySelector('.time-editor-hint');
        if (!editor || !dateInput || !hourInput || !minInput || !secInput) return;

        const state = this.state[mapId];
        const formatted = this.formatLocalInput(state.nextSpawn || this.getCurrentServerTime(), this.currentTimeZone);
        const [datePart, timePart = '00:00:00'] = formatted.split('T');
        const [hh = '00', mm = '00', ss = '00'] = timePart.split(':');
        dateInput.value = datePart;
        hourInput.value = hh;
        minInput.value = mm;
        secInput.value = ss;

        if (hint) {
            hint.textContent = `時區 ${this.currentTimeZone} · 預設選取「分」，打完 2 碼自動跳「秒」`;
            hint.className = 'time-editor-hint';
        }

        editor.hidden = false;
        card.querySelector('.timer-value')?.setAttribute('hidden', '');
        card.querySelector('.adjust-btns')?.setAttribute('hidden', '');
        minInput.focus();
        requestAnimationFrame(() => minInput.select());
    }

    /**
     * 關閉時間編輯器
     */
    closeTimeEditor(mapId) {
        const card = document.getElementById(`card-${mapId}`);
        if (!card) return;

        const editor = card.querySelector('.time-editor');
        if (editor) editor.hidden = true;
        card.querySelector('.timer-value')?.removeAttribute('hidden');
        card.querySelector('.adjust-btns')?.removeAttribute('hidden');
    }

    /**
     * 儲存手動編輯的時間
     * 以資料庫時間為基準寫入，寫完再讀回該列比對，確保與資料庫一致
     */
    async saveManualTime(mapId) {
        const card = document.getElementById(`card-${mapId}`);
        const editor = card?.querySelector('.time-editor');
        const dateInput = editor?.querySelector('.time-editor-date');
        const hourInput = editor?.querySelector('.time-editor-hour');
        const minInput = editor?.querySelector('.time-editor-min');
        const secInput = editor?.querySelector('.time-editor-sec');
        const hint = editor?.querySelector('.time-editor-hint');
        if (!dateInput || !hourInput || !minInput || !secInput) return;

        const dateVal = (dateInput.value || '').trim();
        const pad2 = s => (/^\d{1,2}$/.test(s) ? s.padStart(2, '0') : '');
        const hh = pad2(hourInput.value.trim());
        const mm = pad2(minInput.value.trim());
        const ss = secInput.value.trim() === '' ? '00' : pad2(secInput.value.trim());
        const target = (hh && mm && ss && /^\d{4}-\d{2}-\d{2}$/.test(dateVal))
            ? this.parseLocalInput(`${dateVal}T${hh}:${mm}:${ss}`, this.currentTimeZone)
            : null;

        if (!target) {
            if (hint) {
                hint.textContent = '時間格式不正確（請輸入完整時分秒，且時 00-23、分 00-59、秒 00-59）';
                hint.className = 'time-editor-hint err';
            }
            return;
        }

        if (!this.supabase) {
            this.setSpawnTimeRaw(mapId, target);
            this.state[mapId].collectedUsed = false;
            this.updateDisplay(mapId);
            this.closeTimeEditor(mapId);
            return;
        }

        const dbNow = await this.getDatabaseTime();
        const serverMapId = this.getServerMapId(mapId);

        // collected_used 代表「已擊殺、等待重生」。
        // 設定未來時間 → 保留原本狀態；設定過去時間 → BOSS 正在場上，重設為 false
        const collectedUsed = target.getTime() > dbNow.getTime()
            ? (this.state[mapId]?.collectedUsed ?? false)
            : false;

        const { error } = await this.supabase
            .from('soulstone_timers')
            .upsert({
                map_id: serverMapId,
                next_spawn: target.toISOString(),
                cycle_end_time: new Date(target.getTime() + CONFIG.DEFAULT_INTERVAL).toISOString(),
                collected_used: collectedUsed,
                updated_at: dbNow.toISOString()
            }, { onConflict: 'map_id' });

        if (error) {
            console.error('[ManualTime] 寫入失敗:', error);
            if (hint) {
                hint.textContent = `寫入失敗：${error.message}`;
                hint.className = 'time-editor-hint err';
            }
            return;
        }

        // 讀回資料庫的值做一致性驗證
        const { data: row, error: readError } = await this.supabase
            .from('soulstone_timers')
            .select('*')
            .eq('map_id', serverMapId)
            .single();

        if (readError || !row) {
            if (hint) {
                hint.textContent = '已寫入，但讀回驗證失敗';
                hint.className = 'time-editor-hint err';
            }
            return;
        }

        const stored = new Date(row.next_spawn).getTime();
        const delta = Math.abs(stored - target.getTime());
        const dbText = this.formatLocalInput(new Date(stored), this.currentTimeZone);

        console.log(`[ManualTime] ${serverMapId} 目標=${target.toISOString()} DB=${row.next_spawn} 差=${delta}ms`);

        this.setSpawnTimeRaw(mapId, stored);
        this.state[mapId].lastUpdated = new Date(row.updated_at);
        this.state[mapId].collectedUsed = row.collected_used ?? false;
        this.state[mapId].cycleEndTime = row.cycle_end_time ? new Date(row.cycle_end_time) : null;
        this.updateDisplay(mapId);

        if (hint) {
            hint.textContent = `✓ DB 已同步 ${dbText}（誤差 ${(delta / 1000).toFixed(3)} 秒）`;
            hint.className = 'time-editor-hint ok';
        }
        setTimeout(() => this.closeTimeEditor(mapId), 2500);
    }

    /**
     * 已撿完 / BOSS 已死掉
     */
    async markCollected(mapId) {
        const mapState = this.state[mapId];

        const now = this.getCurrentServerTime();
        let currentNextSpawn = mapState.nextSpawn ? mapState.nextSpawn.getTime() : 0;
        
        if (!isBloodMode) {
            if (!currentNextSpawn) return false;

            // 計算目前實際位於哪個循環
            let advanced = false;
            while (currentNextSpawn + CONFIG.DESPAWN_WINDOW <= now.getTime()) {
                currentNextSpawn += CONFIG.DEFAULT_INTERVAL;
                advanced = true;
            }

            // 如果已經跨越到新的循環，重置已撿完標記
            if (advanced) {
                mapState.collectedUsed = false;
                this.setSpawnTimeRaw(mapId, currentNextSpawn);
            }

            // 核心修正：若新一波靈石已出現，忽略並重置舊有的「已採集」標記，以順利執行本次「已撿完」動作
            if (mapState.nextSpawn && mapState.nextSpawn.getTime() <= now.getTime()) {
                mapState.collectedUsed = false;
            }
            
            if (mapState.collectedUsed) {
                return false;
            }
        }

        // 靈石：當前時間 + 120分鐘；血風高原 BOSS：死掉後 3 小時（當前時間 + 180分鐘）
        let newTargetTime = now.getTime() + CONFIG.COLLECTED_INTERVAL;

        if (!this.supabase) {
            // Fallback: 本地計算
            mapState.collectedUsed = true;
            this.setSpawnTimeRaw(mapId, newTargetTime);
            mapState.cycleEndTime = mapState.nextSpawn;
            this.saveToLocalStorage();
            this.updateDisplay(mapId);
            return true;
        }

        const serverMapId = this.getServerMapId(mapId);
        const start = Date.now();
        try {
            // 使用 upsert 確保新分流 (如 blood_bloodwind-ch1~ch5) 尚未存在於資料表時也能自動新增並更新
            const { data, error } = await this.supabase
                .from('soulstone_timers')
                .upsert({ 
                    map_id: serverMapId,
                    next_spawn: new Date(newTargetTime).toISOString(), 
                    collected_used: true, 
                    updated_at: new Date().toISOString()
                }, { onConflict: 'map_id' })
                .select()
                .single();

            if (error) throw error;

            this.applyRpcResult(mapId, {
                next_spawn: data.next_spawn,
                collected_used: data.collected_used,
                server_now: new Date().toISOString()
            }, start);

            console.log(`[DB] 已撿完/擊殺更新成功(${mapId}): new_next_spawn=${data.next_spawn}`);
            return true;
        } catch (e) {
            console.error('[RPC] markCollected 失敗:', e);
            // Fallback: 本地與 saveToSupabase
            mapState.collectedUsed = true;
            this.setSpawnTimeRaw(mapId, newTargetTime);
            mapState.cycleEndTime = mapState.nextSpawn;
            this.saveToSupabase(mapId, true);
            this.updateDisplay(mapId);
            return false;
        }
    }

    resetTimer(mapId) {
        this.setSpawnTimeRaw(mapId, null);
        this.state[mapId].collectedUsed = false;
        this.state[mapId].cycleEndTime = null;
        this.state[mapId].baseTime = null;
        this.state[mapId].lastUpdated = this.getCurrentServerTime();

        this.saveToSupabase(mapId, true);
        this.updateDisplay(mapId);
    }

    /**
     * 即將出現靈石：呼叫伺服器端 RPC，用資料庫的 NOW() + 10 minutes
     */
    async setNextIntervalTime(mapId) {
        if (!this.supabase) {
            const now = new Date();
            const finalSpawn = new Date(now.getTime() + 10 * 60 * 1000);
            this.setSpawnTimeRaw(mapId, finalSpawn);
            this.state[mapId].cycleEndTime = finalSpawn;
            this.state[mapId].collectedUsed = false;
            this.saveToLocalStorage();
            this.updateDisplay(mapId);
            return;
        }

        const serverMapId = this.getServerMapId(mapId);
        const start = Date.now();
        try {
            const { data, error } = await this.supabase.rpc('set_spawn_upcoming', {
                p_map_id: serverMapId
            });
            if (error) throw error;
            this.applyRpcResult(mapId, data, start);
            console.log(`[RPC] set_spawn_upcoming(${mapId}) 成功: next_spawn=${data.next_spawn}`);

            const spawnDate = new Date(data.next_spawn);
            const h = spawnDate.toLocaleTimeString('zh-TW', { timeZone: 'Asia/Taipei', hour12: false, hour: '2-digit', minute: '2-digit' });
        // No toast
        } catch (e) {
            console.error('[RPC] set_spawn_upcoming 失敗:', e);
            const now = this.getCurrentServerTime();
            this.setSpawnTimeRaw(mapId, now.getTime() + 10 * 60 * 1000);
            this.state[mapId].collectedUsed = false;
            this.saveToSupabase(mapId, true);
            this.updateDisplay(mapId);
        }
    }

    // ================================
    // Display Updates
    // ================================

    updateAllDisplays() {
        this.updateBoardMuteButtons();
        CONFIG.MAPS.forEach(map => this.updateDisplay(map.id));
        CONFIG.MAPS.forEach(map => this.updateQuickButton(map.id));
        CONFIG.MAPS.forEach(map => this.updateChannelToggle(map.id));
        CONFIG.MAPS.forEach(map => this.updateChannelPin(map.id));
        
        const activeCount = Object.values(this.state).filter(s => s.nextSpawn).length;
        const warningCount = Object.values(this.state).filter(s => s.nextSpawn && (s.nextSpawn.getTime() - this.getCurrentServerTime().getTime()) <= CONFIG.WARNING_BEFORE).length;
        const globalStatusEl = document.getElementById('global-status');
        if (globalStatusEl) {
            globalStatusEl.textContent = t('globalStatusFormat', activeCount, warningCount);
        }

        // 血風卡片依「出現時間」自動排序：最快出現的置頂
        this.sortBloodChannels();
    }

    /**
     * 目前這一輪的「預計出現時間」（單一真實來源）
     *   卡片上的倒數與快捷列的可點擊時段都必須用這個值，
     *   否則兩邊各推各的會愈推愈錯開，出現「畫面說 BOSS 已經出來了，快捷鈕卻還不能點」。
     *   推算方式與顯示層完全相同：從目前記錄往前推，直到落在「這一輪」。
     */
    getCurrentSpawnTime(mapId) {
        const state = this.state[mapId];
        if (!state || !state.nextSpawn) return null;

        const now = this.getCurrentServerTime().getTime();
        let t = state.nextSpawn.getTime();
        while (t + CONFIG.DESPAWN_WINDOW <= now) {
            t += CONFIG.DEFAULT_INTERVAL;
        }
        return new Date(t);
    }

    /**
     * 快捷列按鈕的可點擊時段
     *   錨點 = 卡片上顯示的「這一輪出現時間」（getCurrentSpawnTime）
     *   窗口 = 出現前 3 分鐘 ~ 出現後 20 分鐘（整個 BOSS 存活窗）
     *   只要畫面顯示「出現中」，快捷鈕就一定點得動，不會再出現「王出了也不能點」
     */
    getQuickClickTiming(mapId) {
        const anchor = this.getCurrentSpawnTime(mapId);
        if (!anchor) return null;

        const now = this.getCurrentServerTime().getTime();
        const remaining = anchor.getTime() - now;
        return {
            anchor,
            remaining,
            clickable: remaining <= CONFIG.QUICK_CLICK_BEFORE && remaining >= -CONFIG.DESPAWN_WINDOW
        };
    }

    /**
     * 取得同一區（board）目前在可點擊時段內的所有分流，依「出現時間」由早到晚排序
     */
    getLiveChannelsOrdered(board) {
        if (!board) return [];
        const list = [];
        for (const map of CONFIG.MAPS) {
            if (map.board !== board) continue;
            if (this.isChannelDisabled(map.id)) continue;
            const timing = this.getQuickClickTiming(map.id);
            if (!timing || !timing.clickable) continue;
            list.push({ map, timing });
        }
        list.sort((a, b) => {
            const diff = a.timing.anchor.getTime() - b.timing.anchor.getTime();
            if (diff !== 0) return diff;
            return (a.map.channel || 0) - (b.map.channel || 0);
        });
        return list;
    }

    /**
     * 找出同一區（board）目前在可點擊時段內、且「出現時間最早」的分流
     */
    getEarliestLiveChannel(board) {
        return this.getLiveChannelsOrdered(board)[0] || null;
    }

    /**
     * 取得該分流在同區亮起分流中的順位（0 = 最早出現/最亮，1 = 第2，依此類推；未亮起回傳 -1）
     */
    getLiveChannelRank(mapId) {
        const map = CONFIG.MAPS.find(m => m.id === mapId);
        if (!map || !map.board) return -1;
        return this.getLiveChannelsOrdered(map.board).findIndex(item => item.map.id === mapId);
    }

    /**
     * 檢查該分流是否因「同區還有更早出現的分流尚未點掉」而被暫時鎖定
     *   回傳較早出現的 map 物件；若無阻擋則回傳 null
     */
    getQuickClickBlocker(mapId) {
        const map = CONFIG.MAPS.find(m => m.id === mapId);
        if (!map || !map.board) return null;
        const earliest = this.getEarliestLiveChannel(map.board);
        if (earliest && earliest.map.id !== mapId) {
            return earliest.map;
        }
        return null;
    }

    /**
     * 更新血風高原快捷按鈕（血風1~血風5）的狀態與外觀
     *   - live：BOSS 即將出現或已出現（且為同區最早出現者）→ 綠色，可點擊
     *   - queued：雖在可點擊時段內，但同區仍有更早出現的分流尚未點掉 → 鎖定並提示先點較早者
     *   - dead：BOSS 已死掉、等待重生 → 變暗，不可重複點擊
     *   - idle：尚未接近出現時間 → 中性
     */
    updateQuickButton(mapId) {
        const btn = document.querySelector(`.quick-kill-btn[data-map="${mapId}"]`);
        if (!btn) return;

        const state = this.state[mapId];
        const stateEl = btn.querySelector('.qk-state');
        const nameEl = btn.querySelector('.qk-name');
        let kind = 'idle';
        let label = t('qkStateWaiting');
        let hint = t('qkHintIdle');

        let rank = -1;

        if (nameEl) nameEl.textContent = t(btn.dataset.labelKey || 'qkLabel', btn.dataset.channel);

        if (this.isChannelDisabled(mapId)) {
            kind = 'off';
            label = t('qkStateDisabled');
            hint = t('qkHintDisabled');
        } else if (state && state.nextSpawn) {
            const timing = this.getQuickClickTiming(mapId);
            const remaining = timing ? timing.remaining : 0;

            // 綠色可點 = BOSS 出現前 3 分鐘 ~ 出現後 20 分鐘（整個存活窗）
            // 若同區有多個分流同時亮起，僅允許先點最早出現的那一個，並依順位遞減亮度
            if (timing && timing.clickable) {
                rank = this.getLiveChannelRank(mapId);
                const blocker = this.getQuickClickBlocker(mapId);
                if (blocker) {
                    const blockerName = t(blocker.region === 'plain' ? 'qkPlainLabel' : 'qkLabel', blocker.channel);
                    kind = 'queued';
                    label = t('qkStateWaitFirst', blockerName);
                    hint = t('qkHintWaitFirst', blockerName);
                } else {
                    kind = 'live';
                    label = remaining <= 0 ? t('qkStateActive') : t('qkStateUpcoming');
                    hint = t('qkHintLive');
                }
            } else if (state.collectedUsed) {
                kind = 'dead';
                label = t('qkStateDead');
                hint = t('qkHintDead');
            } else {
                kind = 'idle';
                label = t('qkStateWaitingBoss');
                // 距離「可以按」的時間（出現前 3 分鐘就開窗）
                const waitMin = timing ? Math.ceil((timing.remaining - CONFIG.QUICK_CLICK_BEFORE) / 60000) : 0;
                hint = waitMin > 0 ? t('qkHintWait', t('qkWaitText', waitMin)) : t('qkHintIdle');
            }
        }

        btn.classList.remove('qk-idle', 'qk-live', 'qk-queued', 'qk-dead', 'qk-off', 'qk-rank-0', 'qk-rank-1', 'qk-rank-2', 'qk-rank-3', 'qk-rank-4');
        btn.classList.add(`qk-${kind}`);
        if (rank >= 0) {
            btn.classList.add(`qk-rank-${Math.min(rank, 4)}`);
        }

        // 停用的分流：快捷列保留一格但整個變暗，不再直接隱藏
        // （整排消失看起來像頁面壞掉，其實只是這個分流沒在使用）
        btn.classList.toggle('qk-locked', kind !== 'live');
        btn.setAttribute('aria-disabled', kind === 'live' ? 'false' : 'true');
        btn.title = hint;
        btn.setAttribute('aria-label', `${t(btn.dataset.labelKey || 'qkLabel', btn.dataset.channel)} - ${label}`);
        if (stateEl) {
            // 被拒絕時暫時顯示原因（例如「還差 9 分」），時間到自動復原
            stateEl.textContent = btn.dataset.qkFlash || label;
        }
    }

    /**
     * 快捷鈕被拒絕時，直接在按鈕上寫出原因（不跳彈出視窗）
     *   以前點了沒反應，很容易以為按鈕壞掉
     */
    flashQuickHint(btn, message) {
        if (!btn || !message) return;

        btn.classList.add('qk-shake');
        setTimeout(() => btn.classList.remove('qk-shake'), 400);

        btn.dataset.qkFlash = message;
        const stateEl = btn.querySelector('.qk-state');
        if (stateEl) {
            stateEl.textContent = message;
            stateEl.classList.add('qk-flash');
        }

        clearTimeout(btn._qkFlashTimer);
        btn._qkFlashTimer = setTimeout(() => {
            delete btn.dataset.qkFlash;
            if (stateEl) stateEl.classList.remove('qk-flash');
            this.updateQuickButton(btn.dataset.map);
        }, 2500);
    }

    /**
     * 依出現時間重新排列血風高原 / 血風平原的卡片
     *   - 已經出現中（20 分鐘存活窗內）的 BOSS 排最前面
     *   - 其餘依出現時間由近到遠，越慢的越往下
     *   - 尚未設定時間的排最後
     */
    sortBloodChannels() {
        if (!isBloodMode) return;

        document.querySelectorAll('.blood-channels-container').forEach(container => {
            const cards = Array.from(container.children);

            // 已固定的卡留在原本的位置，只有其餘的卡在剩下的空位中排序
            const movable = cards.filter(card => !this.isChannelPinned(card.dataset.map));
            const sortedMovable = movable.slice().sort((a, b) => {
                const keyA = this.getSpawnSortKey(a.dataset.map);
                const keyB = this.getSpawnSortKey(b.dataset.map);
                return keyA < keyB ? -1 : keyA > keyB ? 1 : 0;
            });

            let cursor = 0;
            const result = cards.map(card => this.isChannelPinned(card.dataset.map) ? card : sortedMovable[cursor++]);

            // 順序沒變就不動 DOM，避免每秒重排造成畫面閃爍
            if (cards.every((card, index) => card === result[index])) return;

            result.forEach(card => container.appendChild(card));
        });
    }

    // ================================
    // 分流停用 / 啟用
    // ================================

    /**
     * 取得設定列所對應的 board（不是設定列則回傳 null）
     */
    getSettingsBoard(serverMapId) {
        return Object.keys(CHANNEL_SETTINGS_ROWS).find(board => CHANNEL_SETTINGS_ROWS[board] === serverMapId) || null;
    }

    /**
     * 套用資料庫設定列的停用清單
     */
    applyDisabledChannelsFromRow(board, spawnMinutes) {
        const set = this.disabledChannels[board];
        if (!set) return;

        set.clear();
        (Array.isArray(spawnMinutes) ? spawnMinutes : []).forEach(value => {
            const channel = parseInt(value, 10);
            if (!isNaN(channel)) set.add(channel);
        });
    }

    // ================================
    // 固定 / 調整中
    // ================================

    /**
     * 該分流目前是否固定（手動固定 或 微調中的暫時固定）
     */
    isChannelPinned(mapId) {
        if (this.adjustingMapId === mapId && Date.now() < this.adjustingUntil) return true;
        return this.pinnedChannels.has(mapId);
    }

    /**
     * 該分流是否正在被微調（需要高亮）
     */
    isChannelAdjusting(mapId) {
        return this.adjustingMapId === mapId && Date.now() < this.adjustingUntil;
    }

    /**
     * 手動固定 / 取消固定（存於 localStorage，屬於個人版面偏好）
     */
    toggleChannelPinned(mapId) {
        if (this.pinnedChannels.has(mapId)) {
            this.pinnedChannels.delete(mapId);
        } else {
            this.pinnedChannels.add(mapId);
        }

        try {
            localStorage.setItem('soulstone-pinned-channels', JSON.stringify(Array.from(this.pinnedChannels)));
        } catch (e) {
            console.warn('[ChannelPin] 無法寫入 localStorage:', e);
        }

        this.updateAllDisplays();
    }

    /**
     * 開始微調：暫時固定並高亮該分流，避免調整途中換位按到別人
     */
    markAdjusting(mapId) {
        this.adjustingMapId = mapId;
        this.adjustingUntil = Date.now() + this.ADJUST_PIN_DURATION;
    }

    /**
     * 更新卡片上的固定按鈕（固定 / 取消固定 / 調整中）
     */
    updateChannelPin(mapId) {
        const btn = document.querySelector(`.channel-pin-btn[data-map="${mapId}"]`);
        if (!btn) return;

        const adjusting = this.isChannelAdjusting(mapId);
        const pinned = this.pinnedChannels.has(mapId);

        btn.textContent = adjusting ? t('btnAdjusting') : (pinned ? t('btnUnpinChannel') : t('btnPinChannel'));
        btn.classList.toggle('is-pinned', pinned && !adjusting);
        btn.classList.toggle('is-adjusting', adjusting);
        btn.title = adjusting ? t('adjustingHint') : (pinned ? t('unpinHint') : t('pinHint'));
    }

    /**
     * 固定 / 調整中的卡片樣式
     */
    applyPinState(mapId) {
        const cardEl = document.getElementById(`card-${mapId}`);
        if (!cardEl) return;

        cardEl.classList.toggle('is-pinned', this.pinnedChannels.has(mapId));
        cardEl.classList.toggle('is-adjusting', this.isChannelAdjusting(mapId));
    }

    // ================================
    // 平原伺服器靜音 / 關閉個人提醒（僅存於個人 localStorage，不影響他人）
    // ================================

    /**
     * 該 board 是否已被使用者在自己的瀏覽器設為靜音
     */
    isBoardMuted(board) {
        return !!(board && this.mutedBoards && this.mutedBoards.has(board));
    }

    /**
     * 該分流所屬的 board 是否已被使用者設為靜音
     */
    isMapMuted(mapId) {
        const map = CONFIG.MAPS.find(m => m.id === mapId);
        return !!(map && this.isBoardMuted(map.board));
    }

    /**
     * 切換某個平原伺服器 board（如 plain-tw / plain-asia）的個人靜音狀態
     */
    toggleBoardMuted(board) {
        if (!board) return;
        if (this.mutedBoards.has(board)) {
            this.mutedBoards.delete(board);
        } else {
            this.mutedBoards.add(board);
        }

        try {
            localStorage.setItem('soulstone-muted-boards', JSON.stringify(Array.from(this.mutedBoards)));
        } catch (e) {
            console.warn('[BoardMute] 無法寫入 localStorage:', e);
        }

        this.updateAllDisplays();
    }

    /**
     * 更新平原 board 標題上的靜音開關按鈕與整體 board 外觀
     */
    updateBoardMuteButtons() {
        document.querySelectorAll('.board-mute-btn').forEach(btn => {
            const boardId = btn.dataset.board;
            const muted = this.isBoardMuted(boardId);
            btn.textContent = muted ? t('btnBoardMuteOn') : t('btnBoardMuteOff');
            btn.classList.toggle('is-muted', muted);
            btn.title = muted ? t('boardMuteHintOn') : t('boardMuteHintOff');
            btn.setAttribute('aria-pressed', muted ? 'true' : 'false');

            const boardEl = btn.closest('.blood-hero-board');
            if (boardEl) {
                boardEl.classList.toggle('board-muted', muted);
            }
        });
    }

    /**
     * 當該分流所屬的 board 被使用者設為靜音時，移除所有視覺閃爍與紅色/紫色高亮提醒（僅影響自己畫面）
     */
    applyMutedState(mapId) {
        const cardEl = document.getElementById(`card-${mapId}`);
        if (!cardEl) return;

        const muted = this.isMapMuted(mapId);
        cardEl.classList.toggle('channel-muted', muted);
        if (!muted) return;

        cardEl.classList.remove('urgent', 'soon');
        const statusEl = document.getElementById(`status-${mapId}`);
        if (statusEl) {
            statusEl.classList.remove('blinking-text', 'danger', 'warning');
        }
        const countdownEl = document.getElementById(`countdown-${mapId}`);
        if (countdownEl) {
            countdownEl.classList.remove('danger', 'warning');
        }
    }

    /**
     * 該分流是否已被停用
     */
    isChannelDisabled(mapId) {
        const map = CONFIG.MAPS.find(m => m.id === mapId);
        if (!map) return false;

        const set = this.disabledChannels[map.board];
        return !!(set && set.has(map.channel));
    }

    /**
     * 切換分流的停用狀態：停用後固定排在最下面，狀態寫入資料庫供所有人同步
     */
    async toggleChannelDisabled(mapId) {
        const map = CONFIG.MAPS.find(m => m.id === mapId);
        if (!map) return;

        const board = map.board;
        const settingsRow = CHANNEL_SETTINGS_ROWS[board];
        if (!settingsRow) return;

        const set = this.disabledChannels[board];
        const previous = new Set(set);
        if (set.has(map.channel)) {
            set.delete(map.channel);
        } else {
            set.add(map.channel);
        }

        // 先更新畫面，再寫入資料庫
        this.updateAllDisplays();

        if (!this.supabase) {
            console.warn('[ChannelToggle] 未連線資料庫，停用狀態僅暫存於本頁');
            return;
        }

        const channels = Array.from(set).sort((a, b) => a - b);
        try {
            const { error } = await this.supabase
                .from('soulstone_timers')
                .upsert({
                    map_id: settingsRow,
                    spawn_minutes: channels,
                    updated_at: this.getCurrentServerTime().toISOString()
                }, { onConflict: 'map_id' });

            if (error) throw error;

            // 讀回比對，確保寫入成功且其他人看到相同狀態
            const { data, error: readError } = await this.supabase
                .from('soulstone_timers')
                .select('spawn_minutes')
                .eq('map_id', settingsRow)
                .maybeSingle();

            if (readError) throw readError;

            this.applyDisabledChannelsFromRow(board, data ? data.spawn_minutes : channels);
            this.updateAllDisplays();
            console.log(`[ChannelToggle] ${mapId} 停用狀態已寫入 (${channels.join(',') || '無'})`);
        } catch (e) {
            console.error('[ChannelToggle] 寫入停用狀態失敗:', e);
            this.disabledChannels[board] = previous;
            this.updateAllDisplays();
            alert(t('toggleSaveFailed'));
        }
    }

    /**
     * 更新卡片上的停用/啟用按鈕
     */
    updateChannelToggle(mapId) {
        const btn = document.querySelector(`.channel-toggle-btn[data-map="${mapId}"]`);
        if (!btn) return;

        const disabled = this.isChannelDisabled(mapId);
        btn.textContent = disabled ? t('btnEnableChannel') : t('btnDisableChannel');
        btn.classList.toggle('is-disabled', disabled);
        btn.title = disabled ? t('toggleEnableHint') : t('toggleDisableHint');
        btn.setAttribute('aria-pressed', disabled ? 'true' : 'false');
    }

    /**
     * 停用中的分流：狀態文字改為「已停用」，卡片內容變暗
     */
    applyDisabledState(mapId) {
        const cardEl = document.getElementById(`card-${mapId}`);
        if (!cardEl) return;

        const disabled = this.isChannelDisabled(mapId);
        cardEl.classList.toggle('channel-disabled', disabled);
        if (!disabled) return;

        const statusEl = document.getElementById(`status-${mapId}`);
        if (statusEl) {
            statusEl.textContent = t('statusDisabled');
            statusEl.className = 'map-status disabled';
        }
    }

    /**
     * 排序用的時間鍵：越小越先出現
     */
    getSpawnSortKey(mapId) {
        // 已停用的分流一律排在最下面
        if (this.isChannelDisabled(mapId)) return Number.MAX_SAFE_INTEGER;

        const state = this.state[mapId];
        if (!state || !state.nextSpawn) return Number.MAX_SAFE_INTEGER - 1;

        const spawnTime = state.nextSpawn.getTime();
        const now = this.getCurrentServerTime().getTime();

        // 已經出現中 → 當下就是最優先
        return spawnTime <= now ? now : spawnTime;
    }

    /**
     * ====================================================================
     * updateDisplay - 核心顯示邏輯（v3 完全重寫）
     * 
     * 設計原則：
     * 1. 此函數「只讀不寫」— 永遠不修改 state 或寫入 DB
     * 2. 自動推進透過純計算處理，不觸發任何副作用
     * 3. 微調按鈕永遠不會意外觸發循環推進
     * 
     * 三個顯示階段：
     * Phase 1 (remaining > 0): 等待出現 → 顯示倒數
     * Phase 2 (0 < spawnAge < 20min): 靈石已出現 → 消失倒數
     * Phase 3 (spawnAge >= 20min): 已消失 → 計算下一輪倒數（純顯示）
     * ====================================================================
     */
    updateDisplay(mapId) {
        this.updateDisplayInner(mapId);
        this.applyDisabledState(mapId);
        this.applyMutedState(mapId);
        this.applyPinState(mapId);
    }

    updateDisplayInner(mapId) {
        const state = this.state[mapId];
        const now = this.getCurrentServerTime();

        const nextEl = document.getElementById(`next-${mapId}`);
        const countdownEl = document.getElementById(`countdown-${mapId}`);
        const statusEl = document.getElementById(`status-${mapId}`);
        const cardEl = document.getElementById(`card-${mapId}`);
        if (!cardEl) return;
        const collectedBtn = cardEl.querySelector('.collected-btn');
        const timerLabel = document.getElementById(`timer-label-${mapId}`);

        // --- 無資料：等待設定 ---
        if (!state.nextSpawn) {
            nextEl.closest('.timer-row').querySelector('.timer-label').textContent = t('nextSpawn');
            nextEl.textContent = '--:--:--';
            countdownEl.textContent = '--:--:--';
            statusEl.textContent = t('statusWaiting');
            statusEl.className = 'map-status';
            this.updateCollectedBtnState(collectedBtn, isBloodMode);
            return;
        }

        const DESPAWN = CONFIG.DESPAWN_WINDOW;
        const CYCLE = CONFIG.DEFAULT_INTERVAL;

        // 無縫將時間推進到「與目前時間相關」的這一個循環
        // （與快捷列共用 getCurrentSpawnTime，兩邊推算出的時間永遠一致）
        const currentNextSpawn = this.getCurrentSpawnTime(mapId).getTime();

        // 重要：如果發現時間已經跨越到新的循環，立刻重置本地狀態
        if (currentNextSpawn !== state.nextSpawn.getTime()) {
            state.nextSpawn = new Date(currentNextSpawn);
            state.collectedUsed = false;
        }

        // 核心修正：如果下一次出現時間 (nextSpawn) 已經到達或過去，代表這是新一波靈石，
        // 必須將採集狀態 (collectedUsed) 視為未採集 (false)，避免舊標記阻擋「已撿完」按鈕點擊。
        if (state.nextSpawn && state.nextSpawn.getTime() <= now.getTime()) {
            state.collectedUsed = false;
        }

        const remaining = currentNextSpawn - now.getTime();
        const spawnAge = -remaining; // 正數代表已經過了出現時間多久
        const isCurrentCycleCollected = (currentNextSpawn === state.nextSpawn.getTime()) ? state.collectedUsed : false;

        // 取得上一次的倒數時間，用來精準判斷「跨越時間點」的瞬間
        const prevRemaining = this.lastRemaining[mapId];
        this.lastRemaining[mapId] = remaining;

        // === Phase 1: 等待出現 (remaining > 0) ===
        if (remaining > 0) {
            nextEl.closest('.timer-row').querySelector('.timer-label').textContent = t('nextSpawn');
            nextEl.textContent = this.formatTime(new Date(currentNextSpawn));
            if (timerLabel) timerLabel.textContent = t('remaining');
            countdownEl.textContent = this.formatDuration(remaining);

            // 警報 (精準判斷：跨過提前時間時觸發)；已停用或個人已靜音的分流不響
            if (!this.isChannelDisabled(mapId) && !this.isMapMuted(mapId)
                && remaining <= CONFIG.ALARM_BEFORE && prevRemaining > CONFIG.ALARM_BEFORE) {
                this.triggerAlert(mapId, 'soon');
            }
            
            if (remaining <= CONFIG.WARNING_BEFORE) {
                statusEl.textContent = t('statusUpcoming');
                statusEl.className = 'map-status danger';
                cardEl.classList.add('soon');
                cardEl.classList.remove('urgent');
                countdownEl.className = remaining <= CONFIG.DANGER_BEFORE
                    ? 'timer-countdown danger'
                    : 'timer-countdown warning';
            } else {
                statusEl.textContent = isCurrentCycleCollected ? t('collected') : t('notCollected');
                statusEl.className = isCurrentCycleCollected ? 'map-status active' : 'map-status warning';
                cardEl.classList.remove('urgent', 'soon');
                countdownEl.className = 'timer-countdown';
            }

            this.updateCollectedBtnState(collectedBtn, isBloodMode);
            return;
        }

        // === Phase 2: 靈石已出現，消失倒數 (0 <= spawnAge < 20min) ===
        if (spawnAge < DESPAWN) {
            const despawnRemaining = DESPAWN - spawnAge;
            const nextCycleTime = new Date(currentNextSpawn + CYCLE);

            // 靈石剛出現時觸發專屬音效（精準判斷：從大於0變成小於等於0的瞬間）；已停用或個人已靜音的分流不響
            if (!this.isChannelDisabled(mapId) && !this.isMapMuted(mapId) && remaining <= 0 && prevRemaining > 0) {
                this.triggerAlert(mapId, 'spawn');
            }

            nextEl.closest('.timer-row').querySelector('.timer-label').textContent = t('nextWave');
            nextEl.textContent = this.formatTime(nextCycleTime);
            if (timerLabel) timerLabel.textContent = t('despawning');
            countdownEl.textContent = this.formatDuration(despawnRemaining);
            countdownEl.className = 'timer-countdown danger';
            statusEl.textContent = t('spawning');
            statusEl.className = 'map-status danger blinking-text';
            cardEl.classList.add('urgent');
            cardEl.classList.remove('soon');

            this.updateCollectedBtnState(collectedBtn, true);
            return;
        }
    }

    updateCollectedBtnState(btn, canCollect) {
        if (!btn) return;

        if (!canCollect) {
            btn.classList.add('disabled');
            btn.classList.remove('used');
            btn.disabled = true;
            btn.style.opacity = '0.5';
            btn.style.cursor = 'not-allowed';
            btn.textContent = t('btnCollected');
        } else {
            btn.classList.remove('disabled', 'used');
            btn.disabled = false;
            btn.style.opacity = '1';
            btn.style.cursor = 'pointer';
            btn.textContent = t('btnCollected');
        }
    }

    formatTime(date) {
        return date.toLocaleTimeString('zh-TW', {
            timeZone: this.currentTimeZone,
            hour12: false,
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit'
        });
    }

    formatDuration(ms) {
        const totalSeconds = Math.floor(ms / 1000);
        const hours = Math.floor(totalSeconds / 3600);
        const minutes = Math.floor((totalSeconds % 3600) / 60);
        const seconds = totalSeconds % 60;

        if (hours > 0) {
            return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
        }
        return `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
    }

    updateConnectionStatus(online) {
        const statusEl = document.getElementById('connection-status');
        const dotEl = statusEl.querySelector('.connection-dot');
        const textEl = statusEl.querySelector('.connection-text');

        if (online) {
            dotEl.className = 'connection-dot online';
            textEl.textContent = currentLang === 'en' ? 'Online (Supabase)' : '已連線 (Supabase)';
        } else {
            dotEl.className = 'connection-dot offline';
            textEl.textContent = currentLang === 'en' ? 'Offline (Local)' : '離線 (本地模式)';
        }
    }

    updateLastUpdated() {
        const el = document.getElementById('last-updated');
        if (!el) return;

        if (!this.lastSyncTime) {
            el.textContent = currentLang === 'en' ? '🕒 Initializing clock sync...' : '🕒 正在與伺服器同步計時...';
            return;
        }

        const timeStr = this.lastSyncTime.toLocaleTimeString(currentLang === 'en' ? 'en-US' : 'zh-TW');
        el.textContent = `${t('lastUpdated')}${timeStr} (Server)`;
    }

    updateLanguage() {
        document.querySelectorAll('[data-i18n]').forEach(el => {
            const key = el.getAttribute('data-i18n');
            const translation = t(key);
            if (translation) {
                // Ignore title, handled below
                if (key !== 'title') el.textContent = translation;
            }
        });
        
        const toggleBtn = document.getElementById('lang-toggle');
        if (toggleBtn) toggleBtn.textContent = t('langToggle');

        // Update Title with Server Info
        document.title = isBloodMode ? t('title') : `${currentServerLabel} | ${t('title')}`;
        const logoText = document.querySelector('.logo-text');
        if (logoText) {
            logoText.textContent = isBloodMode ? t('title') : `${t('title')} (${currentServerLabel})`;
        }

        this.updateAllDisplays();
        this.updateClock();
        this.updateConnectionStatus(this.supabase !== null);
        this.updateLastUpdated();
        this.updateAlarmBtn(document.getElementById('alarm-toggle'));

        // 時間值可點擊手動編輯
        document.querySelectorAll('.timer-value').forEach(el => {
            el.title = t('editTimeHint');
        });
    }

    updateAlarmBtn(btn) {
        if (!btn) return;
        btn.innerHTML = this.alarmEnabled
            ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>'
            : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.73 21a2 2 0 0 1-3.46 0"/><path d="M18.63 13A17.89 17.89 0 0 1 18 8"/><path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14"/><path d="M18 8a6 6 0 0 0-9.33-5"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';
        btn.style.background = this.alarmEnabled ? 'var(--accent-orange)' : '';
        const statusText = this.alarmEnabled ? t('alarmOn') : t('alarmOff');
        const settingText = t('alarmSetting', this.alarmMinutes);
        btn.title = `${statusText} | ${settingText}\n(右鍵切換提醒時間)`;
    }

    ensureAudioUnlocked() {
        this.hasInteracted = true;
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return null;
            if (!this.audioCtx) {
                this.audioCtx = new AudioCtx();
            }
            if (this.audioCtx.state === 'suspended' || this.audioCtx.state === 'interrupted') {
                this.audioCtx.resume().catch(() => {});
            }
            // iOS Safari 靜音緩衝解鎖：確保第一次觸控後就能出聲
            if (!this._audioBufferUnlocked && this.audioCtx.state === 'running') {
                const buf = this.audioCtx.createBuffer(1, 1, 22050);
                const src = this.audioCtx.createBufferSource();
                src.buffer = buf;
                src.connect(this.audioCtx.destination);
                src.start(0);
                this._audioBufferUnlocked = true;
            }
        } catch (e) {}
        return this.audioCtx;
    }

    async requestWakeLock() {
        if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return;
        if (this.wakeLock && !this.wakeLock.released) return;
        try {
            this.wakeLock = await navigator.wakeLock.request('screen');
            this.wakeLock.addEventListener('release', () => {
                this.wakeLock = null;
            });
        } catch (e) {
            // 瀏覽器或省電模式不允許時靜默忽略
        }
    }

    triggerAlert(mapId, kind) {
        if (!this.alarmEnabled) return;
        if (kind === 'spawn') {
            this.playSpawnSound();
        } else {
            this.playAlarm();
        }
        try {
            if ('vibrate' in navigator) {
                navigator.vibrate(kind === 'spawn' ? [220, 100, 220, 100, 220] : [180, 90, 180]);
            }
        } catch (e) {}
        const map = MAPS.find(m => m.id === mapId);
        if (map) {
            const label = map.channel ? `${map.name} ${map.channel}分流` : map.name;
            const msg = kind === 'spawn'
                ? `${label} ${t('spawning')}`
                : `${label} ${t('statusUpcoming')} (${this.alarmMinutes}m)`;
            this.showToast(msg);
        }
    }

    // 提前警報音效：柔和的 Ding-Dong
    playAlarm() {
        if (!this.alarmEnabled) return;
        const ctx = this.audioCtx || this.ensureAudioUnlocked();
        if (!ctx) return;

        const play = () => {
            try {
                const playTone = (freq, startTime, duration) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, startTime);
                    gain.gain.setValueAtTime(0, startTime);
                    gain.gain.linearRampToValueAtTime(0.4, startTime + 0.05);
                    gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(startTime);
                    osc.stop(startTime + duration);
                };

                const now = ctx.currentTime;
                playTone(880, now, 0.4);           // A5 - ding
                playTone(1108.73, now + 0.2, 0.4); // C#6 - dong
            } catch (e) { /* fail silently */ }
        };

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            ctx.resume().then(play).catch(() => {});
        } else {
            play();
        }
    }

    // 靈石出現音效：木琴聲 (四聲)
    playSpawnSound() {
        if (!this.alarmEnabled) return;
        const ctx = this.audioCtx || this.ensureAudioUnlocked();
        if (!ctx) return;

        const play = () => {
            try {
                const now = ctx.currentTime;

                // 產生木琴般的短促敲擊聲
                const playMarimbaTone = (freq, startTime) => {
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    
                    // Sine 波加上極快的衰減，模仿木琴的共鳴
                    osc.type = 'sine';
                    osc.frequency.setValueAtTime(freq, startTime);
                    
                    gain.gain.setValueAtTime(0, startTime);
                    gain.gain.linearRampToValueAtTime(0.8, startTime + 0.01); // 極快的 Attack
                    gain.gain.exponentialRampToValueAtTime(0.001, startTime + 0.3); // 短促的 Decay
                    
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start(startTime);
                    osc.stop(startTime + 0.35);
                };

                // 四聲清脆的木琴敲擊
                playMarimbaTone(1046.50, now);          // C6
                playMarimbaTone(1174.66, now + 0.15);   // D6
                playMarimbaTone(1318.51, now + 0.3);    // E6
                playMarimbaTone(1567.98, now + 0.45);   // G6
            } catch (e) { /* fail silently */ }
        };

        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
            ctx.resume().then(play).catch(() => {});
        } else {
            play();
        }
    }

    startUpdateLoop() {
        const tick = () => this.updateAllDisplays();
        const fallback = () => {
            if (!this._tickFallback) this._tickFallback = setInterval(tick, 1000);
        };
        // 用 Web Worker 當節拍器：分頁在背景時，主執行緒的 setInterval 會被瀏覽器降到
        // 每分鐘一次（提醒會延遲），Worker 的計時器不受影響，所以倒數與警報仍準時。
        try {
            const blob = new Blob(['setInterval(function(){postMessage(0)},1000)'],
                                  { type: 'application/javascript' });
            this.tickWorker = new Worker(URL.createObjectURL(blob));
            this.tickWorker.onmessage = tick;
            this.tickWorker.onerror = () => { this.tickWorker = null; fallback(); };
        } catch (e) {
            fallback();
        }
    }

    // ================================
    // Event Listeners
    // ================================

    setupEventListeners() {
        // 警報切換 button (click = on/off)
        const alarmToggle = document.getElementById('alarm-toggle');
        const alarmTimeBtn = document.getElementById('alarm-time');

        const updateAlarmTimeBtn = () => {
            if (alarmTimeBtn) {
                alarmTimeBtn.textContent = `${this.alarmMinutes}m`;
            }
        };
        updateAlarmTimeBtn();

        if (alarmToggle) {
            this.updateAlarmBtn(alarmToggle);
            alarmToggle.addEventListener('click', () => {
                this.ensureAudioUnlocked();
                this.requestWakeLock();
                this.alarmEnabled = !this.alarmEnabled;
                localStorage.setItem('soulstone-alarm-enabled', this.alarmEnabled);
                this.updateAlarmBtn(alarmToggle);
                
                // 開啟時立刻試播一聲讓玩家確認音量
                if (this.alarmEnabled) this.playAlarm();
            });

            // 保留右鍵切換（電腦用戶方便）
            alarmToggle.addEventListener('contextmenu', (e) => {
                e.preventDefault();
                const opts = CONFIG.ALARM_BEFORE_OPTIONS;
                const currentIdx = opts.indexOf(this.alarmMinutes);
                const nextIdx = (currentIdx + 1) % opts.length;
                this.alarmMinutes = opts[nextIdx];
                localStorage.setItem('soulstone-alarm-minutes', this.alarmMinutes);
                this.updateAlarmBtn(alarmToggle);
                updateAlarmTimeBtn();
                this.showToast(t('alarmSetting', this.alarmMinutes));
            });
        }

        // 提醒時間按鈕 (點擊循環 1 → 3 → 5 → 1...)
        if (alarmTimeBtn) {
            alarmTimeBtn.addEventListener('click', () => {
                const opts = CONFIG.ALARM_BEFORE_OPTIONS;
                const currentIdx = opts.indexOf(this.alarmMinutes);
                const nextIdx = (currentIdx + 1) % opts.length;
                this.alarmMinutes = opts[nextIdx];
                localStorage.setItem('soulstone-alarm-minutes', this.alarmMinutes);
                updateAlarmTimeBtn();
                if (alarmToggle) this.updateAlarmBtn(alarmToggle);
                this.showToast(t('alarmSetting', this.alarmMinutes));
            });
        }

        // 語言切換 button
        const langToggle = document.getElementById('lang-toggle');
        if (langToggle) {
            langToggle.addEventListener('click', () => {
                currentLang = currentLang === 'zh' ? 'en' : 'zh';
                localStorage.setItem('soulstone-lang', currentLang);
                this.updateLanguage();
            });
        }

        // 時區切換 select
        const tzSelect = document.getElementById('timezone-select');
        if (tzSelect) {
            tzSelect.value = this.currentTimeZone;
            tzSelect.addEventListener('change', (e) => {
                this.currentTimeZone = e.target.value;
                localStorage.setItem('soulstone-timezone', this.currentTimeZone);
                this.updateClock();
                this.updateAllDisplays();
            });
        }

        // 初始套用語言
        this.updateLanguage();

        // 出現靈石 buttons
        document.querySelectorAll('.set-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mapId = e.currentTarget.dataset.map;
                this.handleSetSpawn(mapId);
            });
        });

        // 校正（收到提醒）buttons — 顯示確認視窗
        document.querySelectorAll('.interval-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mapId = e.currentTarget.dataset.map;
                this.handleSetIntervalSpawn(mapId);
            });
        });

        // 時間微調 buttons
        document.querySelectorAll('.btn-adjust').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mapId = e.currentTarget.dataset.map;
                const amount = parseInt(e.currentTarget.dataset.amount, 10);
                const unit = e.currentTarget.dataset.unit || 'minute';
                this.adjustTime(mapId, amount, unit);
            });
        });

        // 手動編輯預計出現時間：點擊時間值開啟編輯器
        document.querySelectorAll('.timer-value').forEach(el => {
            el.addEventListener('click', () => {
                this.openTimeEditor(el.id.replace('next-', ''));
            });
        });

        document.querySelectorAll('.time-editor-save').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.saveManualTime(e.currentTarget.dataset.map);
            });
        });

        document.querySelectorAll('.time-editor-cancel').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.closeTimeEditor(e.currentTarget.dataset.map);
            });
        });

        document.querySelectorAll('.time-editor-input').forEach(input => {
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    this.saveManualTime(input.dataset.map);
                } else if (e.key === 'Escape') {
                    this.closeTimeEditor(input.dataset.map);
                }
            });
        });

        document.querySelectorAll('.time-editor-seg').forEach(input => {
            const selectAll = () => {
                requestAnimationFrame(() => {
                    try {
                        input.setSelectionRange(0, input.value.length);
                    } catch (_) {
                        input.select();
                    }
                });
            };

            input.addEventListener('focus', selectAll);
            input.addEventListener('click', selectAll);

            input.addEventListener('input', () => {
                const digits = input.value.replace(/\D/g, '').slice(0, 2);
                if (input.value !== digits) input.value = digits;

                if (digits.length === 2) {
                    const editor = input.closest('.time-editor');
                    const seg = input.dataset.seg;
                    const nextSeg = seg === 'hour' ? 'min' : (seg === 'min' ? 'sec' : null);
                    if (nextSeg) {
                        const nextInput = editor?.querySelector(`.time-editor-${nextSeg}`);
                        if (nextInput) {
                            nextInput.focus();
                            requestAnimationFrame(() => {
                                try {
                                    nextInput.setSelectionRange(0, nextInput.value.length);
                                } catch (_) {
                                    nextInput.select();
                                }
                            });
                        }
                    }
                }
            });

            input.addEventListener('blur', () => {
                const digits = input.value.replace(/\D/g, '');
                if (digits.length === 1) {
                    input.value = `0${digits}`;
                }
            });

            input.addEventListener('keydown', (e) => {
                if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
                e.preventDefault();
                const max = input.dataset.seg === 'hour' ? 23 : 59;
                const cur = parseInt(input.value, 10);
                const base = Number.isNaN(cur) ? 0 : cur;
                const next = e.key === 'ArrowUp' ? (base + 1) % (max + 1) : (base + max) % (max + 1);
                input.value = String(next).padStart(2, '0');
                selectAll();
            });
        });

        // 已撿完 buttons
        document.querySelectorAll('.collected-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const mapId = e.currentTarget.dataset.map;
                this.handleMarkCollected(mapId);
            });
        });

        // 固定 / 取消固定：讓該分流固定在目前位置，不再自動換位
        document.querySelectorAll('.channel-pin-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleChannelPinned(e.currentTarget.dataset.map);
            });
        });

        // 停用 / 啟用分流：停用後固定排在最下面
        document.querySelectorAll('.channel-toggle-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleChannelDisabled(e.currentTarget.dataset.map);
            });
        });

        // 平原伺服器個人靜音開關（僅影響自己的瀏覽器，關閉該伺服器平原的聲音與視覺提醒）
        document.querySelectorAll('.board-mute-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.toggleBoardMuted(e.currentTarget.dataset.board);
            });
        });

        // 血風高原快捷按鈕（血風1~血風5）：位置固定，避免卡片重排後點錯分流
        document.querySelectorAll('.quick-kill-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const mapId = e.currentTarget.dataset.map;

                // 事件結束後 currentTarget 會變 null，先取出按鈕參照
                const btn = e.currentTarget;

                // 已停用 → 略過並寫出原因，避免誤寫入
                if (this.isChannelDisabled(mapId)) {
                    console.warn(`[QuickKill] ${mapId} 已停用，略過`);
                    this.flashQuickHint(btn, t('qkStateDisabled'));
                    return;
                }

                // 只有 BOSS 出現前 3 分鐘 ~ 出現後 20 分鐘可以點
                // 其他時間點了要說明原因，不然會以為按鈕壞掉
                const timing = this.getQuickClickTiming(mapId);
                if (!timing) {
                    console.warn(`[QuickKill] ${mapId} 尚未設定出現時間，略過`);
                    this.flashQuickHint(btn, t('qkMsgNoTime'));
                    return;
                }
                if (!timing.clickable) {
                    const waitMin = Math.ceil((timing.remaining - CONFIG.QUICK_CLICK_BEFORE) / 60000);
                    const message = waitMin > 0
                        ? t('qkMsgEarly', t('qkWaitTextShort', waitMin))
                        : t('qkMsgLate');
                    console.warn(`[QuickKill] ${mapId} 目前不在可點擊時段（${message}），略過`);
                    this.flashQuickHint(btn, message);
                    return;
                }

                // 若同區還有較早出現的分流尚未點掉，禁止先點較晚出現的分流
                const blocker = this.getQuickClickBlocker(mapId);
                if (blocker) {
                    const blockerName = t(blocker.region === 'plain' ? 'qkPlainLabel' : 'qkLabel', blocker.channel);
                    const message = t('qkMsgWaitFirst', blockerName);
                    console.warn(`[QuickKill] ${mapId} 需先點擊較早出現的 ${blocker.id}，略過`);
                    this.flashQuickHint(btn, message);
                    return;
                }

                await this.markCollected(mapId);
                CONFIG.MAPS.forEach(m => this.updateQuickButton(m.id));
            });
        });
    }

    // ================================
    // 確認對話框處理
    // ================================

    handleSetIntervalSpawn(mapId) {
        // 直接執行，移除再次確認對話框
        this.setNextIntervalTime(mapId);
    }

    handleSetSpawn(mapId) {
        // 直接執行，移除再次確認對話框
        this.setSpawnTime(mapId);
    }

    handleMarkCollected(mapId) {
        const state = this.state[mapId];

        if (!state.nextSpawn && !isBloodMode) {
            return;
        }

        // 直接執行已撿完 / BOSS 已死掉，內部的 markCollected 會處理循環重置與狀態檢查
        this.markCollected(mapId);
    }

    showToast(message) {
        // Disabled based on user request
    }

    // ================================
    // Notifications (保留原有功能)
    // ================================

    checkNotificationPermission() {
        if (!('Notification' in window)) {
            console.log('This browser does not support notifications');
            return;
        }
    }

    async requestNotificationPermission() {
        if (!('Notification' in window)) return;

        try {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                this.showNotification('靈石追蹤器', '🔔 通知已開啟！當靈石快出現時，我會提醒你。');
            }
        } catch (error) {
            console.error('Error requesting notification permission:', error);
        }
    }

    showNotification(title, body) {
        if (Notification.permission !== 'granted') return;

        try {
            const notification = new Notification(title, {
                body,
                icon: '💎',
                badge: '💎',
                tag: title
            });

            setTimeout(() => notification.close(), 10000);
            notification.onclick = () => {
                window.focus();
                notification.close();
            };
        } catch (error) {
            console.error('Error showing notification:', error);
        }
    }
}

// ================================
// Initialize App
// ================================

document.addEventListener('DOMContentLoaded', () => {
    window.soulstoneTracker = new SoulstoneTracker();
});
