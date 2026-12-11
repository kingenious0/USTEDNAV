/**
 * USTEDNav — "Hungry? Campus Food Perks" experiment + Smart Android download.
 *
 * Shared by index.html (dark) and map.html (light). Theme comes from the
 * host page tokens in food-perks.css; this file only builds the pill, the
 * two-step picker, the confirmation toast and the index download bar.
 *
 * Storage keys (identical on both pages):
 *   ustednav_food_ab_group, ustednav_food_dismiss_count,
 *   ustednav_food_last_shown_at, ustednav_food_has_submitted,
 *   ustednav_food_pick, ustednav_food_pending, ustednav_device_id
 */
(function (root) {
  'use strict';

  var BASE_SPOTS = ['Inside Opoku Ware Hall Canteen', 'Atwima Canteen', 'Main Campus Canteen'];
  var MAINS = [
    { category: 'Waakye', emoji: '🍚', img: 'public/assets/WAKYE.jpg', extras: ['Free Egg', 'Extra Nne3ma (gari, talia, salad)'], spots: BASE_SPOTS },
    { category: 'Kenkey', emoji: '🌽', img: 'public/assets/KENKEY N OKRO.jpg', extras: ['Free Okro Stew'], spots: BASE_SPOTS },
    { category: 'Fried Yam', emoji: '🍟', img: 'public/assets/FRIED YAM.jpg', extras: ['Free Sausage'], spots: BASE_SPOTS },
    { category: 'Jollof', emoji: '🍛', img: 'public/assets/JOLLOF.jpg', extras: ['Free Egg', 'Free Sausage'], spots: BASE_SPOTS.concat(['Autonomy Hall Canteen']) },
    { category: 'Indomie', emoji: '🍜', img: 'public/assets/INDOMIE-USTED.jpg', extras: ['Free Egg'], spots: BASE_SPOTS }
  ];
  var PILL_TEXT = 'Free food extras next week — tap to pick yours →';
  var TOAST_TEXT = "Locked in! We're onboarding the top-voted canteen vendors for next week's free token drop.";
  var APK_URL = '/download/ustednav.apk';

  // v2 keys: this is a FRESH launch — state from the old experiment
  // (submitted/dismissed/cooldowns under the v1 keys) is ignored.
  var KEYS = {
    group: 'ustednav_food_ab_group',
    dismissCount: 'ustednav_food_v2_dismiss_count',
    lastShownAt: 'ustednav_food_v2_last_shown_at',
    lastOpenedAt: 'ustednav_food_v2_last_opened_at',
    lastDismissedAt: 'ustednav_food_v2_last_dismissed_at',
    hasSubmitted: 'ustednav_food_v2_has_submitted',
    pick: 'ustednav_food_v2_pick',
    pending: 'ustednav_food_pending',
    deviceId: 'ustednav_device_id',
    downloaded: 'ustednav_android_downloaded'
  };

  var hasWindow = typeof window !== 'undefined';
  var doc = hasWindow && typeof document !== 'undefined' ? document : null;
  var nav = hasWindow && typeof navigator !== 'undefined' ? navigator : {};
  var loc = hasWindow && root.location ? root.location : { pathname: '', search: '' };

  function storageProbe() {
    try {
      if (typeof localStorage === 'undefined') return false;
      var key = '__ustednav_food_probe__';
      localStorage.setItem(key, '1');
      localStorage.removeItem(key);
      return true;
    } catch (e) {
      return false;
    }
  }
  var storageOK = storageProbe();

  function lsGet(key) {
    if (!storageOK) return null;
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function lsSet(key, value) {
    if (!storageOK) return false;
    try { localStorage.setItem(key, String(value)); return true; } catch (e) { return false; }
  }
  function lsRemove(key) {
    if (!storageOK) return;
    try { localStorage.removeItem(key); } catch (e) {}
  }

  var params = new URLSearchParams(loc.search || '');
  var isDebug = params.get('food_debug') === '1';
  var forcedGroup = params.get('food_ab');
  if (forcedGroup !== 'pill_group' && forcedGroup !== 'control_group') forcedGroup = null;
  if (isDebug) root.USTED_FOOD_PERKS_DEBUG = true;

  function flipCoin() {
    try {
      var buf = new Uint32Array(1);
      (root.crypto || root.msCrypto).getRandomValues(buf);
      return (buf[0] & 1) ? 'pill_group' : 'control_group';
    } catch (e) {
      return Math.random() < 0.5 ? 'pill_group' : 'control_group';
    }
  }

  function validGroup(value) {
    return value === 'pill_group' || value === 'control_group' ? value : null;
  }

  function assignGroupToStorage(storage) {
    if (forcedGroup) return forcedGroup;
    var existing = null;
    try { existing = storage.getItem(KEYS.group); } catch (e) {}
    if (validGroup(existing)) return existing;
    var group = flipCoin();
    try { storage.setItem(KEYS.group, group); } catch (e) {}
    return group;
  }

  function resolveGroup() {
    if (forcedGroup) return forcedGroup;
    if (!storageOK) return 'control_group';
    return assignGroupToStorage(localStorage);
  }

  var abGroup = resolveGroup();
  if (isDebug) root.USTED_FOOD_AB_GROUP_OVERRIDE = abGroup;
  // No A/B anymore: the fixture/dock is for EVERYONE on both pages.
  var canUseFood = storageOK;

  function detectPage() {
    var path = String(loc.pathname || '').toLowerCase();
    if (/(^|\/)map\.html$/.test(path)) return 'map';
    if (/(^|\/)index\.html$/.test(path) || path === '/' || path === '') return 'index';
    if (doc && doc.getElementById('searchInput')) return 'map';
    return 'index';
  }
  var PAGE = detectPage();

  /* ── Meal window (Africa/Accra, GMT): 11:30–14:30 and 18:00–21:00 ── */
  function accraMinutes(date) {
    var d = date instanceof Date ? date : new Date(date);
    try {
      var parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Africa/Accra', hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
      }).formatToParts(d);
      var hour = 0, minute = 0;
      for (var i = 0; i < parts.length; i++) {
        if (parts[i].type === 'hour') hour = parseInt(parts[i].value, 10) || 0;
        if (parts[i].type === 'minute') minute = parseInt(parts[i].value, 10) || 0;
      }
      return hour * 60 + minute;
    } catch (e) {
      return d.getUTCHours() * 60 + d.getUTCMinutes();
    }
  }

  function isMealWindowForDate(date) {
    var m = accraMinutes(date);
    return (m >= 690 && m < 870) || (m >= 1080 && m < 1260);
  }

  function isMealNow() { return isMealWindowForDate(new Date()); }

  function msToNextMealCheck() {
    var now = new Date();
    var m = accraMinutes(now);
    var points = [690, 870, 1080, 1260];
    var next = null;
    for (var i = 0; i < points.length; i++) {
      if (points[i] > m) { next = points[i]; break; }
    }
    if (next === null) next = 690 + 1440;
    var seconds = now.getUTCSeconds ? now.getUTCSeconds() : 0;
    var ms = now.getMilliseconds ? now.getMilliseconds() : 0;
    return Math.max(1000, ((next - m) * 60 - seconds) * 1000 - ms + 250);
  }

  /* ── Analytics (guarded; debug logs to console only) ── */
  function safeGtag(eventName, eventParams) {
    var payload = eventParams || {};
    if (isDebug) {
      if (root.console && root.console.debug) root.console.debug('[USTED Food Perks]', eventName, payload);
      return;
    }
    try {
      if (typeof root.gtag === 'function') root.gtag('event', eventName, payload);
    } catch (e) {}
  }

  function maybeExpose() {
    if (!storageOK) return;
    if (!isMealNow()) return;
    var sessionKey = 'ustednav_food_exposed_' + PAGE;
    var already = false;
    try {
      already = root.sessionStorage && root.sessionStorage.getItem(sessionKey) === '1';
      if (!already && root.sessionStorage) root.sessionStorage.setItem(sessionKey, '1');
    } catch (e) {}
    if (already) return;
    safeGtag('food_experiment_exposed', { ab_group: abGroup, page: PAGE });
  }

  function trackNavigation(eventName, eventParams) {
    var payload = {};
    var src = eventParams || {};
    Object.keys(src).forEach(function (k) { payload[k] = src[k]; });
    payload.ab_group = abGroup;
    if (isDebug) {
      if (root.console && root.console.debug) root.console.debug('[USTED Food Perks]', eventName, payload);
      return;
    }
    try {
      if (root.CampusTelemetry && typeof root.CampusTelemetry.track === 'function') {
        root.CampusTelemetry.track(eventName, payload);
      } else {
        safeGtag(eventName, payload);
      }
    } catch (e) {}
  }

  /* ── Device id + vote persistence (Supabase REST, one row per device) ── */
  function makeDeviceId() {
    try {
      if (root.crypto && typeof root.crypto.randomUUID === 'function') return root.crypto.randomUUID();
    } catch (e) {}
    try {
      var bytes = new Uint8Array(16);
      root.crypto.getRandomValues(bytes);
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      var hex = [];
      for (var i = 0; i < bytes.length; i++) hex.push(('0' + bytes[i].toString(16)).slice(-2));
      return hex.slice(0, 4).join('') + '-' + hex.slice(4, 6).join('') + '-' + hex.slice(6, 8).join('') +
        '-' + hex.slice(8, 10).join('') + '-' + hex.slice(10, 16).join('');
    } catch (e) {
      return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0;
        return (c === 'x' ? r : (r & 0x3 | 0x8)).toString(16);
      });
    }
  }

  function getOrCreateDeviceId() {
    var existing = lsGet(KEYS.deviceId);
    if (existing) return existing;
    var id = makeDeviceId();
    lsSet(KEYS.deviceId, id);
    return id;
  }

  function getDbConfig() {
    var cfg = (root && root.APP_CONFIG) || {};
    var env = (root && root.ENV) || {};
    function pick() {
      try { return (env.supabaseUrl || cfg.SUPABASE_URL || '').trim().replace(/\/+$/, ''); } catch (e) { return ''; }
    }
    function pickKey() {
      try { return (env.supabaseKey || cfg.SUPABASE_ANON_KEY || '').trim(); } catch (e) { return ''; }
    }
    function pickSchema() {
      try { return (env.schema || cfg.DEFAULT_SCHEMA || '').trim(); } catch (e) { return ''; }
    }
    return { url: pick(), key: pickKey(), schema: pickSchema() };
  }

  function readPending() {
    var raw = lsGet(KEYS.pending);
    if (!raw) return null;
    try {
      var parsed = JSON.parse(raw);
      return parsed && parsed.row ? parsed : null;
    } catch (e) { return null; }
  }

  function savePending(row, attempts) {
    lsSet(KEYS.pending, JSON.stringify({ row: row, attempts: attempts, savedAt: Date.now() }));
  }

  async function writeVoteRow(row) {
    if (isDebug) {
      if (root.console && root.console.debug) root.console.debug('[USTED Food Perks] DB write (debug, skipped)', row);
      return true;
    }
    if (typeof fetch !== 'function') throw new Error('fetch unavailable');
    if (nav && nav.onLine === false) throw new Error('offline');
    var cfg = getDbConfig();
    if (!cfg.url || !cfg.key) throw new Error('Supabase config missing');
    var headers = {
      'apikey': cfg.key,
      'Authorization': 'Bearer ' + cfg.key,
      'Content-Type': 'application/json',
      'Prefer': 'return=minimal'
    };
    if (cfg.schema) {
      headers['Accept-Profile'] = cfg.schema;
      headers['Content-Profile'] = cfg.schema;
    }
    // Plain INSERT first. (Postgres RLS rejects INSERT..ON CONFLICT
    // DO UPDATE here — 401 even for brand-new rows — while plain
    // INSERT and a follow-up PATCH both pass the policies.)
    var res = await fetch(cfg.url + '/rest/v1/food_votes', {
      method: 'POST',
      headers: headers,
      body: JSON.stringify([row]),
      keepalive: true
    });
    if (res.status === 409) {
      // Device already voted: update its row in place
      var patch = await fetch(cfg.url + '/rest/v1/food_votes?device_id=eq.' + encodeURIComponent(row.device_id), {
        method: 'PATCH',
        headers: headers,
        body: JSON.stringify(row),
        keepalive: true
      });
      if (!patch.ok) throw new Error('food_votes update failed (' + patch.status + ')');
      return true;
    }
    if (!res.ok) throw new Error('food_votes write failed (' + res.status + ')');
    return true;
  }

  async function submitVoteToDb(row) {
    if (isDebug) { await writeVoteRow(row); return true; }
    if (!storageOK) return false;
    try {
      await writeVoteRow(row);
      lsRemove(KEYS.pending);
      return true;
    } catch (e) {
      savePending(row, 1);
      return false;
    }
  }

  async function retryPendingVote() {
    if (isDebug || !storageOK) return;
    var pending = readPending();
    if (!pending) return;
    var attempts = Number(pending.attempts) || 0;
    if (attempts >= 10) return;
    try {
      await writeVoteRow(pending.row);
      lsRemove(KEYS.pending);
    } catch (e) {
      savePending(pending.row, attempts + 1);
    }
  }

  /* ── DOM helpers ── */
  function qs(selector, scope) {
    return (scope || doc).querySelector(selector);
  }
  function qsa(selector, scope) {
    return Array.prototype.slice.call((scope || doc).querySelectorAll(selector));
  }
  function isVisibleEl(el) {
    if (!el || !doc) return false;
    try {
      var cs = root.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity || '1') <= 0.05) return false;
    } catch (e) {}
    var r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < root.innerHeight &&
      r.right > 0 && r.left < root.innerWidth;
  }
  function safeInsetBottom() {
    if (!doc || !doc.documentElement) return 0;
    try {
      var probe = doc.createElement('div');
      probe.style.cssText = 'position:fixed;bottom:env(safe-area-inset-bottom);height:0;visibility:hidden';
      doc.documentElement.appendChild(probe);
      var v = root.innerHeight - probe.getBoundingClientRect().bottom;
      probe.remove();
      return Math.max(0, Math.round(v || 0));
    } catch (e) { return 0; }
  }

  var state = {
    started: false,
    triggerReady: false,
    visible: false,
    shownFired: false,
    dismissed: false,
    sheetOpen: false,
    step: 1,
    category: '',
    freeExtra: '',
    spot: '',
    lastSearchActive: false,
    hideTimer: null,
    toastTimer: null,
    boundaryTimer: null,
    observer: null
  };

  var rootEl = null;
  var pillWrap = null, pillMain = null, pillDismiss = null;
  var backdropEl = null, sheetEl = null, sheetCaption = null, sheetTitle = null;
  var progressSegs = [], backBtn = null, closeBtn = null;
  var step1El = null, step2El = null, selectedChip = null, extrasEl = null, spotsEl = null, submitBtn = null;
  var toastEl = null;
  var lastFocused = null;

  var androidBar = null;
  var androidVisible = false;

  function ensureRoot() {
    if (rootEl) return rootEl;
    if (!doc || !doc.body) return null;
    rootEl = doc.createElement('div');
    rootEl.id = 'foodPerksRoot';
    rootEl.className = 'food-perks-root';
    rootEl.setAttribute('data-page', PAGE);
    var dark = PAGE === 'index' || (doc.body && doc.body.classList.contains('dark-theme'));
    rootEl.setAttribute('data-theme', dark ? 'dark' : 'light');
    doc.body.appendChild(rootEl);
    return rootEl;
  }

  function updateIndexStack() {
    if (!rootEl) return;
    var offset = 0;
    if (androidVisible) offset = Math.max(offset, 60);
    if (PAGE === 'index' && doc) {
      var banner = doc.getElementById('pwa-install-banner');
      if (banner && isVisibleEl(banner)) {
        try {
          var cs = root.getComputedStyle(banner);
          var r = banner.getBoundingClientRect();
          if ((cs.position === 'fixed' || cs.position === 'sticky') && r.height > 0) {
            offset = Math.max(offset, Math.ceil(r.height) + 8);
          }
        } catch (e) {}
      }
    }
    rootEl.style.setProperty('--fp-stack-offset', offset + 'px');
  }

  function updateToastOffset() {
    if (!rootEl) return;
    var offset = 0;
    if (PAGE === 'index' && androidVisible) offset = Math.max(offset, 60);
    if (PAGE === 'map' && doc) {
      var pwa = doc.getElementById('pwaInstallToast');
      if (pwa && pwa.classList.contains('show')) offset = Math.max(offset, 68);
    }
    rootEl.style.setProperty('--fp-toast-offset', offset + 'px');
  }

  /* ── Smart Android button (index.html only) ── */
  function androidShouldShow() {
    if (PAGE !== 'index') return false;
    var ua = String(nav.userAgent || '');
    var platform = '';
    try { platform = String((nav.userAgentData && nav.userAgentData.platform) || ''); } catch (e) {}
    var isAndroid = /Android/i.test(ua) || /Android/i.test(platform);
    var isIOS = /iPhone|iPad|iPod/.test(ua) ||
      (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
    if (!isAndroid || isIOS) return false;

    var search = params;
    if (search.get('source') === 'android_app') {
      lsSet(KEYS.downloaded, 'true');
      return false;
    }
    try {
      if (root.matchMedia('(display-mode: standalone)').matches ||
          root.matchMedia('(display-mode: fullscreen)').matches ||
          root.matchMedia('(display-mode: minimal-ui)').matches) return false;
    } catch (e) {}
    if (doc && String(doc.referrer || '').indexOf('android-app://') !== -1) return false;
    if (/;\s*wv\)/.test(ua) || root.USTEDNavAndroidApp) return false;
    if (lsGet(KEYS.downloaded) === 'true') return false;
    return true;
  }

  function hideAndroidButton() {
    if (!androidBar) return;
    androidVisible = false;
    updateIndexStack();
    updateToastOffset();
    var reduced = false;
    try { reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    if (reduced) {
      androidBar.hidden = true;
      return;
    }
    androidBar.classList.add('is-hiding');
    root.setTimeout(function () {
      if (androidBar) {
        androidBar.hidden = true;
        androidBar.classList.remove('is-hiding');
      }
    }, 190);
  }

  function renderAndroidButton() {
    if (!androidShouldShow()) return false;
    var host = ensureRoot();
    if (!host || !doc) return false;
    androidBar = doc.createElement('div');
    androidBar.className = 'usted-android-bar';
    androidBar.id = 'ustedAndroidBar';
    var link = doc.createElement('a');
    link.className = 'usted-android-btn';
    link.href = APK_URL;
    link.setAttribute('download', 'ustednav.apk');
    link.innerHTML =
      '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" ' +
      'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>' +
      '<polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
      '<span>Download Android App</span>';
    link.addEventListener('click', function () {
      lsSet(KEYS.downloaded, 'true');
      safeGtag('android_app_download_clicked', { page: PAGE });
      hideAndroidButton();
    });
    androidBar.appendChild(link);
    host.appendChild(androidBar);
    androidVisible = true;
    updateIndexStack();
    return true;
  }

  /* ── Food state ── */
  function getDismissCount() {
    var n = parseInt(lsGet(KEYS.dismissCount) || '0', 10);
    return isNaN(n) || n < 0 ? 0 : n;
  }
  function hasSubmitted() { return lsGet(KEYS.hasSubmitted) === 'true'; }

  function eligibleNow() {
    if (!canUseFood || state.dismissed) return false;
    // FIXED fixture/dock: the ONLY thing that removes it is the user
    // clicking through and ANSWERING (submitting) the picker.
    // No A/B, no meal windows, no dismiss/cooldown/48h gates.
    if (hasSubmitted()) return false;
    return true;
  }

  /* ── Blocking states ── */
  function indexBlocked() {
    if (!doc) return true;
    var modal = doc.getElementById('studentFeedbackModal');
    return !!(modal && modal.classList.contains('open'));
  }

  function mapSearchActive() {
    if (!doc) return false;
    var input = doc.getElementById('searchInput');
    var results = doc.getElementById('searchResults');
    return doc.body.classList.contains('search-focused') ||
      !!(input && doc.activeElement === input) ||
      !!(results && results.classList.contains('open'));
  }

  function mapBlocked() {
    if (!doc) return true;
    var body = doc.body;
    if (mapSearchActive()) return true;
    if (body.classList.contains('sheet-active') || body.classList.contains('state-route-preview') ||
        body.classList.contains('state-navigating')) return true;

    var sheet = doc.getElementById('sheet');
    if (sheet && sheet.classList.contains('open')) return true;

    var sidePanel = doc.getElementById('sidePanel');
    var sideContent = doc.getElementById('sidePanelContent');
    if (sidePanel && sideContent && sideContent.children.length > 0 && isVisibleEl(sidePanel)) return true;

    var route = root._route;
    if (route && route.steps && route.steps.length > 0 && route.destName) return true;
    var liveBar = doc.getElementById('liveNavBottomBar');
    if (liveBar && isVisibleEl(liveBar) && body.classList.contains('state-navigating')) return true;

    var navi = doc.getElementById('naviAssistantOverlay');
    if (navi && navi.classList.contains('active')) return true;
    var voiceHud = doc.getElementById('naviVoiceHud');
    if (voiceHud && isVisibleEl(voiceHud)) return true;

    var modal = qs('#mapFeedbackModal.open, #servicesModal.open, #navDrawer.open, .layers-panel.open, #layersPanel.open');
    if (modal) return true;
    return false;
  }

  function isBlocked() {
    if (state.sheetOpen) return true;
    return PAGE === 'map' ? mapBlocked() : indexBlocked();
  }

  /* ── Map placement: largest free rectangle at the bottom ── */
  var MAP_OBSTACLES = [
    '#naviOrbContainer', '#btnDimToggle', '.fab-locate-wrap', '.fab-feedback-wrap',
    '.zoom-ctrl', '.fab-hint-callout.show-callout', '.locate-hint-tooltip.visible',
    '#btnLayersContainer', '.mapboxgl-ctrl-bottom-left',
    '.mapboxgl-ctrl-bottom-right', '#pwaInstallToast.show', '#toast.show',
    '#liveNavBottomBar', '#sheet.open', '#sidePanel.open', '.sidebar-strip',
    '.top-bar', '.filter-chips'
  ];

  function getMapObstacles() {
    var rects = [];
    MAP_OBSTACLES.forEach(function (sel) {
      qsa(sel).forEach(function (el) {
        if (!isVisibleEl(el)) return;
        var r = el.getBoundingClientRect();
        if (r.right <= 0 || r.left >= root.innerWidth || r.width <= 0 || r.height <= 0) return;
        rects.push({
          left: r.left, top: r.top, right: r.right, bottom: r.bottom,
          width: r.width, height: r.height
        });
      });
    });
    return rects;
  }

  function rectsIntersect(a, b, margin) {
    var m = margin || 0;
    return a.left < b.right + m && a.right > b.left - m &&
      a.top < b.bottom + m && a.bottom > b.top - m;
  }

  function measurePillHeight(width) {
    if (!pillWrap) return 56;
    var wasHidden = pillWrap.hidden;
    var prevWidth = pillWrap.style.width;
    // Measure synchronously without toggling visibility: hiding an ancestor
    // of the focused pill would drop focus, and no paint happens between
    // setting the width and reading the height in the same task.
    pillWrap.hidden = false;
    pillWrap.style.left = '0px';
    pillWrap.style.bottom = '0px';
    pillWrap.style.width = width + 'px';
    var h = pillWrap.getBoundingClientRect().height;
    pillWrap.style.width = prevWidth;
    pillWrap.hidden = wasHidden;
    return Math.max(48, Math.ceil(h || 56));
  }

  function findMapPlacement() {
    var W = root.innerWidth, H = root.innerHeight;
    var obstacles = getMapObstacles();
    var bottomOffset = Math.max(20, safeInsetBottom() + 12);
    var estH = measurePillHeight(Math.min(440, Math.max(260, W - 32)));

    for (var iter = 0; iter < 16; iter++) {
      var y2 = H - bottomOffset;
      var y1 = y2 - estH;
      if (y1 < 72) return null;

      var band = { left: 0, right: W, top: y1, bottom: y2 };
      var blockers = obstacles.filter(function (o) { return rectsIntersect(band, o, 8); });
      var leftBound = 16, rightBound = W - 16;
      var raiseAbove = null;

      for (var i = 0; i < blockers.length; i++) {
        var o = blockers[i];
        var cx = (o.left + o.right) / 2;
        if (o.width > 140 && Math.abs(cx - W / 2) < 28 && o.left < W / 2 && o.right > W / 2) {
          raiseAbove = o;
          break;
        }
        if (cx < W / 2) leftBound = Math.max(leftBound, o.right + 8);
        else rightBound = Math.min(rightBound, o.left - 8);
      }

      if (raiseAbove) {
        var nextBottomA = H - (raiseAbove.top - 8);
        if (nextBottomA <= bottomOffset + 1 || y1 - estH < 72 || nextBottomA > 240) return null;
        bottomOffset = nextBottomA;
        continue;
      }

      var freeW = rightBound - leftBound;
      if (freeW >= 260) {
        var width = Math.min(440, Math.floor(freeW));
        var h = measurePillHeight(width);
        if (Math.abs(h - estH) > 1) { estH = h; continue; }
        var center = (leftBound + rightBound) / 2;
        var left = Math.round(center - width / 2);
        var rect = { left: left, top: H - bottomOffset - h, right: left + width, bottom: H - bottomOffset };
        var clash = obstacles.some(function (ob) { return rectsIntersect(rect, ob, 8); });
        if (!clash) return { left: left, bottom: bottomOffset, width: width, height: h };
      }

      if (!blockers.length) return null;
      var minTop = Math.min.apply(null, blockers.map(function (b) { return b.top; }));
      var nextBottom = H - (minTop - 8);
      // Cap the raise: if no bottom placement exists right now (e.g. the
      // transient Navi hint callouts are covering the free area), fail so
      // the caller retries shortly instead of parking mid-screen.
      if (nextBottom <= bottomOffset + 1 || minTop - 8 - estH < 72 || nextBottom > 240) return null;
      bottomOffset = nextBottom;
    }
    return null;
  }

  function applyMapPlacement(placement) {
    if (!pillWrap) return;
    pillWrap.style.left = placement.left + 'px';
    pillWrap.style.bottom = placement.bottom + 'px';
    pillWrap.style.width = placement.width + 'px';
    pillWrap.style.right = 'auto';
  }

  /* ── Pill visibility ── */
  function hidePillNow() {
    if (!pillWrap) return;
    if (state.hideTimer) { root.clearTimeout(state.hideTimer); state.hideTimer = null; }
    pillWrap.classList.remove('is-visible');
    pillWrap.hidden = true;
    state.visible = false;
  }

  function hidePill() {
    if (!pillWrap || !state.visible) return;
    pillWrap.classList.remove('is-visible');
    state.visible = false;
    if (state.hideTimer) root.clearTimeout(state.hideTimer);
    state.hideTimer = root.setTimeout(function () {
      if (pillWrap && !state.visible) pillWrap.hidden = true;
      state.hideTimer = null;
    }, 190);
  }

  function showPill() {
    if (!pillWrap || state.visible) return;
    state.placementRetries = 0;
    state.placementFailSince = 0;
    if (state.hideTimer) { root.clearTimeout(state.hideTimer); state.hideTimer = null; }
    pillWrap.hidden = false;
    root.requestAnimationFrame(function () {
      if (pillWrap) pillWrap.classList.add('is-visible');
    });
    state.visible = true;
    lsSet(KEYS.lastShownAt, String(Date.now()));
    if (!state.shownFired) {
      state.shownFired = true;
      safeGtag('food_pill_shown', { ab_group: abGroup, page: PAGE });
    }
  }

  function attemptShow() {
    if (!canUseFood || !state.started || state.sheetOpen) return;
    if (!eligibleNow()) { hidePill(); return; }
    if (!state.triggerReady) return;
    if (isBlocked()) { hidePill(); return; }

    if (PAGE === 'map') {
      // Docked edge tab: fixed to the left edge by CSS, so it never
      // collides with map controls and needs no bottom placement.
    } else {
      updateIndexStack();
    }
    showPill();
  }

  function dismissPill() {
    if (state.dismissed) return;
    state.dismissed = true;
    var next = getDismissCount() + 1;
    lsSet(KEYS.dismissCount, String(next));
    lsSet(KEYS.lastDismissedAt, String(Date.now()));
    lsSet(KEYS.lastShownAt, String(Date.now()));
    hidePillNow();
    safeGtag('food_pill_dismissed', { ab_group: abGroup, dismiss_count: next, page: PAGE });
  }

  /* ── Sheet ── */
  function focusableInSheet() {
    if (!sheetEl) return [];
    return qsa('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])', sheetEl)
      .filter(function (el) { return el.getClientRects().length > 0; });
  }

  function setStep(step, focusTarget) {
    state.step = step;
    var isStep1 = step === 1;
    sheetCaption.textContent = isStep1 ? 'STEP 1 OF 2' : 'STEP 2 OF 2';
    sheetTitle.textContent = isStep1 ? 'Pick your main food' : 'Pick your free extra';
    progressSegs.forEach(function (seg, i) {
      seg.classList.toggle('is-active', i < step);
    });
    backBtn.disabled = isStep1;
    step1El.hidden = !isStep1;
    step2El.hidden = isStep1;
    if (!isStep1) renderStep2();
    root.requestAnimationFrame(function () {
      var target = null;
      if (focusTarget === 'firstExtra') target = extrasEl.querySelector('button');
      else if (focusTarget === 'firstMain') target = step1El.querySelector('button');
      else if (focusTarget === 'submit') target = submitBtn;
      if (target) target.focus();
    });
  }

  function findMain(category) {
    for (var i = 0; i < MAINS.length; i++) {
      if (MAINS[i].category === category) return MAINS[i];
    }
    return MAINS[0];
  }

  // Real local food photo with the emoji kept behind it as a clean
  // fallback (if the image is missing/fails, the emoji shows through).
  function foodThumb(main, cls) {
    var wrap = doc.createElement('span');
    wrap.className = cls;
    var em = doc.createElement('span');
    em.className = cls + '-emoji';
    em.textContent = main.emoji;
    em.setAttribute('aria-hidden', 'true');
    wrap.appendChild(em);
    if (main.img) {
      var img = doc.createElement('img');
      img.className = cls + '-img';
      img.src = encodeURI(main.img);
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      img.addEventListener('error', function () { img.style.display = 'none'; });
      wrap.appendChild(img);
    }
    return wrap;
  }

  function renderStep2() {
    var main = findMain(state.category);
    if (!main) return;
    selectedChip.textContent = '';
    var chipLabel = doc.createElement('span');
    chipLabel.textContent = main.category;
    selectedChip.appendChild(foodThumb(main, 'food-selected-thumb'));
    selectedChip.appendChild(chipLabel);

    if (main.extras.indexOf(state.freeExtra) === -1) state.freeExtra = main.extras[0];
    extrasEl.textContent = '';
    main.extras.forEach(function (extra) {
      var btn = doc.createElement('button');
      btn.type = 'button';
      btn.className = 'food-extra-card';
      btn.setAttribute('role', 'radio');
      btn.setAttribute('aria-checked', state.freeExtra === extra ? 'true' : 'false');
      btn.dataset.extra = extra;
      var label = doc.createElement('span');
      label.textContent = extra;
      var dot = doc.createElement('span');
      dot.className = 'food-radio-dot';
      dot.setAttribute('aria-hidden', 'true');
      btn.appendChild(label);
      btn.appendChild(dot);
      btn.addEventListener('click', function () {
        state.freeExtra = extra;
        refreshExtras();
      });
      extrasEl.appendChild(btn);
    });
    refreshExtras();
    var spots = main.spots && main.spots.length ? main.spots : BASE_SPOTS;
    if (spots.indexOf(state.spot) === -1) state.spot = '';
    spotsEl.textContent = '';
    spots.forEach(function (spot) {
      var chip = doc.createElement('button');
      chip.type = 'button';
      chip.className = 'food-spot-chip';
      chip.dataset.spot = spot;
      chip.setAttribute('aria-pressed', state.spot === spot ? 'true' : 'false');
      chip.textContent = spot;
      chip.addEventListener('click', function () {
        state.spot = state.spot === spot ? '' : spot;
        refreshSpots();
      });
      spotsEl.appendChild(chip);
    });
    refreshSpots();
  }

  function refreshExtras() {
    qsa('.food-extra-card', extrasEl).forEach(function (btn) {
      btn.setAttribute('aria-checked', btn.dataset.extra === state.freeExtra ? 'true' : 'false');
    });
    if (submitBtn) submitBtn.disabled = !state.category || !state.freeExtra;
  }

  function refreshSpots() {
    qsa('.food-spot-chip', spotsEl).forEach(function (chip) {
      chip.setAttribute('aria-pressed', chip.dataset.spot === state.spot ? 'true' : 'false');
    });
  }

  function openSheet() {
    if (!backdropEl) return;
    if (state.sheetHideTimer) { root.clearTimeout(state.sheetHideTimer); state.sheetHideTimer = null; }
    lastFocused = doc.activeElement;
    lsSet(KEYS.lastOpenedAt, String(Date.now()));
    safeGtag('food_pill_opened', { ab_group: abGroup, page: PAGE });
    backdropEl.hidden = false;
    state.sheetOpen = true;
    doc.body.classList.add('food-sheet-open');
    root.requestAnimationFrame(function () {
      backdropEl.classList.add('is-open');
      if (state.step === 2 && state.category) setStep(2, 'firstExtra');
      else setStep(1, 'firstMain');
    });
  }

  function closeSheet(returnFocus) {
    if (!backdropEl) return;
    state.sheetOpen = false;
    backdropEl.classList.remove('is-open');
    doc.body.classList.remove('food-sheet-open');
    var reduced = false;
    try { reduced = root.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
    root.setTimeout(function () {
      if (backdropEl && !state.sheetOpen) backdropEl.hidden = true;
      state.sheetHideTimer = null;
    }, reduced ? 0 : 190);
    var shouldReturnFocus = !!(
      returnFocus && pillMain && !state.dismissed && !hasSubmitted()
    );
    root.requestAnimationFrame(function () {
      attemptShow();
      // Focus after the frame so host-page handlers (e.g. Mapbox Esc) that
      // run later in the same keydown cannot steal focus from the pill.
      if (shouldReturnFocus && state.visible && pillMain) {
        try { pillMain.focus(); } catch (e) {}
      } else if (!returnFocus && lastFocused && doc.contains(lastFocused)) {
        try { lastFocused.focus(); } catch (e) {}
      }
    });
  }

  function submitPick() {
    if (!state.category || !state.freeExtra) return;
    var pick = {
      category: state.category,
      freeExtra: state.freeExtra,
      spot: state.spot || '',
      pickedAt: Date.now()
    };
    lsSet(KEYS.pick, JSON.stringify(pick));
    lsSet(KEYS.hasSubmitted, 'true');
    lsSet(KEYS.lastOpenedAt, '');
    closeSheet(false);
    state.dismissed = true;
    hidePillNow();
    safeGtag('freeside_pick_submitted', {
      ab_group: abGroup,
      category: pick.category,
      free_extra: pick.freeExtra,
      spot: pick.spot,
      page: PAGE
    });
    var row = {
      device_id: getOrCreateDeviceId(),
      category: pick.category,
      free_extra: pick.freeExtra,
      spot: pick.spot,
      ab_group: abGroup,
      page: PAGE,
      created_at: new Date(pick.pickedAt).toISOString()
    };
    submitVoteToDb(row);
    showToast();
  }

  function showToast() {
    if (!toastEl || !rootEl) return;
    updateToastOffset();
    toastEl.textContent = TOAST_TEXT;
    toastEl.hidden = false;
    root.requestAnimationFrame(function () {
      if (toastEl) toastEl.classList.add('is-visible');
    });
    if (state.toastTimer) root.clearTimeout(state.toastTimer);
    state.toastTimer = root.setTimeout(function () {
      if (toastEl) {
        toastEl.classList.remove('is-visible');
        root.setTimeout(function () { if (toastEl) toastEl.hidden = true; }, 190);
      }
    }, 6000);
  }

  /* ── Build DOM ── */
  function buildFoodDom() {
    var host = ensureRoot();
    if (!host || pillWrap) return;

    pillWrap = doc.createElement('div');
    pillWrap.className = 'food-pill-wrap';
    pillWrap.hidden = true;

    var pill = doc.createElement('div');
    pill.className = 'food-pill';

    pillMain = doc.createElement('button');
    pillMain.type = 'button';
    pillMain.className = 'food-pill-main';
    pillMain.setAttribute('aria-label', PILL_TEXT);
    var text = doc.createElement('span');
    text.className = 'food-pill-text';
    text.textContent = PILL_TEXT;
    var arrow = doc.createElement('span');
    arrow.className = 'food-pill-arrow';
    arrow.textContent = '→';
    arrow.setAttribute('aria-hidden', 'true');
    pillMain.appendChild(text);
    pillMain.appendChild(arrow);
    pillMain.addEventListener('click', function () {
      if (state.dismissed || hasSubmitted()) return;
      openSheet();
    });

    pillDismiss = doc.createElement('button');
    pillDismiss.type = 'button';
    pillDismiss.className = 'food-pill-dismiss';
    pillDismiss.setAttribute('aria-label', 'Dismiss');
    pillDismiss.textContent = '×';
    pillDismiss.addEventListener('click', function (e) {
      e.stopPropagation();
      dismissPill();
    });

    // SAME edge-docked tab on BOTH pages (owner liked the map version):
    // peeks from the left edge, out of the way, until answered.
    pillWrap.classList.add('food-dock-wrap');
    pillMain.className = 'food-dock-main';
    pillMain.innerHTML = '';
    var dockLabel = doc.createElement('span');
    dockLabel.className = 'food-dock-label';
    dockLabel.textContent = 'FREE FOOD EXTRAS!';
    pillMain.appendChild(dockLabel);
    var dock = doc.createElement('div');
    dock.className = 'food-dock-tab';
    dock.appendChild(pillMain);
    // No dismiss button: the fixture only leaves after answering
    pillWrap.appendChild(dock);
    host.appendChild(pillWrap);

    backdropEl = doc.createElement('div');
    backdropEl.className = 'food-sheet-backdrop';
    backdropEl.hidden = true;
    backdropEl.addEventListener('click', function (e) {
      if (e.target === backdropEl) closeSheet(true);
    });

    sheetEl = doc.createElement('section');
    sheetEl.className = 'food-sheet';
    sheetEl.setAttribute('role', 'dialog');
    sheetEl.setAttribute('aria-modal', 'true');
    sheetLabelSetup(sheetEl);

    var handle = doc.createElement('div');
    handle.className = 'food-sheet-handle';
    handle.setAttribute('aria-hidden', 'true');
    sheetEl.appendChild(handle);

    var head = doc.createElement('div');
    head.className = 'food-sheet-head';
    backBtn = doc.createElement('button');
    backBtn.type = 'button';
    backBtn.className = 'food-icon-btn';
    backBtn.setAttribute('aria-label', 'Back');
    backBtn.textContent = '←';
    backBtn.addEventListener('click', function () { setStep(1, 'firstMain'); });

    sheetCaption = doc.createElement('div');
    sheetCaption.className = 'food-sheet-caption';
    sheetCaption.textContent = 'STEP 1 OF 2';

    closeBtn = doc.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'food-icon-btn';
    closeBtn.setAttribute('aria-label', 'Close');
    closeBtn.textContent = '×';
    closeBtn.addEventListener('click', function () { closeSheet(true); });

    head.appendChild(backBtn);
    head.appendChild(sheetCaption);
    head.appendChild(closeBtn);
    sheetEl.appendChild(head);

    var progress = doc.createElement('div');
    progress.className = 'food-progress';
    progress.setAttribute('aria-hidden', 'true');
    for (var p = 0; p < 2; p++) {
      var seg = doc.createElement('span');
      seg.className = 'food-progress-segment' + (p === 0 ? ' is-active' : '');
      progress.appendChild(seg);
      progressSegs.push(seg);
    }
    sheetEl.appendChild(progress);

    // Short, punchy launch line — seen the moment the sheet opens,
    // and still visible on Step 2 (sits above both steps).
    var launchLine = doc.createElement('div');
    launchLine.className = 'food-launch-line';
    launchLine.textContent = 'Launching next week: free food extras!';
    sheetEl.appendChild(launchLine);

    sheetTitle = doc.createElement('h2');
    sheetTitle.className = 'food-sheet-title';
    sheetTitle.id = 'foodSheetTitle';
    sheetTitle.textContent = 'Pick your main food';
    sheetEl.appendChild(sheetTitle);

    step1El = doc.createElement('div');
    step1El.className = 'food-main-grid';
    MAINS.forEach(function (main) {
      var card = doc.createElement('button');
      card.type = 'button';
      card.className = 'food-main-card' + (main.category === 'Indomie' ? ' is-wide' : '');
      card.dataset.category = main.category;
      var cardLabel = doc.createElement('span');
      cardLabel.textContent = main.category;
      card.appendChild(foodThumb(main, 'food-main-thumb'));
      card.appendChild(cardLabel);
      card.addEventListener('click', function () {
        state.category = main.category;
        state.freeExtra = main.extras[0] || '';
        state.spot = '';
        setStep(2, 'firstExtra');
      });
      step1El.appendChild(card);
    });
    sheetEl.appendChild(step1El);

    step2El = doc.createElement('div');
    step2El.hidden = true;
    selectedChip = doc.createElement('div');
    selectedChip.className = 'food-selected-chip';
    step2El.appendChild(selectedChip);

    extrasEl = doc.createElement('div');
    extrasEl.className = 'food-extra-list';
    extrasEl.setAttribute('role', 'radiogroup');
    extrasEl.setAttribute('aria-label', 'Free extra');
    step2El.appendChild(extrasEl);

    var spotCaption = doc.createElement('div');
    spotCaption.className = 'food-spot-caption';
    spotCaption.textContent = 'Which spot? (Optional)';
    step2El.appendChild(spotCaption);

    spotsEl = doc.createElement('div');
    spotsEl.className = 'food-spot-row';
    step2El.appendChild(spotsEl);

    submitBtn = doc.createElement('button');
    submitBtn.type = 'button';
    submitBtn.className = 'food-submit-btn';
    submitBtn.textContent = 'Lock in my pick';
    submitBtn.disabled = true;
    submitBtn.addEventListener('click', submitPick);
    step2El.appendChild(submitBtn);
    sheetEl.appendChild(step2El);

    backdropEl.appendChild(sheetEl);
    host.appendChild(backdropEl);

    toastEl = doc.createElement('div');
    toastEl.className = 'food-toast';
    toastEl.setAttribute('role', 'status');
    toastEl.setAttribute('aria-live', 'polite');
    toastEl.hidden = true;
    host.appendChild(toastEl);

    doc.addEventListener('keydown', onSheetKeydown, true);
  }

  function sheetLabelSetup(sheet) {
    sheet.setAttribute('aria-labelledby', 'foodSheetTitle');
  }

  function onSheetKeydown(e) {
    if (!state.sheetOpen) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeSheet(true);
      return;
    }
    if (e.key !== 'Tab') return;
    var items = focusableInSheet();
    if (!items.length) return;
    var first = items[0];
    var last = items[items.length - 1];
    if (e.shiftKey && doc.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && doc.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  /* ── Observers / triggers ── */
  function reconcile() {
    if (PAGE === 'map') {
      var active = mapSearchActive();
      if (state.lastSearchActive && !active) state.triggerReady = true;
      state.lastSearchActive = active;
    }
    attemptShow();
  }

  function scheduleReconcile() {
    if (state.reconcileTimer) return;
    state.reconcileTimer = root.setTimeout(function () {
      state.reconcileTimer = null;
      reconcile();
    }, 120);
  }

  function observeState() {
    if (!doc || state.observer) return;
    try {
      state.observer = new MutationObserver(scheduleReconcile);
      var targets = [];
      function addTarget(el) { if (el && targets.indexOf(el) === -1) targets.push(el); }
      addTarget(doc.body);
      addTarget(doc.getElementById('searchResults'));
      addTarget(doc.getElementById('sheet'));
      addTarget(doc.getElementById('sidePanel'));
      addTarget(doc.getElementById('sidePanelContent'));
      addTarget(doc.getElementById('mapFeedbackModal'));
      addTarget(doc.getElementById('servicesModal'));
      addTarget(doc.getElementById('naviAssistantOverlay'));
      addTarget(doc.getElementById('navDrawer'));
      addTarget(doc.getElementById('liveNavBottomBar'));
      addTarget(doc.getElementById('studentFeedbackModal'));
      addTarget(doc.getElementById('pwaInstallToast'));
      addTarget(doc.querySelector('.fabs'));
      addTarget(doc.getElementById('map'));
      targets.forEach(function (el) {
        if (el.id === 'map') {
          // Mapbox injects its attribution/logo controls after load; watch
          // for them so placement is recomputed instead of staying stale.
          state.observer.observe(el, { childList: true, subtree: true, attributes: false });
        } else if (el.classList && el.classList.contains('fabs')) {
          // Hint callouts appear/disappear inside the FAB column.
          state.observer.observe(el, { attributes: true, subtree: true, childList: false });
        } else {
          state.observer.observe(el, { attributes: true, childList: el.id === 'sidePanelContent', subtree: false });
        }
      });
    } catch (e) {}
    if (PAGE === 'map') {
      try {
        var mapEl = doc.getElementById('map');
        if (mapEl && typeof MutationObserver !== 'undefined') {
          state.mapObserver = new MutationObserver(function (records) {
            var hit = records.some(function (r) {
              var t = r.target;
              return t && t.closest && t.closest('.mapboxgl-ctrl');
            });
            if (hit) scheduleReconcile();
          });
          state.mapObserver.observe(mapEl, { childList: true, subtree: true, attributes: true });
        }
      } catch (e) {}
    }
    doc.addEventListener('focusin', function (e) {
      if (e.target && e.target.id === 'searchInput') {
        state.lastSearchActive = true;
        attemptShow();
      }
    });
    doc.addEventListener('focusout', function (e) {
      if (e.target && e.target.id === 'searchInput') {
        scheduleReconcile();
      }
    });
    root.addEventListener('resize', scheduleReconcile);
    root.addEventListener('orientationchange', scheduleReconcile);
  }

  function scheduleMealBoundary() {
    if (isDebug) return;
    if (state.boundaryTimer) root.clearTimeout(state.boundaryTimer);
    state.boundaryTimer = root.setTimeout(function () {
      maybeExpose();
      if (!state.started) startFood();
      else reconcile();
      scheduleMealBoundary();
    }, msToNextMealCheck());
  }

  function startFood() {
    if (state.started || !canUseFood) return;
    if (state.dismissed || hasSubmitted()) return;
    if (!eligibleNow()) return;
    buildFoodDom();
    if (!pillWrap) return;
    state.started = true;
    state.lastSearchActive = PAGE === 'map' ? mapSearchActive() : false;
    observeState();
    // FIXED means fixed: visible immediately on load — no launch delay,
    // no meal-window timing. (Map retries below just re-check blockers
    // while Mapbox controls settle.)
    state.triggerReady = true;
    reconcile();
    if (PAGE === 'map') {
      root.setTimeout(reconcile, 1200);
      root.setTimeout(reconcile, 3000);
    }
  }

  function init() {
    if (!doc || !doc.body) return;
    renderAndroidButton();
    maybeExpose();
    if (storageOK && !isDebug && readPending()) retryPendingVote();
    if (storageOK && !isDebug) {
      root.addEventListener('online', function () { retryPendingVote(); });
    }
    if (!canUseFood) return;
    startFood();
    scheduleMealBoundary();
  }

  var api = {
    getGroup: function () { return abGroup; },
    isDebug: isDebug,
    page: PAGE,
    trackNavigation: trackNavigation,
    _isMealWindowForDate: isMealWindowForDate,
    _accraMinutes: accraMinutes,
    _flipCoin: flipCoin,
    _assignGroupToStorage: assignGroupToStorage,
    _state: state,
    _eligibleNow: eligibleNow,
    _findMapPlacement: findMapPlacement,
    _getMapObstacles: getMapObstacles,
    _isBlocked: isBlocked
  };
  root.USTEDFoodPerks = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;

  if (doc) {
    if (doc.readyState === 'loading') {
      doc.addEventListener('DOMContentLoaded', init, { once: true });
    } else {
      init();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
