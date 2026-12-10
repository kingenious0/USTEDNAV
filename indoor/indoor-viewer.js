/**
 * ==============================================================================
 * CampusOS™ Indoor Navigator Engine — V2.0 (Walk-With-Me Live Nav)
 * Features: Room-as-Origin • Device Orientation Heading Cone •
 * Pedestrian Dead Reckoning (PDR) • Dynamic Turn Angles • Active Maneuver Card
 * Pure JavaScript • Zero Dependencies • Clean & Responsive
 * Copyright (c) 2026 KINGENIOUS. All Rights Reserved.
 * ==============================================================================
 */

class IndoorNavigator {
  constructor() {
    this.floorData = null;
    this.graph = {};
    this.nodeMap = {};
    this.roomMap = {};
    this.entranceMap = {};
    this.entranceOrder = {};   // entrance id -> 1-based number (data order)

    // Navigation Origin & Destination State
    this.originNodeId = 'entrance_main';
    this.destinationId = null;
    this.activeRoute = null;
    document.body.classList.remove('route-active'); // { path, totalMeters }
    this.activeManeuvers = [];
    this.currentManeuverIndex = 0;
    this.distAlongCurrentManeuver = 0;
    this.isNavigating = false;

    // Pedestrian Dead Reckoning & Orientation State
    this.userPosition = { x: 510, y: 810 };
    this.userHeading = 0; // degrees
    this.deviceOrientationActive = false;
    this.lastStepTime = 0;
    this.isAutoWalking = false;
    this.autoWalkTimer = null;

    // Viewport Transform State (Pan & Zoom)
    this.scale = 1;
    this.minScale = 0.1;
    this.maxScale = 3.5;
    this.translateX = 0;
    this.translateY = 0;
    this.isDragging = false;
    this.dragStartX = 0;
    this.dragStartY = 0;
    this.initialPinchDistance = null;
    this.initialPinchScale = 1;

    // DOM Elements
    this.viewportEl = document.getElementById('mapViewport');
    this.svgContainer = document.getElementById('mapSvgContainer');
    this.svgEl = document.getElementById('indoorSvg');
    this.searchInput = document.getElementById('indoorSearchInput');
    this.autocompleteList = document.getElementById('autocompleteDropdown');
    this.searchClearBtn = document.getElementById('searchClearBtn');
    this.detailSheet = document.getElementById('detailSheet');

    // Live Maneuver Card Elements
    this.maneuverCard = document.getElementById('activeManeuverCard');
    this.maneuverIcon = document.getElementById('maneuverIcon');
    this.maneuverIconWrap = document.getElementById('maneuverIconWrap');
    this.maneuverPrimary = document.getElementById('maneuverPrimary');
    this.maneuverSecondary = document.getElementById('maneuverSecondary');
    this.maneuverProgressFill = document.getElementById('maneuverProgressFill');
    this.btnStepSimulate = document.getElementById('btnStepSimulate');
    this.btnWalkToggle = document.getElementById('btnWalkToggle');
    this.walkToggleIcon = document.getElementById('walkToggleIcon');

    // Origin Selector Chip & Bottom Sheet Action Buttons
    this.originChip = document.getElementById('originChip');
    this.originChipLabel = document.getElementById('originChipLabel');
    this.btnSetAsOrigin = document.getElementById('btnSetAsOrigin');
    this.btnSetAsDest = document.getElementById('btnSetAsDest');

    // Apple Maps Active Walk Bottom Dock
    this.navWalkDock = document.getElementById('navWalkDock');
    this.walkDockHandle = document.getElementById('walkDockHandle');
    this.dockMetricsTrigger = document.getElementById('dockMetricsTrigger');
    this.dockRemainingDist = document.getElementById('dockRemainingDist');
    this.dockRemainingTime = document.getElementById('dockRemainingTime');
    this.dockDestLabel = document.getElementById('dockDestLabel');
    this.dockVoiceBtn = document.getElementById('dockVoiceBtn');
    this.dockVoiceIcon = document.getElementById('dockVoiceIcon');
    this.btnStopNav = document.getElementById('btnStopNav');
    this.dockTurnStepsList = document.getElementById('dockTurnStepsList');
    this.isNavigating = false;

    // Voice Guidance State (Web Speech API)
    this.btnVoiceToggle = document.getElementById('btnVoiceToggle');
    this.voiceToggleIcon = document.getElementById('voiceToggleIcon');
    this.voiceEnabled = true;
    try {
      const savedVoice = localStorage.getItem('indoor_voice_enabled');
      if (savedVoice !== null) this.voiceEnabled = (savedVoice === 'true');
    } catch (e) {}

    // Compass Readout Elements
    this.compassIcon = document.getElementById('compassIcon');
    this.compassReadout = document.getElementById('compassReadout');

    // Category Rail Elements
    this.categoryChips = document.getElementById('categoryChips');
    this.activeCategory = 'all';

    // Last spoken maneuver index to prevent repeating speech loops
    this.lastSpokenIndex = -1;

    // One-shot arrival lock: speak/vibrate exactly once per route
    this.hasAnnouncedArrival = false;

    // PDR track state (snapped drawn-route polyline in data units)
    this.routePolyline = null;
    this.routeCumPx = null;
    this.routeTotalPx = 0;
    this.totalAdvancedMeters = 0;
    this._pdrCache = null;
    this._calibrating = false;
    this._calStepCount = 0;
    this.pickingStart = false;
    this._actionRoomId = null;

    // Currently viewed room in detail sheet (can be different from destination)
    this.inspectedRoomId = null;

    // SVG Layer Groups
    this.layers = {
      base: null,
      corridors: null,
      route: null,
      rooms: null,
      category: null,
      entrances: null,
      user: null,
      overlay: null
    };

    // User pin elements
    this.userMarkerEl = null;
    this.headingConeRotator = null;

    this.init();
  }

