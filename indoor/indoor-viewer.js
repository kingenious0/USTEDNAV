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
    this.minScale = 0.2;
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
    await this.loadFloorData();
    this.buildGraph();
    this.renderFloor();
    this.renderEntranceTabs();
    this.initUserMarker();
    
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

    if (cat === 'all') return;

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

    matches.forEach(item => {
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('transform', `translate(${item.x}, ${item.y})`);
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
      coreDot.setAttribute('r', '7.5');
      coreDot.setAttribute('fill', beaconColor);
      coreDot.setAttribute('stroke', '#ffffff');
      coreDot.setAttribute('stroke-width', '2');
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

    if (matches.length > 0) {
      const avgX = matches.reduce((sum, m) => sum + m.x, 0) / matches.length;
      const avgY = matches.reduce((sum, m) => sum + m.y, 0) / matches.length;
      this.flyToPoint(avgX, avgY, 1.25);
    }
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
      const navScale = window.innerWidth <= 640 ? 1.05 : 1.35;
      this.flyToPoint(coords.x, coords.y, navScale);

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
    this.destinationId = null;
    this.activeRoute = null;
    this.activeManeuvers = [];
    this.currentManeuverIndex = 0;
    this.distAlongCurrentManeuver = 0;
    this.lastSpokenIndex = -1;

    if (this.layers.route) this.layers.route.innerHTML = '';
    if (this.layers.overlay) this.layers.overlay.innerHTML = '';
    this.clearRouteRoomStates();

    if (this.searchInput) {
      this.searchInput.value = '';
      this.searchClearBtn?.classList.remove('visible');
    }

    if (window.speechSynthesis) window.speechSynthesis.cancel();

    // Reset user back to current origin position
    const coords = this.getNodeCoords(this.originNodeId);
    this.setUserPosition(coords.x, coords.y, 0);
    this.fitToScreen(true);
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
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const floorFile = urlParams.get('floor') || 'rob_ground';
      const response = await fetch(`indoor/floors/${floorFile}.json?v=1.2.1`);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      this.floorData = await response.json();
    } catch (err) {
      console.warn('Fallback loading rob_ground.json...', err);
      const response = await fetch(`floors/rob_ground.json?v=1.2.1`);
      this.floorData = await response.json();
    }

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
  }

  buildGraph() {
    this.graph = {};
    const scale = this.floorData._meta.scaleMetersPerPixel || 0.05;

    // 1. Initialize node graph
    this.floorData.nodes.forEach(n => this.graph[n.id] = []);

    // 2. Add corridor edges
    this.floorData.edges.forEach(e => {
      this.graph[e.from] = this.graph[e.from] || [];
      this.graph[e.to] = this.graph[e.to] || [];
      this.graph[e.from].push({ node: e.to, meters: e.meters });
      this.graph[e.to].push({ node: e.from, meters: e.meters });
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
    // Vector printed plan. The raster floor plan PNG (rob_ground_plan.png) is no
    // longer drawn: it had "Wall / Door / Junction" labels and pink junction boxes
    // baked into the image, which the printed-plan design removes. All geometry
    // below is derived from rob_ground.json (data untouched).
    this.computePlanGeometry();
    this.renderPlanBase();
    this.renderRoomShapes();
    this.renderEntrancePins();
    this.renderFloorSwitcher();
  }

  // ─── PRINTED-PLAN GEOMETRY (derived from floor data; UI layer only) ──

  computePlanGeometry() {
    const meta = this.floorData._meta;
    const W = meta.imageWidth || 1040;
    const H = meta.imageHeight || 870;
    const CORR_HALF = 22;    // corridor tint half-thickness (44px corridors)
    const DEPTH = 54;        // room box depth (door edge → back edge)
    const DOOR_GAP = 6;      // gap between door tick and corridor edge
    const center = { x: W / 2, y: H / 2 };

    // 1. Corridor tint rects — exact geometry from data
    this.corridorRects = (this.floorData.corridors || []).map(c => {
      if (c.axis === 'horizontal') {
        return { label: c.label, horiz: true, x: c.x1, y: c.y - CORR_HALF, w: c.x2 - c.x1, h: CORR_HALF * 2, cx: (c.x1 + c.x2) / 2, cy: c.y };
      }
      return { label: c.label, horiz: false, x: c.x - CORR_HALF, y: c.y1, w: CORR_HALF * 2, h: c.y2 - c.y1, cx: c.x, cy: (c.y1 + c.y2) / 2 };
    });

    const corridorFor = (j) => {
      for (const c of this.floorData.corridors || []) {
        if (c.axis === 'horizontal') {
          if (Math.abs(j.y - c.y) <= CORR_HALF + 6 && j.x >= c.x1 - 6 && j.x <= c.x2 + 6) return c;
        } else {
          if (Math.abs(j.x - c.x) <= CORR_HALF + 6 && j.y >= c.y1 - 6 && j.y <= c.y2 + 6) return c;
        }
      }
      return null;
    };

    const faceCenter = (room) => {
      const dx = center.x - room.x, dy = center.y - room.y;
      const d = Math.hypot(dx, dy) || 1;
      return { fx: dx / d, fy: dy / d };
    };

    // 2. Per-room facing direction + door anchor point
    const entries = this.floorData.rooms.map(room => {
      const j = this.nodeMap[room.entranceNodeId];
      const dj = j ? Math.hypot(j.x - room.x, j.y - room.y) : Infinity;
      const corr = (j && dj <= 110) ? corridorFor(j) : null;
      let fx = 0, fy = 1, ax = room.x, ay = room.y;

      if (corr && corr.axis === 'horizontal') {
        fy = room.y <= corr.y ? 1 : -1;                       // door faces the corridor
        fx = 0;
        ax = j.x;
        ay = corr.y - fy * (CORR_HALF + DOOR_GAP);
      } else if (corr) {
        fx = room.x <= corr.x ? 1 : -1;
        fy = 0;
        ay = j.y;
        ax = corr.x - fx * (CORR_HALF + DOOR_GAP);
      } else {
        // No usable junction (e.g. washrooms at plan corners): face the interior
        const f = faceCenter(room);
        fx = f.fx; fy = f.fy;
        ax = room.x; ay = room.y;
      }

      const facesE = Math.abs(fx) >= Math.abs(fy);
      const sign = facesE ? (fx >= 0 ? 1 : -1) : (fy >= 0 ? 1 : -1);
      const cross = facesE ? room.x : room.y;
      const spread = facesE ? room.y : room.x;
      const key = `${facesE ? 'ew' : 'ns'}:${sign}:${Math.round(cross / 40)}`;
      return { room, facesE, sign, ax, ay, spread, key, span: 96 };
    });

    // 3. Sibling spacing along the wall → box width (never overlaps)
    const groups = {};
    entries.forEach(e => { (groups[e.key] = groups[e.key] || []).push(e); });
    Object.values(groups).forEach(list => {
      list.sort((a, b) => a.spread - b.spread);
      list.forEach((e, i) => {
        const prev = i > 0 ? e.spread - list[i - 1].spread : Infinity;
        const next = i < list.length - 1 ? list[i + 1].spread - e.spread : Infinity;
        const gap = Math.min(prev, next);
        e.span = isFinite(gap) ? Math.min(120, Math.max(48, gap - 5)) : 96;
      });
    });

    // 4. Box rects + door tick anchors
    this.roomRects = {};
    entries.forEach(e => {
      const { room, facesE, sign, ax, ay, span } = e;
      let rect;
      if (facesE) {
        const x = sign > 0 ? ax - DEPTH : ax;
        rect = { x, y: room.y - span / 2, w: DEPTH, h: span };
      } else {
        const y = sign > 0 ? ay - DEPTH : ay;
        rect = { x: room.x - span / 2, y, w: span, h: DEPTH };
      }
      rect.x = Math.max(2, Math.min(rect.x, W - rect.w - 2));
      rect.y = Math.max(2, Math.min(rect.y, H - rect.h - 2));
      // Door tick sits on the rect edge facing the corridor (post-clamp)
      const door = facesE
        ? { x: sign > 0 ? rect.x + rect.w : rect.x, y: Math.min(Math.max(room.y, rect.y + 8), rect.y + rect.h - 8), vert: true }
        : { x: Math.min(Math.max(room.x, rect.x + 8), rect.x + rect.w - 8), y: sign > 0 ? rect.y + rect.h : rect.y, vert: false };
      this.roomRects[room.id] = { rect, door, cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2 };
    });

    // 5. Plan outline (bounds of all real features + margin)
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const grow = (x, y) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
    this.floorData.rooms.forEach(r => grow(r.x, r.y));
    (this.floorData.nodes || []).forEach(n => grow(n.x, n.y));
    (this.floorData.entrances || []).forEach(en => grow(en.x, en.y));
    const M = 26;
    const ox = Math.max(0, minX - M), oy = Math.max(0, minY - M);
    this.planOutline = { x: ox, y: oy, w: Math.min(W, maxX + M) - ox, h: Math.min(H, maxY + M) - oy };
  }

  renderPlanBase() {
    const ns = 'http://www.w3.org/2000/svg';
    this.layers.base.innerHTML = '';
    this.layers.corridors.innerHTML = '';

    // Building outline (3px ink)
    const o = this.planOutline;
    const outline = document.createElementNS(ns, 'rect');
    outline.setAttribute('class', 'plan-outline');
    outline.setAttribute('x', o.x);
    outline.setAttribute('y', o.y);
    outline.setAttribute('width', o.w);
    outline.setAttribute('height', o.h);
    this.layers.base.appendChild(outline);

    // Corridor tints + DM Mono captions (real corridor labels from data)
    this.corridorRects.forEach(c => {
      const r = document.createElementNS(ns, 'rect');
      r.setAttribute('class', 'corridor-rect');
      r.setAttribute('x', c.x);
      r.setAttribute('y', c.y);
      r.setAttribute('width', c.w);
      r.setAttribute('height', c.h);
      this.layers.base.appendChild(r);

      const t = document.createElementNS(ns, 'text');
      t.setAttribute('class', 'corridor-label');
      t.setAttribute('text-anchor', 'middle');
      if (c.horiz) {
        t.setAttribute('x', c.cx);
        t.setAttribute('y', c.cy + 3.2);
      } else {
        t.setAttribute('transform', `translate(${c.cx}, ${c.cy}) rotate(-90)`);
        t.setAttribute('x', 0);
        t.setAttribute('y', 3.2);
      }
      t.textContent = c.label.toUpperCase();
      this.layers.base.appendChild(t);
    });

    // Transit nodes (stairs / lift) — real node labels from data
    (this.floorData.nodes || []).filter(n => n.type === 'transit').forEach(n => {
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'transit-node');
      g.setAttribute('transform', `translate(${n.x}, ${n.y})`);
      const box = document.createElementNS(ns, 'rect');
      box.setAttribute('class', 'transit-box');
      box.setAttribute('x', -27);
      box.setAttribute('y', -19);
      box.setAttribute('width', 54);
      box.setAttribute('height', 38);
      box.setAttribute('rx', 3);
      g.appendChild(box);
      const t = document.createElementNS(ns, 'text');
      t.setAttribute('class', 'transit-label');
      t.setAttribute('text-anchor', 'middle');
      t.setAttribute('y', 3.5);
      t.textContent = (n.label || '').split(' ')[0].toUpperCase();
      g.appendChild(t);
      const title = document.createElementNS(ns, 'title');
      title.textContent = n.label;
      g.appendChild(title);
      this.layers.base.appendChild(g);
    });
  }

  renderRoomShapes() {
    this.layers.rooms.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';

    this.floorData.rooms.forEach(room => {
      const geo = this.roomRects[room.id];
      if (!geo) return;
      const { rect, door } = geo;

      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', `room-node t-${room.type}`);
      g.setAttribute('data-id', room.id);

      const shape = document.createElementNS(ns, 'rect');
      shape.setAttribute('class', `room-shape r-${room.type}`);
      shape.setAttribute('x', rect.x);
      shape.setAttribute('y', rect.y);
      shape.setAttribute('width', rect.w);
      shape.setAttribute('height', rect.h);
      shape.setAttribute('rx', 2);
      g.appendChild(shape);

      // Gold door tick on the edge facing the corridor
      const tick = document.createElementNS(ns, 'line');
      tick.setAttribute('class', 'door-tick');
      if (door.vert) {
        tick.setAttribute('x1', door.x); tick.setAttribute('y1', door.y - 9);
        tick.setAttribute('x2', door.x); tick.setAttribute('y2', door.y + 9);
      } else {
        tick.setAttribute('x1', door.x - 9); tick.setAttribute('y1', door.y);
        tick.setAttribute('x2', door.x + 9); tick.setAttribute('y2', door.y);
      }
      g.appendChild(tick);

      // Upright label (real room label, wrapped to the box)
      this.wrapLabel(room.label, rect.w).forEach((line, i, arr) => {
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('class', 'room-label');
        t.setAttribute('x', geo.cx);
        t.setAttribute('y', geo.cy + 3.4 + (i - (arr.length - 1) / 2) * 11);
        t.textContent = line;
        g.appendChild(t);
      });

      // Transparent hit target (whole box)
      const hit = document.createElementNS(ns, 'rect');
      hit.setAttribute('x', rect.x);
      hit.setAttribute('y', rect.y);
      hit.setAttribute('width', rect.w);
      hit.setAttribute('height', rect.h);
      hit.setAttribute('fill', 'transparent');
      hit.setAttribute('pointer-events', 'all');
      hit.setAttribute('cursor', 'pointer');
      const title = document.createElementNS(ns, 'title');
      title.textContent = room.label;
      hit.appendChild(title);
      hit.addEventListener('click', (e) => {
        e.stopPropagation();
        this.inspectRoom(room.id);
      });
      g.appendChild(hit);

      this.layers.rooms.appendChild(g);
    });
  }

  wrapLabel(text, boxW) {
    const perLine = Math.max(8, Math.min(20, Math.floor(boxW / 5.6)));
    const words = String(text).split(/\s+/);
    const lines = [];
    let cur = '';
    words.forEach(w => {
      const next = cur ? `${cur} ${w}` : w;
      if (next.length <= perLine) {
        cur = next;
      } else {
        if (cur) lines.push(cur);
        cur = w.length <= perLine ? w : w.slice(0, perLine - 1) + '…';
      }
    });
    if (cur) lines.push(cur);
    if (lines.length > 3) {
      const kept = lines.slice(0, 3);
      kept[2] = kept[2].slice(0, Math.max(4, perLine - 1)) + '…';
      return kept;
    }
    return lines;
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
      label: (this.floorData._meta.floor || 'Ground').charAt(0).toUpperCase(),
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

  renderEntrancePins() {
    this.layers.entrances.innerHTML = '';
    const ns = 'http://www.w3.org/2000/svg';

    this.floorData.entrances.forEach(ent => {
      const g = document.createElementNS(ns, 'g');
      g.setAttribute('class', 'entrance-node');
      g.setAttribute('transform', `translate(${ent.x}, ${ent.y})`);
      g.setAttribute('role', 'button');
      g.setAttribute('tabindex', '0');

      const isOrigin = (ent.id === this.originNodeId);
      const num = this.entranceOrder[ent.id] || '?';

      // Generous invisible touch target (>=44px on screen at normal zoom)
      const hitArea = document.createElementNS(ns, 'circle');
      hitArea.setAttribute('r', '26');
      hitArea.setAttribute('fill', 'transparent');
      hitArea.setAttribute('pointer-events', 'all');
      hitArea.setAttribute('cursor', 'pointer');
      g.appendChild(hitArea);

      // Selected: ink-filled circle, white number, outer ink ring
      if (isOrigin) {
        const ring = document.createElementNS(ns, 'circle');
        ring.setAttribute('r', '17');
        ring.setAttribute('fill', 'none');
        ring.setAttribute('stroke', '#1B2540');
        ring.setAttribute('stroke-width', '1.5');
        ring.setAttribute('opacity', '0.55');
        g.appendChild(ring);
      }

      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('r', '13');
      circle.setAttribute('fill', isOrigin ? '#1B2540' : '#FBF9F4');
      circle.setAttribute('stroke', '#1B2540');
      circle.setAttribute('stroke-width', '1.5');
      g.appendChild(circle);

      const text = document.createElementNS(ns, 'text');
      text.setAttribute('y', '4');
      text.setAttribute('font-family', "'DM Mono', monospace");
      text.setAttribute('font-size', '12');
      text.setAttribute('font-weight', '500');
      text.setAttribute('fill', isOrigin ? '#FFFFFF' : '#1B2540');
      text.setAttribute('text-anchor', 'middle');
      text.textContent = num;
      g.appendChild(text);

      const title = document.createElementNS(ns, 'title');
      title.textContent = `Start here: ${ent.label}`;
      g.appendChild(title);

      g.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setOrigin(ent.id);
      });
      g.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          this.setOrigin(ent.id);
        }
      });

      this.layers.entrances.appendChild(g);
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
        btn.innerHTML = `
          <span class="entrance-num">${this.entranceOrder[ent.id] || ''}</span>
          <span class="entrance-name">${ent.label}</span>
        `;
        btn.addEventListener('click', () => this.setOrigin(ent.id, true));
        row.appendChild(btn);
      });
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

  setUserPosition(x, y, heading = null) {
    this.userPosition = { x, y };
    if (this.userMarkerEl) {
      this.userMarkerEl.setAttribute('transform', `translate(${x}, ${y})`);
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
          this.deviceOrientationActive = true;
          this.updateHeadingCone(heading);
        }
      }, { passive: true });
    }

    // 2. Pedestrian Dead Reckoning (Step Counter via DeviceMotion)
    if (typeof window !== 'undefined' && window.DeviceMotionEvent) {
      let lastMag = 9.8;
      let peakDetected = false;

      window.addEventListener('devicemotion', (e) => {
        if (!this.destinationId || !this.activeRoute) return;
        const acc = e.accelerationIncludingGravity || e.acceleration;
        if (!acc) return;

        const mag = Math.hypot(acc.x || 0, acc.y || 0, acc.z || 0);
        const now = performance.now();

        // Human walking step peak threshold
        if (mag > 12.8 && lastMag <= 12.8) {
          peakDetected = true;
        } else if (peakDetected && mag < 10.8 && (now - this.lastStepTime > 340)) {
          peakDetected = false;
          this.lastStepTime = now;
          this.advanceStep(0.7);
        }
        lastMag = mag;
      }, { passive: true });
    }
  }

  // ─── STEP 1: ROOM-AS-ORIGIN & DESTINATION SELECTION ───────────

  inspectRoom(roomId) {
    const room = this.roomMap[roomId];
    if (!room) return;

    this.inspectedRoomId = roomId;

    // If no route exists yet, default destination to this room
    if (!this.destinationId && roomId !== this.originNodeId) {
      this.setDestination(roomId, false);
      return;
    }

    // Otherwise show details and let user choose [Start From Here] or [Directions Here]
    this.showDetailSheet(room);
  }

  setOrigin(nodeId, recalculate = true) {
    this.originNodeId = nodeId;

    // Remember the chosen entrance (valid across sessions on this floor)
    try {
      if (this.entranceMap[nodeId]) localStorage.setItem('indoor_origin_entrance', nodeId);
    } catch (e) {}

    this.renderEntrancePins();
    this.renderEntranceTabs();

    const coords = this.getNodeCoords(nodeId);
    this.setUserPosition(coords.x, coords.y, 0);

    // Update bottom sheet button state if open
    if (this.inspectedRoomId) {
      this.updateSheetActionButtons(this.inspectedRoomId);
    }

    if (recalculate && this.destinationId && this.destinationId !== this.originNodeId) {
      this.calculateAndDrawRoute(this.destinationId);
    }
  }

  setDestination(roomId, flyTo = true) {
    const room = this.roomMap[roomId];
    if (!room) return;

    this.destinationId = roomId;
    this.inspectedRoomId = roomId;

    if (this.searchInput) {
      this.searchInput.value = room.label;
      this.searchClearBtn?.classList.add('visible');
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
        this.flyToPoint(room.x, room.y, 1.25);
      }
    }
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

    // 2. Draw Route Geometry
    const points = routeResult.path.map(id => {
      const item = this.nodeMap[id] || this.roomMap[id];
      return `${item.x},${item.y}`;
    });
    const d = `M ${points.join(' L ')}`;

    // Soft Background Glow
    const glowPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    glowPath.setAttribute('d', d);
    glowPath.setAttribute('fill', 'none');
    glowPath.setAttribute('class', 'active-nav-glow');
    this.layers.route.appendChild(glowPath);

    // Animated Directional Walking Line
    const activePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    activePath.setAttribute('d', d);
    activePath.setAttribute('fill', 'none');
    activePath.setAttribute('class', 'active-nav-line');
    this.layers.route.appendChild(activePath);

    // 3. Destination Pin Overlay (ink pin, gold ring — printed-plan colors)
    const pulseG = document.createElementNS('http://www.w3.org/2000/svg', 'g');
    pulseG.setAttribute('transform', `translate(${destRoom.x}, ${destRoom.y})`);

    const pulseRing = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pulseRing.setAttribute('class', 'dest-pulse-ring');
    pulseRing.setAttribute('fill', 'none');
    pulseG.appendChild(pulseRing);

    const pin = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    pin.setAttribute('r', '7.5');
    pin.setAttribute('fill', '#1B2540');
    pin.setAttribute('stroke', '#F5B324');
    pin.setAttribute('stroke-width', '2.5');
    pin.setAttribute('class', 'target-room-pin');
    pulseG.appendChild(pin);

    const centerDot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    centerDot.setAttribute('r', '2.5');
    centerDot.setAttribute('fill', '#ffffff');
    pulseG.appendChild(centerDot);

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
    const onRoute = new Set([destId]);
    (path || []).forEach(id => {
      const room = (this.floorData.rooms || []).find(r => r.entranceNodeId === id);
      if (room) onRoute.add(room.id);
    });
    this.layers.rooms.classList.add('has-route');
    this.layers.rooms.querySelectorAll('.room-node').forEach(g => {
      const id = g.getAttribute('data-id');
      g.classList.toggle('on-route', onRoute.has(id));
      g.classList.toggle('is-dest', id === destId);
    });
  }

  clearRouteRoomStates() {
    this.layers.rooms.classList.remove('has-route');
    this.layers.rooms.querySelectorAll('.room-node').forEach(g => {
      g.classList.remove('on-route', 'is-dest');
    });
  }

  // Auto-fit to the active route's bounds, reserving space for the UI:
  // desktop side panel (when open) / mobile bottom sheet + search rail.
  fitToRoute(animated = true) {
    if (!this.activeRoute || !this.activeRoute.path || !this.viewportEl) return;
    const pts = this.activeRoute.path
      .map(id => this.nodeMap[id] || this.roomMap[id])
      .filter(Boolean);
    if (pts.length < 2) { this.fitToScreen(animated); return; }

    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    pts.forEach(p => {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
    });
    const M = 70;
    minX -= M; maxX += M; minY -= M; maxY += M;
    const bw = Math.max(1, maxX - minX), bh = Math.max(1, maxY - minY);
    const centerX = (minX + maxX) / 2, centerY = (minY + maxY) / 2;

    const vpW = this.viewportEl.clientWidth || window.innerWidth;
    const vpH = this.viewportEl.clientHeight || window.innerHeight;
    const wide = window.innerWidth >= 900;

    let padL, padR, padT, padB;
    if (wide) {
      padL = 24;   // panel is flex sibling; viewport already excludes it
      padR = 84;   // bottom-right control stack
      padT = 132;  // search + tabs overlay
      padB = 48;
    } else {
      padL = 16; padR = 72;  // control stack right
      padT = 150;           // search + category rail
      const sheet = this.detailSheet;
      if (sheet && sheet.classList.contains('open')) {
        // Use layout height (final position), not the mid-transition rect
        padB = Math.max(32, sheet.offsetHeight + 16);
      } else {
        padB = 40;
      }
    }

    const availW = Math.max(80, vpW - padL - padR);
    const availH = Math.max(80, vpH - padT - padB);
    let scale = Math.min(availW / bw, availH / bh, 1.7);
    scale = Math.max(this.minScale, scale);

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

  computeRouteManeuvers(path) {
    if (!path || path.length < 2) return [];
    const maneuvers = [];
    const nodes = path.map(id => this.nodeMap[id] || this.roomMap[id]);
    const scale = this.floorData._meta.scaleMetersPerPixel || 0.05;

    for (let i = 0; i < nodes.length - 1; i++) {
      const curr = nodes[i];
      const next = nodes[i + 1];
      const pixelDist = Math.hypot(next.x - curr.x, next.y - curr.y);
      const meters = Math.max(0.5, Math.round(pixelDist * scale * 10) / 10);
      const bearing = Math.atan2(next.y - curr.y, next.x - curr.x) * (180 / Math.PI);

      let turnType = 'straight';
      let icon = 'fa-arrow-up';
      let turnText = `Continue straight toward ${next.label || 'corridor'}`;

      if (i === 0) {
        turnType = 'depart';
        icon = 'fa-person-walking';
        turnText = `Start at ${curr.label || 'Origin'}, head toward ${next.label || 'corridor'}`;
      } else {
        const prev = nodes[i - 1];
        const prevBearing = Math.atan2(curr.y - prev.y, curr.x - prev.x) * (180 / Math.PI);
        let dTheta = bearing - prevBearing;
        while (dTheta > 180) dTheta -= 360;
        while (dTheta < -180) dTheta += 360;

        if (Math.abs(dTheta) <= 35) {
          turnType = 'straight';
          icon = 'fa-arrow-up';
          turnText = `Continue straight past ${curr.label || 'corridor'}`;
        } else if (dTheta > 35 && dTheta <= 120) {
          turnType = 'right';
          icon = 'fa-turn-right';
          turnText = `Turn right into ${next.label || 'corridor'}`;
        } else if (dTheta > 120) {
          turnType = 'sharp-right';
          icon = 'fa-arrow-rotate-right';
          turnText = `Make a sharp right into ${next.label || 'corridor'}`;
        } else if (dTheta < -35 && dTheta >= -120) {
          turnType = 'left';
          icon = 'fa-turn-left';
          turnText = `Turn left into ${next.label || 'corridor'}`;
        } else {
          turnType = 'sharp-left';
          icon = 'fa-arrow-rotate-left';
          turnText = `Make a sharp left into ${next.label || 'corridor'}`;
        }
      }

      maneuvers.push({
        fromId: path[i],
        toId: path[i + 1],
        from: curr,
        to: next,
        meters,
        bearing,
        turnType,
        icon,
        turnText,
        targetName: next.label || 'corridor'
      });
    }

    // Final Arrival Maneuver
    const dest = nodes[nodes.length - 1];
    maneuvers.push({
      fromId: path[path.length - 1],
      toId: path[path.length - 1],
      from: dest,
      to: dest,
      meters: 0,
      bearing: maneuvers.length ? maneuvers[maneuvers.length - 1].bearing : 0,
      turnType: 'arrive',
      icon: 'fa-flag-checkered',
      turnText: `Arrive at ${dest.label || 'Destination'}`,
      targetName: dest.label || 'Destination'
    });

    return maneuvers;
  }

  // ─── STEP 3: PEDESTRIAN DEAD RECKONING & VECTOR SNAPPING ───────

  advanceStep(stepLengthMeters = 0.7) {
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

    // Corridor Vector Snapping Interpolation
    if (curr && curr.meters > 0) {
      const ratio = Math.min(1, Math.max(0, this.distAlongCurrentManeuver / curr.meters));
      const userX = curr.from.x + ratio * (curr.to.x - curr.from.x);
      const userY = curr.from.y + ratio * (curr.to.y - curr.from.y);

      // Default heading matches corridor vector (bearing + 90 for SVG cone pointing up)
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
  }

  onArrival() {
    this.stopAutoWalk();
    const dest = this.roomMap[this.destinationId];
    if (dest) {
      this.setUserPosition(dest.x, dest.y, 0);
    }

    if (this.maneuverCard) {
      this.maneuverIcon.className = 'fas fa-flag-checkered';
      this.maneuverIconWrap.classList.add('arrived');
      this.maneuverPrimary.textContent = 'You have arrived!';
      this.maneuverSecondary.textContent = dest ? dest.label : 'Destination reached';
      this.maneuverProgressFill.style.width = '100%';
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

    this.autoWalkTimer = setInterval(() => {
      this.advanceStep(0.7);
    }, 600);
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
      this.maneuverPrimary.textContent = `Head straight for ${distRemaining}m`;
      this.maneuverSecondary.textContent = curr.turnText;
    } else if (curr.turnType === 'arrive') {
      this.maneuverPrimary.textContent = `Arrive at ${curr.targetName}`;
      this.maneuverSecondary.textContent = `Destination is right ahead`;
    } else {
      this.maneuverPrimary.textContent = `In ${distRemaining}m, ${curr.turnText.toLowerCase()}`;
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
    const subtitle = `${typeName} · ${floorName}`;

    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('sheetTitle', title);
    setTxt('sheetSubtitle', subtitle);
    setTxt('mobileSheetTitle', title);
    setTxt('mobileFloorMeta', floorName);

    const crumb = document.getElementById('spBreadcrumb');
    if (crumb) crumb.textContent = `USTED NAV / ROB / ${floorName.toUpperCase()}`;

    // Entrance hint: only if data provides a nearby landmark/description
    const hint = document.getElementById('entranceHint');
    if (hint) {
      const origin = this.entranceMap[this.originNodeId];
      const h = origin && (origin.hint || origin.description || origin.landmark || '');
      hint.textContent = h ? h : '';
    }

    this.updateSheetActionButtons(room.id);

    this.detailSheet.classList.add('open');
    document.body.classList.add('sheet-active');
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
      this.btnSetAsDest.innerHTML = `<i class="fas fa-person-walking"></i><span id="btnDestText">${destLabel}</span>`;
    }
    const mDest = document.getElementById('mobileStartWalkBtn');
    if (mDest) mDest.innerHTML = `<i class="fas fa-person-walking"></i><span>${destLabel}</span>`;
  }

  updateRouteMetrics(meters, seconds, path) {
    const walkText = seconds < 60 ? `${seconds} s` : `${Math.round(seconds / 60)} min`;
    const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    setTxt('metricDistance', `${meters} m`);
    setTxt('metricTime', walkText);
    setTxt('mobileMetricDistance', `${meters} m`);
    setTxt('mobileMetricTime', `${walkText} walk`);

    const maneuvers = this.activeManeuvers || [];
    const stepCount = maneuvers.length;
    setTxt('turnStepsCount', `${stepCount} STEP${stepCount === 1 ? '' : 'S'}`);
    setTxt('mobileStepsCount', `${stepCount} STEP${stepCount === 1 ? '' : 'S'}`);

    const render = (listEl) => {
      if (!listEl) return;
      listEl.innerHTML = maneuvers.map((m, idx) => `
        <div class="step-row ${idx === this.currentManeuverIndex ? 'active' : ''} ${idx < this.currentManeuverIndex ? 'passed' : ''}">
          <div class="step-num"><i class="fas ${m.icon}"></i></div>
          <div class="step-text">
            <div style="font-weight: 600;">${m.turnText}</div>
            <div style="font-size: 11px; color: var(--muted);">${m.meters > 0 ? `${m.meters} m` : 'Destination'}</div>
          </div>
        </div>
      `).join('');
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

    // 9. Search Bar Controls
    this.setupSearchAndAutocomplete();
  }

  setupSearchAndAutocomplete() {
    if (!this.searchInput) return;

    this.searchInput.addEventListener('input', () => this.onSearchInput());
    this.searchInput.addEventListener('focus', () => {
      if (this.searchInput.value.trim().length > 0) {
        this.autocompleteList?.classList.add('open');
      }
    });

    this.searchClearBtn?.addEventListener('click', () => {
      this.searchInput.value = '';
      this.searchClearBtn.classList.remove('visible');
      this.autocompleteList?.classList.remove('open');
      this.layers.route.innerHTML = '';
      this.layers.overlay.innerHTML = '';
      this.clearRouteRoomStates();
      this.destinationId = null;
      this.hideManeuverCard();
      this.stopAutoWalk();
      this.detailSheet?.classList.remove('open');
      document.body.classList.remove('sheet-active');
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
    if (!this.floorData || !this.floorData._meta) return;
    const meta = this.floorData._meta;
    const vpW = this.viewportEl?.clientWidth || window.innerWidth || 360;
    const vpH = this.viewportEl?.clientHeight || window.innerHeight || 640;

    const mapW = meta.imageWidth || 1040;
    const mapH = meta.imageHeight || 870;

    const isMobile = (vpW <= 640);
    const padTop = isMobile ? 120 : 135;
    const padBottom = isMobile ? 40 : 80;
    const padHoriz = isMobile ? 16 : 32;

    const availW = Math.max(100, vpW - padHoriz);
    const availH = Math.max(100, vpH - (padTop + padBottom));

    const fitScale = Math.min(availW / mapW, availH / mapH, 1.2);
    const targetScale = Math.max(this.minScale, fitScale);

    const targetX = (vpW - mapW * targetScale) / 2;
    const targetY = padTop + (availH - mapH * targetScale) / 2;

    if (animated) {
      this.animateTo(targetScale, targetX, targetY);
    } else {
      this.scale = targetScale;
      this.translateX = targetX;
      this.translateY = targetY;
      this.updateTransform();
    }
  }

  flyToPoint(pointX, pointY, targetScale = null) {
    if (targetScale === null) {
      targetScale = window.innerWidth <= 640 ? 0.95 : 1.25;
    }
    const vpW = this.viewportEl?.clientWidth || window.innerWidth || 360;
    const vpH = this.viewportEl?.clientHeight || window.innerHeight || 640;

    const cx = vpW / 2;
    const cy = window.innerWidth <= 640 ? (vpH * 0.36) : (vpH / 2);

    const targetX = cx - (pointX * targetScale);
    const targetY = cy - (pointY * targetScale);

    this.animateTo(targetScale, targetX, targetY);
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
    this.svgContainer.style.transform = `translate3d(${this.translateX}px, ${this.translateY}px, 0) scale(${this.scale})`;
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
        <div style="padding: 10px; color: var(--text-muted); font-size: 12px; text-align: center;">
          No matching rooms found
        </div>
      `;
      this.autocompleteList.classList.add('open');
      return;
    }

    this.autocompleteList.innerHTML = matches.map(m => {
      let icon = 'fa-door-open';
      let bg = 'rgba(37,99,235,0.2)';
      let col = '#60a5fa';

      if (m.type === 'lecture') {
        icon = 'fa-chalkboard-user';
        bg = 'rgba(245,158,11,0.2)';
        col = '#fbbf24';
      } else if (m.type === 'washroom') {
        icon = 'fa-restroom';
        bg = 'rgba(16,185,129,0.2)';
        col = '#34d399';
      }

      return `
        <div class="autocomplete-item" data-id="${m.id}">
          <div class="ac-left">
            <div class="ac-icon" style="background:${bg}; color:${col};">
              <i class="fas ${icon}"></i>
            </div>
            <div class="ac-text">
              <span class="ac-title">${m.label}</span>
              <span class="ac-sub">${m.type.toUpperCase()} • Ground Floor</span>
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