  async init() {
    this.syncTheme();
    this.setupSvgLayers();
    this.setupCategoryRail();
    this.updateVoiceToggleUI();
    this.setupEventListeners();
    this.setupRedesignUI();
    this.setupMotionAndOrientation();
    this.setupCalibrateOverlay();
    await this.loadFloorData();
    this.buildGraph();
    this.renderFloor();
    this.renderEntranceTabs();
    this.initUserMarker();
    this.resetPanel();
    this.updateEntranceHint();
    
    // Initial centering with RAF and timeout fallbacks to ensure layout dimensions have computed
    this.fitToScreen();
    requestAnimationFrame(() => {
      this.fitToScreen();
      setTimeout(() => this.fitToScreen(), 120);
    });

    // Auto re-center when window or mobile screen resizes/rotates (if not actively navigating)
    window.addEventListener('resize', () => {
      if (!this.destinationId && !this.isNavigating) {
        this.fitToScreen(false);
      }
    });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        if (!this.destinationId && !this.isNavigating) {
          this.fitToScreen(false);
        }
      }, 200);
    });

    this.handleUrlParams();
  }

  syncTheme() {
    // Indoor navigator is light-only (printed-plan palette): never inherit
    // the outdoor map's dark theme — keep the paper design intact.
    document.body.classList.remove('dark-theme');
  }

  // ─── CATEGORY FILTER RAIL ────────────────────────────────────

  setupCategoryRail() {
    const bind = (rootSel, itemSel) => {
      document.querySelectorAll(`${rootSel} ${itemSel}`).forEach(chip => {
        chip.addEventListener('click', () => {
          const cat = chip.getAttribute('data-category') || chip.getAttribute('data-cat') || 'all';
          this.filterByCategory(cat);
        });
      });
    };
    bind('#categoryChips', '.map-tab, .cat-chip');
    bind('#mobileCategoryChips', '.m-chip');
  }

  filterByCategory(cat) {
    this.activeCategory = cat;
    document.querySelectorAll('.map-tab, .m-chip, .cat-chip').forEach(btn => {
      const btnCat = btn.getAttribute('data-category') || btn.getAttribute('data-cat') || 'all';
      const active = btnCat === cat;
      btn.classList.toggle('active', active);
      if (btn.classList.contains('map-tab')) btn.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    if (!this.layers.category) return;
    this.layers.category.innerHTML = '';

    if (cat === 'all') {
      // Back to the whole floor (unless a route is being inspected)
      if (!this.destinationId) this.fitToScreen(true);
      return;
    }

    let matches = [];
    let beaconColor = '#10b981';

    if (cat === 'washroom') {
      matches = this.floorData.rooms.filter(r => r.type === 'washroom');
      beaconColor = '#10b981';
    } else if (cat === 'faculty') {
      matches = this.floorData.rooms.filter(r => r.type === 'office');
      beaconColor = '#2563eb';
    } else if (cat === 'lecture') {
      matches = this.floorData.rooms.filter(r => r.type === 'lecture');
      beaconColor = '#f59e0b';
    } else if (cat === 'entrance') {
      matches = this.floorData.entrances || [];
      beaconColor = '#3b82f6';
    }

    const isExt = !!(this.plan && this.plan.externalSvg);
    const dotR = isExt ? 14 : 7.5;
    const dotStroke = isExt ? 4 : 2;
    const ptsSvg = [];

    matches.forEach(item => {
      const geo = this.roomRects && this.roomRects[item.id];
      const pt = geo ? { x: geo.cx, y: geo.cy } : this.dataToSvg(item);
      ptsSvg.push(pt);
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);
      g.setAttribute('class', 'category-beacon-group');
      g.setAttribute('cursor', 'pointer');

      // Animated glowing pulse beacon
      const beaconRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      beaconRing.setAttribute('class', 'category-highlight-ring');
      beaconRing.setAttribute('fill', 'none');
      beaconRing.setAttribute('stroke', beaconColor);
      g.appendChild(beaconRing);

      // Core dot
      const coreDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      coreDot.setAttribute('r', String(dotR));
      coreDot.setAttribute('fill', beaconColor);
      coreDot.setAttribute('stroke', '#ffffff');
      coreDot.setAttribute('stroke-width', String(dotStroke));
      coreDot.setAttribute('class', 'category-badge-marker');
      g.appendChild(coreDot);

      const title = document.createElementNS('http://www.w3.org/2000/svg', 'title');
      title.textContent = item.label;
      g.appendChild(title);

      g.addEventListener('click', (e) => {
        e.stopPropagation();
        if (cat === 'entrance') {
          this.setOrigin(item.id, true);
        } else {
          this.setDestination(item.id, true);
        }
      });

      this.layers.category.appendChild(g);
    });

    // Frame ALL matching points (never a centroid fly-to at fixed scale:
    // washrooms sit at the corners, so a centroid zoomed 2-3x past the
    // whole-plan fit and pushed the edges off-screen).
    if (ptsSvg.length > 0) this.fitToPoints(ptsSvg, true);
  }

  // ─── VOICE GUIDANCE (WEB SPEECH API) ──────────────────────────

  toggleVoice() {
    this.voiceEnabled = !this.voiceEnabled;
    try {
      localStorage.setItem('indoor_voice_enabled', this.voiceEnabled);
    } catch (e) {}

    this.updateVoiceToggleUI();

    if (!this.voiceEnabled) {
      if (window.speechSynthesis) window.speechSynthesis.cancel();
    } else {
      this.speakInstruction('Voice guidance enabled');
    }
  }

  updateVoiceToggleUI() {
    if (this.btnVoiceToggle) {
      this.btnVoiceToggle.classList.toggle('active', this.voiceEnabled);
      if (this.voiceToggleIcon) {
        this.voiceToggleIcon.className = this.voiceEnabled ? 'fas fa-volume-high' : 'fas fa-volume-xmark';
      }
      this.btnVoiceToggle.setAttribute('title', this.voiceEnabled ? 'Mute Voice Guidance' : 'Unmute Voice Guidance');
    }

    if (this.dockVoiceBtn) {
      this.dockVoiceBtn.classList.toggle('active', this.voiceEnabled);
      if (this.dockVoiceIcon) {
        this.dockVoiceIcon.className = this.voiceEnabled ? 'fas fa-volume-high' : 'fas fa-volume-xmark';
      }
      this.dockVoiceBtn.setAttribute('title', this.voiceEnabled ? 'Mute Voice Guidance' : 'Unmute Voice Guidance');
    }
  }

  speakInstruction(text) {
    if (!this.voiceEnabled || !text || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.rate = 1.0;
      utterance.pitch = 1.02;
      utterance.lang = 'en-US';
      window.speechSynthesis.speak(utterance);
    } catch (err) {
      console.warn('Speech synthesis error:', err);
    }
  }

  // ─── APPLE MAPS ACTIVE WALK NAVIGATION MODE ──────────────────

  setNavMode(active) {
    this.isNavigating = active;
    document.body.classList.toggle('mode-navigating', active);

    if (active) {
      // Starting a fresh walk from leg 0 re-arms the one-shot arrival
      if (this.currentManeuverIndex === 0) this.hasAnnouncedArrival = false;
      this.detailSheet?.classList.remove('open');
      document.body.classList.remove('sheet-active');

      if (this.navWalkDock) {
        this.navWalkDock.classList.add('visible');
      }

      this.updateManeuverCard();
      this.updateDockContent();

      // Clear category beacons when actively walking to keep route crystal clean
      if (this.layers.category) this.layers.category.innerHTML = '';

      // Smoothly focus camera on starting position
      const coords = this.getNodeCoords(this.originNodeId);
      const extNav = !!(this.plan && this.plan.externalSvg);
      const navPt = extNav ? this.dataToSvg(coords) : coords;
      const navScale = extNav ? 0.62 : (window.innerWidth <= 640 ? 1.05 : 1.35);
      this.flyToPoint(navPt.x, navPt.y, navScale);

      // Voice & Haptic cue on navigation start
      const firstManeuver = this.activeManeuvers?.[0];
      if (firstManeuver) {
        this.speakInstruction(firstManeuver.turnText);
        this.lastSpokenIndex = 0;
      }
      if (navigator.vibrate) navigator.vibrate(50);
    } else {
      if (this.navWalkDock) {
        this.navWalkDock.classList.remove('visible', 'expanded');
      }
      this.hideManeuverCard();
    }
  }

  stopNavigation() {
    this.stopAutoWalk();
    this.setNavMode(false);
    this.hasAnnouncedArrival = false;
    this.currentManeuverIndex = 0;
    this.distAlongCurrentManeuver = 0;
    this.totalAdvancedMeters = 0;
    this.lastSpokenIndex = -1;

    if (window.speechSynthesis) window.speechSynthesis.cancel();

    // Exit the walk but keep the route and its directions on screen so the
    // user can review them or resume walking from the panel / sheet.
    const coords = this.getNodeCoords(this.originNodeId);
    this.setUserPosition(coords.x, coords.y, 0);

    if (this.destinationId && this.roomMap[this.destinationId]) {
      this.showDetailSheet(this.roomMap[this.destinationId]);
    }
    if (this.activeRoute) this.fitToRoute(true);
    else this.fitToScreen(true);
  }

  updateDockContent() {
    if (!this.activeRoute || !this.destinationId) return;

    const dest = this.roomMap[this.destinationId];
    if (this.dockDestLabel) {
      this.dockDestLabel.textContent = dest ? dest.label : 'Destination';
    }

    // Compute remaining distance
    let remainingMeters = 0;
    if (this.activeManeuvers && this.activeManeuvers.length > 0) {
      const curr = this.activeManeuvers[this.currentManeuverIndex];
      if (curr) {
        remainingMeters += Math.max(0, curr.meters - this.distAlongCurrentManeuver);
      }
      for (let i = this.currentManeuverIndex + 1; i < this.activeManeuvers.length; i++) {
        remainingMeters += this.activeManeuvers[i].meters || 0;
      }
    } else {
      remainingMeters = this.activeRoute.totalMeters;
    }

    remainingMeters = Math.round(remainingMeters * 10) / 10;
    const walkingSecs = Math.round(remainingMeters / 1.1);

    if (this.dockRemainingDist) {
      this.dockRemainingDist.textContent = `${remainingMeters} m`;
    }

    if (this.dockRemainingTime) {
      this.dockRemainingTime.textContent = walkingSecs < 60 ? `~${walkingSecs}s` : `~${Math.round(walkingSecs / 60)} min`;
    }

    // Populate dock turn steps list
    if (this.dockTurnStepsList && this.activeManeuvers) {
      this.dockTurnStepsList.innerHTML = this.activeManeuvers.map((m, idx) => `
        <div class="dock-step-row ${idx === this.currentManeuverIndex ? 'active' : (idx < this.currentManeuverIndex ? 'passed' : '')}">
          <div class="dock-step-icon"><i class="fas ${m.icon}"></i></div>
          <div class="dock-step-details">
            <div class="dock-step-primary">${m.turnText}</div>
            <div class="dock-step-secondary">${m.meters > 0 ? `${m.meters} m` : 'Destination'}</div>
          </div>
        </div>
      `).join('');
    }
  }

  setupSvgLayers() {
    this.svgEl.innerHTML = '';

    // Create SVG Defs for Heading Cone Gradient
    const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    defs.innerHTML = `
      <linearGradient id="headingConeGrad" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="#33449b" stop-opacity="0" />
        <stop offset="45%" stop-color="#f8b511" stop-opacity="0.32" />
        <stop offset="100%" stop-color="#f8b511" stop-opacity="0.75" />
      </linearGradient>
    `;
    this.svgEl.appendChild(defs);

    const layerNames = ['base', 'corridors', 'route', 'rooms', 'category', 'entrances', 'user', 'overlay'];
    layerNames.forEach(name => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('id', `layer-${name}`);
      this.svgEl.appendChild(g);
      this.layers[name] = g;
    });
  }

  async loadFloorData() {
    let floorFile = 'rob_ground';
    try {
      const urlParams = new URLSearchParams(window.location.search);
      floorFile = urlParams.get('floor') || 'rob_ground';
      const response = await fetch(`indoor/floors/${floorFile}.json?v=1.2.1`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.floorData = await response.json();
    } catch (err) {
      console.warn('Fallback loading rob_ground.json...', err);
      floorFile = 'rob_ground';
      const response = await fetch(`floors/rob_ground.json?v=1.2.1`);
      this.floorData = await response.json();
    }
    this.floorId = floorFile;

    // Floor-agnostic SVG loader: load indoor/floors/<floorId>.svg if present
    this.floorSvgText = null;
    try {
      let svgRes = await fetch(`indoor/floors/${this.floorId}.svg?v=1.2.1`);
      if (!svgRes.ok) svgRes = await fetch(`floors/${this.floorId}.svg?v=1.2.1`);
      if (svgRes.ok) this.floorSvgText = await svgRes.text();
    } catch (e) {}

    const w = this.floorData._meta.imageWidth || 1040;
    const h = this.floorData._meta.imageHeight || 870;
    this.svgContainer.style.width = `${w}px`;
    this.svgContainer.style.height = `${h}px`;
    this.svgEl.setAttribute('width', `${w}`);
    this.svgEl.setAttribute('height', `${h}`);
    this.svgEl.setAttribute('viewBox', `0 0 ${w} ${h}`);

    this.floorData.nodes.forEach(n => this.nodeMap[n.id] = n);
    this.floorData.rooms.forEach(r => this.roomMap[r.id] = r);
    this.floorData.entrances.forEach((e, i) => {
      this.entranceMap[e.id] = e;
      this.entranceOrder[e.id] = i + 1;   // stable 1..N numbering from data order
      if (e.isDefault) this.originNodeId = e.id;
    });

    // Restore remembered entrance (valid for this floor only)
    try {
      const saved = localStorage.getItem('indoor_origin_entrance');
      if (saved && this.entranceMap[saved]) this.originNodeId = saved;
    } catch (e) {}

    // Restore an explicitly chosen start (room/junction too). ?from=,
    // applied later by handleUrlParams, still wins for that session.
    try {
      const savedNode = localStorage.getItem('indoor_origin_node');
      if (savedNode && (this.entranceMap[savedNode] || this.roomMap[savedNode] || this.nodeMap[savedNode])) {
        this.originNodeId = savedNode;
      }
    } catch (e) {}
  }

  // PDR config: metersPerUnit is the SINGLE source of truth for leg AND
  // edge lengths. Default svgUnitsPerStep (14) reproduces the old
  // scaleMetersPerPixel (0.05); a calibrated value rescales everything.
  getPdrConfig() {
    if (this._pdrCache) return this._pdrCache;
    const meta = (this.floorData && this.floorData._meta) || {};
    const pdr = Object.assign(
      { svgUnitsPerStep: 14, stepMeters: 0.7, arrivalRadiusMeters: 2.5, stepsPerSecond: 1.8 },
      meta.pdr || {}
    );
    try {
      const saved = localStorage.getItem('indoor_pdr_units_per_step_rob_ground');
      if (saved) { const v = parseFloat(saved); if (v > 0) pdr.svgUnitsPerStep = v; }
    } catch (e) {}
    const baseScale = meta.scaleMetersPerPixel || 0.05;
    pdr.metersPerUnit = pdr.stepMeters / pdr.svgUnitsPerStep;
    pdr.correction = pdr.metersPerUnit / baseScale;
    this._pdrCache = pdr;
    return pdr;
  }

  getMetersPerUnit() {
    return this.getPdrConfig().metersPerUnit;
  }

  // South Corridor length in data units from the corridor's own x1/x2
  // (default segment: full South Corridor end to end, 750 units).
  getCalibratePathUnits() {
    const corridors = (this.floorData && this.floorData.corridors) || [];
    const south = corridors.find(c => c.id === 'south_corridor' || /south/i.test(c.label || ''));
    if (south && typeof south.x1 === 'number' && typeof south.x2 === 'number') return Math.abs(south.x2 - south.x1);
    return 750;
  }

  updateCalibrateReadout() {
    const el = document.getElementById('calStepReadout');
    if (el) el.textContent = `Steps counted: ${this._calStepCount}`;
  }

  // ?calibrate=1 field overlay: walk one corridor, count steps, derive
  // svgUnitsPerStep; plus a north-offset capture facing east.
  setupCalibrateOverlay() {
    if (new URLSearchParams(window.location.search).get('calibrate') !== '1') return;
    const panel = document.createElement('div');
    panel.id = 'calibratePanel';
    panel.style.cssText = 'position:fixed;top:12px;left:50%;transform:translateX(-50%);z-index:9999;background:#FBF9F4;color:#1B2540;border:1px solid #1B2540;border-radius:10px;padding:12px 14px;font:13px system-ui;max-width:92vw;width:340px;box-shadow:0 4px 18px rgba(0,0,0,.18)';
    panel.innerHTML = `
      <div style="font-weight:700;margin-bottom:6px">PDR calibration (?calibrate=1)</div>
      <div id="calPathInfo">South Corridor: measuring…</div>
      <div style="display:flex;gap:8px;margin:8px 0">
        <button type="button" id="calStartBtn" style="flex:1;height:44px">Start walk</button>
        <button type="button" id="calDoneBtn" style="flex:1;height:44px">Done</button>
        <button type="button" id="calPlusBtn" style="flex:1;height:44px">+1 step</button>
      </div>
      <div id="calStepReadout">Steps counted: 0</div>
      <pre id="calResult" style="white-space:pre-wrap;margin:8px 0 0;font-size:11px"></pre>
      <div style="border-top:1px solid #D9D2C2;margin-top:10px;padding-top:8px">
        <div>North offset: stand in the North Corridor facing east.</div>
        <button type="button" id="calNorthBtn" style="width:100%;height:44px;margin-top:6px">Capture heading</button>
        <pre id="calNorthResult" style="white-space:pre-wrap;margin:6px 0 0;font-size:11px"></pre>
      </div>`;
    document.body.appendChild(panel);
    const info = panel.querySelector('#calPathInfo');
    const result = panel.querySelector('#calResult');
    const refreshInfo = () => {
      const units = this.getCalibratePathUnits();
      info.textContent = `Walk the full South Corridor end to end (${units} data units, ≈${Math.round(units * ((this.floorData && this.floorData._meta && this.floorData._meta.scaleMetersPerPixel) || 0.05))} m at nominal scale).`;
    };
    refreshInfo();
    setTimeout(refreshInfo, 1500);
    panel.querySelector('#calStartBtn').addEventListener('click', () => {
      this._calibrating = true;
      this._calStepCount = 0;
      this.updateCalibrateReadout();
      result.textContent = 'Walking… tap Done at the far end.';
    });
    panel.querySelector('#calPlusBtn').addEventListener('click', () => {
      if (!this._calibrating) { this._calibrating = true; this._calStepCount = 0; }
      this._calStepCount++;
      this.updateCalibrateReadout();
    });
    panel.querySelector('#calDoneBtn').addEventListener('click', () => {
      this._calibrating = false;
      const pathUnits = this.getCalibratePathUnits();
      const steps = this._calStepCount;
      const pdr = this.getPdrConfig();
      if (!steps) { result.textContent = 'No steps counted yet.'; return; }
      const unitsPerStep = pathUnits / steps;
      const metersPerUnit = (steps * pdr.stepMeters) / pathUnits;
      try { localStorage.setItem('indoor_pdr_units_per_step_rob_ground', String(unitsPerStep)); } catch (e) {}
      this._pdrCache = null;
      result.textContent =
        `pathUnits=${pathUnits} steps=${steps}\nsvgUnitsPerStep=${unitsPerStep.toFixed(3)}\nmetersPerUnit=${metersPerUnit.toFixed(5)}\nCopy for rob_ground.json _meta.pdr:\n{\n  "svgUnitsPerStep": ${unitsPerStep.toFixed(3)},\n  "stepMeters": ${pdr.stepMeters},\n  "arrivalRadiusMeters": ${pdr.arrivalRadiusMeters},\n  "stepsPerSecond": ${pdr.stepsPerSecond}\n}`;
    });
    panel.querySelector('#calNorthBtn').addEventListener('click', () => {
      const out = panel.querySelector('#calNorthResult');
      if (typeof this._rawHeadingDeg !== 'number') {
        out.textContent = 'No compass reading yet — allow motion sensors and hold the phone steady.';
        return;
      }
      // Facing east along the North Corridor: world heading maps to plan
      // cone angle 90°, so northOffset = raw − 90 (shortest arc).
      let off = (((this._rawHeadingDeg - 90) % 360) + 540) % 360 - 180;
      off = Math.round(off * 10) / 10;
      if (this.floorData && this.floorData._meta) this.floorData._meta.northOffsetDeg = off;
      out.textContent = `raw=${Math.round(this._rawHeadingDeg)}°\nnorthOffsetDeg=${off}\nCopy into _meta in rob_ground.json:\n"northOffsetDeg": ${off}`;
    });
  }

  buildGraph() {
    this.graph = {};
    const scale = this.getMetersPerUnit();
    const edgeScale = this.getPdrConfig().correction;

    // 1. Initialize node graph
    this.floorData.nodes.forEach(n => this.graph[n.id] = []);

    // 2. Add corridor edges (same calibration correction as legs)
    this.floorData.edges.forEach(e => {
      this.graph[e.from] = this.graph[e.from] || [];
      this.graph[e.to] = this.graph[e.to] || [];
      this.graph[e.from].push({ node: e.to, meters: e.meters * edgeScale });
      this.graph[e.to].push({ node: e.from, meters: e.meters * edgeScale });
    });

    // 3. Connect rooms to their designated entrance junction
    this.floorData.rooms.forEach(r => {
      this.graph[r.id] = [];
      const parentNode = this.nodeMap[r.entranceNodeId];
      if (parentNode) {
        const pixelDist = Math.hypot(r.x - parentNode.x, r.y - parentNode.y);
        const meters = Math.max(Math.round(pixelDist * scale * 10) / 10, 1.2);
        this.graph[r.id].push({ node: r.entranceNodeId, meters });
        this.graph[r.entranceNodeId].push({ node: r.id, meters });
      }
    });
  }

  renderFloor() {
    if (this.floorSvgText && this.mountExternalSvg(this.floorSvgText)) {
      this.bindExternalSvgFloor();
      this.renderEntrancePins();
      this.renderFloorSwitcher();
      return;
    }
    this.computePlanGeometry();
    this.renderPlanBase();
    this.renderRoomShapes();
    this.renderEntrancePins();
    this.renderFloorSwitcher();
  }

  mountExternalSvg(svgText) {
    try {
      const doc = new DOMParser().parseFromString(svgText, 'image/svg+xml');
      const srcSvg = doc.documentElement;
      if (!srcSvg || srcSvg.nodeName !== 'svg') return false;

      const vbAttr = srcSvg.getAttribute('viewBox') || '0 0 1990 1750';
      const vbParts = vbAttr.trim().split(/[\s,]+/).map(Number);
      const vbX = vbParts[0] || 0;
      const vbY = vbParts[1] || 0;
      const vbW = vbParts[2] || 1990;
      const vbH = vbParts[3] || 1750;

      this.svgContainer.style.width = `${vbW}px`;
      this.svgContainer.style.height = `${vbH}px`;
      this.svgEl.setAttribute('width', `${vbW}`);
      this.svgEl.setAttribute('height', `${vbH}`);
      this.svgEl.setAttribute('viewBox', `${vbX} ${vbY} ${vbW} ${vbH}`);

      const defs = this.svgEl.querySelector('defs');
      this.svgEl.innerHTML = '';
      if (defs) this.svgEl.appendChild(defs);

      const ns = 'http://www.w3.org/2000/svg';
      const importNode = (node) => document.importNode(node, true);

      // Append children in visual order, ensuring #route sits BEFORE #rooms
      // so the route draws above corridor fills and under door tabs/labels.
      let routeEl = null;
      let pinsEl = null;
      const children = Array.from(srcSvg.children);
      children.forEach(ch => {
        if (ch.tagName === 'metadata') return;
        const imported = importNode(ch);
        if (imported.id === 'route') {
          // A route group may already have been created+appended before #rooms;
          // keep that one mounted and adopt any children from the imported group.
          if (!routeEl) routeEl = imported;
          else Array.from(imported.childNodes).forEach(n => routeEl.appendChild(n));
          return;
        }
        if (imported.id === 'pins') { pinsEl = imported; return; }
        if (imported.id === 'rooms') {
          if (!routeEl) {
            routeEl = document.createElementNS(ns, 'g');
            routeEl.setAttribute('id', 'route');
          }
          this.svgEl.appendChild(routeEl);
        }
        this.svgEl.appendChild(imported);
      });

      if (!routeEl) {
        routeEl = document.createElementNS(ns, 'g');
        routeEl.setAttribute('id', 'route');
        this.svgEl.appendChild(routeEl);
      }
      if (!pinsEl) {
        pinsEl = document.createElementNS(ns, 'g');
        pinsEl.setAttribute('id', 'pins');
      }

      const catEl = document.createElementNS(ns, 'g');
      catEl.setAttribute('id', 'layer-category');
      const userEl = document.createElementNS(ns, 'g');
      userEl.setAttribute('id', 'layer-user');
      const overlayEl = document.createElementNS(ns, 'g');
      overlayEl.setAttribute('id', 'layer-overlay');

      this.svgEl.appendChild(catEl);
      this.svgEl.appendChild(pinsEl);
      this.svgEl.appendChild(userEl);
      this.svgEl.appendChild(overlayEl);

      this.layers.base = this.svgEl;
      this.layers.corridors = this.svgEl.querySelector('#corridors') || this.svgEl;
      this.layers.route = routeEl;
      this.layers.rooms = this.svgEl.querySelector('#rooms') || this.svgEl;
      this.layers.category = catEl;
      this.layers.entrances = pinsEl;
      this.layers.user = userEl;
      this.layers.overlay = overlayEl;

      this._extViewBox = { x: vbX, y: vbY, w: vbW, h: vbH };
      return true;
    } catch (e) {
      console.warn('Failed to mount external SVG:', e);
      return false;
    }
  }

  bindExternalSvgFloor() {
    const vb = this._extViewBox || { x: 40, y: 60, w: 1990, h: 1750 };

    // 1. Read corridor centre lines directly from data-corridor attributes
    const corridors = {};
    this.svgEl.querySelectorAll('#corridors [data-corridor]').forEach(el => {
      const id = el.getAttribute('data-corridor');
      const x = parseFloat(el.getAttribute('x'));
      const y = parseFloat(el.getAttribute('y'));
      const w = parseFloat(el.getAttribute('width'));
      const h = parseFloat(el.getAttribute('height'));
      const cx = parseFloat(el.getAttribute('data-centre-x'));
      const cy = parseFloat(el.getAttribute('data-centre-y'));
      const horiz = w > h;
      corridors[id] = horiz
        ? { id, axis: 'h', y: cy, x1: x, x2: x + w, w: h }
        : { id, axis: 'v', x: cx, y1: y, y2: y + h, w: w };
    });

    // 2. Collect all SVG room elements and strip any hardcoded highlight/fade
    const svgRooms = Array.from(this.svgEl.querySelectorAll('#rooms .room')).map(el => {
      el.classList.remove('is-destination', 'faded');
      const name = el.getAttribute('data-name') || '';
      const svgId = el.getAttribute('data-id') || '';
      const cx = parseFloat(el.getAttribute('data-cx'));
      const cy = parseFloat(el.getAttribute('data-cy'));
      const bodyEl = el.querySelector('rect.body');
      const doorEl = el.querySelector('rect.door');
      const rect = bodyEl ? {
        x: parseFloat(bodyEl.getAttribute('x')),
        y: parseFloat(bodyEl.getAttribute('y')),
        w: parseFloat(bodyEl.getAttribute('width')),
        h: parseFloat(bodyEl.getAttribute('height'))
      } : { x: cx - 30, y: cy - 30, w: 60, h: 60 };
      const door = doorEl ? {
        x: parseFloat(doorEl.getAttribute('x')) + parseFloat(doorEl.getAttribute('width')) / 2,
        y: parseFloat(doorEl.getAttribute('y')) + parseFloat(doorEl.getAttribute('height')) / 2,
        w: parseFloat(doorEl.getAttribute('width')),
        h: parseFloat(doorEl.getAttribute('height'))
      } : null;
      return { el, name, svgId, cx, cy, rect, door };
    });

    // 3. Solve linear coordinate alignment from 3 known anchor rooms
    const dataAll = [...(this.floorData.entrances || []), ...(this.floorData.rooms || [])];
    const svgByName = new Map();
    svgRooms.forEach(sr => {
      const k = sr.name.trim().toLowerCase();
      if (!svgByName.has(k)) svgByName.set(k, []);
      svgByName.get(k).push(sr);
    });

    const preferredAnchors = ['Main Entrance', 'Dept of Language Office Room 7', 'Library Entrance'];
    let anchors = preferredAnchors
      .map(label => {
        const d = dataAll.find(item => item.label === label);
        const list = svgByName.get(label.toLowerCase()) || [];
        return (d && list.length === 1) ? { d, sr: list[0] } : null;
      })
      .filter(Boolean);

    if (anchors.length < 3) {
      anchors = [];
      dataAll.forEach(d => {
        const list = svgByName.get(String(d.label || '').trim().toLowerCase()) || [];
        if (list.length === 1) anchors.push({ d, sr: list[0] });
      });
    }

    const fit1D = (pairs) => {
      const n = pairs.length;
      if (n < 2) return { s: 1, o: 0 };
      let sx = 0, sy = 0, sxx = 0, sxy = 0;
      pairs.forEach(([x, y]) => { sx += x; sy += y; sxx += x * x; sxy += x * y; });
      const denom = n * sxx - sx * sx;
      if (Math.abs(denom) < 1e-6) return { s: 1, o: 0 };
      const s = (n * sxy - sx * sy) / denom;
      const o = (sy - s * sx) / n;
      return { s, o };
    };

    const fx = fit1D(anchors.map(a => [a.d.x, a.sr.cx]));
    const fy = fit1D(anchors.map(a => [a.d.y, a.sr.cy]));
    this.svgTransform = { sx: fx.s, ox: fx.o, sy: fy.s, oy: fy.o };
    this.alignmentReport = anchors.map(a => {
      const px = fx.s * a.d.x + fx.o;
      const py = fy.s * a.d.y + fy.o;
      return { label: a.d.label, errorPx: Math.hypot(px - a.sr.cx, py - a.sr.cy) };
    });

    // 4. Match every data item to an SVG room (exact unique data-name first, then aligned position)
    const usedSvg = new Set();
    const rects = {};
    this.svgRoomByDataId = {};
    this.unmatchedDataItems = [];
    this.differingRoomNames = [];

    dataAll.forEach(d => {
      const list = svgByName.get(String(d.label || '').trim().toLowerCase()) || [];
      if (list.length === 1 && !usedSvg.has(list[0])) {
        usedSvg.add(list[0]);
        this.svgRoomByDataId[d.id] = list[0].el;
        rects[d.id] = {
          room: d, rect: list[0].rect, door: list[0].door || { x: list[0].cx, y: list[0].cy },
          cx: list[0].cx, cy: list[0].cy, el: list[0].el
        };
      }
    });

    dataAll.forEach(d => {
      if (this.svgRoomByDataId[d.id]) return;
      const px = fx.s * d.x + fx.o;
      const py = fy.s * d.y + fy.o;
      let best = null, bestDist = Infinity;
      svgRooms.forEach(sr => {
        if (usedSvg.has(sr)) return;
        const dist = Math.hypot(px - sr.cx, py - sr.cy);
        if (dist < bestDist) { bestDist = dist; best = sr; }
      });
      if (best && bestDist < 200) {
        usedSvg.add(best);
        this.svgRoomByDataId[d.id] = best.el;
        rects[d.id] = {
          room: d, rect: best.rect, door: best.door || { x: best.cx, y: best.cy },
          cx: best.cx, cy: best.cy, el: best.el
        };
        if (best.name !== d.label) {
          this.differingRoomNames.push({ dataId: d.id, dataLabel: d.label, svgName: best.name });
        }
      } else {
        this.unmatchedDataItems.push({ id: d.id, label: d.label });
      }
    });

    this.unmatchedSvgRooms = svgRooms
      .filter(sr => !usedSvg.has(sr))
      .map(sr => ({ svgId: sr.svgId, name: sr.name }));

    // 5. Bind click & keyboard interactions on matched rooms
    Object.entries(rects).forEach(([dataId, geo]) => {
      const el = geo.el;
      if (!el) return;
      el.setAttribute('data-room-id', dataId);
      el.setAttribute('role', 'button');
      el.setAttribute('tabindex', '0');
      el.setAttribute('aria-label', geo.room.label);
      const isEntrance = !!this.entranceMap[dataId];
      const activate = () => {
        if (isEntrance) this.setOrigin(dataId, true);
        else this.inspectRoom(dataId);
      };
      el.addEventListener('click', (e) => { e.stopPropagation(); activate(); });
      el.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          activate();
        }
      });
    });

    this.roomRects = rects;
    this.plan = {
      W: vb.w, H: vb.h,
      bounds: { x: vb.x, y: vb.y, w: vb.w, h: vb.h },
      corridors,
      externalSvg: true,
      center: { x: vb.x + vb.w / 2, y: vb.y + vb.h / 2 }
    };
  }

  dataToSvg(pt) {
    if (!this.svgTransform) return { x: pt.x, y: pt.y };
    const { sx, ox, sy, oy } = this.svgTransform;
    return { x: sx * pt.x + ox, y: sy * pt.y + oy };
  }

  svgToData(pt) {
    if (!this.svgTransform) return { x: pt.x, y: pt.y };
    const { sx, ox, sy, oy } = this.svgTransform;
    return { x: (pt.x - ox) / sx, y: (pt.y - oy) / sy };
  }

  // Point + raw segment bearing at a given distance (data units) along
  // the snapped drawn-route polyline — the dot's track.
  pointAlongRoute(px) {
    const pts = this.routePolyline, cum = this.routeCumPx;
    if (!pts || pts.length < 2 || !cum) return null;
    const target = Math.max(0, Math.min(this.routeTotalPx || 0, px));
    let i = 0;
    while (i < cum.length - 2 && cum[i + 1] < target) i++;
    const segLen = Math.max(0.0001, cum[i + 1] - cum[i]);
    const t = Math.min(1, Math.max(0, (target - cum[i]) / segLen));
    const a = pts[i], b = pts[i + 1];
    return {
      x: a.x + t * (b.x - a.x),
      y: a.y + t * (b.y - a.y),
      bearing: Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI
    };
  }

  // ─── PRINTED-PLAN GEOMETRY (derived from floor data; UI layer only) ──
  // Room records store a single door point (x,y) calibrated to the door pill
  // on the source plan. A room is drawn as an axis-aligned box whose
  // corridor-facing edge passes through that point; the box extends away from
  // the corridor. Corridor walls are then drawn through the door points, with
  // an opening at every door. Everything is derived from the JSON — no room,
  // wall or door is invented.

  computePlanGeometry() {
    const meta = this.floorData._meta || {};
    const W = meta.imageWidth || 1040;
    const H = meta.imageHeight || 870;
    const rooms = this.floorData.rooms || [];
    const isWash = r => r.type === 'washroom';
    const median = arr => {
      const a = [...arr].sort((x, y) => x - y);
      return a.length ? a[Math.floor((a.length - 1) / 2)] : 0;
    };
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

    const north = rooms.filter(r => !isWash(r) && r.y <= 300 && r.x > 180 && r.x < 900);
    const south = rooms.filter(r => !isWash(r) && r.y >= 660 && r.x > 180 && r.x < 900);
    const west  = rooms.filter(r => !isWash(r) && r.x <= 200 && r.y > 300 && r.y < 740);
    const east  = rooms.filter(r => !isWash(r) && r.x >= 860 && r.y > 300 && r.y < 740);
    const mid   = rooms.filter(r => !isWash(r) && r.x > 380 && r.x < 520 && r.y > 300 && r.y < 740);
    const washW = rooms.filter(r => isWash(r) && r.x < 500);
    const washE = rooms.filter(r => isWash(r) && r.x >= 500);

    const northWall = median(north.map(r => r.y));
    const southWall = median(south.map(r => r.y));
    const westWall  = median(west.map(r => r.x));
    const eastWall  = median(east.map(r => r.x));
    const midWall   = median(mid.map(r => r.x));

    // Corridor-facing edge → body direction (+1 / -1 on the perpendicular axis).
    const rows = [
      { key: 'north', list: north, horiz: true,  wall: northWall, dir: -1, depth: 68, edge: 'bottom' },
      { key: 'south', list: south, horiz: true,  wall: southWall, dir: +1, depth: 68, edge: 'top' },
      { key: 'west',  list: west,  horiz: false, wall: westWall,  dir: +1, depth: 64, edge: 'left' },
      { key: 'east',  list: east,  horiz: false, wall: eastWall,  dir: -1, depth: 64, edge: 'right' },
      { key: 'mid',   list: mid,   horiz: false, wall: midWall,   dir: +1, depth: 56, edge: 'left' }
    ];

    const rects = {};
    const wallRuns = [];

    rows.forEach(row => {
      if (!row.list.length) return;
      const sorted = [...row.list].sort((a, b) => (row.horiz ? a.x - b.x : a.y - b.y));

      // Width (or height) fills the gap to its neighbours, leaving a hairline.
      sorted.forEach((room, i) => {
        const along = row.horiz ? room.x : room.y;
        const prev = i > 0 ? along - (row.horiz ? sorted[i - 1].x : sorted[i - 1].y) : Infinity;
        const next = i < sorted.length - 1 ? (row.horiz ? sorted[i + 1].x : sorted[i + 1].y) - along : Infinity;
        const gap = Math.min(prev, next);
        let span;
        if (row.horiz) {
          span = isFinite(gap) ? clamp(gap - 4, 56, 104) : 78;
        } else if (row.key === 'mid') {
          span = isFinite(gap) ? clamp(gap - 6, 40, 74) : 60;
        } else {
          // West / east offices: tall enough to carry a rotated full name.
          span = isFinite(gap) ? clamp(gap - 4, 44, 72) : 52;
        }

        let rect, door;
        if (row.horiz) {
          const y = row.dir < 0 ? row.wall - row.depth : row.wall;
          rect = { x: room.x - span / 2, y, w: span, h: row.depth };
          door = { x: room.x, y: row.dir < 0 ? y + row.depth : y, orient: 'h' };
        } else {
          const x = row.dir > 0 ? row.wall : row.wall - row.depth;
          rect = { x, y: room.y - span / 2, w: row.depth, h: span };
          door = { x: row.dir > 0 ? x : x + row.depth, y: room.y, orient: 'v' };
        }
        rect.x = clamp(rect.x, 4, W - 4 - rect.w);
        rect.y = clamp(rect.y, 4, H - 4 - rect.h);
        rects[room.id] = {
          room, rect, door, row: row.key,
          rotated: row.key === 'mid',
          cx: rect.x + rect.w / 2,
          cy: rect.y + rect.h / 2
        };
      });

      // One wall line through the doors, with an opening at each doorway.
      const doors = sorted.map(r => (row.horiz ? r.x : r.y));
      const first = rects[sorted[0].id].rect;
      const last = rects[sorted[sorted.length - 1].id].rect;
      const from = row.horiz ? first.x - 36 : first.y - 36;
      const to = row.horiz
        ? last.x + last.w + 36
        : last.y + last.h + 36;
      // Wall sits just inside the corridor so the full thickness stays visible.
      const offset = row.horiz ? (row.dir < 0 ? 4 : -4) : (row.dir > 0 ? -4 : 4);
      wallRuns.push({
        horiz: row.horiz,
        fixed: row.wall + offset,
        from, to,
        gaps: doors.map(d => ({ at: d, size: 40 })),
        capDir: row.horiz ? (row.dir < 0 ? 1 : -1) : (row.dir > 0 ? -1 : 1)
      });
    });

    // Washrooms: small boxes on the outer face of the vertical corridors.
    const washRows = [
      { list: washW, dir: -1 },
      { list: washE, dir: +1 }
    ];
    washRows.forEach(({ list, dir }) => {
      const sorted = [...list].sort((a, b) => a.y - b.y);
      sorted.forEach((room, i) => {
        const prev = i > 0 ? room.y - sorted[i - 1].y : Infinity;
        const next = i < sorted.length - 1 ? sorted[i + 1].y - room.y : Infinity;
        const gap = Math.min(prev, next);
        const h = isFinite(gap) ? clamp(gap - 6, 40, 54) : 48;
        const w = 46;
        const x = dir > 0 ? room.x : room.x - w;
        const rect = { x: clamp(x, 4, W - 4 - w), y: room.y - h / 2, w, h };
        rects[room.id] = {
          room, rect,
          door: { x: dir > 0 ? rect.x : rect.x + rect.w, y: room.y, orient: 'v' },
          row: dir > 0 ? 'wash-e' : 'wash-w',
          rotated: true,
          cx: rect.x + rect.w / 2,
          cy: rect.y + rect.h / 2
        };
      });
    });

    // Plan bounds around every drawn element.
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x1, y1, x2, y2) => {
      minX = Math.min(minX, x1); maxX = Math.max(maxX, x2);
      minY = Math.min(minY, y1); maxY = Math.max(maxY, y2);
    };
    Object.values(rects).forEach(({ rect }) => grow(rect.x, rect.y, rect.x + rect.w, rect.y + rect.h));
    wallRuns.forEach(w => {
      if (w.horiz) grow(w.from, w.fixed - 6, w.to, w.fixed + 6);
      else grow(w.fixed - 6, w.from, w.fixed + 6, w.to);
    });
    (this.floorData.entrances || []).forEach(e => grow(e.x - 78, e.y - 24, e.x + 78, e.y + 44));
    // Transit boxes are drawn just outside the room rows; include them so the
    // fitted plan never clips the stairs/lift against the viewport edge.
    const transitBoxes = {
      stair_west: { x: westWall - 84, y: northWall + 120, w: 90, h: 52 },
      stair_east: { x: eastWall + 86, y: northWall + 120, w: 90, h: 52 },
      elevator: { x: midWall + 104, y: (northWall + southWall) / 2, w: 82, h: 46 }
    };
    (this.floorData.nodes || []).filter(n => n.type === 'transit').forEach(n => {
      const t = transitBoxes[n.id];
      if (!t) return;
      grow(t.x - t.w / 2 - 6, t.y - t.h / 2 - 6, t.x + t.w / 2 + 6, t.y + t.h / 2 + 6);
    });
    const M = 10;
    const bounds = {
      x: Math.max(0, minX - M),
      y: Math.max(0, minY - M)
    };
    // Do not clamp to the source image canvas: the synthesized plan draws a
    // little beyond it, and clamping here is what clipped the east wing.
    bounds.w = (maxX + M) - bounds.x;
    bounds.h = (maxY + M) - bounds.y;

    const nTop = northWall + 5;
    const sBot = southWall - 5;
    const corridors = {
      north: { id: 'north', axis: 'h', y: nTop + 27, x1: westWall - 58, x2: eastWall + 58, w: 54 },
      south: { id: 'south', axis: 'h', y: sBot - 27, x1: westWall - 58, x2: eastWall + 58, w: 54 },
      west:  { id: 'west',  axis: 'v', x: westWall - 31, y1: nTop, y2: sBot, w: 54 },
      east:  { id: 'east',  axis: 'v', x: eastWall + 31, y1: nTop, y2: sBot, w: 54 },
      mid:   { id: 'mid',   axis: 'v', x: midWall - 30,  y1: nTop, y2: sBot, w: 52 }
    };

    this.plan = {
      W, H, rows, wallRuns, rects, bounds, corridors,
      walls: { north: northWall, south: southWall, west: westWall, east: eastWall, mid: midWall },
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 }
    };
    this.roomRects = rects;
  }

  renderPlanBase() {
    const ns = 'http://www.w3.org/2000/svg';
    const P = this.plan;
    this.layers.base.innerHTML = '';
    this.layers.corridors.innerHTML = '';

    const el = (tag, attrs, parent) => {
      const n = document.createElementNS(ns, tag);
      Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
      (parent || this.layers.base).appendChild(n);
      return n;
    };

    // 0. Beige circulation bands — the wide, hand-tinted corridors of the
    //    printed plan. Drawn first so walls, rooms and the route sit on top.
    const W0 = P.walls;
    const nTop = W0.north + 5;
    const sBot = W0.south - 5;
    const band = (x, y, w, h) => el('rect', {
      x, y, width: w, height: h, class: 'plan-corridor'
    });
    band(W0.west - 58, nTop, (W0.east + 58) - (W0.west - 58), 54);
    band(W0.west - 58, sBot - 54, (W0.east + 58) - (W0.west - 58), 54);
    band(W0.west - 58, nTop, 54, sBot - nTop);
    band(W0.east + 4, nTop, 54, sBot - nTop);
    band(W0.mid - 56, nTop, 52, sBot - nTop);

    // 1. Corridor wall runs with doorway openings + small end returns.
    const WALL_GAP = 30;
    P.wallRuns.forEach(run => {
      const cuts = [...run.gaps].sort((a, b) => a.at - b.at);
      let cursor = run.from;
      cuts.forEach(g => {
        const a = Math.max(run.from, g.at - g.size / 2);
        const b = Math.min(run.to, g.at + g.size / 2);
        if (a > cursor) {
          if (run.horiz) el('line', { x1: cursor, y1: run.fixed, x2: a, y2: run.fixed, class: 'plan-wall' });
          else el('line', { x1: run.fixed, y1: cursor, x2: run.fixed, y2: a, class: 'plan-wall' });
        }
        cursor = Math.max(cursor, b);
      });
      if (cursor < run.to) {
        if (run.horiz) el('line', { x1: cursor, y1: run.fixed, x2: run.to, y2: run.fixed, class: 'plan-wall' });
        else el('line', { x1: run.fixed, y1: cursor, x2: run.fixed, y2: run.to, class: 'plan-wall' });
      }
      // End returns give the plan its architectural stops.
      const cap = 12 * (run.horiz ? (run.capDir || 1) : (run.capDir || 1));
      if (run.horiz) {
        el('line', { x1: run.from, y1: run.fixed, x2: run.from, y2: run.fixed + cap, class: 'plan-wall' });
        el('line', { x1: run.to, y1: run.fixed, x2: run.to, y2: run.fixed + cap, class: 'plan-wall' });
      } else {
        el('line', { x1: run.fixed, y1: run.from, x2: run.fixed + cap, y2: run.from, class: 'plan-wall' });
        el('line', { x1: run.fixed, y1: run.to, x2: run.fixed + cap, y2: run.to, class: 'plan-wall' });
      }
    });

    // 1b. Outer building walls beyond each room row. These carry the
    //     printed-plan silhouette; they are drawn as broken runs so the sheet
    //     keeps the fragmented, hand-drafted look.
    const rowExt = {};
    ['north', 'south', 'west', 'east'].forEach(key => {
      const rs = Object.values(P.rects).filter(r => r.row === key);
      if (!rs.length) return;
      rowExt[key] = {
        x1: Math.min(...rs.map(r => r.rect.x)),
        x2: Math.max(...rs.map(r => r.rect.x + r.rect.w)),
        y1: Math.min(...rs.map(r => r.rect.y)),
        y2: Math.max(...rs.map(r => r.rect.y + r.rect.h))
      };
    });
    const brokenWall = (horiz, fixed, from, to) => {
      const span = to - from;
      if (span < 40) return;
      const gapAt = from + span * 0.46;
      const segs = [[from, gapAt - 26], [gapAt + 26, to]];
      segs.forEach(([a2, b2]) => {
        if (b2 - a2 < 12) return;
        if (horiz) el('line', { x1: a2, y1: fixed, x2: b2, y2: fixed, class: 'plan-wall' });
        else el('line', { x1: fixed, y1: a2, x2: fixed, y2: b2, class: 'plan-wall' });
      });
    };
    // No continuous outer wall over the north row (the reference leaves it open);
    // only the south row gets the broken outer wall below the rooms.
    if (rowExt.south) brokenWall(true, rowExt.south.y2 + 9, rowExt.south.x1 - 30, rowExt.south.x2 + 30);
    // Washroom bays: short walls along the outer face of each cluster
    // (the west/east groups sit at the top and bottom of the plan).
    [['wash-w', -9], ['wash-e', 9]].forEach(([key, off]) => {
      const rs = Object.values(P.rects).filter(r => r.row === key)
        .sort((a2, b2) => a2.rect.y - b2.rect.y);
      if (!rs.length) return;
      let cluster = [rs[0]];
      const flush = () => {
        const x1 = Math.min(...cluster.map(r => r.rect.x));
        const x2 = Math.max(...cluster.map(r => r.rect.x + r.rect.w));
        const y1 = Math.min(...cluster.map(r => r.rect.y));
        const y2 = Math.max(...cluster.map(r => r.rect.y + r.rect.h));
        const fixed = off < 0 ? x1 - 9 : x2 + 9;
        el('line', { x1: fixed, y1: y1 - 6, x2: fixed, y2: y2 + 6, class: 'plan-wall' });
        const inner = off < 0 ? x2 + 2 : x1 - 2;
        el('line', { x1: fixed, y1: y1 - 6, x2: inner, y2: y1 - 6, class: 'plan-wall' });
        el('line', { x1: fixed, y1: y2 + 6, x2: inner, y2: y2 + 6, class: 'plan-wall' });
      };
      for (let i = 1; i < rs.length; i++) {
        if (rs[i].rect.y - (cluster[cluster.length - 1].rect.y + cluster[cluster.length - 1].rect.h) > 60) {
          flush();
          cluster = [rs[i]];
        } else {
          cluster.push(rs[i]);
        }
      }
      flush();
    });

    // 1c. Interior spine walls. The printed plan opens the halls with a few
    //     free-standing partitions rather than boxing them in, so these are
    //     drawn as individual runs with deliberate gaps.
    const spineTop = W0.north + 58;
    const spineBot = W0.south - 58;
    const vWall = (x, y1, y2) => el('line', { x1: x, y1, x2: x, y2, class: 'plan-wall' });
    const hWall = (y, x1, x2) => el('line', { x1, y1: y, x2, y2: y, class: 'plan-wall' });
    const westSpine = rowExt.west ? rowExt.west.x2 + 12 : null;
    const hallSpine = W0.mid - 77;              // free-standing partition, left of the middle corridor
    const eastHall = W0.mid + 175;              // short partition between the lift and the stair
    if (westSpine) vWall(westSpine, spineTop, rowExt.west ? rowExt.west.y2 : spineBot);
    vWall(hallSpine, spineTop + 10, W0.north + 180);
    vWall(eastHall, (spineTop + spineBot) / 2 + 24, spineBot);
    if (westSpine) hWall(spineTop, westSpine, hallSpine);
    // Entrance porch stubs: short arms off the west/east corridor walls.
    (this.floorData.entrances || []).forEach(ent => {
      if (ent.id === 'entrance_esa') {
        hWall(ent.y - 38, W0.west - 66, W0.west - 4);
        hWall(ent.y + 38, W0.west - 66, W0.west - 4);
      }
      if (ent.id === 'entrance_library') {
        hWall(ent.y - 38, W0.east + 4, W0.east + 66);
        hWall(ent.y + 38, W0.east + 4, W0.east + 66);
      }
    });
    // Short wall stub rising between Room 2 Entrance 2 and the destination
    // room, matching the fragment above the north corridor.
    vWall((rowExt.north ? (rowExt.north.x1 + 160) : 378), W0.north - 84, W0.north - 6);

    // 2. Corridor captions, placed in the circulation space beside the wall.
    const wall = P.walls;
    const corridorSpans = { north: [0, 0], south: [0, 0], west: [0, 0], east: [0, 0], mid: [0, 0] };
    Object.values(P.rects).forEach(({ rect, row }) => {
      if (row === 'north' || row === 'south') {
        const s = corridorSpans[row];
        s[0] = s[0] ? Math.min(s[0], rect.x) : rect.x;
        s[1] = Math.max(s[1], rect.x + rect.w);
      }
    });
    const caption = (text, x, y, vertical) => {
      const t = el('text', {
        class: 'corridor-label', 'text-anchor': 'middle',
        x, y
      });
      if (vertical) t.setAttribute('transform', `rotate(-90 ${x} ${y})`);
      t.textContent = String(text || '');
      return t;
    };
    const northMid = corridorSpans.north[0]
      ? (corridorSpans.north[0] + corridorSpans.north[1]) / 2
      : (wall.west + wall.east) / 2;
    caption('North Corridor', northMid, wall.north + 37, false);
    caption('South Corridor', northMid, wall.south - 27, false);
    // Vertical captions sit above the mid-height junction stamps so the two
    // never print on top of each other.
    const vCapY = (wall.north + wall.south) / 2 - 110;
    caption('West Corridor', wall.west - 18, vCapY, true);
    caption('East Corridor', wall.east + 28, vCapY, true);
    caption('Middle Corridor', wall.mid - 52, vCapY, true);

    // 3. Junction boxes at the corridor crossings.
    const jct = [];
    const jxWest = wall.west - 28;
    const jxEast = wall.east + 34;
    const jxMid = wall.mid - 30;
    [['north', wall.north + 32], ['south', wall.south - 32]].forEach(([key, y]) => {
      jct.push({ x: jxWest, y }, { x: jxEast, y }, { x: jxMid, y });
    });
    // Mid-height side junctions sit in the narrow side corridors, in the office
    // gap just above each side entrance, so they use a smaller stamp.
    const gapAbove = (rowKey, y) => {
      const rs = Object.values(P.rects).filter(r => r.row === rowKey)
        .sort((a, b) => a.rect.y - b.rect.y);
      let best = null;
      for (let i = 0; i < rs.length - 1; i++) {
        const gy = (rs[i].rect.y + rs[i].rect.h + rs[i + 1].rect.y) / 2;
        if (gy < y - 20) best = gy;
      }
      return best;
    };
    const entById = id => (this.floorData.entrances || []).find(e => e.id === id);
    const esa = entById('entrance_esa'), lib = entById('entrance_library');
    const esaGapY = esa ? gapAbove('west', esa.y) : null;
    const libGapY = lib ? gapAbove('east', lib.y) : null;
    if (esaGapY !== null) jct.push({ x: wall.west - 31, y: esaGapY, small: true });
    if (libGapY !== null) jct.push({ x: wall.east + 42, y: libGapY, small: true });
    jct.forEach(({ x, y, small }) => {
      const g = el('g', { class: `junction-node${small ? ' junction-small' : ''}`, transform: `translate(${x}, ${y})` });
      if (small) el('rect', { x: -32, y: -16, width: 64, height: 32, rx: 3, class: 'junction-box' }, g);
      else el('rect', { x: -48, y: -22, width: 96, height: 44, rx: 3, class: 'junction-box' }, g);
      const t = el('text', {
        class: 'junction-label', 'text-anchor': 'middle',
        x: 0, y: small ? 4.5 : 6
      }, g);
      t.textContent = 'Junction';
    });

    // 4. Stairs / lift boxes (real transit nodes), set into the open space.
    const transitPos = {
      stair_west: { x: wall.west - 84, y: wall.north + 120 },
      stair_east: { x: wall.east + 86, y: wall.north + 120 },
      elevator: { x: wall.mid + 104, y: (wall.north + wall.south) / 2 }
    };
    (this.floorData.nodes || []).filter(n => n.type === 'transit').forEach(n => {
      const pos = transitPos[n.id] || { x: n.x, y: n.y };
      const w = n.id === 'elevator' ? 82 : 90;
      const h = n.id === 'elevator' ? 46 : 52;
      const g = el('g', { class: `transit-node t-${n.id === 'elevator' ? 'lift' : 'stairs'}`, transform: `translate(${pos.x}, ${pos.y})` });
      el('rect', { x: -w / 2, y: -h / 2, width: w, height: h, rx: 2, class: 'transit-box' }, g);
      const clean = String(n.label || '').replace(/\s*\(.*?\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
      const words = clean.split(' ');
      const lines = [];
      let cur = '';
      words.forEach(w2 => {
        const next = cur ? `${cur} ${w2}` : w2;
        if (next.length <= 11) cur = next;
        else { if (cur) lines.push(cur); cur = w2; }
      });
      if (cur) lines.push(cur);
      lines.slice(0, 3).forEach((line, i, arr) => {
        const t = el('text', {
          class: 'transit-label', 'text-anchor': 'middle',
          x: 0, y: 3 + (i - (arr.length - 1) / 2) * 10
        }, g);
        t.textContent = line;
      });
      const title = document.createElementNS(ns, 'title');
      title.textContent = n.label || '';
      g.appendChild(title);
    });

    // 5. Entrance tags + their link back to the building.
    const entrancePlan = [];
    (this.floorData.entrances || []).forEach(ent => {
      const nearX = ent.x < wall.west ? wall.west
        : ent.x > wall.east ? wall.east : ent.x;
      const nearY = ent.y > wall.south ? wall.south
        : ent.y < wall.north ? wall.north : ent.y;
      let side = 'bottom';
      if (ent.y > wall.south + 20) side = 'bottom';
      else if (ent.x < wall.west - 20) side = 'left';
      else if (ent.x > wall.east + 20) side = 'right';
      else if (ent.y < wall.north - 20) side = 'top';

      let box, circle;
      if (side === 'bottom') {
        circle = { x: ent.x, y: ent.y - 26 };
        box = { x: ent.x - 39, y: ent.y - 10, w: 78, h: 34 };
        el('line', { x1: ent.x, y1: nearY + 4, x2: ent.x, y2: ent.y - 40, class: 'entry-link' });
      } else if (side === 'top') {
        circle = { x: ent.x, y: ent.y + 26 };
        box = { x: ent.x - 39, y: ent.y - 24, w: 78, h: 34 };
        el('line', { x1: ent.x, y1: nearY - 4, x2: ent.x, y2: ent.y + 40, class: 'entry-link' });
      } else if (side === 'left') {
        circle = { x: ent.x - 4, y: ent.y };
        box = { x: ent.x + 16, y: ent.y - 17, w: 78, h: 34 };
        el('line', { x1: nearX - 4, y1: ent.y, x2: ent.x + 44, y2: ent.y, class: 'entry-link' });
      } else {
        circle = { x: ent.x, y: ent.y };
        box = { x: ent.x + 18, y: ent.y - 17, w: 78, h: 34 };
        el('line', { x1: nearX + 4, y1: ent.y, x2: ent.x + 18, y2: ent.y, class: 'entry-link' });
      }
      entrancePlan.push({ ent, side, box, circle });
    });
    this.entrancePlan = entrancePlan;

  }

  renderRoomShapes() {
    this.layers.rooms.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, parent) => {
      const n = document.createElementNS(ns, tag);
      Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
      (parent || this.layers.rooms).appendChild(n);
      return n;
    };

    this.floorData.rooms.forEach(room => {
      const geo = this.roomRects[room.id];
      if (!geo) return;
      const { rect } = geo;

      const g = el('g', {
        class: `room-node t-${room.type}`,
        'data-id': room.id,
        role: 'button',
        tabindex: '0',
        'aria-label': room.label
      });

      el('rect', {
        x: rect.x, y: rect.y, width: rect.w, height: rect.h,
        rx: 6, class: `room-shape r-${room.type}`
      }, g);

      const isDest = room.id === this.destinationId;
      const { layout, rotated } = this.chooseRoomLabelLayout(room, geo, isDest);
      const labelG = el('g', {
        class: 'room-label-group',
        transform: rotated
          ? `translate(${geo.cx}, ${geo.cy}) rotate(-90)`
          : `translate(${geo.cx}, ${geo.cy})`
      }, g);
      layout.lines.forEach((line, i) => {
        const attrs = {
          class: 'room-label', 'text-anchor': 'middle', x: 0,
          y: (i - (layout.lines.length - 1) / 2) * layout.lh + layout.fs * 0.36,
          'font-size': layout.fs
        };
        if (layout.compress && line.length * layout.fs * 0.56 > layout.runW) {
          attrs.textLength = layout.runW;
          attrs.lengthAdjust = 'spacingAndGlyphs';
        }
        const t = el('text', attrs, labelG);
        t.textContent = line;
      });

      // Gold door capsule sitting in the wall opening on the corridor side.
      const d = geo.door;
      const nudge = {
        north: [0, 4], south: [0, -4],
        west: [-4, 0], east: [4, 0], mid: [-4, 0],
        'wash-w': [4, 0], 'wash-e': [-4, 0]
      }[geo.row] || [0, 0];
      const dx = d.x + nudge[0];
      const dy = d.y + nudge[1];
      const pw = d.orient === 'h' ? 38 : 15;
      const ph = d.orient === 'h' ? 15 : 38;
      el('rect', {
        x: dx - pw / 2, y: dy - ph / 2, width: pw, height: ph,
        rx: 5, class: 'door-pill'
      }, g);

      const hit = el('rect', {
        x: rect.x, y: rect.y, width: rect.w, height: rect.h,
        fill: 'transparent', 'pointer-events': 'all', cursor: 'pointer'
      }, g);
      const title = document.createElementNS(ns, 'title');
      title.textContent = room.label;
      hit.appendChild(title);
      hit.addEventListener('click', (e) => { e.stopPropagation(); this.inspectRoom(room.id); });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          e.stopPropagation();
          this.inspectRoom(room.id);
        }
      });

      this.layers.rooms.appendChild(g);
    });
  }

  // Wrap a full room name into a box without truncation or mid-word breaks;
  // shrink the font until every word fits. `rotated` swaps the run/stack axes.
  layoutRoomLabel(text, boxW, boxH, rotated, isDest = false, opts = {}) {
    const charFactor = opts.charFactor || (isDest ? 0.60 : 0.58);
    const pad = isDest ? 6 : 4;
    const runW = (rotated ? boxH : boxW) - pad;    // length available for a line
    const stackH = (rotated ? boxW : boxH) - pad;  // total height for all lines
    // Break opportunities: spaces, and after a hyphen (never inside a word).
    const pieces = [];
    String(text).split(/\s+/).filter(Boolean).forEach(w => {
      const parts = w.match(/[^-]+-?/g) || [w];
      parts.forEach(p => pieces.push(p));
    });
    const wrap = (perLine) => {
      const lines = [];
      let cur = '';
      pieces.forEach(w => {
        const next = cur ? `${cur} ${w}` : w;
        if (next.length <= perLine) { cur = next; return; }
        if (cur) lines.push(cur);
        cur = w;
      });
      if (cur) lines.push(cur);
      return lines;
    };

    // Forced size (washrooms): keep the type legible and let the renderer
    // condense any line that would overrun the box.
    if (opts.forceFs) {
      const fs = opts.forceFs;
      const perLine = Math.max(4, Math.floor(runW / (fs * charFactor)));
      const lines = wrap(perLine);
      return {
        lines, fs, lh: fs * 1.14,
        fits: lines.length * fs * 1.14 <= stackH,
        runW, compress: true
      };
    }

    const longest = Math.max(...pieces.map(w => w.length), 1);
    for (let fs = 13.0; fs >= 4.5; fs -= 0.25) {
      const charW = fs * charFactor;
      const perLine = Math.max(4, Math.floor(runW / charW));
      if (longest > perLine) continue; // keep words whole; shrink instead
      const lh = fs * 1.14;
      const lines = wrap(perLine);
      if (lines.length * lh <= stackH) {
        return { lines, fs, lh, fits: true, runW, compress: false };
      }
    }
    // Nothing fits cleanly: keep every word whole at the smallest size and let
    // the caller decide whether to rotate instead.
    const fs = 4.5;
    const perLine = Math.max(4, Math.floor(runW / (fs * charFactor)));
    return {
      lines: wrap(perLine), fs, lh: fs * 1.14, fits: false, runW, compress: true
    };
  }

  // Pick upright vs rotated for a room label: upright whenever it stays
  // legible, rotated only when the box genuinely cannot carry it.
  chooseRoomLabelLayout(room, geo, isDest = false) {
    // Washrooms are narrow bays: rotate, hold a legible size, and condense the
    // longest line rather than breaking the word.
    if (room.type === 'washroom') {
      const layout = this.layoutRoomLabel(room.label, geo.rect.w, geo.rect.h, true, isDest, { forceFs: 10.5 });
      return { layout, rotated: true };
    }
    const narrow = geo.rotated ||
      ((geo.row === 'west' || geo.row === 'east') && String(room.label).length > 26);
    let layout = this.layoutRoomLabel(room.label, geo.rect.w, geo.rect.h, false, isDest);
    let rotated = false;
    if (narrow) {
      const rot = this.layoutRoomLabel(room.label, geo.rect.w, geo.rect.h, true, isDest);
      if (layout.fs >= 9.0 && layout.fits) {
        rotated = false;
      } else if (rot.fs > layout.fs + 0.4) {
        rotated = true;
        layout = rot;
      }
    }
    return { layout, rotated };
  }

  // ─── FLOOR SWITCHER (only floors that exist in data) ────────────────

  renderFloorSwitcher() {
    const el = document.getElementById('floorSwitcher');
    if (!el || !this.floorData) return;
    let current = 'rob_ground';
    try { current = new URLSearchParams(window.location.search).get('floor') || 'rob_ground'; } catch (e) {}

    // Only floors present on disk (rob_ground.json is the sole floor today)
    this.availableFloors = [{
      id: 'rob_ground',
      label: /ground/i.test(this.floorData._meta.floor || '') ? 'GF' : (this.floorData._meta.floor || 'G').charAt(0).toUpperCase(),
      name: this.floorData._meta.floor || 'Ground'
    }];

    el.innerHTML = this.availableFloors.map(f => `
      <button class="floor-btn ${f.id === current ? 'active' : ''}" data-floor="${f.id}"
              title="${f.name} Floor — Reynolds Okai Building"
              aria-label="${f.name} floor, currently shown">${f.label}</button>
    `).join('');

    el.querySelectorAll('.floor-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        // Single-floor building: re-fit the plan instead of switching
        this.fitToScreen(true);
      });
    });
  }

  getEntrancePinPoint(ent) {
    const geo = this.roomRects && this.roomRects[ent.id];
    if (this.plan && this.plan.externalSvg && geo && geo.rect) {
      const r = geo.rect;
      const C = this.plan.corridors || {};
      // Place pin on the outer/access edge of the entrance box
      if (C.south && geo.cy > C.south.y) return { x: geo.cx, y: r.y - 23 };
      if (C.west && geo.cx < C.west.x) return { x: r.x - 35, y: geo.cy };
      if (C.east && geo.cx > C.east.x) return { x: r.x + r.w + 35, y: geo.cy };
      return { x: geo.cx, y: geo.cy };
    }
    return { x: ent.x, y: ent.y };
  }

  renderEntrancePins() {
    this.layers.entrances.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';
    const el = (tag, attrs, parent) => {
      const n = document.createElementNS(ns, tag);
      Object.entries(attrs || {}).forEach(([k, v]) => n.setAttribute(k, v));
      (parent || this.layers.entrances).appendChild(n);
      return n;
    };

    if (this.plan && this.plan.externalSvg) {
      const W = this.plan.W || 1990;
      const r = +(0.015 * W).toFixed(1);
      (this.floorData.entrances || []).forEach((ent, idx) => {
        const num = this.entranceOrder[ent.id] || (idx + 1);
        const isOrigin = ent.id === this.originNodeId;
        const pt = this.getEntrancePinPoint(ent);
        const g = el('g', {
          class: `entrance-node${isOrigin ? ' is-origin' : ''}`,
          role: 'button', tabindex: '0',
          'aria-label': `Start at ${ent.label}`
        });
        el('circle', {
          cx: pt.x, cy: pt.y, r,
          fill: isOrigin ? '#1B2540' : '#FFFFFF',
          stroke: isOrigin ? '#FFFFFF' : '#1B2540',
          'stroke-width': isOrigin ? '8' : '6',
          class: `entrance-num-circle${isOrigin ? ' is-origin' : ''}`
        }, g);
        const nt = el('text', {
          x: pt.x, y: pt.y + 12,
          'text-anchor': 'middle',
          style: `font:700 36px 'DM Sans',sans-serif;fill:${isOrigin ? '#FFFFFF' : '#1B2540'};pointer-events:none`
        }, g);
        nt.textContent = String(num);
        const activate = () => this.setOrigin(ent.id, true);
        g.addEventListener('click', (e) => { e.stopPropagation(); activate(); });
        g.addEventListener('keydown', (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
        });
      });
      return;
    }

    const plan = this.entrancePlan || [];

    (this.floorData.entrances || []).forEach((ent, idx) => {
      const rec = plan.find(p2 => p2.ent.id === ent.id);
      const num = this.entranceOrder[ent.id] || (idx + 1);
      const isOrigin = ent.id === this.originNodeId;
      const box = rec ? rec.box : { x: ent.x - 39, y: ent.y + 10, w: 78, h: 34 };
      const circle = rec ? rec.circle : { x: ent.x, y: ent.y };

      const g = el('g', {
        class: `entrance-node${isOrigin ? ' is-origin' : ''}`,
        role: 'button', tabindex: '0',
        'aria-label': `Start at ${ent.label}`
      });

      el('rect', {
        x: box.x, y: box.y, width: box.w, height: box.h, rx: 5,
        class: 'entrance-box'
      }, g);

      const label = String(ent.label || '').replace(/\s+/g, ' ').trim();
      const words = label.split(' ');
      const lines = words.length > 1
        ? [words.slice(0, -1).join(' '), words[words.length - 1]]
        : [label];
      lines.slice(0, 2).forEach((line, i, arr) => {
        const t = el('text', {
          class: 'entrance-label', 'text-anchor': 'middle',
          x: box.x + box.w / 2,
          y: box.y + box.h / 2 + 3.4 + (i - (arr.length - 1) / 2) * 10.5
        }, g);
        t.textContent = line;
      });

      if (isOrigin) {
        el('circle', {
          cx: circle.x, cy: circle.y, r: 21, class: 'entrance-origin-ring'
        }, g);
      }
      el('circle', {
        cx: circle.x, cy: circle.y, r: 15.5,
        class: `entrance-num-circle${isOrigin ? ' is-origin' : ''}`
      }, g);
      const nt = el('text', {
        class: 'entrance-num-text', 'text-anchor': 'middle',
        x: circle.x, y: circle.y + 4.6
      }, g);
      nt.textContent = String(num);

      const hit = el('rect', {
        x: box.x - 6, y: box.y - 8, width: box.w + 12, height: box.h + 16,
        fill: 'transparent', 'pointer-events': 'all', cursor: 'pointer'
      }, g);
      const title = document.createElementNS(ns, 'title');
      title.textContent = `Start here: ${ent.label}`;
      g.appendChild(title);

      const activate = () => this.setOrigin(ent.id);
      hit.addEventListener('click', (e) => { e.stopPropagation(); activate(); });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activate(); }
      });
    });
  }

  // Dynamic entrance buttons rendered into every [data-entrance-picker]
  // container (detail sheet now, desktop side panel later). Real entrances
  // from floor data, numbered in data order; selection persists + recalcs.
  renderEntranceTabs() {
    const pickers = document.querySelectorAll('[data-entrance-picker]');
    pickers.forEach(picker => {
      const row = picker.querySelector('[data-entrance-pick-row]');
      if (!row) return;
      row.innerHTML = '';

      (this.floorData.entrances || []).forEach(ent => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `entrance-pick${ent.id === this.originNodeId ? ' selected' : ''}`;
        btn.setAttribute('data-entrance', ent.id);
        btn.setAttribute('aria-pressed', ent.id === this.originNodeId ? 'true' : 'false');
        btn.setAttribute('aria-label', `Start at ${ent.label}`);
        btn.title = `Start at ${ent.label}`;
        const shortLabel = String(ent.label || '').replace(/\s*Entrance\s*$/i, '').trim() || ent.label;
        btn.innerHTML = `
          <span class="entrance-num">${this.entranceOrder[ent.id] || ''}</span>
          <span class="entrance-name">${shortLabel}</span>
        `;
        btn.addEventListener('click', () => this.setOrigin(ent.id, true));
        row.appendChild(btn);
      });

      // Full-width "choose another start" row (room-to-room starts)
      let pickBtn = picker.querySelector('.choose-start-btn');
      if (!pickBtn) {
        pickBtn = document.createElement('button');
        pickBtn.type = 'button';
        pickBtn.className = 'choose-start-btn';
        pickBtn.addEventListener('click', () => this.togglePickingStart());
        picker.appendChild(pickBtn);
      }
      pickBtn.textContent = this.pickingStart ? 'Tap a room on the plan - Cancel' : 'Choose another start';
      pickBtn.setAttribute('aria-pressed', this.pickingStart ? 'true' : 'false');
      pickBtn.classList.toggle('picking', !!this.pickingStart);
    });

    this.updateOriginChip();
    const pOrigin = document.getElementById('plannerOriginName');
    if (pOrigin) pOrigin.textContent = this.getNodeLabel(this.originNodeId);
  }

  updateOriginChip() {
    if (!this.originChipLabel) return;
    const originLabel = this.getNodeLabel(this.originNodeId);
    this.originChipLabel.textContent = `From: ${originLabel}`;
  }

  togglePickingStart() {
    this.pickingStart = !this.pickingStart;
    if (this.pickingStart) this.hideRoomActions();
    this.renderEntranceTabs();
  }

  showRoomActions(room) {
    const el = document.getElementById('roomActionSheet');
    if (!el || !room) return;
    this._actionRoomId = room.id;
    const title = document.getElementById('roomActionTitle');
    if (title) title.textContent = room.label;
    el.hidden = false;
  }

  hideRoomActions() {
    const el = document.getElementById('roomActionSheet');
    if (el) el.hidden = true;
    this._actionRoomId = null;
  }

  // Screen point -> floor-data coords (via the SVG rect + plan bounds,
  // which already includes the container's CSS pan/zoom transform).
  clientToDataPoint(clientX, clientY) {
    const svg = this.svgEl;
    const vb = (this.plan && this.plan.bounds) || this._extViewBox;
    if (!svg || !vb) return null;
    const r = svg.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const p = {
      x: vb.x + ((clientX - r.left) / r.width) * vb.w,
      y: vb.y + ((clientY - r.top) / r.height) * vb.h
    };
    return (this.plan && this.plan.externalSvg) ? this.svgToData(p) : p;
  }

  nearestJunctionNode(pt, maxDist = 60) {
    let best = null, bestD = Infinity;
    ((this.floorData && this.floorData.nodes) || []).forEach(n => {
      const d = Math.hypot(n.x - pt.x, n.y - pt.y);
      if (d < bestD) { bestD = d; best = n; }
    });
    return (best && bestD <= maxDist) ? best : null;
  }

  getNodeLabel(nodeId) {
    if (this.entranceMap[nodeId]) return this.entranceMap[nodeId].label;
    if (this.roomMap[nodeId]) return this.roomMap[nodeId].label;
    if (this.nodeMap[nodeId]) return this.nodeMap[nodeId].label;
    return nodeId;
  }

  getNodeCoords(nodeId) {
    if (this.entranceMap[nodeId]) return { x: this.entranceMap[nodeId].x, y: this.entranceMap[nodeId].y };
    if (this.roomMap[nodeId]) return { x: this.roomMap[nodeId].x, y: this.roomMap[nodeId].y };
    if (this.nodeMap[nodeId]) return { x: this.nodeMap[nodeId].x, y: this.nodeMap[nodeId].y };
    return { x: 510, y: 810 };
  }

  // ─── USER LOCATION PIN & HEADING CONE ─────────────────────────

  initUserMarker() {
    this.layers.user.innerHTML = '';

    const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    g.setAttribute('id', 'userLocationGroup');
    g.setAttribute('class', 'user-location-marker');

    // Directional Cone Rotator (Rotates with Compass / Corridor Bearing)
    const coneRotator = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    coneRotator.setAttribute('id', 'userHeadingRotator');

    // SVG Heading Cone Arc
    const conePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    conePath.setAttribute('d', 'M 0 0 L -22 -52 A 58 58 0 0 1 22 -52 Z');
    conePath.setAttribute('fill', 'url(#headingConeGrad)');
    conePath.setAttribute('class', 'user-heading-cone');
    coneRotator.appendChild(conePath);
    g.appendChild(coneRotator);

    // Subtle Pulsing Halo
    const pulseRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pulseRing.setAttribute('class', 'user-pulse-ring');
    pulseRing.setAttribute('fill', 'none');
    pulseRing.setAttribute('stroke', '#33449b');
    pulseRing.setAttribute('stroke-width', '2');
    g.appendChild(pulseRing);

    // Outer Circle (USTED Royal Navy)
    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('r', '8.5');
    pin.setAttribute('fill', '#10b981');
    pin.setAttribute('stroke', '#ffffff');
    pin.setAttribute('stroke-width', '2.5');
    pin.setAttribute('filter', 'drop-shadow(0 2px 6px rgba(0,0,0,0.35))');
    g.appendChild(pin);

    // Inner White Dot
    const innerDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    innerDot.setAttribute('r', '3');
    innerDot.setAttribute('fill', '#ffffff');
    g.appendChild(innerDot);

    this.layers.user.appendChild(g);
    this.userMarkerEl = g;
    this.headingConeRotator = coneRotator;

    const coords = this.getNodeCoords(this.originNodeId);
    this.setUserPosition(coords.x, coords.y, 0);
  }

  // Seam for a future external position source (e.g. native Wi-Fi
  // fingerprinting under Capacitor). Stores the latest fix only;
  // the web QR+PDR pipeline is unchanged until a matcher exists.
  setExternalPosition(pos) {
    if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') return;
    this._externalPosition = {
      source: pos.source || 'external',
      x: pos.x,
      y: pos.y,
      accuracyM: (typeof pos.accuracyM === 'number') ? pos.accuracyM : null,
      ts: (typeof pos.ts === 'number') ? pos.ts : Date.now()
    };
  }

  setUserPosition(x, y, heading = null) {
    this.userPosition = { x, y };
    if (this.userMarkerEl) {
      const pt = (this.plan && this.plan.externalSvg) ? this.dataToSvg({ x, y }) : { x, y };
      this.userMarkerEl.setAttribute('transform', `translate(${pt.x}, ${pt.y})`);
    }
    if (heading !== null && !this.deviceOrientationActive) {
      this.updateHeadingCone(heading);
    }
  }

  updateHeadingCone(angle) {
    this.userHeading = angle;
    if (this.headingConeRotator) {
      this.headingConeRotator.setAttribute('transform', `rotate(${angle})`);
    }
    if (this.compassIcon) {
      this.compassIcon.style.transform = `rotate(${-angle}deg)`;
    }
    if (this.compassReadout) {
      const cardinals = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
      const degNormalized = ((angle % 360) + 360) % 360;
      const idx = Math.round(degNormalized / 45) % 8;
      this.compassReadout.textContent = `${Math.round(degNormalized)}° ${cardinals[idx]}`;
      // Printed-plan rule: show the "0° N"-style readout only when actually rotated
      const minDelta = Math.min(degNormalized, 360 - degNormalized);
      this.compassReadout.classList.toggle('is-rotated', minDelta > 5);
    }
  }

  // ─── SENSORS: DEVICE ORIENTATION & PEDOMETER ──────────────────

  setupMotionAndOrientation() {
    // iOS 13+ requires explicit user gesture to allow accelerometer/compass
    const requestSensorPermissions = async () => {
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        try {
          await DeviceOrientationEvent.requestPermission();
        } catch (e) {}
      }
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        try {
          await DeviceMotionEvent.requestPermission();
        } catch (e) {}
      }
    };
    window.addEventListener('click', requestSensorPermissions, { once: true });
    window.addEventListener('touchend', requestSensorPermissions, { once: true });

    // 1. Device Orientation (Compass)
    // The cone lives inside layers.user in the plan, so it already rotates
    // with the plan — never subtract a view rotation. Only corrections:
    // building north offset (_meta.northOffsetDeg, default 0) and the
    // screen-orientation angle. No two-finger twist on the indoor plan.
    if (typeof window !== 'undefined' && window.DeviceOrientationEvent) {
      window.addEventListener('deviceorientation', (e) => {
        let heading = null;
        if (typeof e.webkitCompassHeading === 'number') {
          // iOS Safari native compass heading
          heading = e.webkitCompassHeading;
        } else if (typeof e.alpha === 'number') {
          // Android counter-clockwise alpha
          heading = (360 - e.alpha) % 360;
        }

        if (heading !== null && !isNaN(heading)) {
          this._rawHeadingDeg = heading;
          const northOffset = Number((this.floorData && this.floorData._meta && this.floorData._meta.northOffsetDeg) || 0);
          const screenAngle = (window.screen && screen.orientation) ? (screen.orientation.angle || 0) : 0;
          const planDeg = (((heading - northOffset - screenAngle) % 360) + 360) % 360;
          this.deviceOrientationActive = true;
          this.updateHeadingCone(planDeg);
        }
      }, { passive: true });
    }

    // 2. Pedestrian Dead Reckoning (Step Counter via DeviceMotion)
    // Governor: low-passed magnitude, slow adaptive baseline, peak→trough
    // counting, min 400 ms between steps (max 2.5 steps/s). A still phone
    // never crosses baseline+2.1, so it counts nothing.
    if (typeof window !== 'undefined' && window.DeviceMotionEvent) {
      let smoothedMag = 9.8;
      let baseline = 9.8;
      let peakDetected = false;

      window.addEventListener('devicemotion', (e) => {
        if (!this._calibrating && (!this.destinationId || !this.activeRoute)) return;
        const acc = e.accelerationIncludingGravity || e.acceleration;
        if (!acc) return;

        const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
        smoothedMag += (mag - smoothedMag) * 0.35;
        baseline += (smoothedMag - baseline) * 0.004;
        const now = performance.now();

        if (!peakDetected && smoothedMag > baseline + 2.1) {
          peakDetected = true;
        } else if (peakDetected && smoothedMag < baseline + 0.7) {
          peakDetected = false;
          if (now - this.lastStepTime >= 400) {
            this.lastStepTime = now;
            if (this._calibrating) {
              this._calStepCount++;
              this.updateCalibrateReadout();
            } else {
              this.advanceStep(this.getPdrConfig().stepMeters);
            }
          }
        }
      }, { passive: true });
    }
  }

  // ─── STEP 1: ROOM-AS-ORIGIN & DESTINATION SELECTION ───────────

  inspectRoom(roomId) {
    const room = this.roomMap[roomId];
    if (!room) return;

    this.inspectedRoomId = roomId;

    // Picking a start: this tap SETS the origin instead of the destination
    if (this.pickingStart) {
      this.pickingStart = false;
      this.setOrigin(roomId, true);
      this.showDetailSheet(room);
      return;
    }

    // Tapping any other room offers Directions / Start-here first
    // (unless tapping the current starting spot, which inspects it).
    if (roomId !== this.originNodeId) {
      this.showRoomActions(room);
      return;
    }

    this.showDetailSheet(room);
  }

  setOrigin(nodeId, recalculate = true) {
    this.originNodeId = nodeId;
    this.hasAnnouncedArrival = false;

    // Persist EXPLICIT choices (entrance/room/junction) across sessions.
    // Programmatic origins (?from= QR) pass recalculate=false and are
    // intentionally not persisted.
    try {
      if (recalculate && (this.entranceMap[nodeId] || this.roomMap[nodeId] || this.nodeMap[nodeId])) {
        localStorage.setItem('indoor_origin_node', nodeId);
      }
      if (recalculate && this.entranceMap[nodeId]) localStorage.setItem('indoor_origin_entrance', nodeId);
    } catch (e) {}

    this.renderEntrancePins();
    this.renderEntranceTabs();

    // Place the user at the room's DOOR TAB centre when starting in a room
    let coords = this.getNodeCoords(nodeId);
    if (this.roomMap[nodeId] && typeof this.getDoorTabCenter === 'function') {
      const door = this.getDoorTabCenter(nodeId);
      if (door) coords = (this.plan && this.plan.externalSvg) ? this.svgToData(door) : door;
    }
    this.setUserPosition(coords.x, coords.y, 0);
    const dispCoords = (this.plan && this.plan.externalSvg) ? this.dataToSvg(coords) : coords;
    if (!this.destinationId && !this.isPointVisible(dispCoords.x, dispCoords.y)) {
      this.flyToPoint(dispCoords.x, dispCoords.y, Math.max(this.scale, (this.plan && this.plan.externalSvg) ? 0.4 : 0.8));
    }

    // Update bottom sheet button state if open
    if (this.inspectedRoomId) {
      this.updateSheetActionButtons(this.inspectedRoomId);
    }
    this.updateEntranceHint();

    if (recalculate && this.destinationId && this.destinationId !== this.originNodeId) {
      // Refit after the recalculated route so the whole walk stays visible.
      this.calculateAndDrawRoute(this.destinationId, !this.isNavigating);
    }
  }

  setDestination(roomId, flyTo = true) {
    const room = this.roomMap[roomId];
    if (!room) return;

    this.destinationId = roomId;
    this.inspectedRoomId = roomId;
    this.hasAnnouncedArrival = false;

    if (this.searchInput) {
      this.searchInput.value = room.label;
      this.searchClearBtn?.classList.add('visible');
    }
    const mInput = document.getElementById('mobileSearchInput');
    if (mInput) {
      mInput.value = room.label;
      document.getElementById('mobileSearchClear')?.classList.add('visible');
    }

    // Place user at origin if not currently placed
    const startCoords = this.getNodeCoords(this.originNodeId);
    this.setUserPosition(startCoords.x, startCoords.y, 0);

    // Calculate Route and Maneuvers (fit deferred until sheet is open)
    this.calculateAndDrawRoute(roomId, false);

    // Update Bottom Sheet & Maneuver Card
    this.showDetailSheet(room);

    if (flyTo) {
      // Fit to route bounds (accounts for the now-open sheet); fall back to
      // a plain fly-to if no route could be computed.
      if (this.activeRoute) {
        this.fitToRoute(true);
      } else {
        const extDest = !!(this.plan && this.plan.externalSvg);
        const rp = extDest ? this.dataToSvg(room) : room;
        this.flyToPoint(rp.x, rp.y, extDest ? 0.62 : 1.25);
      }
    }
  }

  getDoorTabCenter(roomId) {
    const geo = this.roomRects && this.roomRects[roomId];
    if (!geo || !geo.door) return null;
    if (this.plan && this.plan.externalSvg) {
      return { x: geo.door.x, y: geo.door.y };
    }
    const nudge = {
      north: [0, 4], south: [0, -4],
      west: [-4, 0], east: [4, 0], mid: [-4, 0],
      'wash-w': [4, 0], 'wash-e': [-4, 0]
    }[geo.row] || [0, 0];
    return { x: geo.door.x + nudge[0], y: geo.door.y + nudge[1] };
  }

  nearestCorridorProjection(pt, preferredAxis = null) {
    const C = this.plan && this.plan.corridors;
    if (!C) return { x: pt.x, y: pt.y, corr: null };
    const list = Object.values(C).filter(c => {
      if (c.id && c.id.endsWith('-link')) return false;
      return !preferredAxis || c.axis === preferredAxis;
    });
    let best = null;
    let bestD = Infinity;
    let bestProj = { x: pt.x, y: pt.y };
    list.forEach(c => {
      let px, py;
      if (c.axis === 'h') {
        px = Math.max(c.x1, Math.min(c.x2, pt.x));
        py = c.y;
      } else {
        px = c.x;
        py = Math.max(c.y1, Math.min(c.y2, pt.y));
      }
      const d = Math.hypot(pt.x - px, pt.y - py);
      if (d < bestD) {
        bestD = d;
        best = c;
        bestProj = { x: px, y: py };
      }
    });
    return { x: bestProj.x, y: bestProj.y, corr: best };
  }

  snapNodeToCorridorCenter(node) {
    const C = this.plan && this.plan.corridors;
    if (!C) return { x: node.x, y: node.y };
    const rawCorrs = (this.floorData && this.floorData.corridors) || [];
    let hKey = null;
    let vKey = null;
    const tol = 25;

    rawCorrs.forEach(rc => {
      if (rc.axis === 'horizontal' && Math.abs(node.y - rc.y) <= tol && node.x >= rc.x1 - tol && node.x <= rc.x2 + tol) {
        if (rc.id.includes('north')) hKey = 'north';
        else if (rc.id.includes('south')) hKey = 'south';
      }
      if (rc.axis === 'vertical' && Math.abs(node.x - rc.x) <= tol && node.y >= rc.y1 - tol && node.y <= rc.y2 + tol) {
        if (rc.id.includes('west')) vKey = 'west';
        else if (rc.id.includes('east')) vKey = 'east';
        else if (rc.id.includes('mid')) vKey = C.middle ? 'middle' : 'mid';
      }
    });

    const svgPt = (this.plan && this.plan.externalSvg) ? this.dataToSvg(node) : node;

    if (hKey && vKey && C[hKey] && C[vKey]) {
      return { x: C[vKey].x, y: C[hKey].y };
    }
    if (hKey && C[hKey]) {
      return { x: Math.max(C[hKey].x1, Math.min(C[hKey].x2, svgPt.x)), y: C[hKey].y };
    }
    if (vKey && C[vKey]) {
      return { x: C[vKey].x, y: Math.max(C[vKey].y1, Math.min(C[vKey].y2, svgPt.y)) };
    }
    const proj = this.nearestCorridorProjection(svgPt);
    return { x: proj.x, y: proj.y };
  }

  buildDrawnRoutePoints(path) {
    if (!path || path.length < 2) return [];
    const startId = path[0];
    const destId = path[path.length - 1];
    const isExt = !!(this.plan && this.plan.externalSvg);

    const startNode = this.nodeMap[startId] || this.roomMap[startId] || this.entranceMap[startId];
    const destNode = this.roomMap[destId] || this.nodeMap[destId];
    if (!startNode || !destNode) return [];

    let startPt;
    if (this.roomMap[startId]) {
      startPt = this.getDoorTabCenter(startId) || this.dataToSvg(startNode);
    } else if (isExt && this.entranceMap[startId]) {
      startPt = this.getEntrancePinPoint(this.entranceMap[startId]);
    } else {
      startPt = isExt ? this.dataToSvg(startNode) : { x: startNode.x, y: startNode.y };
    }

    const destPt = this.roomMap[destId]
      ? (this.getDoorTabCenter(destId) || this.dataToSvg(destNode))
      : (isExt ? this.dataToSvg(destNode) : { x: destNode.x, y: destNode.y });

    // Snap intermediate nodes onto corridor centerlines; drop any intermediate room doors
    const midPts = [];
    for (let i = 1; i < path.length - 1; i++) {
      const id = path[i];
      if (this.roomMap[id]) {
        const rPt = isExt ? this.dataToSvg(this.roomMap[id]) : this.roomMap[id];
        const proj = this.nearestCorridorProjection(rPt);
        midPts.push({ x: proj.x, y: proj.y });
        continue;
      }
      const n = this.nodeMap[id];
      if (!n) continue;
      midPts.push(this.snapNodeToCorridorCenter(n));
    }

    // Two short perpendicular spurs: start -> nearest corridor centerline,
    // and nearest corridor centerline -> destination door.
    const startProj = this.nearestCorridorProjection(startPt);
    const destProj = this.nearestCorridorProjection(destPt);

    const raw = [
      startPt,
      { x: startProj.x, y: startProj.y },
      ...midPts,
      { x: destProj.x, y: destProj.y },
      destPt
    ];

    // Collapse near-duplicate consecutive points
    const dedup = [];
    raw.forEach(p => {
      if (!dedup.length || Math.hypot(p.x - dedup[dedup.length - 1].x, p.y - dedup[dedup.length - 1].y) > 0.5) {
        dedup.push({ x: p.x, y: p.y });
      }
    });

    // Keep only corner points (remove collinear intermediate points)
    if (dedup.length <= 2) return dedup;
    const out = [dedup[0]];
    for (let i = 1; i < dedup.length - 1; i++) {
      const a = out[out.length - 1];
      const b = dedup[i];
      const c = dedup[i + 1];
      const sameX = Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5;
      const sameY = Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5;
      if (!sameX && !sameY) out.push(b);
    }
    out.push(dedup[dedup.length - 1]);
    return out;
  }

  buildRoundedRoutePath(pts, radius = 10) {
    if (!pts || !pts.length) return '';
    if (pts.length === 1) return `M ${pts[0].x},${pts[0].y}`;
    if (pts.length === 2 || radius <= 0) {
      return `M ${pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L ')}`;
    }
    let d = `M ${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)}`;
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const c = pts[i + 1];
      const d1 = Math.hypot(b.x - a.x, b.y - a.y);
      const d2 = Math.hypot(c.x - b.x, c.y - b.y);
      const r = Math.min(radius, d1 / 2, d2 / 2);
      if (r < 0.5) {
        d += ` L ${b.x.toFixed(1)},${b.y.toFixed(1)}`;
        continue;
      }
      const p1x = b.x - ((b.x - a.x) / d1) * r;
      const p1y = b.y - ((b.y - a.y) / d1) * r;
      const p2x = b.x + ((c.x - b.x) / d2) * r;
      const p2y = b.y + ((c.y - b.y) / d2) * r;
      d += ` L ${p1x.toFixed(1)},${p1y.toFixed(1)} Q ${b.x.toFixed(1)},${b.y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)}`;
    }
    const last = pts[pts.length - 1];
    d += ` L ${last.x.toFixed(1)},${last.y.toFixed(1)}`;
    return d;
  }

  // ─── STEP 4: ROUTING & RELATIVE BEARING CALCULATION (Δθ) ───────

  calculateAndDrawRoute(destRoomId, fit = true) {
    const startNodeId = this.originNodeId;
    const destRoom = this.roomMap[destRoomId];
    if (!destRoom) return;

    const routeResult = this.findShortestPath(startNodeId, destRoomId);
    this.layers.route.innerHTML = '';
    this.layers.overlay.innerHTML = '';

    if (!routeResult || !routeResult.path || routeResult.path.length < 2) {
      this.activeRoute = null;
      this.activeManeuvers = [];
      this.clearRouteRoomStates();
      this.hideManeuverCard();
      return;
    }

    this.activeRoute = routeResult;
    document.body.classList.toggle('route-active', !!routeResult);

    // 1. Compute Turn Maneuvers with Bearings
    this.activeManeuvers = this.computeRouteManeuvers(routeResult.path);
    this.currentManeuverIndex = 0;
    this.distAlongCurrentManeuver = 0;
    this.hasAnnouncedArrival = false;

    // 2. Draw Route Geometry down corridor centerlines with two perpendicular spurs.
    const W = (this.plan && this.plan.W) || 1040;
    const pts = this.buildDrawnRoutePoints(routeResult.path);
    const d = this.buildRoundedRoutePath(pts, 0.01 * W);

    // The dot tracks THIS snapped polyline (incl. door spurs), converted
    // back to data units; never node centres (which cut through walls).
    const isExtPts = !!(this.plan && this.plan.externalSvg);
    this.routePolyline = pts.map(p => isExtPts ? this.svgToData(p) : { x: p.x, y: p.y });
    this.routeCumPx = [0];
    for (let i = 1; i < this.routePolyline.length; i++) {
      const a = this.routePolyline[i - 1], b = this.routePolyline[i];
      this.routeCumPx.push(this.routeCumPx[i - 1] + Math.hypot(b.x - a.x, b.y - a.y));
    }
    this.routeTotalPx = this.routeCumPx[this.routeCumPx.length - 1] || 0;
    this.totalAdvancedMeters = 0;

    // Navy casing (0.015W) under gold core (0.0085W), round caps & joins
    const glowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    glowPath.setAttribute('d', d);
    glowPath.setAttribute('fill', 'none');
    glowPath.setAttribute('class', 'active-nav-glow');
    glowPath.style.strokeWidth = `${(0.015 * W).toFixed(2)}`;
    this.layers.route.appendChild(glowPath);

    const activePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    activePath.setAttribute('d', d);
    activePath.setAttribute('fill', 'none');
    activePath.setAttribute('class', 'active-nav-line');
    activePath.style.strokeWidth = `${(0.0085 * W).toFixed(2)}`;
    this.layers.route.appendChild(activePath);

    // 3. Destination Marker: small gold dot (0.009W) with navy ring (0.004W)
    //    placed directly on the door tab itself, never covering the room label.
    const doorTab = this.getDoorTabCenter(destRoomId) || { x: destRoom.x, y: destRoom.y };
    const pulseG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    pulseG.setAttribute('transform', `translate(${doorTab.x}, ${doorTab.y})`);

    const pulseRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pulseRing.setAttribute('class', 'dest-pulse-ring');
    pulseRing.setAttribute('fill', 'none');
    pulseG.appendChild(pulseRing);

    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('r', (0.009 * W).toFixed(2));
    pin.setAttribute('fill', '#F5B324');
    pin.setAttribute('stroke', '#1B2540');
    pin.setAttribute('stroke-width', (0.004 * W).toFixed(2));
    pin.setAttribute('class', 'target-room-pin');
    pulseG.appendChild(pin);

    this.layers.overlay.appendChild(pulseG);

    // 4. Printed-plan room states: gold destination box + dim off-route rooms
    this.applyRouteRoomStates(routeResult.path, destRoomId);

    // 5. Update UI Metrics and Floating Active Maneuver Card
    const walkingSecs = Math.round(routeResult.totalMeters / 1.1);
    this.updateRouteMetrics(routeResult.totalMeters, walkingSecs, routeResult.path);
    if (this.isNavigating) {
      this.updateManeuverCard();
    } else {
      this.hideManeuverCard();
    }

    // 6. Auto-fit viewport to route bounds (accounts for panel/sheet)
    if (fit && !this.isNavigating) this.fitToRoute(true);
  }

  // ─── ROUTE ROOM STATES (destination highlight + off-route dim) ──

  applyRouteRoomStates(path, destId) {
    if (this.plan && this.plan.externalSvg) {
      this.layers.rooms.querySelectorAll('.room').forEach(el => {
        const id = el.getAttribute('data-room-id');
        const isDest = id === destId;
        el.classList.toggle('is-destination', isDest);
        el.classList.toggle('faded', !isDest);
      });
      return;
    }
    const onRoute = new Set([destId]);
    (path || []).forEach(id => {
      if (this.roomMap && this.roomMap[id]) onRoute.add(id);
      const room = (this.floorData.rooms || []).find(r => r.entranceNodeId === id);
      if (room) onRoute.add(room.id);
    });
    if (this.originNodeId && this.roomMap && this.roomMap[this.originNodeId]) {
      onRoute.add(this.originNodeId);
    }
    this.layers.rooms.classList.add('has-route');
    this.layers.rooms.querySelectorAll('.room-node').forEach(g => {
      const id = g.getAttribute('data-id');
      g.classList.toggle('on-route', onRoute.has(id));
      const nowDest = id === destId;
      const wasDest = g.classList.contains('is-dest');
      g.classList.toggle('is-dest', nowDest);
      // The destination label gets the full box (laid out before the route
      // existed), so re-run the wrap when the highlight moves.
      if (nowDest !== wasDest) this.relayoutRoomLabel(g, nowDest);
    });
  }

  relayoutRoomLabel(g, isDest) {
    const id = g.getAttribute('data-id');
    const geo = this.roomRects && this.roomRects[id];
    const room = this.roomMap && this.roomMap[id];
    const labelG = g.querySelector('.room-label-group');
    if (!room || !geo || !labelG) return;
    const { layout, rotated } = this.chooseRoomLabelLayout(room, geo, isDest);
    labelG.setAttribute('transform', rotated
      ? `translate(${geo.cx}, ${geo.cy}) rotate(-90)`
      : `translate(${geo.cx}, ${geo.cy})`);
    [...labelG.querySelectorAll('text')].forEach(t => t.remove());
    const ns = 'http://www.w3.org/2000/svg';
    layout.lines.forEach((line, i) => {
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('class', 'room-label');
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('x', 0);
      t.setAttribute('y', (i - (layout.lines.length - 1) / 2) * layout.lh + layout.fs * 0.36);
      t.setAttribute('font-size', layout.fs);
      if (layout.compress && line.length * layout.fs * 0.56 > layout.runW) {
        t.setAttribute('textLength', layout.runW);
        t.setAttribute('lengthAdjust', 'spacingAndGlyphs');
      }
      t.textContent = line;
      labelG.appendChild(t);
    });
  }

  clearRouteRoomStates() {
    if (this.plan && this.plan.externalSvg) {
      this.layers.rooms.querySelectorAll('.room').forEach(el => {
        el.classList.remove('is-destination', 'faded');
      });
      return;
    }
    this.layers.rooms.classList.remove('has-route');
    this.layers.rooms.querySelectorAll('.room-node').forEach(g => {
      if (g.classList.contains('is-dest')) this.relayoutRoomLabel(g, false);
      g.classList.remove('on-route', 'is-dest');
    });
  }

  // Auto-fit to the active route's bounds, reserving space for the UI:
  // desktop side panel (when open) / mobile bottom sheet + search rail.
  // Fit a set of display-space points into the padded viewport area
  // (same chrome reservations as fitToRoute) so every point stays visible.
  fitToPoints(pts, animated = true) {
    if (!pts || !pts.length || !this.viewportEl) return;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(p => {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    const W = (this.plan && this.plan.W) || 1040;
    const pad = 0.05 * W;
    minX -= pad; maxX += pad; minY -= pad; maxY += pad;
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);

    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const wide = window.innerWidth >= 900;

    let padL, padR, padT, padB;
    if (wide) {
      padL = 16; padR = 84; padT = 118; padB = 28; // search + tabs reserved
    } else {
      padL = 14; padR = 64; padT = 76;
      const sheet = this.detailSheet;
      padB = (sheet && sheet.classList.contains('open')) ? Math.max(32, sheet.offsetHeight + 8) : 40;
    }

    const availW = Math.max(80, vpW - padL - padR);
    const availH = Math.max(80, vpH - padT - padB);
    let scale = Math.min(availW / bw, availH / bh);
    if (this.plan && this.plan.bounds) {
      const pb = this.plan.bounds;
      const wholeFit = Math.min(availW / pb.w, availH / pb.h);
      scale = Math.min(scale, wholeFit * 2.2); // readable zoom-in, never off-plan
    }
    scale = Math.max(this.minScale, Math.min(this.maxScale, scale));

    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
    const targetX = (padL + availW / 2) - scale * centerX;
    const targetY = (padT + availH / 2) - scale * centerY;

    if (animated) {
      this.animateTo(scale, targetX, targetY);
    } else {
      this.scale = scale;
      this.translateX = targetX;
      this.translateY = targetY;
      this.updateTransform();
    }
  }

  fitToRoute(animated = true) {
    if (!this.activeRoute || !this.activeRoute.path || !this.viewportEl) return;
    const pts = this.activeRoute.path
      .map(id => this.nodeMap[id] || this.roomMap[id])
      .filter(Boolean)
      .map(p => (this.plan && this.plan.externalSvg) ? this.dataToSvg(p) : p);
    if (pts.length < 2) { this.fitToScreen(animated); return; }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(p => {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    // Include the destination room box (not just its door point) so the gold
    // card is never clipped at the edge of a phone screen.
    const destRect = this.roomRects && this.destinationId
      ? this.roomRects[this.destinationId]?.rect
      : null;
    if (destRect) {
      minX = Math.min(minX, destRect.x); maxX = Math.max(maxX, destRect.x + destRect.w);
      minY = Math.min(minY, destRect.y); maxY = Math.max(maxY, destRect.y + destRect.h);
    }
    const wide0 = window.innerWidth >= 900;
    const M = wide0 ? 70 : 24;
    minX -= M; maxX += M; minY -= M; maxY += M;
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    // Route covering >60% of the building: fit the whole floor instead
    if (this.plan && this.plan.bounds) {
      const pb0 = this.plan.bounds;
      if ((bw * bh) / (pb0.w * pb0.h) > 0.6) { this.fitToScreen(animated); return; }
    }
    let centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;
    if (!wide0) {
      // Phones: centre on the path itself, weighted by leg length, so the long
      // corridor run sits in the middle of the screen instead of being pushed
      // left by the wide destination card.
      let wx = 0, wl = 0;
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1];
        const d = Math.hypot(b.x - a.x, b.y - a.y);
        if (d < 0.5) continue;
        wx += ((a.x + b.x) / 2) * d;
        wl += d;
      }
      if (wl > 0) centerX = wx / wl;
    }

    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const wide = window.innerWidth >= 900;

    let padL, padR, padT, padB;
    if (wide) {
      padL = 16;   // panel is flex sibling; viewport already excludes it
      padR = 84;   // reserve room for bottom-right floor/zoom stack & Library pin
      padT = 16;   // plan already starts below the search + tabs chrome
      padB = 28;
    } else {
      padL = 14; padR = 64;  // control stack right
      padT = 76;             // mobile search bar (12 top + 56 high) + gap
      // Route preview: zoom closer than the whole-floor fit so room names stay
      // readable on a phone, as in the reference.
      const sheet = this.detailSheet;
      if (sheet && sheet.classList.contains('open')) {
        // Use layout height (final position), not the mid-transition rect
        padB = Math.max(32, sheet.offsetHeight + 8);
      } else {
        padB = 40;
      }
    }

    const availW = Math.max(80, vpW - padL - padR);
    const availH = Math.max(80, vpH - padT - padB);
    let scale = Math.min(availW / bw, availH / bh, wide ? 1.55 : 1.25);
    if (this.plan && this.plan.bounds) {
      const pb = this.plan.bounds;
      const wholeFit = Math.min(availW / pb.w, availH / pb.h);
      // Desktop keeps the printed sheet in view; phones zoom to the route.
      scale = Math.min(scale, wholeFit * (wide ? 1.02 : 3.0));
    }
    scale = Math.max(this.minScale, scale);

    let targetX = (padL + availW / 2) - scale * centerX;
    let targetY = (padT + availH / 2) - scale * centerY;
    // Phones: nudge the sheet right of the control stack so the corridor run
    // reads as the centre of the screen, as in the reference.
    if (!wide) targetX += Math.min(28, availW * 0.09);

    // Desktop: keep the whole sheet inside the padded area (the route is often
    // a small part of the plan, so centring only on the route would clip it).
    if (wide && this.plan && this.plan.bounds) {
      const pb = this.plan.bounds;
      const left = targetX + scale * pb.x;
      const right = left + scale * pb.w;
      const top = targetY + scale * pb.y;
      const bottom = top + scale * pb.h;
      if (right > padL + availW) targetX -= right - (padL + availW);
      const left2 = targetX + scale * pb.x;
      if (left2 < padL) targetX += padL - left2;
      if (bottom > padT + availH) targetY -= bottom - (padT + availH);
      const top2 = targetY + scale * pb.y;
      if (top2 < padT) targetY += padT - top2;
    }

    if (animated) {
      this.animateTo(scale, targetX, targetY);
    } else {
      this.scale = scale;
      this.translateX = targetX;
      this.translateY = targetY;
      this.updateTransform();
    }
  }

  computeRouteManeuvers(path) {
    if (!path || path.length < 2) return [];
    const nodes = path.map(id => this.nodeMap[id] || this.roomMap[id]).filter(Boolean);
    if (nodes.length < 2) return [];
    const scale = this.getMetersPerUnit();
    const bearingOf = (a2, b2) => Math.atan2(b2.y - a2.y, b2.x - a2.x) * (180 / Math.PI);
    const nrm = a2 => { while (a2 > 180) a2 -= 360; while (a2 < -180) a2 += 360; return a2; };
    const compass = deg => {
      const d = ((deg % 360) + 360) % 360;
      if (d < 45 || d >= 315) return 'east';
      if (d < 135) return 'south';
      if (d < 225) return 'west';
      return 'north';
    };
    const corridorAt = (a2, b2) => {
      const horiz = Math.abs(b2.x - a2.x) >= Math.abs(b2.y - a2.y);
      const mx = (a2.x + b2.x) / 2;
      const my = (a2.y + b2.y) / 2;
      let best = null, bd = Infinity;
      (this.floorData.corridors || []).forEach(c => {
        if (horiz && c.axis !== 'horizontal') return;
        if (!horiz && c.axis !== 'vertical') return;
        const d = horiz ? Math.abs(my - c.y) : Math.abs(mx - c.x);
        const along = horiz
          ? (my > c.y - 46 && my < c.y + 46)
          : (mx > c.x - 46 && mx < c.x + 46);
        if (along && d < bd) { bd = d; best = c; }
      });
      return best;
    };

    // 1. Raw legs, then merge consecutive legs that keep the same heading.
    const legs = [];
    for (let i = 0; i < nodes.length - 1; i++) {
      const from = nodes[i];
      const to = nodes[i + 1];
      const px = Math.hypot(to.x - from.x, to.y - from.y);
      if (px < 0.5) continue;
      const bearing = bearingOf(from, to);
      const last = legs[legs.length - 1];
      if (last && Math.abs(nrm(bearing - last.bearing)) <= 25) {
        last.to = to;
        last.px += px;
        last.bearing = bearing;
      } else {
        legs.push({ from, to, px, bearing });
      }
    }

    // 2. Describe each merged leg.
    const dest = nodes[nodes.length - 1];
    const room = this.roomMap[this.destinationId];
    const maneuvers = [];
    legs.forEach((leg, i) => {
      const meters = Math.max(0.5, Math.round(leg.px * scale * 10) / 10);
      const dir = compass(leg.bearing);
      const corridor = corridorAt(leg.from, leg.to);
      let turnType = 'straight';
      let icon = 'fa-arrow-up';
      let turnText = '';

      if (i === 0) {
        turnType = 'depart';
        icon = 'fa-person-walking';
        turnText = `Start at ${leg.from.label || 'your entrance'}, head ${dir}`;
      } else {
        const dTheta = nrm(leg.bearing - legs[i - 1].bearing);
        const side = dTheta > 0 ? 'right' : 'left';
        const isFinal = (i === legs.length - 1) && room;
        if (isFinal) {
          turnType = dTheta > 0 ? 'right' : 'left';
          icon = dTheta > 0 ? 'fa-turn-right' : 'fa-turn-left';
          turnText = `Turn ${side} into ${room.label}`;
        } else if (corridor) {
          turnType = dTheta > 0 ? 'right' : 'left';
          icon = dTheta > 0 ? 'fa-turn-right' : 'fa-turn-left';
          turnText = `Turn ${side} into the ${corridor.label}`;
        } else {
          icon = dTheta > 0 ? 'fa-turn-right' : 'fa-turn-left';
          turnType = dTheta > 0 ? 'right' : 'left';
          turnText = `Turn ${side} and continue ${dir}`;
        }
      }

      maneuvers.push({
        fromId: path[i] || '',
        toId: path[i + 1] || '',
        from: leg.from,
        to: leg.to,
        meters,
        bearing: leg.bearing,
        turnType,
        icon,
        turnText,
        targetName: corridor ? corridor.label : (leg.to.label || 'corridor')
      });
    });

    maneuvers.push({
      fromId: path[path.length - 1],
      toId: path[path.length - 1],
      from: dest,
      to: dest,
      meters: 0,
      bearing: legs.length ? legs[legs.length - 1].bearing : 0,
      turnType: 'arrive',
      icon: 'fa-flag-checkered',
      turnText: `Arrive at ${(room && room.label) || dest.label || 'your destination'}`,
      targetName: (room && room.label) || dest.label || 'Destination'
    });

    return maneuvers;
  }

  // ─── STEP 3: PEDESTRIAN DEAD RECKONING & VECTOR SNAPPING ───────

  advanceStep(stepLengthMeters = 0.7) {
    if (this.hasAnnouncedArrival) return;
    if (!this.activeManeuvers || this.activeManeuvers.length === 0) return;

    const totalLegs = this.activeManeuvers.length - 1; // last is arrival

    // If already arrived
    if (this.currentManeuverIndex >= totalLegs) {
      this.onArrival();
      return;
    }

    this.distAlongCurrentManeuver += stepLengthMeters;
    let curr = this.activeManeuvers[this.currentManeuverIndex];

    // Transition across junctions when step passes segment length
    while (curr && this.distAlongCurrentManeuver >= curr.meters && this.currentManeuverIndex < totalLegs) {
      this.distAlongCurrentManeuver -= curr.meters;
      this.currentManeuverIndex++;
      curr = this.activeManeuvers[this.currentManeuverIndex];

      if (this.currentManeuverIndex >= totalLegs) {
        this.onArrival();
        return;
      }
    }

    // Move along the snapped drawn-route polyline (gold route incl. spurs)
    this.totalAdvancedMeters = (this.totalAdvancedMeters || 0) + stepLengthMeters;
    const pdr = this.getPdrConfig();
    const trackPos = this.pointAlongRoute(this.totalAdvancedMeters / pdr.metersPerUnit);
    let arrivedByRadius = false;
    if (trackPos) {
      this.setUserPosition(trackPos.x, trackPos.y, trackPos.bearing + 90);
      const end = this.routePolyline[this.routePolyline.length - 1];
      if (end && Math.hypot(trackPos.x - end.x, trackPos.y - end.y) * pdr.metersPerUnit <= pdr.arrivalRadiusMeters) {
        arrivedByRadius = true;
      }
    } else if (curr && curr.meters > 0) {
      // Fallback only if no polyline was built for this route
      const ratio = Math.min(1, Math.max(0, this.distAlongCurrentManeuver / curr.meters));
      const userX = curr.from.x + ratio * (curr.to.x - curr.from.x);
      const userY = curr.from.y + ratio * (curr.to.y - curr.from.y);
      this.setUserPosition(userX, userY, curr.bearing + 90);
    }

    // Voice announcement when transitioning to a new maneuver
    if (this.currentManeuverIndex !== this.lastSpokenIndex) {
      this.lastSpokenIndex = this.currentManeuverIndex;
      const stepManeuver = this.activeManeuvers[this.currentManeuverIndex];
      if (stepManeuver) {
        this.speakInstruction(stepManeuver.turnText);
        if (navigator.vibrate) navigator.vibrate([40, 50, 40]);
      }
    }

    this.updateManeuverCard();
    this.updateTurnStepsHighlight();
    this.updateDockContent();

    // Arrival radius check after each advance
    if (arrivedByRadius) this.onArrival();
  }

  onArrival() {
    if (this.hasAnnouncedArrival) return;
    this.hasAnnouncedArrival = true;
    this.stopAutoWalk();
    const dest = this.roomMap[this.destinationId];
    if (this.routePolyline && this.routePolyline.length) {
      // Park on the route end (destination door), not the room centre
      const end = this.routePolyline[this.routePolyline.length - 1];
      this.setUserPosition(end.x, end.y, 0);
    } else if (dest) {
      this.setUserPosition(dest.x, dest.y, 0);
    }

    if (this.maneuverCard) {
      this.maneuverIcon.className = 'fas fa-flag-checkered';
      this.maneuverIconWrap.classList.add('arrived');
      this.maneuverPrimary.textContent = 'You have arrived!';
      this.maneuverSecondary.textContent = dest ? dest.label : 'Destination reached';
      this.maneuverProgressFill.style.width = '100%';
      // Dismissible arrival banner (card stays until dismissed)
      if (!this._arrivalDismissBtn) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'arrival-dismiss-btn';
        b.textContent = 'Dismiss';
        b.setAttribute('aria-label', 'Dismiss arrival message');
        b.addEventListener('click', () => this.maneuverCard?.classList.remove('visible'));
        this._arrivalDismissBtn = b;
        this.maneuverCard.appendChild(b);
      }
      this._arrivalDismissBtn.style.display = '';
    }

    if (this.dockRemainingDist) this.dockRemainingDist.textContent = '0 m';
    if (this.dockRemainingTime) this.dockRemainingTime.textContent = 'Arrived';

    this.speakInstruction(dest ? `You have arrived at ${dest.label}` : 'You have arrived at your destination');
    if (navigator.vibrate) navigator.vibrate([100, 80, 200]);
  }

  toggleAutoWalk() {
    if (this.isAutoWalking) {
      this.stopAutoWalk();
    } else {
      this.startAutoWalk();
    }
  }

  startAutoWalk() {
    if (!this.destinationId) return;
    this.isAutoWalking = true;
    this.btnWalkToggle?.classList.add('active');
    if (this.walkToggleIcon) this.walkToggleIcon.className = 'fas fa-pause';

    // Advance by ELAPSED time (not per-tick), capped after backgrounding
    this._autoWalkLastTs = performance.now();
    this.autoWalkTimer = setInterval(() => {
      const now = performance.now();
      let dt = (now - (this._autoWalkLastTs || now)) / 1000;
      this._autoWalkLastTs = now;
      dt = Math.min(Math.max(dt, 0), 1);
      const pdr = this.getPdrConfig();
      this.advanceStep(dt * pdr.stepsPerSecond * pdr.stepMeters);
    }, 250);
  }

  stopAutoWalk() {
    this.isAutoWalking = false;
    this.btnWalkToggle?.classList.remove('active');
    if (this.walkToggleIcon) this.walkToggleIcon.className = 'fas fa-play';

    if (this.autoWalkTimer) {
      clearInterval(this.autoWalkTimer);
      this.autoWalkTimer = null;
    }
  }

  updateManeuverCard() {
    if (!this.maneuverCard || !this.activeManeuvers.length || !this.isNavigating) {
      this.hideManeuverCard();
      return;
    }

    const curr = this.activeManeuvers[this.currentManeuverIndex];
    if (!curr) return;

    this.maneuverCard.classList.add('visible');
    this.maneuverIconWrap.classList.remove('arrived');
    this.maneuverIcon.className = `fas ${curr.icon}`;

    const distRemaining = Math.max(0, Math.round((curr.meters - this.distAlongCurrentManeuver) * 10) / 10);
    const ratio = curr.meters > 0 ? (this.distAlongCurrentManeuver / curr.meters) : 1;

    if (curr.turnType === 'depart') {
      this.maneuverPrimary.textContent = `Head straight for ${distRemaining} m`;
      this.maneuverSecondary.textContent = curr.turnText;
    } else if (curr.turnType === 'arrive') {
      this.maneuverPrimary.textContent = `Arrive at ${curr.targetName}`;
      this.maneuverSecondary.textContent = `Destination is right ahead`;
    } else {
      this.maneuverPrimary.textContent = `In ${distRemaining} m, ${curr.turnText.toLowerCase()}`;
      const next = this.activeManeuvers[this.currentManeuverIndex + 1];
      this.maneuverSecondary.textContent = next ? `Then ${next.turnText.toLowerCase()}` : `Approaching destination`;
    }

    this.maneuverProgressFill.style.width = `${Math.min(100, Math.round(ratio * 100))}%`;
  }

  hideManeuverCard() {
    if (this.maneuverCard) {
      this.maneuverCard.classList.remove('visible');
    }
  }

  updateTurnStepsHighlight() {
    const stepRows = document.querySelectorAll('#turnStepsList .step-row');
    stepRows.forEach((row, idx) => {
      if (idx === this.currentManeuverIndex) {
        row.classList.add('active');
        row.classList.remove('passed');
      } else if (idx < this.currentManeuverIndex) {
        row.classList.remove('active');
        row.classList.add('passed');
      } else {
        row.classList.remove('active');
        row.classList.remove('passed');
      }
    });
  }

  findShortestPath(startId, endId) {
    const dist = {};
    const prev = {};
    const pq = [{ node: startId, cost: 0 }];

    for (let k in this.graph) dist[k] = Infinity;
    dist[startId] = 0;

    while (pq.length > 0) {
      pq.sort((a, b) => a.cost - b.cost);
      const curr = pq.shift();

      if (curr.node === endId) break;
      if (curr.cost > dist[curr.node]) continue;

      const neighbors = this.graph[curr.node] || [];
      for (let neighbor of neighbors) {
        const alt = curr.cost + neighbor.meters;
        if (alt < dist[neighbor.node]) {
          dist[neighbor.node] = alt;
          prev[neighbor.node] = curr.node;
          pq.push({ node: neighbor.node, cost: alt });
        }
      }
    }

    if (dist[endId] === Infinity) return null;

    const path = [];
    let curr = endId;
    while (curr) {
      path.unshift(curr);
      curr = prev[curr];
    }

    return { path, totalMeters: Math.round(dist[endId] * 10) / 10 };
  }

  showDetailSheet(room) {
    if (!this.detailSheet) return;

    let typeName = 'Room';
    if (room.type === 'lecture') typeName = 'Lecture hall';
    else if (room.type === 'office') typeName = 'Faculty office';
    else if (room.type === 'washroom') typeName = 'Washroom facility';

    const floorName = (this.floorData && this.floorData.floorName) ? this.floorData.floorName : 'Ground Floor';
    const title = room.label; // never shorten/abbreviate
    const subtitle = `${typeName} \u00b7 ${String(floorName).replace(/\bFloor\b/i, 'floor')}`;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('sheetTitle', title);
    setTxt('sheetSubtitle', subtitle);
    setTxt('mobileSheetTitle', title);
    setTxt('mobileFloorMeta', String(floorName).replace(/\bFloor\b/i, 'floor'));

    const crumb = document.getElementById('spBreadcrumb');
    if (crumb) crumb.textContent = `USTED NAV / ROB / ${floorName.toUpperCase()}`;

    // Entrance hint: prefer real data descriptions; otherwise state the
    // chosen start point so the panel always explains the route's origin.
    this.updateEntranceHint();

    this.updateSheetActionButtons(room.id);

    this.detailSheet.classList.add('open');
    document.body.classList.add('sheet-active');
  }

  updateEntranceHint() {
    const hint = document.getElementById('entranceHint');
    if (!hint) return;
    const origin = this.entranceMap[this.originNodeId]
      || (this.roomMap && this.roomMap[this.originNodeId])
      || (this.nodeMap && this.nodeMap[this.originNodeId])
      || null;
    if (!origin) { hint.textContent = ''; return; }
    // Start equals destination: explain instead of drawing a zero route
    if (this.destinationId && this.originNodeId === this.destinationId) {
      hint.textContent = 'This is your destination — tap another start.';
      return;
    }
    const dataHint = origin.hint || origin.description || origin.landmark || '';
    if (dataHint) { hint.textContent = dataHint; return; }
    const corridor = this.nearestCorridor(origin);
    hint.textContent = corridor
      ? `Starting at ${origin.label}, off the ${corridor.label}.`
      : `Starting at ${origin.label}`;
  }

  // Nearest real corridor to a point, by perpendicular/endpoint distance.
  nearestCorridor(pt) {
    const list = (this.floorData && this.floorData.corridors) || [];
    let best = null;
    let bestD = Infinity;
    list.forEach(c => {
      let d;
      if (c.axis === 'horizontal') {
        const x = Math.max(c.x1, Math.min(c.x2, pt.x));
        d = Math.hypot(pt.x - x, pt.y - c.y);
      } else {
        const y = Math.max(c.y1, Math.min(c.y2, pt.y));
        d = Math.hypot(pt.x - c.x, pt.y - y);
      }
      if (d < bestD) { bestD = d; best = c; }
    });
    return best;
  }

  updateSheetActionButtons(roomId) {
    const isCurrentOrigin = (roomId === this.originNodeId);
    const isCurrentDest = (roomId === this.destinationId && this.isNavigating);

    if (this.btnSetAsOrigin) {
      this.btnSetAsOrigin.classList.toggle('is-current', isCurrentOrigin);
      this.btnSetAsOrigin.innerHTML = `<i class="fas fa-location-crosshairs"></i><span>${isCurrentOrigin ? 'Starting Spot' : 'Set As Start'}</span>`;
    }
    const mOrigin = document.getElementById('mobileSetOriginBtn');
    if (mOrigin) mOrigin.innerHTML = `<i class="fas fa-location-crosshairs"></i> ${isCurrentOrigin ? 'Starting Spot' : 'Set As Start'}`;

    const destLabel = isCurrentDest ? 'Resume live walk' : 'Start live walk';
    if (this.btnSetAsDest) {
      this.btnSetAsDest.disabled = !roomId || isCurrentOrigin;
      this.btnSetAsDest.innerHTML = `<span id="btnDestText">${destLabel}</span>`;
    }
    const shareBtn = document.getElementById('spShareBtn');
    if (shareBtn) shareBtn.disabled = !roomId;
    const mDest = document.getElementById('mobileStartWalkBtn');
    if (mDest) {
      mDest.disabled = !roomId || isCurrentOrigin;
      mDest.innerHTML = `<span>${destLabel}</span>`;
    }
  }

  escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Return the panel / sheet to its untouched "pick a room" state.
  resetPanel() {
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    set('sheetTitle', 'Select a room');
    set('sheetSubtitle', 'Search or tap a room on the plan');
    set('mobileSheetTitle', 'Select a room');
    set('metricDistance', '--');
    set('metricTime', '--');
    set('mobileMetricDistance', '--');
    set('mobileMetricTime', '--');
    set('turnStepsCount', '0 STEPS');
    set('mobileStepsCount', '0 STEPS');
    const floorName = (this.floorData && this.floorData.floorName) ? this.floorData.floorName : 'Ground Floor';
    const mFloor = document.getElementById('mobileFloorMeta');
    if (mFloor) mFloor.textContent = String(floorName).replace(/\bFloor\b/i, 'floor');
    const l1 = document.getElementById('turnStepsList');
    if (l1) {
      const rooms = (this.floorData && this.floorData.rooms) || [];
      const quickIds = ['room_7', 'room_24', 'washroom_1', 'porters_office'];
      const picks = quickIds
        .map(id => this.roomMap[id])
        .filter(Boolean);
      if (!picks.length && rooms.length) picks.push(...rooms.slice(0, 3));
      const picksHtml = picks.length
        ? `<div class="sp-empty-picks">${picks.map(r => `<button type="button" class="sp-empty-pick" data-quick-room="${r.id}">${this.escapeHtml(r.label)}</button>`).join('')}</div>`
        : '';
      l1.innerHTML = `<div class="sp-empty-state">Tap any room on the floor plan or search above to preview turn-by-turn directions.${picksHtml}</div>`;
      l1.querySelectorAll('[data-quick-room]').forEach(btn => {
        btn.addEventListener('click', () => {
          const id = btn.getAttribute('data-quick-room');
          if (id) this.setDestination(id, true);
        });
      });
    }
    const l2 = document.getElementById('mobileTurnStepsList'); if (l2) l2.innerHTML = '';
    this.updateSheetActionButtons(null);
  }

  updateRouteMetrics(meters, seconds, path) {
    const walkText = seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('metricDistance', `${meters} m`);
    setTxt('metricTime', walkText);
    setTxt('mobileMetricDistance', `${meters} m`);
    setTxt('mobileMetricTime', `${walkText} walk`);

    const maneuvers = this.activeManeuvers || [];
    const rows = maneuvers.filter(m => m.turnType !== 'arrive');
    const stepCount = rows.length;
    setTxt('turnStepsCount', `${stepCount} STEP${stepCount === 1 ? '' : 'S'}`);
    setTxt('mobileStepsCount', `${stepCount} STEP${stepCount === 1 ? '' : 'S'}`);

    const render = (listEl) => {
      if (!listEl) return;
      listEl.innerHTML = rows.map((m, idx) => {
        const isLast = idx === rows.length - 1;
        const safeText = this.escapeHtml(m.turnText);
        const text = isLast ? `<strong>${safeText}.</strong> You have arrived.` : safeText;
        return `
        <div class="step-row ${isLast ? 'is-last' : ''} ${this.isNavigating && idx === this.currentManeuverIndex ? 'active' : ''} ${idx < this.currentManeuverIndex ? 'passed' : ''}">
          <span class="step-dist">${m.meters > 0 ? `${m.meters} m` : '\u2014'}</span>
          <span class="step-text">${text}</span>
        </div>`;
      }).join('');
    };
    render(document.getElementById('turnStepsList'));
    render(document.getElementById('mobileTurnStepsList'));
  }

  // ─── GESTURES & VIEWPORT CONTROLS ─────────────────────────────

  setupEventListeners() {
    // 1. Dual Bottom Sheet Buttons
    if (this.btnSetAsOrigin) {
      this.btnSetAsOrigin.addEventListener('click', () => {
        if (this.inspectedRoomId) {
          this.setOrigin(this.inspectedRoomId, true);
        }
      });
    }

    if (this.btnSetAsDest) {
      this.btnSetAsDest.addEventListener('click', () => {
        if (this.inspectedRoomId) {
          this.setDestination(this.inspectedRoomId, true);
          this.setNavMode(true);
        }
      });
    }

    // 2. Active Maneuver Card Controls
    if (this.btnStepSimulate) {
      this.btnStepSimulate.addEventListener('click', () => {
        this.advanceStep(0.7);
      });
    }

    if (this.btnWalkToggle) {
      this.btnWalkToggle.addEventListener('click', () => {
        this.toggleAutoWalk();
      });
    }

    // 3. Apple Maps Walk Dock Controls
    this.btnStopNav?.addEventListener('click', () => this.stopNavigation());
    this.dockVoiceBtn?.addEventListener('click', () => this.toggleVoice());
    this.btnVoiceToggle?.addEventListener('click', () => this.toggleVoice());

    const toggleDock = () => this.navWalkDock?.classList.toggle('expanded');
    this.walkDockHandle?.addEventListener('click', toggleDock);
    this.dockMetricsTrigger?.addEventListener('click', toggleDock);

    // 4. Dual-Node Origin Changer Button
    document.getElementById('btnChangeOrigin')?.addEventListener('click', () => {
      const entrances = this.floorData?.entrances || [];
      if (!entrances.length) return;
      const currentIdx = entrances.findIndex(e => e.id === this.originNodeId);
      const nextEntrance = entrances[(currentIdx + 1) % entrances.length];
      this.setOrigin(nextEntrance.id, true);
      const pOrigin = document.getElementById('plannerOriginName');
      if (pOrigin) pOrigin.textContent = nextEntrance.label;
    });

    // 5. Origin Chip Click (Quick cycle / reset to entrances)
    if (this.originChip) {
      this.originChip.addEventListener('click', () => {
        const entrances = this.floorData?.entrances || [];
        if (!entrances.length) return;
        const currentIdx = entrances.findIndex(e => e.id === this.originNodeId);
        const nextEntrance = entrances[(currentIdx + 1) % entrances.length];
        this.setOrigin(nextEntrance.id, true);
      });
    }

    // 6. Zoom & Recenter Buttons
    document.getElementById('zoomInBtn')?.addEventListener('click', () => this.zoomBy(1.25));
    document.getElementById('zoomOutBtn')?.addEventListener('click', () => this.zoomBy(0.8));
    document.getElementById('recenterBtn')?.addEventListener('click', () => this.fitToScreen(true));
    document.getElementById('compassFab')?.addEventListener('click', () => this.fitToScreen(true));

    // 7. Close Sheet Button
    document.getElementById('sheetCloseBtn')?.addEventListener('click', () => {
      this.detailSheet?.classList.remove('open');
      document.body.classList.remove('sheet-active');
    });

    // 7. Pan & Drag Gestures (Mouse & Touch)
    this.viewportEl.addEventListener('mousedown', (e) => this.onDragStart(e));
    window.addEventListener('mousemove', (e) => this.onDragMove(e));
    window.addEventListener('mouseup', () => this.onDragEnd());

    this.viewportEl.addEventListener('touchstart', (e) => this.onTouchStart(e), { passive: false });
    window.addEventListener('touchmove', (e) => this.onTouchMove(e), { passive: false });
    window.addEventListener('touchend', (e) => this.onTouchEnd(e));

    // 8. Mouse Wheel Zoom
    this.viewportEl.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });

    // Double-tap / double-click zoom (not on rooms/pins)
    this.viewportEl.addEventListener('dblclick', (e) => {
      if (e.target.closest('.room-node') || e.target.closest('.entrance-node') || e.target.closest('.room')) return;
      this.zoomBy(1.4);
    });

    // Picking a start: corridor taps snap to the nearest junction (60 units)
    this.svgEl.addEventListener('click', (e) => {
      if (!this.pickingStart) return;
      if (e.target.closest('.room-node') || e.target.closest('.entrance-node') || e.target.closest('.room')) return;
      const pt = this.clientToDataPoint(e.clientX, e.clientY);
      if (!pt) return;
      const node = this.nearestJunctionNode(pt, 60);
      if (node) {
        this.pickingStart = false;
        this.setOrigin(node.id, true);
      }
    });

    // Esc cancels picking mode
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && this.pickingStart) {
        this.pickingStart = false;
        this.renderEntranceTabs();
      }
    });

    // Room action sheet buttons
    document.getElementById('roomActionDirections')?.addEventListener('click', () => {
      const id = this._actionRoomId;
      this.hideRoomActions();
      if (id) this.setDestination(id, false);
    });
    document.getElementById('roomActionStartHere')?.addEventListener('click', () => {
      const id = this._actionRoomId;
      this.hideRoomActions();
      if (id) {
        this.setOrigin(id, true);
        if (this.roomMap[id]) this.showDetailSheet(this.roomMap[id]);
      }
    });
    document.getElementById('roomActionClose')?.addEventListener('click', () => this.hideRoomActions());

    // 9. Search Bar Controls
    this.setupSearchAndAutocomplete();
  }

  setupSearchAndAutocomplete() {
    if (!this.searchInput) return;

    this.searchInput.addEventListener('input', () => this.onSearchInput());
    this.searchInput.addEventListener('focus', () => {
      if (this.searchInput.value.trim().length > 0 && this.autocompleteList?.children.length > 0) {
        this.autocompleteList.classList.add('open');
      }
    });
    this.searchInput.addEventListener('keydown', (e) => this.onSearchKeydown(e, this.autocompleteList, this.searchInput));

    this.searchClearBtn?.addEventListener('click', () => {
      this.stopAutoWalk();
      this.setNavMode(false);
      this.searchInput.value = '';
      this.searchClearBtn.classList.remove('visible');
      this.autocompleteList?.classList.remove('open');
      this.layers.route.innerHTML = '';
      this.layers.overlay.innerHTML = '';
      this.clearRouteRoomStates();
      this.destinationId = null;
      this.activeRoute = null;
      this.activeManeuvers = [];
      this.currentManeuverIndex = 0;
      this.distAlongCurrentManeuver = 0;
      this.hideManeuverCard();
      this.resetPanel();
      this.detailSheet?.classList.remove('open');
      document.body.classList.remove('sheet-active', 'route-active');
      if (window.speechSynthesis) window.speechSynthesis.cancel();
      this.fitToScreen(true);
    });

    document.addEventListener('click', (e) => {
      if (!this.searchInput.contains(e.target) && !this.autocompleteList?.contains(e.target)) {
        this.autocompleteList?.classList.remove('open');
      }
    });
  }

  onDragStart(e) {
    if (e.target.closest('.room-node') || e.target.closest('.entrance-node') || e.target.closest('.fab')) {
      return;
    }
    this.isDragging = true;
    this.dragStartX = e.clientX - this.translateX;
    this.dragStartY = e.clientY - this.translateY;
    this.viewportEl.style.cursor = 'grabbing';
  }

  onDragMove(e) {
    if (!this.isDragging) return;
    this.translateX = e.clientX - this.dragStartX;
    this.translateY = e.clientY - this.dragStartY;
    this.updateTransform();
  }

  onDragEnd() {
    this.isDragging = false;
    this.viewportEl.style.cursor = 'grab';
  }

  onTouchStart(e) {
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      this.isDragging = true;
      this.dragStartX = touch.clientX - this.translateX;
      this.dragStartY = touch.clientY - this.translateY;
    } else if (e.touches.length === 2) {
      this.isDragging = false;
      this.initialPinchDistance = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      this.initialPinchScale = this.scale;
    }
  }

  onTouchMove(e) {
    if (e.touches.length === 1 && this.isDragging) {
      e.preventDefault();
      const touch = e.touches[0];
      this.translateX = touch.clientX - this.dragStartX;
      this.translateY = touch.clientY - this.dragStartY;
      this.updateTransform();
    } else if (e.touches.length === 2 && this.initialPinchDistance) {
      e.preventDefault();
      const currentDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const factor = currentDist / this.initialPinchDistance;
      const targetScale = Math.min(this.maxScale, Math.max(this.minScale, this.initialPinchScale * factor));
      this.scale = targetScale;
      this.updateTransform();
    }
  }

  onTouchEnd(e) {
    if (e.touches.length < 2) {
      this.initialPinchDistance = null;
    }
    if (e.touches.length === 0) {
      this.isDragging = false;
    }
  }

  onWheel(e) {
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 0.88;
    this.zoomBy(factor, e.clientX, e.clientY);
  }

  zoomBy(factor, originX = null, originY = null) {
    const vpW = this.viewportEl.clientWidth;
    const vpH = this.viewportEl.clientHeight;

    const ox = (originX !== null) ? originX : vpW / 2;
    const oy = (originY !== null) ? originY : vpH / 2;

    const newScale = Math.min(this.maxScale, Math.max(this.minScale, this.scale * factor));
    if (newScale === this.scale) return;

    this.translateX = ox - (ox - this.translateX) * (newScale / this.scale);
    this.translateY = oy - (oy - this.translateY) * (newScale / this.scale);
    this.scale = newScale;

    this.updateTransform();
  }

  fitToScreen(animated = false) {
    if (!this.plan || !this.viewportEl) return;
    const vpW = this.viewportEl.clientWidth || window.innerWidth || 360;
    const vpH = this.viewportEl.clientHeight || window.innerHeight || 640;
    const wide = window.innerWidth >= 900;

    let padL, padR, padT, padB;
    if (wide) {
      padL = 16; padR = 64; padT = 16; padB = 28;
    } else {
      padL = 14; padR = document.body.classList.contains('route-active') ? 64 : 24;
      padT = 14;
      const sheet = this.detailSheet;
      padB = (sheet && sheet.classList.contains('open'))
        ? Math.max(40, sheet.offsetHeight + 12)
        : 44;
    }

    const b2 = this.plan.bounds;
    if (!b2 || !b2.w || !b2.h) return;
    const availW = Math.max(80, vpW - padL - padR);
    const availH = Math.max(80, vpH - padT - padB);
    let scale = Math.min(availW / b2.w, availH / b2.h);
    // Guard against a stale/zero viewport measurement producing an absurd zoom.
    scale = Math.max(this.minScale, Math.min(this.maxScale, scale));

    const cx = b2.x + b2.w / 2;
    const cy = b2.y + b2.h / 2;
    const targetX = padL + availW / 2 - scale * cx;
    const targetY = padT + availH / 2 - scale * cy;

    if (animated) {
      this.animateTo(scale, targetX, targetY);
    } else {
      this.scale = scale;
      this.translateX = targetX;
      this.translateY = targetY;
      this.updateTransform();
    }
  }

  // Centre a plan coordinate in the usable part of the map viewport.
  flyToPoint(x, y, targetScale = 1.2) {
    if (!this.viewportEl) return;
    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const wide = window.innerWidth >= 900;
    const padL = wide ? 24 : 16;
    const padR = wide ? 96 : 84;
    const padT = wide ? 20 : 14;
    let padB = wide ? 44 : 56;
    const sheet = this.detailSheet;
    if (!wide && sheet && sheet.classList.contains('open')) {
      padB = Math.max(56, sheet.offsetHeight + 20);
    }
    const availW = Math.max(80, vpW - padL - padR);
    const availH = Math.max(80, vpH - padT - padB);
    const scale = Math.min(Math.max(targetScale, this.minScale), this.maxScale);
    const targetX = padL + availW / 2 - scale * x;
    const targetY = padT + availH / 2 - scale * y;
    this.animateTo(scale, targetX, targetY);
  }

  animateTo(destScale, destX, destY, duration = 350) {
    // Respect prefers-reduced-motion: jump instantly instead of animating
    const reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduce) {
      this.scale = destScale;
      this.translateX = destX;
      this.translateY = destY;
      this.updateTransform();
      return;
    }

    const startScale = this.scale;
    const startX = this.translateX;
    const startY = this.translateY;
    const startTime = performance.now();

    const step = (now) => {
      const elapsed = now - startTime;
      const progress = Math.min(elapsed / duration, 1);
      const ease = 1 - Math.pow(1 - progress, 3);

      this.scale = startScale + (destScale - startScale) * ease;
      this.translateX = startX + (destX - startX) * ease;
      this.translateY = startY + (destY - startY) * ease;
      this.updateTransform();

      if (progress < 1) {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  }

  updateTransform() {
    this.clampTranslate();
    this.svgContainer.style.transform = `translate3d(${this.translateX}px, ${this.translateY}px, 0) scale(${this.scale})`;
    const svg = document.getElementById('indoorSvg');
    if (svg) {
      const thresh = (this.plan && this.plan.externalSvg) ? 0.34 : 0.62;
      svg.classList.toggle('low-zoom', this.scale < thresh);
      svg.classList.toggle('mid-zoom', this.scale < thresh);
    }
  }

  // Keep at least a slice of the plan inside the viewport at all times.
  clampTranslate() {
    if (!this.plan || !this.viewportEl) return;
    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const b = this.plan.bounds;
    const s = this.scale;
    const keep = 90;
    const minX = keep - s * (b.x + b.w);
    const maxX = vpW - keep - s * b.x;
    const minY = keep - s * (b.y + b.h);
    const maxY = vpH - keep - s * b.y;
    if (maxX >= minX) this.translateX = Math.max(minX, Math.min(maxX, this.translateX));
    if (maxY >= minY) this.translateY = Math.max(minY, Math.min(maxY, this.translateY));
  }

  isPointVisible(x, y, pad = 70) {
    if (!this.viewportEl) return true;
    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const sx = this.translateX + this.scale * x;
    const sy = this.translateY + this.scale * y;
    return sx >= pad && sx <= vpW - pad && sy >= pad && sy <= vpH - pad;
  }

  // ─── SEARCH & AUTOCOMPLETE ───────────────────────────────────

  onSearchInput() {
    const query = this.searchInput.value.trim().toLowerCase();
    this.searchClearBtn.classList.toggle('visible', query.length > 0);

    if (!query) {
      this.autocompleteList.classList.remove('open');
      return;
    }

    const matches = this.floorData.rooms.filter(room => {
      return room.label.toLowerCase().includes(query) ||
             room.id.toLowerCase().includes(query) ||
             room.type.toLowerCase().includes(query);
    });

    if (matches.length === 0) {
      this.autocompleteList.innerHTML = `
        <div style="padding: 14px; color: var(--muted); font-size: 13px; text-align: center;">
          No matching rooms found
        </div>
      `;
      this.autocompleteList.classList.add('open');
      return;
    }

    this.autocompleteList.innerHTML = matches.map((m, idx) => {
      let icon = 'fa-door-open';
      let bg = '#E4EEE0';
      let col = '#1B2540';

      if (m.type === 'lecture') {
        icon = 'fa-chalkboard-user';
        bg = '#E3EAF6';
      } else if (m.type === 'washroom') {
        icon = 'fa-restroom';
        bg = '#DCE3EE';
      }

      return `
        <div class="autocomplete-item${idx === 0 ? ' active' : ''}" role="option" aria-selected="${idx === 0 ? 'true' : 'false'}" data-id="${m.id}">
          <div class="ac-left">
            <div class="ac-icon" style="background:${bg}; color:${col};">
              <i class="fas ${icon}"></i>
            </div>
            <div class="ac-text">
              <span class="ac-title">${this.escapeHtml(m.label)}</span>
              <span class="ac-sub">${this.escapeHtml(m.type.toUpperCase())} · Ground Floor</span>
            </div>
          </div>
        </div>
      `;
    }).join('');

    this.autocompleteList.querySelectorAll('.autocomplete-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-id');
        this.setDestination(id, true);
        this.searchInput.value = this.roomMap[id]?.label || '';
        this.autocompleteList.classList.remove('open');
      });
    });

    this.autocompleteList.classList.add('open');
  }

  onSearchKeydown(e, listEl, inputEl) {
    if (!listEl || !listEl.classList.contains('open')) return;
    const items = Array.from(listEl.querySelectorAll('.autocomplete-item'));
    if (!items.length) {
      if (e.key === 'Escape') { listEl.classList.remove('open'); inputEl?.blur(); }
      return;
    }
    let idx = items.findIndex(el => el.classList.contains('active'));
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      idx = (idx + 1) % items.length;
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      idx = (idx - 1 + items.length) % items.length;
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = items[idx >= 0 ? idx : 0];
      target?.click();
      inputEl?.blur();
      return;
    } else if (e.key === 'Escape') {
      e.preventDefault();
      listEl.classList.remove('open');
      inputEl?.blur();
      return;
    } else {
      return;
    }
    items.forEach((el, i) => {
      const on = i === idx;
      el.classList.toggle('active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
      if (on) el.scrollIntoView({ block: 'nearest' });
    });
  }

  // ─── STEP 5: QR ENTRANCE & DEEP LINK HANDOFF ─────────────────

  handleUrlParams() {
    const params = new URLSearchParams(window.location.search);
    const fromParam = params.get('from');
    const toParam = params.get('to') || params.get('target');

    if (fromParam) {
      if (this.entranceMap[fromParam] || this.roomMap[fromParam] || this.nodeMap[fromParam]) {
        this.setOrigin(fromParam, false);
      }
    } else if (toParam && this.roomMap[toParam]) {
      // Room link without explicit start: default to the entrance nearest
      // the destination (programmatic default — not persisted as a preference)
      const nearest = this.findNearestEntrance(this.roomMap[toParam]);
      if (nearest) {
        this.originNodeId = nearest.id;
        this.renderEntrancePins();
        this.renderEntranceTabs();
      }
    }

    if (toParam && this.roomMap[toParam]) {
      setTimeout(() => {
        this.setDestination(toParam, true);
      }, 250);
    }
  }

  findNearestEntrance(room) {
    const list = this.floorData?.entrances || [];
    if (!list.length || !room) return null;
    let best = null, bestD = Infinity;
    list.forEach(ent => {
      const d = Math.hypot(ent.x - room.x, ent.y - room.y);
      if (d < bestD) { bestD = d; best = ent; }
    });
    return best;
  }

  setupRedesignUI() {
    // Fit route / Whole floor
    document.getElementById('fitRouteBtn')?.addEventListener('click', () => {
      if (this.activeRoute) this.fitToRoute(true); else this.fitToScreen(true);
    });
    document.getElementById('fitFloorBtn')?.addEventListener('click', () => this.fitToScreen(true));
    document.getElementById('recenterBtn')?.addEventListener('click', () => this.fitToScreen(true), { capture: true });

    // Desktop more menu
    const moreBtn = document.getElementById('spMoreBtn');
    const moreMenu = document.getElementById('spMoreMenu');
    moreBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = moreMenu?.classList.toggle('open');
      moreBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('click', () => { moreMenu?.classList.remove('open'); moreBtn?.setAttribute('aria-expanded','false'); });
    document.getElementById('spFullPlanBtn')?.addEventListener('click', () => { this.fitToScreen(true); moreMenu?.classList.remove('open'); });
    document.getElementById('mobileFullPlanBtn')?.addEventListener('click', () => this.fitToScreen(true));

    // Mobile set-as-start mirrors main button
    document.getElementById('mobileSetOriginBtn')?.addEventListener('click', () => {
      if (this.inspectedRoomId) this.setOrigin(this.inspectedRoomId, true);
    });

    // Mobile start walk mirrors main button
    document.getElementById('mobileStartWalkBtn')?.addEventListener('click', () => {
      if (this.inspectedRoomId) {
        this.setDestination(this.inspectedRoomId, true);
        this.setNavMode(true);
      }
    });

    // Mobile sheet: Steps toggle & drag
    const sheet = this.detailSheet;
    const stepsBtn = document.getElementById('sheetStepsBtn');
    const setExpanded = (on) => {
      if (!sheet) return;
      sheet.classList.toggle('expanded', !!on);
      stepsBtn?.setAttribute('aria-expanded', on ? 'true' : 'false');
      const icon = stepsBtn?.querySelector('i');
      if (icon) icon.className = on ? 'fas fa-chevron-down' : 'fas fa-chevron-up';
      if (stepsBtn) stepsBtn.childNodes[0].textContent = on ? 'Hide steps ' : 'Steps ';
      if (this.activeRoute) this.fitToRoute(true);
    };
    stepsBtn?.addEventListener('click', () => setExpanded(!sheet?.classList.contains('expanded')));
    // drag handle
    const handle = document.getElementById('sheetHandle');
    let drag = null;
    handle?.addEventListener('pointerdown', (e) => {
      drag = { y: e.clientY, expanded: sheet.classList.contains('expanded') };
      handle.setPointerCapture(e.pointerId);
    });
    handle?.addEventListener('pointermove', (e) => {
      if (!drag) return;
      const dy = drag.y - e.clientY;
      if (dy > 30) setExpanded(true);
      if (dy < -30) setExpanded(false);
    });
    handle?.addEventListener('pointerup', () => { drag = null; });

    // Mobile search mirrors desktop search
    const mInput = document.getElementById('mobileSearchInput');
    const mClear = document.getElementById('mobileSearchClear');
    const mList = document.getElementById('mobileAutocomplete');
    const syncToMobile = (q) => { if (mInput && mInput.value !== q) mInput.value = q; mClear?.classList.toggle('visible', !!q); };
    const syncToDesktop = (q) => { if (this.searchInput && this.searchInput.value !== q) { this.searchInput.value = q; this.searchInput.dispatchEvent(new Event('input',{bubbles:true})); } };
    mInput?.addEventListener('input', (e) => { mClear?.classList.toggle('visible', !!e.target.value); syncToDesktop(e.target.value); });
    mInput?.addEventListener('keydown', (e) => this.onSearchKeydown(e, mList, mInput));
    mClear?.addEventListener('click', () => { if (mInput) mInput.value=''; mClear.classList.remove('visible'); syncToDesktop(''); this.searchClearBtn?.click(); });
    // mirror desktop results into mobile list
    if (this.autocompleteList && mList) {
      const obs = new MutationObserver(() => { mList.innerHTML = this.autocompleteList.innerHTML; mList.classList.toggle('open', this.autocompleteList.classList.contains('open')); mList.querySelectorAll('.autocomplete-item').forEach(item => { item.addEventListener('click', () => { const id = item.getAttribute('data-id'); this.setDestination(id, true); const label = this.roomMap[id]?.label||''; if (mInput) mInput.value = label; if (this.searchInput) this.searchInput.value = label; mList.classList.remove('open'); this.autocompleteList.classList.remove('open'); }); }); });
      obs.observe(this.autocompleteList, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
    }
    // keep mobile input in sync when desktop changes
    this.searchInput?.addEventListener('input', (e) => syncToMobile(e.target.value));

    // Mobile floor pill (single-floor now, but floor-agnostic)
    document.getElementById('mobileFloorPill')?.addEventListener('click', () => {
      // If multiple floors exist, cycle/open; for now just recenter
      const floors = (this.buildingData && this.buildingData.floors) ? this.buildingData.floors : [];
      if (floors.length > 1) { /* future: floor picker */ }
      else { this.fitToScreen(true); }
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.indoorNav = new IndoorNavigator();
});
