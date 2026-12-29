/**
 * Smart Manhole Monitor — IoT & Web-GIS Command Platform
 * Category: Engineering & Technology | Level: PG | Avishkar 2026–27
 */
(function () {
  'use strict';

  // =========================================================================
  // CENTRAL SOLAPUR / SIDDHESHWAR LAKE TARGET FOR LIVE ESP32 NODE ATTACHMENT
  // =========================================================================
  var CENTRAL_SOLAPUR_TARGET = [17.6692, 75.8999];

  var LIVE_NODE_ENDPOINT = 'https://iot-webgis-default-rtdb.firebaseio.com/manhole_01.json';
  var ALERT_HISTORY_ENDPOINT = 'https://iot-webgis-default-rtdb.firebaseio.com/manhole_01_alerts.json';
  var LIVE_POLL_INTERVAL_MS = 2000;
  var SIM_TICK_INTERVAL_MS = 6000;

  // Strict 3-Tier Semantic Engineering Palette
  var COLORS = {
    safe: '#157A4B',
    warning: '#B8730D',
    danger: '#C53030',
    neutral: '#64737B'
  };

  // Application State
  var state = {
    activeView: 'gis',
    liveNodeCoords: CENTRAL_SOLAPUR_TARGET.slice(),
    liveNodeFeatureId: 'MH-01',
    liveData: null,
    lastUpdatedAt: null,
    isOnline: false,
    inspectedNode: null, // null => tracks Live Manhole #01
    trendHistory: [],
    sessionLog: [],
    simulatedNodes: [],
    activeSimPopup: null,
    livePopup: null,
    upgradedGroups: {},
    accordionStates: {},
    alerts: [],
    alertsLoadedOnce: false,
    isLoadingAlerts: false,
    drawerOpen: false,
    mobileSidebarOpen: false,
    specsOpen: false
  };

  // DOM References
  var dom = {
    workspace: document.getElementById('smc-workspace'),
    mapStage: document.getElementById('smc-map-stage'),
    controlColumn: document.getElementById('smc-control-column'),
    columnToggle: document.getElementById('smc-column-toggle'),

    viewTabs: document.querySelectorAll('.smc-view-tab'),
    viewPanes: {
      gis: document.getElementById('smc-view-gis'),
      twin: document.getElementById('smc-view-twin'),
      simulator: document.getElementById('smc-view-simulator')
    },
    frameTwin: document.getElementById('smc-frame-twin'),
    frameSimulator: document.getElementById('smc-frame-simulator'),

    mobileLayersBtn: document.getElementById('smc-mobile-layers-btn'),
    mobileCloseSidebarBtn: document.getElementById('smc-mobile-close-sidebar'),
    mobileBackdrop: document.getElementById('smc-mobile-backdrop'),

    connectionPill: document.getElementById('smc-connection-pill'),
    connectionText: document.getElementById('smc-connection-text'),
    connectionTime: document.getElementById('smc-connection-time'),
    btnLocate: document.getElementById('smc-btn-locate'),
    btnHistory: document.getElementById('smc-btn-history'),
    btnSpecs: document.getElementById('smc-btn-specs'),
    alertCountBadge: document.getElementById('smc-alert-count-badge'),

    emergencyBanner: document.getElementById('smc-emergency-banner'),
    emergencyText: document.getElementById('smc-emergency-text'),
    btnEmergencyLocate: document.getElementById('smc-btn-emergency-locate'),

    layerCountBadge: document.getElementById('smc-layer-count-badge'),
    layerSearch: document.getElementById('smc-layer-search'),
    catalogAccordions: document.getElementById('smc-catalog-accordions'),
    catalogEmpty: document.getElementById('smc-catalog-empty'),

    safetyDock: document.getElementById('smc-safety-dock'),
    dockToggle: document.getElementById('smc-dock-toggle'),
    dockNodeTag: document.getElementById('smc-dock-node-tag'),
    clearanceCard: document.getElementById('smc-clearance-card'),
    clearanceText: document.getElementById('smc-clearance-text'),
    dockDist: document.getElementById('smc-dock-dist'),
    dockGas: document.getElementById('smc-dock-gas'),
    dockUpdated: document.getElementById('smc-dock-updated'),
    sparkDist: document.getElementById('smc-sparkline-dist'),
    sparkGas: document.getElementById('smc-sparkline-gas'),

    historyDrawer: document.getElementById('smc-history-drawer'),
    btnCloseDrawer: document.getElementById('smc-btn-close-drawer'),
    btnRefreshAlerts: document.getElementById('smc-btn-refresh-alerts'),
    btnExportCsv: document.getElementById('smc-btn-export-csv'),
    btnPrintReport: document.getElementById('smc-btn-print-report'),
    alertsSummary: document.getElementById('smc-alerts-summary'),
    alertsList: document.getElementById('smc-alerts-list'),

    specsModal: document.getElementById('smc-specs-modal'),
    btnCloseSpecs: document.getElementById('smc-btn-close-specs'),
    printSheet: document.getElementById('smc-print-sheet')
  };

  // Leaflet References for Live Node
  var manholeMarker = null;
  var liveHaloRing = null;

  // =========================================================================
  // Utility Helpers & Single-Source-of-Truth Safety Logic
  // =========================================================================
  function escapeHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toFiniteNumber(val, fallback) {
    var n = Number(val);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(num, min, max) {
    return Math.max(min, Math.min(max, num));
  }

  function getPopupMaxWidth() {
    return window.innerWidth < 768 ? 260 : 320;
  }

  function formatManholeId(props, fallbackIdx) {
    var raw = props && (props.chmb_no || props.chmb_id || props.id || props.OBJECTID);
    if (raw != null && String(raw).trim() !== '') {
      return String(raw).trim().replace(/_/g, '-');
    }
    return 'MH-' + String(fallbackIdx + 1);
  }

  function formatIstDate(date) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric'
    }).format(date);
  }

  function formatIstTime(date) {
    return new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: true
    }).format(date).replace(/\b(am|pm)\b/gi, function (m) {
      return m.toUpperCase();
    });
  }

  function parseTimestampToEpochMs(ts) {
    if (ts == null || ts === '') return null;
    if (typeof ts === 'number' && Number.isFinite(ts)) {
      return ts < 1e12 ? ts * 1000 : ts;
    }
    var str = String(ts).trim();
    if (/^\d+(\.\d+)?$/.test(str)) {
      var num = Number(str);
      return num < 1e12 ? num * 1000 : num;
    }
    var parsed = Date.parse(str);
    return Number.isFinite(parsed) ? parsed : null;
  }

  /**
   * Single-Source-of-Truth Hardware Threshold Logic:
   * - MQ-135/MQ-4 Gas >= 1000 ADC => GAS_DANGER (Zone 4, Red Blinking)
   * - HC-SR04 Distance <= 10 cm   => CRITICAL   (Zone 3, Red Blinking)
   * - HC-SR04 Distance <= 20 cm   => DANGER     (Zone 2, Red)
   * - HC-SR04 Distance <= 30 cm   => CAUTION    (Zone 1, Amber)
   * - HC-SR04 Distance > 30 cm    => SAFE       (Zone 0, Green)
   */
  function resolveZoneInfo(data) {
    var distance = toFiniteNumber(data && data.distance, null);
    var gas = toFiniteNumber(data && data.gas, null);

    if (gas !== null && gas >= 1000) {
      return {
        zone: 4,
        status: 'GAS_DANGER',
        tier: 'gas',
        badgeClass: 'zone-danger',
        color: COLORS.danger,
        isCritical: true,
        clearance: 'ENTRY PROHIBITED — Toxic Gas / Flood Hazard. Evacuate & Dispatch Crew'
      };
    }

    if (distance !== null && distance <= 10) {
      return {
        zone: 3,
        status: 'CRITICAL',
        tier: 'critical',
        badgeClass: 'zone-danger',
        color: COLORS.danger,
        isCritical: true,
        clearance: 'ENTRY PROHIBITED — Toxic Gas / Flood Hazard. Evacuate & Dispatch Crew'
      };
    }

    if (distance !== null && distance <= 20) {
      return {
        zone: 2,
        status: 'DANGER',
        tier: 'danger',
        badgeClass: 'zone-danger',
        color: COLORS.danger,
        isCritical: false,
        clearance: 'ENTRY PROHIBITED — Toxic Gas / Flood Hazard. Evacuate & Dispatch Crew'
      };
    }

    if (distance !== null && distance <= 30) {
      return {
        zone: 1,
        status: 'CAUTION',
        tier: 'caution',
        badgeClass: 'zone-warning',
        color: COLORS.warning,
        isCritical: false,
        clearance: 'CAUTION — Continuous Ventilation & Gas Monitor Required'
      };
    }

    return {
      zone: 0,
      status: 'SAFE',
      tier: 'safe',
      badgeClass: 'zone-safe',
      color: COLORS.safe,
      isCritical: false,
      clearance: 'ENTRY SAFE — Standard PPE'
    };
  }

  function walkSublayers(layerGroup, callback) {
    if (!layerGroup || typeof layerGroup.eachLayer !== 'function') return;
    layerGroup.eachLayer(function (sublayer) {
      if (typeof sublayer.eachLayer === 'function' && !sublayer.feature) {
        walkSublayers(sublayer, callback);
      } else {
        callback(sublayer);
      }
    });
  }

  // =========================================================================
  // Platform View Switcher (3 Lazy-Loaded Views + postMessage Live Sync)
  // =========================================================================
  function getActiveSyncPayload() {
    if (state.inspectedNode && !state.inspectedNode.isLiveHardware) {
      var n = state.inspectedNode;
      var simInfo = resolveZoneInfo({ distance: n.distanceCm, gas: n.gasAdc });
      return {
        source: 'smc-iot-shell',
        type: 'SMC_TELEMETRY_SYNC',
        mode: 'SIMULATION',
        nodeId: n.nodeId,
        isLiveHardware: false,
        coords: n.coords,
        distanceCm: n.distanceCm,
        gasAdc: n.gasAdc,
        alert: simInfo,
        timestampIso: new Date().toISOString()
      };
    }

    var liveDist = state.liveData ? toFiniteNumber(state.liveData.distance, 42) : 42;
    var liveGas = state.liveData ? toFiniteNumber(state.liveData.gas, 320) : 320;
    var liveInfo = resolveZoneInfo({ distance: liveDist, gas: liveGas });

    return {
      source: 'smc-iot-shell',
      type: 'SMC_TELEMETRY_SYNC',
      mode: state.isOnline ? 'LIVE' : 'OFFLINE',
      nodeId: 'Manhole #01 (' + state.liveNodeFeatureId + ')',
      isLiveHardware: true,
      coords: state.liveNodeCoords,
      distanceCm: liveDist,
      gasAdc: liveGas,
      alert: liveInfo,
      timestampIso: state.lastUpdatedAt ? state.lastUpdatedAt.toISOString() : new Date().toISOString()
    };
  }

  function postToFrame(frame, payload) {
    if (!frame || !frame.contentWindow || !frame.getAttribute('src')) return;
    try {
      frame.contentWindow.postMessage(payload, '*');
    } catch (e) {}
  }

  function broadcastTelemetryToFrames() {
    var payload = getActiveSyncPayload();
    if (state.activeView === 'twin') {
      postToFrame(dom.frameTwin, payload);
    } else if (state.activeView === 'simulator') {
      postToFrame(dom.frameSimulator, payload);
    }
  }

  function switchPlatformView(targetView) {
    if (!dom.viewPanes[targetView]) return;
    state.activeView = targetView;

    dom.viewTabs.forEach(function (tab) {
      var active = tab.getAttribute('data-view') === targetView;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
    });

    Object.keys(dom.viewPanes).forEach(function (key) {
      var pane = dom.viewPanes[key];
      var isTarget = key === targetView;
      pane.hidden = !isTarget;
      pane.classList.toggle('is-active', isTarget);
    });

    // Lazy-load child iframes only when opened
    if (targetView === 'twin' && dom.frameTwin && !dom.frameTwin.getAttribute('src')) {
      dom.frameTwin.setAttribute('src', dom.frameTwin.getAttribute('data-src'));
    }
    if (targetView === 'simulator' && dom.frameSimulator && !dom.frameSimulator.getAttribute('src')) {
      dom.frameSimulator.setAttribute('src', dom.frameSimulator.getAttribute('data-src'));
    }

    // Pause simulator canvas when hidden, resume when visible
    postToFrame(dom.frameSimulator, {
      source: 'smc-iot-shell',
      type: 'SMC_VISIBILITY',
      active: targetView === 'simulator'
    });

    if (targetView === 'gis') {
      setTimeout(syncMapSize, 60);
    } else {
      if (state.mobileSidebarOpen) setMobileSidebarOpen(false);
      setTimeout(broadcastTelemetryToFrames, 80);
    }
  }

  function inspectNodeInModule(nodePayload, targetView) {
    state.inspectedNode = nodePayload;
    updateSafetyDock();
    switchPlatformView(targetView);
    broadcastTelemetryToFrames();
  }

  // =========================================================================
  // Responsive Map Sizing & Pane Z-Index Ordering
  // =========================================================================
  function syncMapSize() {
    if (typeof window.map !== 'undefined' && window.map && typeof window.map.invalidateSize === 'function') {
      window.map.invalidateSize({ animate: false });
    }
  }

  function setupResponsiveMapHandling() {
    var resizeTimer = null;

    syncMapSize();
    window.requestAnimationFrame(syncMapSize);
    setTimeout(syncMapSize, 200);

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncMapSize, 120);
    });

    var mapEl = document.getElementById('map');
    if (mapEl && typeof ResizeObserver === 'function') {
      var observer = new ResizeObserver(function () {
        if (state.activeView === 'gis') syncMapSize();
      });
      observer.observe(mapEl);
    }
  }

  function fixMapPaneOrder() {
    if (!window.map || typeof window.map.getPane !== 'function') return;

    var paneZ = {
      pane_Muncipal_Boundary_7_2: 402,
      pane_Ward_2026_5_9: 403,
      pane_Road_2_3: 404,
      pane_Str_Drainage_1_4: 405,
      pane_Sewer_Pipeline_Network_3_5: 406,
      pane_Chamber_Manhole_4_6: 620,
      pane_Critical_Manholes_Solapur_7: 630,
      pane_Top_High_Risk_Manholes_8: 640
    };

    Object.keys(paneZ).forEach(function (paneName) {
      var pane = window.map.getPane(paneName);
      if (pane) pane.style.zIndex = String(paneZ[paneName]);
    });
  }

  // =========================================================================
  // GIS Feature Inspector Card (Popups for Pipelines, Drains, Wards, Roads)
  // =========================================================================
  var FIELD_LABEL_MAP = {
    'Type of Ne': 'Network Type',
    'Length (Mt': 'Length (m)',
    'Internal D': 'Internal Dia (mm)',
    'Pipe Mater': 'Pipe Material',
    'Zone': 'Drainage Zone',
    'Remark (if': 'Remarks',
    'Type of Dr': 'Drainage Type',
    'Classifica': 'Classification',
    'Constructi': 'Construction',
    'Authority': 'Authority',
    'Landmark': 'Landmark',
    'Length(m)': 'Length (m)',
    'Width(m)': 'Width (m)',
    'Prabhag_Na': 'Prabhag Name',
    'Prabhag_No': 'Ward / Prabhag No.',
    'fid': 'Feature ID',
    'OBJECTID': 'Boundary ID',
    'Area': 'Area (sq. km)',
    'Road Type': 'Road Type',
    'Road Numbe': 'Road Number',
    'Road Name': 'Road Name',
    'Pavement T': 'Pavement Type',
    'Traffic': 'Traffic Flow',
    'Remark': 'Remarks',
    'SHAPE_Leng': 'Shape Length (m)'
  };

  function formatPropertyLabel(key) {
    if (FIELD_LABEL_MAP[key]) return FIELD_LABEL_MAP[key];
    return String(key)
      .replace(/_/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function formatPropertyValue(key, val) {
    if (typeof val === 'number') {
      if (key === 'fid' || Number.isInteger(val)) return String(val);
      return val.toFixed(2);
    }
    return String(val).trim();
  }

  function getCategoryIconSvg(category) {
    if (category === 'Utilities' || category === 'Drainage') {
      return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h16M4 10h16M10 4v16M14 4v16"></path></svg>';
    }
    if (category === 'Ward Boundary' || category === 'Jurisdiction') {
      return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon></svg>';
    }
    return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19 8 5m8 14 4-14M12 6v2m0 4v2m0 4v2"></path></svg>';
  }

  function buildFeatureInspectorHtml(meta, feature) {
    var props = (feature && feature.properties) ? feature.properties : {};
    var hasExplicitLength = props['Length(m)'] != null || props['Length (Mt'] != null;

    var rowsHtml = '';
    var keys = Object.keys(props);
    for (var i = 0; i < keys.length; i++) {
      var key = keys[i];
      var val = props[key];
      if (val === null || val === undefined || String(val).trim() === '') continue;
      if (key === 'SHAPE_Leng' && hasExplicitLength) continue;

      rowsHtml +=
        '<tr>' +
          '<th>' + escapeHtml(formatPropertyLabel(key)) + '</th>' +
          '<td>' + escapeHtml(formatPropertyValue(key, val)) + '</td>' +
        '</tr>';
    }

    if (!rowsHtml) {
      rowsHtml = '<tr><td colspan="2" style="text-align:left;color:#64737b;">No attribute metadata available.</td></tr>';
    }

    return (
      '<div class="smc-feature-popup">' +
        '<div class="smc-popup-header">' +
          '<div class="smc-feature-title-wrap">' +
            '<span class="smc-feature-icon" aria-hidden="true">' + getCategoryIconSvg(meta.category) + '</span>' +
            '<h4 class="smc-popup-title">' + escapeHtml(meta.title) + '</h4>' +
          '</div>' +
          '<span class="smc-feature-cat-pill">' + escapeHtml(meta.category) + '</span>' +
        '</div>' +
        '<table class="smc-feature-table">' +
          '<tbody>' + rowsHtml + '</tbody>' +
        '</table>' +
      '</div>'
    );
  }

  function ensureVectorLayerUpgraded(layerId, layerGroup, meta) {
    if (!layerGroup || state.upgradedGroups[layerId]) return;
    state.upgradedGroups[layerId] = true;

    walkSublayers(layerGroup, function (sublayer) {
      sublayer.unbindPopup();
      sublayer.off('click');
      sublayer.off('popupopen');
    });

    layerGroup.off('click');
    layerGroup.on('click', function (e) {
      if (!window.map || !e || !e.layer || !e.layer.feature) return;
      if (e.originalEvent) {
        L.DomEvent.stopPropagation(e.originalEvent);
      }

      L.popup({
        maxWidth: getPopupMaxWidth(),
        autoPan: true,
        autoPanPadding: [16, 16]
      })
        .setLatLng(e.latlng)
        .setContent(buildFeatureInspectorHtml(meta, e.layer.feature))
        .openOn(window.map);
    });
  }

  // =========================================================================
  // Unified IoT Popup Card (With "Inspect in 3D" & "Open Simulator" Actions)
  // =========================================================================
  function buildIotPopupHtml(opts) {
    var title = opts.title;
    var isLive = Boolean(opts.isLive);
    var coords = opts.coords;
    var data = opts.data;
    var updatedAt = opts.updatedAt;

    var coordsText = coords
      ? coords[0].toFixed(4) + '° N, ' + coords[1].toFixed(4) + '° E'
      : '--';

    var typePill = isLive
      ? '<span class="smc-node-type-pill is-live">LIVE ESP32</span>'
      : '<span class="smc-node-type-pill is-sim">SIMULATED NODE</span>';

    if (!data) {
      return (
        '<div class="smc-popup">' +
          '<div class="smc-popup-header">' +
            '<div>' +
              '<div class="smc-popup-title-row">' +
                '<h4 class="smc-popup-title">' + escapeHtml(title) + '</h4>' +
                typePill +
              '</div>' +
              '<div class="smc-popup-coords">' + escapeHtml(coordsText) + '</div>' +
            '</div>' +
            '<span class="smc-safety-badge">WAITING</span>' +
          '</div>' +
          '<p style="margin:0 0 10px;font-size:12px;color:#53626a;">Connecting to live Firebase telemetry...</p>' +
          '<div class="smc-popup-actions-row">' +
            '<button type="button" class="smc-popup-action-btn" data-smc-action="twin">Inspect in 3D</button>' +
            '<button type="button" class="smc-popup-action-btn" data-smc-action="simulator">Open Simulator</button>' +
          '</div>' +
          '<div class="smc-popup-footer">' +
            '<span class="smc-popup-zone">Safety Zone --</span>' +
            '<button type="button" class="smc-popup-history-btn" id="smc-popup-history-btn">Alert History &rarr;</button>' +
          '</div>' +
        '</div>'
      );
    }

    var info = resolveZoneInfo(data);
    var distVal = toFiniteNumber(data.distance, null);
    var gasVal = toFiniteNumber(data.gas, null);
    var distText = distVal !== null ? distVal.toFixed(1) + ' cm' : '--';
    var gasText = gasVal !== null ? String(Math.round(gasVal)) + ' ADC' : '--';

    var metaRowHtml = isLive
      ? '<div class="smc-popup-meta-row">' +
          '<span>Last Updated</span>' +
          '<span class="smc-popup-meta-val">' + escapeHtml(updatedAt ? formatIstTime(updatedAt) + ' IST' : '--') + '</span>' +
        '</div>'
      : '';

    var footerHtml = isLive
      ? '<span class="smc-popup-zone">Safety Zone ' + escapeHtml(info.zone) + '</span>' +
        '<button type="button" class="smc-popup-history-btn" id="smc-popup-history-btn">Alert History &rarr;</button>'
      : '<span class="smc-popup-zone">Safety Zone ' + escapeHtml(info.zone) + '</span>' +
        '<span class="smc-popup-zone" style="color:#64737b;">Bench Sim &bull; 6s</span>';

    return (
      '<div class="smc-popup">' +
        '<div class="smc-popup-header">' +
          '<div>' +
            '<div class="smc-popup-title-row">' +
              '<h4 class="smc-popup-title">' + escapeHtml(title) + '</h4>' +
              typePill +
            '</div>' +
            '<div class="smc-popup-coords">' + escapeHtml(coordsText) + '</div>' +
          '</div>' +
          '<span class="smc-safety-badge ' + info.badgeClass + '">' + escapeHtml(info.status) + '</span>' +
        '</div>' +
        '<div class="smc-popup-grid">' +
          '<div class="smc-popup-cell">' +
            '<div class="smc-popup-cell-label">Water Distance</div>' +
            '<div class="smc-popup-cell-val">' + escapeHtml(distText) + '</div>' +
          '</div>' +
          '<div class="smc-popup-cell">' +
            '<div class="smc-popup-cell-label">Gas (ADC 0&ndash;4095)</div>' +
            '<div class="smc-popup-cell-val">' + escapeHtml(gasText) + '</div>' +
          '</div>' +
        '</div>' +
        '<div class="smc-popup-advisory ' + info.badgeClass + '">' +
          escapeHtml(info.clearance) +
        '</div>' +
        metaRowHtml +
        '<div class="smc-popup-actions-row">' +
          '<button type="button" class="smc-popup-action-btn" data-smc-action="twin">Inspect in 3D</button>' +
          '<button type="button" class="smc-popup-action-btn" data-smc-action="simulator">Open Simulator</button>' +
        '</div>' +
        '<div class="smc-popup-footer">' +
          footerHtml +
        '</div>' +
      '</div>'
    );
  }

  function bindPopupActionButtons(nodePayload) {
    var historyBtn = document.getElementById('smc-popup-history-btn');
    if (historyBtn) {
      historyBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        openHistoryDrawer();
      });
    }

    var twinBtn = document.querySelector('.smc-popup-action-btn[data-smc-action="twin"]');
    if (twinBtn) {
      twinBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        inspectNodeInModule(nodePayload, 'twin');
      });
    }

    var simBtn = document.querySelector('.smc-popup-action-btn[data-smc-action="simulator"]');
    if (simBtn) {
      simBtn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        inspectNodeInModule(nodePayload, 'simulator');
      });
    }
  }

  // =========================================================================
  // Color-Matched Demo Simulation for Non-Live Manholes
  // =========================================================================
  function createColorMatchedReading(index) {
    var bucket = (index * 7 + 3) % 10;

    if (bucket <= 6) {
      var safeDist = 45 + ((index * 23) % 135) + ((index % 5) * 0.2);
      var safeGas = 180 + ((index * 53) % 370);
      return {
        tier: 'safe',
        distance: Number(clamp(safeDist, 45, 180).toFixed(1)),
        gas: Math.round(clamp(safeGas, 180, 550)),
        minDist: 45,
        maxDist: 180,
        minGas: 180,
        maxGas: 550
      };
    }

    if (bucket <= 8) {
      var warnDist = 21.2 + ((index * 11) % 7) + ((index % 4) * 0.2);
      var warnGas = 550 + ((index * 67) % 300);
      return {
        tier: 'caution',
        distance: Number(clamp(warnDist, 21, 29).toFixed(1)),
        gas: Math.round(clamp(warnGas, 550, 850)),
        minDist: 21,
        maxDist: 29,
        minGas: 550,
        maxGas: 850
      };
    }

    var isGasHazard = (index % 2 === 0);
    if (isGasHazard) {
      return {
        tier: 'gas',
        distance: Number((22 + ((index * 9) % 35)).toFixed(1)),
        gas: Math.round(clamp(1050 + ((index * 97) % 800), 1050, 1850)),
        minDist: 22,
        maxDist: 65,
        minGas: 1050,
        maxGas: 1850
      };
    }

    return {
      tier: 'danger',
      distance: Number(clamp(5 + ((index * 3) % 14) + ((index % 3) * 0.3), 5, 19).toFixed(1)),
      gas: Math.round(clamp(620 + ((index * 41) % 320), 580, 950)),
      minDist: 5,
      maxDist: 19,
      minGas: 580,
      maxGas: 950
    };
  }

  function buildSimulatedPopupForNode(node) {
    return buildIotPopupHtml({
      title: node.id,
      isLive: false,
      coords: [node.latlng.lat, node.latlng.lng],
      data: node.reading
    });
  }

  function buildSimSyncPayload(node) {
    return {
      nodeId: node.id,
      isLiveHardware: false,
      coords: [node.latlng.lat, node.latlng.lng],
      distanceCm: node.reading.distance,
      gasAdc: node.reading.gas
    };
  }

  function ensureManholeLayerUpgraded(layerId, layerGroup, markerRadius, excludedLayer, enableTooltips) {
    if (!layerGroup || state.upgradedGroups[layerId]) return;
    state.upgradedGroups[layerId] = true;

    var simIdx = 0;

    walkSublayers(layerGroup, function (sublayer) {
      if (sublayer === excludedLayer || typeof sublayer.getLatLng !== 'function') {
        return;
      }

      sublayer.unbindPopup();
      sublayer.off('click');
      sublayer.off('popupopen');
      if (typeof sublayer.unbindTooltip === 'function') {
        sublayer.unbindTooltip();
      }

      var nodeId = formatManholeId(sublayer.feature && sublayer.feature.properties, simIdx);
      var reading = createColorMatchedReading(simIdx);
      var info = resolveZoneInfo(reading);

      if (typeof sublayer.setStyle === 'function') {
        sublayer.setStyle({
          radius: markerRadius,
          color: '#FFFFFF',
          weight: 1.5,
          opacity: 0.95,
          fillColor: info.color,
          fillOpacity: 0.92
        });
      }

      var nodeRecord = {
        id: nodeId,
        layer: sublayer,
        latlng: sublayer.getLatLng(),
        reading: reading
      };
      sublayer._smcSimNode = nodeRecord;

      if (enableTooltips) {
        sublayer.bindTooltip(nodeId + ' • ' + info.status, {
          direction: 'top',
          offset: [0, -6]
        });
      }

      state.simulatedNodes.push(nodeRecord);
      simIdx++;
    });

    layerGroup.off('click');
    layerGroup.on('click', function (e) {
      if (!window.map || !e || !e.layer || !e.layer._smcSimNode) return;
      if (e.originalEvent) {
        L.DomEvent.stopPropagation(e.originalEvent);
      }

      var nodeRecord = e.layer._smcSimNode;
      var syncNode = buildSimSyncPayload(nodeRecord);
      state.inspectedNode = syncNode;
      updateSafetyDock();

      var popup = L.popup({
        maxWidth: getPopupMaxWidth(),
        autoPan: true,
        autoPanPadding: [16, 16]
      })
        .setLatLng(nodeRecord.latlng)
        .setContent(buildSimulatedPopupForNode(nodeRecord))
        .openOn(window.map);

      bindPopupActionButtons(syncNode);

      state.activeSimPopup = { popup: popup, node: nodeRecord };
      popup.once('remove', function () {
        if (state.activeSimPopup && state.activeSimPopup.popup === popup) {
          state.activeSimPopup = null;
        }
      });
    });
  }

  function tickSimulatedNodes() {
    for (var i = 0; i < state.simulatedNodes.length; i++) {
      var node = state.simulatedNodes[i];
      var r = node.reading;

      var distDelta = (Math.random() - 0.5) * 1.2;
      var gasDelta = Math.round((Math.random() - 0.5) * 20);

      r.distance = Number(clamp(r.distance + distDelta, r.minDist, r.maxDist).toFixed(1));
      r.gas = Math.round(clamp(r.gas + gasDelta, r.minGas, r.maxGas));
    }

    if (state.activeSimPopup && state.activeSimPopup.popup && state.activeSimPopup.popup.isOpen()) {
      var simNode = state.activeSimPopup.node;
      state.activeSimPopup.popup.setContent(buildSimulatedPopupForNode(simNode));
      bindPopupActionButtons(buildSimSyncPayload(simNode));
    }

    if (state.inspectedNode && !state.inspectedNode.isLiveHardware && state.activeSimPopup) {
      state.inspectedNode.distanceCm = state.activeSimPopup.node.reading.distance;
      state.inspectedNode.gasAdc = state.activeSimPopup.node.reading.gas;
      updateSafetyDock();
      broadcastTelemetryToFrames();
    }
  }

  // =========================================================================
  // Municipal Layer Catalog, Search, Accordions & Basemaps
  // =========================================================================
  function getCatalogGroups() {
    return [
      {
        id: 'manholes-safety',
        title: 'IoT Manholes & Safety',
        defaultOpen: true,
        type: 'layers',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><circle cx="12" cy="12" r="3"></circle></svg>',
        items: [
          {
            id: 'top-high-risk',
            label: 'Top High-Risk Manholes',
            tag: 'Live + Sim',
            keywords: 'manhole iot esp32 live risk safety',
            layer: window.layer_Top_High_Risk_Manholes_8,
            defaultOn: true,
            swatchType: 'dot',
            swatchColor: '#C53030',
            kind: 'manhole',
            markerRadius: 6.5,
            enableTooltips: true
          },
          {
            id: 'critical-manholes',
            label: 'Critical Manholes (All)',
            tag: 'Archive',
            keywords: 'manhole critical solapur archive',
            layer: window.layer_Critical_Manholes_Solapur_7,
            defaultOn: false,
            swatchType: 'dot',
            swatchColor: '#91522D',
            kind: 'manhole',
            markerRadius: 4.5,
            enableTooltips: false
          },
          {
            id: 'chamber-manholes',
            label: 'Chamber Manholes',
            tag: 'Chamber',
            keywords: 'manhole chamber inspection',
            layer: window.layer_Chamber_Manhole_4_6,
            defaultOn: false,
            swatchType: 'dot',
            swatchColor: '#C43C39',
            kind: 'manhole',
            markerRadius: 4.0,
            enableTooltips: false
          }
        ]
      },
      {
        id: 'drainage-utilities',
        title: 'Drainage & Utilities',
        defaultOpen: true,
        type: 'layers',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 14h16M4 10h16M10 4v16M14 4v16"></path></svg>',
        items: [
          {
            id: 'sewer-network',
            label: 'Sewer Pipeline Network',
            tag: 'Pipeline',
            keywords: 'sewer pipe pipeline network drainage utilities',
            layer: window.layer_Sewer_Pipeline_Network_3_5,
            defaultOn: true,
            swatchType: 'line',
            swatchColor: '#888888',
            kind: 'vector',
            popupMeta: { title: 'Sewer Pipeline Network', category: 'Utilities' }
          },
          {
            id: 'storm-drainage',
            label: 'Storm & Street Drainage',
            tag: 'Drainage',
            keywords: 'storm street drain drainage nallah',
            layer: window.layer_Str_Drainage_1_4,
            defaultOn: true,
            swatchType: 'line',
            swatchColor: '#2979B9',
            kind: 'vector',
            popupMeta: { title: 'Storm & Street Drainage', category: 'Drainage' }
          }
        ]
      },
      {
        id: 'boundaries-roads',
        title: 'Boundaries & Roads',
        defaultOpen: false,
        type: 'layers',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="1 6 1 22 8 18 16 22 23 18 23 2 16 6 8 2 1 6"></polygon></svg>',
        items: [
          {
            id: 'ward-boundaries',
            label: 'Ward Boundaries (2026)',
            tag: 'Wards',
            keywords: 'ward prabhag boundary 2026',
            layer: window.layer_Ward_2026_5_9,
            defaultOn: true,
            swatchType: 'poly',
            swatchColor: '#232323',
            kind: 'vector',
            popupMeta: { title: 'Electoral Ward (2026)', category: 'Ward Boundary' }
          },
          {
            id: 'municipal-boundary',
            label: 'Municipal Boundary',
            tag: 'Boundary',
            keywords: 'municipal corporation smc boundary city',
            layer: window.layer_Muncipal_Boundary_7_2,
            defaultOn: true,
            swatchType: 'poly',
            swatchColor: '#000000',
            kind: 'vector',
            popupMeta: { title: 'Solapur Municipal Boundary', category: 'Jurisdiction' }
          },
          {
            id: 'road-network',
            label: 'Road Network',
            tag: 'Roads',
            keywords: 'road street transport highway',
            layer: window.layer_Road_2_3,
            defaultOn: false,
            swatchType: 'line',
            swatchColor: '#E15989',
            kind: 'vector',
            popupMeta: { title: 'Road Network', category: 'Transport' }
          }
        ]
      },
      {
        id: 'basemaps',
        title: 'Basemaps',
        defaultOpen: false,
        type: 'basemaps',
        icon: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
        items: [
          {
            id: 'google-satellite',
            label: 'Google Satellite',
            tag: 'Basemap',
            keywords: 'basemap google satellite imagery aerial',
            layer: window.layer_GoogleSatellite_1,
            defaultOn: true,
            swatchStyle: 'background:#1E3A5F;'
          },
          {
            id: 'google-terrain',
            label: 'Google Terrain',
            tag: 'Basemap',
            keywords: 'basemap google terrain relief topography',
            layer: window.layer_GoogleTerrain_0,
            defaultOn: false,
            swatchStyle: 'background:#A7C4A0;'
          },
          {
            id: 'none',
            label: 'None (Vector Only)',
            tag: 'Clean Canvas',
            keywords: 'basemap none vector clean canvas off',
            layer: null,
            defaultOn: false,
            swatchStyle: 'background:#F5F7F6;border-style:dashed;'
          }
        ]
      }
    ];
  }

  function buildSwatchHtml(type, color) {
    if (type === 'line') {
      return '<span class="smc-layer-swatch" aria-hidden="true"><span class="smc-swatch-line" style="background:' + escapeHtml(color) + '"></span></span>';
    }
    if (type === 'poly') {
      return '<span class="smc-layer-swatch" aria-hidden="true"><span class="smc-swatch-poly" style="border-color:' + escapeHtml(color) + '"></span></span>';
    }
    return '<span class="smc-layer-swatch" aria-hidden="true"><span class="smc-swatch-dot" style="background:' + escapeHtml(color) + '"></span></span>';
  }

  function setLayerVisible(layer, visible) {
    if (!window.map || !layer) return;
    var active = window.map.hasLayer(layer);
    if (visible && !active) {
      window.map.addLayer(layer);
    } else if (!visible && active) {
      window.map.removeLayer(layer);
    }
  }

  function applyBasemapSelection(selectedId, basemapItems) {
    basemapItems.forEach(function (bm) {
      if (bm.layer) setLayerVisible(bm.layer, bm.id === selectedId);
    });

    if (dom.catalogAccordions) {
      dom.catalogAccordions.querySelectorAll('.smc-basemap-option').forEach(function (card) {
        card.classList.toggle('is-active', card.getAttribute('data-basemap-id') === selectedId);
      });
    }
  }

  function filterLayerCatalog(query) {
    if (!dom.catalogAccordions) return;
    var q = String(query || '').trim().toLowerCase();
    var cards = dom.catalogAccordions.querySelectorAll('.smc-accordion-card');
    var totalMatched = 0;

    cards.forEach(function (card) {
      var groupId = card.getAttribute('data-group-id');
      var rows = card.querySelectorAll('[data-search-text]');
      var groupMatches = 0;

      rows.forEach(function (row) {
        var text = row.getAttribute('data-search-text') || '';
        var match = !q || text.indexOf(q) !== -1;
        row.hidden = !match;
        if (match) {
          groupMatches++;
          totalMatched++;
        }
      });

      if (q) {
        card.hidden = groupMatches === 0;
        card.classList.toggle('is-open', groupMatches > 0);
      } else {
        card.hidden = false;
        card.classList.toggle('is-open', Boolean(state.accordionStates[groupId]));
      }
    });

    if (dom.catalogEmpty) {
      dom.catalogEmpty.hidden = totalMatched > 0;
    }
  }

  function initLayerCatalog() {
    if (!window.map || !dom.catalogAccordions) return;

    var groups = getCatalogGroups();
    var allLayerItems = {};
    var basemapItems = [];
    var totalPhysicalLayers = 0;

    groups.forEach(function (group) {
      state.accordionStates[group.id] = group.defaultOpen;

      if (group.type === 'layers') {
        group.items.forEach(function (item) {
          totalPhysicalLayers++;
          allLayerItems[item.id] = item;
          setLayerVisible(item.layer, item.defaultOn);
          if (item.defaultOn && item.kind === 'vector' && item.layer) {
            ensureVectorLayerUpgraded(item.id, item.layer, item.popupMeta);
          }
        });
      } else if (group.type === 'basemaps') {
        group.items.forEach(function (item) {
          if (item.layer) totalPhysicalLayers++;
          basemapItems.push(item);
        });
      }
    });

    if (dom.layerCountBadge) {
      dom.layerCountBadge.textContent = totalPhysicalLayers + ' Layers';
    }

    var html = '';
    groups.forEach(function (group) {
      var bodyHtml = '';

      if (group.type === 'layers') {
        group.items.forEach(function (item) {
          var searchText = (item.label + ' ' + item.tag + ' ' + item.keywords + ' ' + group.title).toLowerCase();
          bodyHtml +=
            '<label class="smc-layer-row" data-search-text="' + escapeHtml(searchText) + '">' +
              '<span class="smc-layer-row-left">' +
                buildSwatchHtml(item.swatchType, item.swatchColor) +
                '<span class="smc-layer-label">' + escapeHtml(item.label) + '</span>' +
              '</span>' +
              '<span class="smc-layer-tag">' + escapeHtml(item.tag) + '</span>' +
              '<span class="smc-switch">' +
                '<input type="checkbox" class="smc-switch-input" data-layer-id="' + escapeHtml(item.id) + '"' + (item.defaultOn ? ' checked' : '') + '>' +
                '<span class="smc-switch-track" aria-hidden="true"></span>' +
              '</span>' +
            '</label>';
        });
      } else {
        bodyHtml += '<div class="smc-basemap-options" role="radiogroup" aria-label="Basemap Options">';
        group.items.forEach(function (item) {
          var searchText = (item.label + ' ' + item.tag + ' ' + item.keywords + ' ' + group.title).toLowerCase();
          bodyHtml +=
            '<label class="smc-basemap-option' + (item.defaultOn ? ' is-active' : '') + '" data-basemap-id="' + escapeHtml(item.id) + '" data-search-text="' + escapeHtml(searchText) + '">' +
              '<span class="smc-basemap-left">' +
                '<input type="radio" name="smc-basemap" class="smc-basemap-radio" value="' + escapeHtml(item.id) + '"' + (item.defaultOn ? ' checked' : '') + '>' +
                '<span class="smc-swatch-basemap" style="' + escapeHtml(item.swatchStyle) + '" aria-hidden="true"></span>' +
                '<span class="smc-basemap-name">' + escapeHtml(item.label) + '</span>' +
              '</span>' +
              '<span class="smc-layer-tag">' + escapeHtml(item.tag) + '</span>' +
            '</label>';
        });
        bodyHtml += '</div>';
      }

      html +=
        '<section class="smc-accordion-card' + (group.defaultOpen ? ' is-open' : '') + '" data-group-id="' + escapeHtml(group.id) + '">' +
          '<button type="button" class="smc-accordion-trigger" aria-expanded="' + (group.defaultOpen ? 'true' : 'false') + '">' +
            '<span class="smc-accordion-trigger-left">' +
              '<span class="smc-accordion-icon" aria-hidden="true">' + group.icon + '</span>' +
              '<span class="smc-accordion-title">' + escapeHtml(group.title) + '</span>' +
            '</span>' +
            '<svg class="smc-accordion-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
              '<polyline points="6 9 12 15 18 9"></polyline>' +
            '</svg>' +
          '</button>' +
          '<div class="smc-accordion-body">' +
            bodyHtml +
          '</div>' +
        '</section>';
    });

    dom.catalogAccordions.innerHTML = html;
    applyBasemapSelection('google-satellite', basemapItems);

    dom.catalogAccordions.querySelectorAll('.smc-accordion-trigger').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var card = btn.closest('.smc-accordion-card');
        if (!card) return;
        var groupId = card.getAttribute('data-group-id');
        var isOpen = card.classList.toggle('is-open');
        btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
        state.accordionStates[groupId] = isOpen;
      });
    });

    dom.catalogAccordions.querySelectorAll('input[type="checkbox"][data-layer-id]').forEach(function (input) {
      input.addEventListener('change', function () {
        var id = input.getAttribute('data-layer-id');
        var item = allLayerItems[id];
        if (!item || !item.layer) return;

        if (input.checked) {
          if (item.kind === 'manhole') {
            ensureManholeLayerUpgraded(item.id, item.layer, item.markerRadius, null, item.enableTooltips);
          } else if (item.kind === 'vector') {
            ensureVectorLayerUpgraded(item.id, item.layer, item.popupMeta);
          }
        }
        setLayerVisible(item.layer, input.checked);
      });
    });

    dom.catalogAccordions.querySelectorAll('input[name="smc-basemap"]').forEach(function (radio) {
      radio.addEventListener('change', function () {
        if (radio.checked) applyBasemapSelection(radio.value, basemapItems);
      });
    });

    if (dom.layerSearch) {
      dom.layerSearch.addEventListener('input', function () {
        filterLayerCatalog(dom.layerSearch.value);
      });
    }
  }

  // =========================================================================
  // Central Manhole Selection (Manhole #01 — LIVE ESP32)
  // =========================================================================
  function getLiveSyncPayload() {
    return {
      nodeId: 'Manhole #01 (' + state.liveNodeFeatureId + ')',
      isLiveHardware: true,
      coords: state.liveNodeCoords,
      distanceCm: state.liveData ? toFiniteNumber(state.liveData.distance, 42) : 42,
      gasAdc: state.liveData ? toFiniteNumber(state.liveData.gas, 320) : 320
    };
  }

  function initCentralAndSimulatedNodes() {
    if (typeof window.map === 'undefined' || !window.map || typeof window.L === 'undefined') {
      return;
    }

    fixMapPaneOrder();

    if (!window.map.getPane('pane_IoT_Live_Nodes')) {
      window.map.createPane('pane_IoT_Live_Nodes');
      window.map.getPane('pane_IoT_Live_Nodes').style.zIndex = 650;
    }

    var topRiskGroup = window.layer_Top_High_Risk_Manholes_8;
    var targetLatLng = L.latLng(CENTRAL_SOLAPUR_TARGET[0], CENTRAL_SOLAPUR_TARGET[1]);
    var chosenLayer = null;
    var minDistance = Infinity;

    if (topRiskGroup) {
      walkSublayers(topRiskGroup, function (child) {
        if (typeof child.getLatLng !== 'function') return;
        var d = targetLatLng.distanceTo(child.getLatLng());
        if (d < minDistance) {
          minDistance = d;
          chosenLayer = child;
        }
      });
    }

    if (chosenLayer) {
      var ll = chosenLayer.getLatLng();
      state.liveNodeCoords = [ll.lat, ll.lng];
      state.liveNodeFeatureId = formatManholeId(
        chosenLayer.feature && chosenLayer.feature.properties,
        0
      );
      topRiskGroup.removeLayer(chosenLayer);
    }

    liveHaloRing = L.circleMarker(state.liveNodeCoords, {
      pane: 'pane_IoT_Live_Nodes',
      radius: 19,
      color: COLORS.neutral,
      weight: 2.5,
      opacity: 0.75,
      fillColor: COLORS.neutral,
      fillOpacity: 0.2,
      interactive: false,
      className: 'smc-live-halo-ring'
    }).addTo(window.map);

    manholeMarker = L.circleMarker(state.liveNodeCoords, {
      pane: 'pane_IoT_Live_Nodes',
      radius: 10.5,
      color: '#FFFFFF',
      weight: 3,
      opacity: 1,
      fillColor: COLORS.neutral,
      fillOpacity: 0.96,
      interactive: true,
      className: 'smc-live-node-marker'
    }).addTo(window.map);

    manholeMarker.bindTooltip(
      'Manhole #01 (' + state.liveNodeFeatureId + ') — LIVE ESP32',
      { direction: 'top', offset: [0, -12] }
    );

    manholeMarker.on('click', function (e) {
      if (e && e.originalEvent) {
        L.DomEvent.stopPropagation(e.originalEvent);
      }
      state.inspectedNode = null;
      updateSafetyDock();
      openLiveNodePopup();
    });

    ensureManholeLayerUpgraded('top-high-risk', topRiskGroup, 6.5, chosenLayer, true);

    if (window.layer_Critical_Manholes_Solapur_7 && window.map.hasLayer(window.layer_Critical_Manholes_Solapur_7)) {
      ensureManholeLayerUpgraded('critical-manholes', window.layer_Critical_Manholes_Solapur_7, 4.5, null, false);
    }
    if (window.layer_Chamber_Manhole_4_6 && window.map.hasLayer(window.layer_Chamber_Manhole_4_6)) {
      ensureManholeLayerUpgraded('chamber-manholes', window.layer_Chamber_Manhole_4_6, 4.0, null, false);
    }

    setInterval(tickSimulatedNodes, SIM_TICK_INTERVAL_MS);
  }

  function getLivePopupHtml() {
    return buildIotPopupHtml({
      title: 'Manhole #01 (' + state.liveNodeFeatureId + ')',
      isLive: true,
      coords: state.liveNodeCoords,
      data: state.liveData,
      updatedAt: state.lastUpdatedAt
    });
  }

  function openLiveNodePopup() {
    if (!window.map || !manholeMarker) return;
    var popup = L.popup({
      maxWidth: getPopupMaxWidth(),
      autoPan: true,
      autoPanPadding: [16, 16]
    })
      .setLatLng(state.liveNodeCoords)
      .setContent(getLivePopupHtml())
      .openOn(window.map);

    state.livePopup = popup;
    bindPopupActionButtons(getLiveSyncPayload());
    popup.once('remove', function () {
      if (state.livePopup === popup) state.livePopup = null;
    });
  }

  function updateLiveMarkerVisuals() {
    if (!manholeMarker) return;

    var info = state.liveData ? resolveZoneInfo(state.liveData) : null;
    var fillColor = info ? info.color : COLORS.neutral;
    var isCritical = Boolean(info && info.isCritical);

    manholeMarker.setStyle({
      fillColor: fillColor,
      color: '#FFFFFF',
      weight: 3,
      fillOpacity: 0.96
    });

    var markerEl = typeof manholeMarker.getElement === 'function' ? manholeMarker.getElement() : null;
    if (markerEl) {
      markerEl.classList.toggle('is-pulsing', isCritical);
    }

    if (liveHaloRing) {
      liveHaloRing.setStyle({
        color: fillColor,
        fillColor: fillColor,
        opacity: 0.8,
        fillOpacity: 0.25
      });
      var haloEl = typeof liveHaloRing.getElement === 'function' ? liveHaloRing.getElement() : null;
      if (haloEl) {
        haloEl.classList.toggle('is-critical', isCritical);
      }
    }

    if (state.livePopup && state.livePopup.isOpen()) {
      state.livePopup.setContent(getLivePopupHtml());
      bindPopupActionButtons(getLiveSyncPayload());
    }
  }

  function locateLiveNode() {
    if (typeof window.map === 'undefined' || !window.map) return;
    if (state.activeView !== 'gis') {
      switchPlatformView('gis');
    }
    if (state.mobileSidebarOpen) {
      setMobileSidebarOpen(false);
    }
    state.inspectedNode = null;
    updateSafetyDock();

    window.map.flyTo(state.liveNodeCoords, 18, {
      animate: true,
      duration: 0.9
    });
    setTimeout(openLiveNodePopup, 450);
  }

  // =========================================================================
  // Worker Safety Clearance Dock & Live Telemetry Trend Sparkline
  // =========================================================================
  function buildSparklinePoints(values, maxDomain) {
    if (!values || values.length === 0) return '';
    if (values.length === 1) {
      var ySingle = 50 - clamp(values[0] / maxDomain, 0, 1) * 44;
      return '0,' + ySingle.toFixed(1) + ' 260,' + ySingle.toFixed(1);
    }
    var pts = [];
    for (var i = 0; i < values.length; i++) {
      var x = (i / (values.length - 1)) * 260;
      var y = 50 - clamp(values[i] / maxDomain, 0, 1) * 44;
      pts.push(x.toFixed(1) + ',' + y.toFixed(1));
    }
    return pts.join(' ');
  }

  function updateSparkline() {
    if (!dom.sparkDist || !dom.sparkGas) return;
    var distVals = state.trendHistory.map(function (pt) { return pt.dist; });
    var gasVals = state.trendHistory.map(function (pt) { return pt.gas; });
    dom.sparkDist.setAttribute('points', buildSparklinePoints(distVals, 250));
    dom.sparkGas.setAttribute('points', buildSparklinePoints(gasVals, 1500));
  }

  function updateSafetyDock() {
    if (!dom.clearanceCard) return;

    var usingSim = Boolean(state.inspectedNode && !state.inspectedNode.isLiveHardware);
    var dist = usingSim
      ? state.inspectedNode.distanceCm
      : (state.liveData ? toFiniteNumber(state.liveData.distance, null) : null);
    var gas = usingSim
      ? state.inspectedNode.gasAdc
      : (state.liveData ? toFiniteNumber(state.liveData.gas, null) : null);

    if (usingSim) {
      dom.dockNodeTag.textContent = state.inspectedNode.nodeId + ' • Simulated';
    } else {
      dom.dockNodeTag.textContent = 'Manhole #01 (' + state.liveNodeFeatureId + ') • Bench';
    }

    if (dist === null && gas === null) {
      dom.clearanceCard.className = 'smc-clearance-card';
      dom.clearanceText.textContent = state.isOnline ? 'Awaiting telemetry payload...' : 'Firebase unreachable — check link';
      dom.dockDist.textContent = '-- cm';
      dom.dockGas.textContent = '--';
      dom.dockUpdated.textContent = state.lastUpdatedAt ? formatIstTime(state.lastUpdatedAt) + ' IST' : 'Offline';
      return;
    }

    var info = resolveZoneInfo({ distance: dist, gas: gas });
    dom.clearanceCard.className = 'smc-clearance-card ' + info.badgeClass;
    dom.clearanceText.textContent = info.clearance;
    dom.dockDist.textContent = dist !== null ? dist.toFixed(1) + ' cm' : '-- cm';
    dom.dockGas.textContent = gas !== null ? String(Math.round(gas)) + ' ADC' : '--';
    dom.dockUpdated.textContent = usingSim
      ? '6s Local Sim'
      : (state.lastUpdatedAt ? formatIstTime(state.lastUpdatedAt) + ' IST' : '--');
  }

  // =========================================================================
  // Honest Connection Status Pill & Emergency Banner
  // =========================================================================
  function setConnectionStatus(mode) {
    // mode: 'live' | 'demo' | 'offline'
    dom.connectionPill.classList.remove('is-live', 'is-demo', 'is-offline');
    var tsText = state.lastUpdatedAt ? formatIstTime(state.lastUpdatedAt) + ' IST' : '';
    dom.connectionTime.textContent = tsText;

    if (mode === 'live') {
      state.isOnline = true;
      dom.connectionPill.classList.add('is-live');
      dom.connectionPill.title = 'Live Firebase RTDB telemetry active (Last: ' + (tsText || 'now') + ')';
      dom.connectionText.innerHTML =
        '<span class="smc-label-desktop">LIVE &bull; 2s</span><span class="smc-label-mobile">LIVE</span>';
    } else if (mode === 'demo') {
      state.isOnline = false;
      dom.connectionPill.classList.add('is-demo');
      dom.connectionPill.title = 'Demo Simulation Mode (Last live reading: ' + (tsText || 'none') + ')';
      dom.connectionText.textContent = 'DEMO SIM';
    } else {
      state.isOnline = false;
      dom.connectionPill.classList.add('is-offline');
      dom.connectionPill.title = 'Firebase unreachable (Last sync: ' + (tsText || 'never') + ')';
      dom.connectionText.textContent = 'OFFLINE';
    }
  }

  function updateLiveAlertState() {
    var data = state.liveData;
    if (!data) return;

    var info = resolveZoneInfo(data);
    var distance = toFiniteNumber(data.distance, null);
    var gas = toFiniteNumber(data.gas, null);

    if (info.zone >= 2) {
      var distLabel = distance !== null ? distance.toFixed(1) + ' cm' : '--';
      var gasLabel = gas !== null ? Math.round(gas) + ' ADC' : '--';
      var hazardPrefix = info.tier === 'gas'
        ? 'TOXIC GAS HAZARD'
        : (info.zone >= 3 ? 'CRITICAL FLOOD ALERT' : 'DANGER ALERT');

      dom.emergencyText.textContent =
        hazardPrefix + ' — Manhole #01 (' + state.liveNodeFeatureId + ' • ' + info.status + ') • Distance: ' +
        distLabel + ' | Gas: ' + gasLabel;
      dom.emergencyBanner.hidden = false;
      dom.workspace.classList.add('has-emergency');
    } else {
      dom.emergencyBanner.hidden = true;
      dom.workspace.classList.remove('has-emergency');
    }

    updateLiveMarkerVisuals();
    updateSafetyDock();
    updateSparkline();
    broadcastTelemetryToFrames();
  }

  // =========================================================================
  // Single-Source Live Firebase Polling (Every 2000ms in Shell)
  // =========================================================================
  function fetchLiveTelemetry() {
    fetch(LIVE_NODE_ENDPOINT, { method: 'GET', cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (data) {
        if (!data || typeof data !== 'object') throw new Error('Invalid telemetry payload');

        state.liveData = data;
        state.lastUpdatedAt = new Date();

        var dist = toFiniteNumber(data.distance, 0);
        var gas = toFiniteNumber(data.gas, 0);
        state.trendHistory.push({ dist: dist, gas: gas });
        if (state.trendHistory.length > 30) state.trendHistory.shift();

        var info = resolveZoneInfo(data);
        state.sessionLog.unshift({
          epochMs: state.lastUpdatedAt.getTime(),
          dateStr: formatIstDate(state.lastUpdatedAt),
          timeStr: formatIstTime(state.lastUpdatedAt),
          status: info.status,
          zone: info.zone,
          distance: dist,
          gas: gas
        });
        if (state.sessionLog.length > 200) state.sessionLog.pop();

        if (state.alertsLoadedOnce && state.alerts.length === 0) {
          dom.btnExportCsv.disabled = false;
        }

        setConnectionStatus('live');
        updateLiveAlertState();
      })
      .catch(function () {
        setConnectionStatus('offline');
        updateSafetyDock();
        broadcastTelemetryToFrames();
      });
  }

  // =========================================================================
  // Alert History Drawer, CSV Export & Printable Municipal Inspection Sheet
  // =========================================================================
  function normalizeAlertsPayload(payload) {
    if (!payload || typeof payload !== 'object') return [];

    var entries = Array.isArray(payload)
      ? payload.map(function (item, idx) { return { id: String(idx), record: item }; })
      : Object.keys(payload).map(function (key) { return { id: key, record: payload[key] }; });

    var normalized = [];
    for (var i = 0; i < entries.length; i++) {
      var rec = entries[i].record;
      if (!rec || typeof rec !== 'object') continue;

      var zone = toFiniteNumber(rec.zone, 0);
      var status = rec.status ? String(rec.status).trim().toUpperCase() : 'UNKNOWN';
      var isAlertTier = zone >= 1 || /WARN|CAUT|DANGER|CRIT|GAS/i.test(status);
      if (!isAlertTier) continue;

      var epochMs = parseTimestampToEpochMs(rec.timestamp);
      var dateObj = epochMs !== null ? new Date(epochMs) : null;

      normalized.push({
        id: entries[i].id,
        epochMs: epochMs !== null ? epochMs : 0,
        dateStr: dateObj ? formatIstDate(dateObj) : 'Unknown Date',
        timeStr: dateObj ? formatIstTime(dateObj) : 'Unknown Time',
        status: status,
        zone: zone,
        distance: toFiniteNumber(rec.distance, null),
        gas: toFiniteNumber(rec.gas, null)
      });
    }

    normalized.sort(function (a, b) { return b.epochMs - a.epochMs; });
    return normalized;
  }

  function updateAlertCountBadge() {
    var count = state.alerts.length;
    if (count > 0) {
      dom.alertCountBadge.textContent = count > 99 ? '99+' : String(count);
      dom.alertCountBadge.hidden = false;
    } else {
      dom.alertCountBadge.textContent = '0';
      dom.alertCountBadge.hidden = true;
    }
  }

  function renderAlertsList() {
    if (state.isLoadingAlerts) {
      dom.alertsList.innerHTML = '<div class="smc-alert-state-box">Loading alert history from Firebase...</div>';
      return;
    }

    if (!state.alertsLoadedOnce) {
      dom.alertsList.innerHTML = '<div class="smc-alert-state-box">Open this panel or click Refresh to fetch recorded threshold alerts.</div>';
      return;
    }

    if (state.alerts.length === 0) {
      dom.alertsSummary.textContent = '0 alerts recorded';
      dom.btnExportCsv.disabled = state.sessionLog.length === 0;
      dom.alertsList.innerHTML =
        '<div class="smc-alert-state-box">No Caution or Danger threshold alerts recorded in Firebase yet.<br><span style="font-size:11px;">Session telemetry readings can still be exported via CSV or printed.</span></div>';
      return;
    }

    dom.alertsSummary.textContent = state.alerts.length + (state.alerts.length === 1 ? ' alert recorded' : ' alerts recorded');
    dom.btnExportCsv.disabled = false;

    var html = '';
    for (var i = 0; i < state.alerts.length; i++) {
      var item = state.alerts[i];
      var isDanger = item.zone >= 2 || /DANGER|CRIT|GAS/i.test(item.status);
      var cardClass = isDanger ? 'smc-alert-card is-danger' : 'smc-alert-card';
      var badgeClass = isDanger ? 'zone-danger' : 'zone-warning';
      var distText = item.distance !== null ? item.distance.toFixed(1) + ' cm' : '--';
      var gasText = item.gas !== null ? String(Math.round(item.gas)) + ' ADC' : '--';

      html +=
        '<article class="' + cardClass + '">' +
          '<div class="smc-alert-card-top">' +
            '<span class="smc-safety-badge ' + badgeClass + '">' + escapeHtml(item.status) + '</span>' +
            '<span class="smc-alert-datetime">' + escapeHtml(item.dateStr + ' • ' + item.timeStr) + '</span>' +
          '</div>' +
          '<div class="smc-alert-card-metrics">' +
            '<div class="smc-alert-kv">' +
              '<span class="smc-alert-k">Zone</span>' +
              '<span class="smc-alert-v">Zone ' + escapeHtml(item.zone) + '</span>' +
            '</div>' +
            '<div class="smc-alert-kv">' +
              '<span class="smc-alert-k">Distance</span>' +
              '<span class="smc-alert-v">' + escapeHtml(distText) + '</span>' +
            '</div>' +
            '<div class="smc-alert-kv">' +
              '<span class="smc-alert-k">Gas</span>' +
              '<span class="smc-alert-v">' + escapeHtml(gasText) + '</span>' +
            '</div>' +
          '</div>' +
        '</article>';
    }

    dom.alertsList.innerHTML = html;
  }

  function fetchAlertHistory() {
    if (state.isLoadingAlerts) return;
    state.isLoadingAlerts = true;
    dom.btnRefreshAlerts.disabled = true;
    dom.alertsSummary.textContent = 'Syncing...';
    renderAlertsList();

    fetch(ALERT_HISTORY_ENDPOINT, { method: 'GET', cache: 'no-store' })
      .then(function (response) {
        if (!response.ok) throw new Error('HTTP ' + response.status);
        return response.json();
      })
      .then(function (payload) {
        state.alerts = normalizeAlertsPayload(payload);
        state.alertsLoadedOnce = true;
        state.isLoadingAlerts = false;
        dom.btnRefreshAlerts.disabled = false;
        updateAlertCountBadge();
        renderAlertsList();
      })
      .catch(function () {
        state.isLoadingAlerts = false;
        dom.btnRefreshAlerts.disabled = false;
        dom.alertsSummary.textContent = 'Offline';
        dom.btnExportCsv.disabled = state.sessionLog.length === 0;
        dom.alertsList.innerHTML =
          '<div class="smc-alert-state-box">Unable to reach Firebase alert archive. Check network connection and click Refresh.</div>';
      });
  }

  function openHistoryDrawer() {
    if (state.mobileSidebarOpen) setMobileSidebarOpen(false);
    state.drawerOpen = true;
    dom.historyDrawer.classList.add('is-open');
    dom.historyDrawer.setAttribute('aria-hidden', 'false');
    fetchAlertHistory();
  }

  function closeHistoryDrawer() {
    state.drawerOpen = false;
    dom.historyDrawer.classList.remove('is-open');
    dom.historyDrawer.setAttribute('aria-hidden', 'true');
  }

  function csvEscape(value) {
    var str = String(value == null ? '' : value);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function exportAlertsCsv() {
    var dataset = (state.alerts && state.alerts.length > 0) ? state.alerts : state.sessionLog;
    if (!dataset || dataset.length === 0) return;

    var rows = [['Date_IST', 'Time_IST', 'Node_ID', 'Status', 'Zone', 'Distance_cm', 'Gas_Raw_ADC']];
    for (var i = 0; i < dataset.length; i++) {
      var item = dataset[i];
      rows.push([
        item.dateStr,
        item.timeStr,
        'Manhole #01 (' + state.liveNodeFeatureId + ')',
        item.status,
        item.zone,
        item.distance !== null ? item.distance.toFixed(1) : '',
        item.gas !== null ? Math.round(item.gas) : ''
      ]);
    }

    var csvContent = rows.map(function (row) {
      return row.map(csvEscape).join(',');
    }).join('\r\n');

    var blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    var url = URL.createObjectURL(blob);
    var todayStamp = new Date().toISOString().slice(0, 10);

    var link = document.createElement('a');
    link.href = url;
    link.download = 'Smart_Manhole_Monitor_Inspection_Log_' + todayStamp + '.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function printInspectionReport() {
    if (!dom.printSheet) return;
    var now = new Date();
    var sync = getActiveSyncPayload();
    var dataset = (state.alerts && state.alerts.length > 0) ? state.alerts.slice(0, 30) : state.sessionLog.slice(0, 30);

    var rowsHtml = '';
    if (dataset.length === 0) {
      rowsHtml = '<tr><td colspan="5">No recorded threshold alerts or session readings available.</td></tr>';
    } else {
      for (var i = 0; i < dataset.length; i++) {
        var r = dataset[i];
        rowsHtml +=
          '<tr>' +
            '<td>' + escapeHtml(r.dateStr + ' ' + r.timeStr) + '</td>' +
            '<td>' + escapeHtml(r.status) + '</td>' +
            '<td>Zone ' + escapeHtml(r.zone) + '</td>' +
            '<td>' + escapeHtml(r.distance !== null ? r.distance.toFixed(1) + ' cm' : '--') + '</td>' +
            '<td>' + escapeHtml(r.gas !== null ? Math.round(r.gas) + ' ADC' : '--') + '</td>' +
          '</tr>';
      }
    }

    dom.printSheet.innerHTML =
      '<h1>Smart Manhole Monitor &mdash; Inspection Log (Avishkar 2026&ndash;27)</h1>' +
      '<p>IoT &amp; Web-GIS Based Smart Manhole and Toxic Gas Monitoring System for Worker Safety &bull; Category: Engineering &amp; Technology | Level: PG &bull; Generated: ' +
        escapeHtml(formatIstDate(now) + ' ' + formatIstTime(now) + ' IST') + '</p>' +
      '<div class="smc-print-meta">' +
        '<div class="smc-print-box"><strong>Inspected Node:</strong><br>' + escapeHtml(sync.nodeId) + '<br>' +
          escapeHtml(sync.coords[0].toFixed(5) + '° N, ' + sync.coords[1].toFixed(5) + '° E') + '</div>' +
        '<div class="smc-print-box"><strong>Bench Telemetry:</strong><br>Distance: ' +
          escapeHtml(sync.distanceCm.toFixed(1)) + ' cm<br>Gas: ' + escapeHtml(Math.round(sync.gasAdc)) + ' ADC (0&ndash;4095)</div>' +
        '<div class="smc-print-box"><strong>Worker Safety Clearance:</strong><br>' + escapeHtml(sync.alert.clearance) + '</div>' +
      '</div>' +
      '<table class="smc-print-table">' +
        '<thead><tr><th>Timestamp (IST)</th><th>Status</th><th>Safety Zone</th><th>Water Distance</th><th>Gas (ADC)</th></tr></thead>' +
        '<tbody>' + rowsHtml + '</tbody>' +
      '</table>' +
      '<p style="margin-top:14px;">Smart Manhole Monitor &mdash; Inspection Log (Avishkar 2026&ndash;27) &bull; Solapur Municipal Corporation (EPSG:3857)</p>';

    window.print();
  }

  // =========================================================================
  // System Specs Modal & Mobile Drawer Controls
  // =========================================================================
  function setSpecsModalOpen(open) {
    state.specsOpen = Boolean(open);
    if (dom.specsModal) {
      dom.specsModal.hidden = !state.specsOpen;
    }
  }

  function setMobileSidebarOpen(open) {
    state.mobileSidebarOpen = Boolean(open);
    dom.controlColumn.classList.toggle('is-mobile-open', state.mobileSidebarOpen);
    if (dom.mobileBackdrop) {
      dom.mobileBackdrop.hidden = !state.mobileSidebarOpen;
    }
    if (dom.mobileLayersBtn) {
      dom.mobileLayersBtn.setAttribute('aria-expanded', state.mobileSidebarOpen ? 'true' : 'false');
    }
  }

  function bindEvents() {
    dom.viewTabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        switchPlatformView(tab.getAttribute('data-view'));
      });
    });

    dom.btnLocate.addEventListener('click', locateLiveNode);
    dom.btnEmergencyLocate.addEventListener('click', locateLiveNode);

    dom.btnHistory.addEventListener('click', function () {
      if (state.drawerOpen) closeHistoryDrawer();
      else openHistoryDrawer();
    });

    if (dom.btnSpecs) {
      dom.btnSpecs.addEventListener('click', function () { setSpecsModalOpen(true); });
    }
    if (dom.btnCloseSpecs) {
      dom.btnCloseSpecs.addEventListener('click', function () { setSpecsModalOpen(false); });
    }
    if (dom.specsModal) {
      dom.specsModal.addEventListener('click', function (e) {
        if (e.target === dom.specsModal) setSpecsModalOpen(false);
      });
    }

    dom.btnCloseDrawer.addEventListener('click', closeHistoryDrawer);
    dom.btnRefreshAlerts.addEventListener('click', fetchAlertHistory);
    dom.btnExportCsv.addEventListener('click', exportAlertsCsv);
    if (dom.btnPrintReport) {
      dom.btnPrintReport.addEventListener('click', printInspectionReport);
    }

    if (dom.dockToggle && dom.safetyDock) {
      dom.dockToggle.addEventListener('click', function () {
        var collapsed = dom.safetyDock.classList.toggle('is-collapsed');
        dom.dockToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
      });
    }

    if (dom.columnToggle) {
      dom.columnToggle.addEventListener('click', function () {
        var collapsed = dom.controlColumn.classList.toggle('is-collapsed');
        dom.mapStage.classList.toggle('is-panel-collapsed', collapsed);
        dom.columnToggle.setAttribute('aria-expanded', collapsed ? 'false' : 'true');
        dom.columnToggle.title = collapsed ? 'Expand Control Panel' : 'Collapse Control Panel';
        dom.columnToggle.setAttribute('aria-label', dom.columnToggle.title);
      });
    }

    if (dom.mobileLayersBtn) {
      dom.mobileLayersBtn.addEventListener('click', function () {
        setMobileSidebarOpen(!state.mobileSidebarOpen);
      });
    }
    if (dom.mobileCloseSidebarBtn) {
      dom.mobileCloseSidebarBtn.addEventListener('click', function () { setMobileSidebarOpen(false); });
    }
    if (dom.mobileBackdrop) {
      dom.mobileBackdrop.addEventListener('click', function () { setMobileSidebarOpen(false); });
    }

    // Receive ready handshake from lazy-loaded child iframes
    window.addEventListener('message', function (event) {
      var msg = event.data;
      if (!msg || msg.source !== 'smc-iot-child') return;
      if (msg.type === 'SMC_CHILD_READY') {
        broadcastTelemetryToFrames();
        if (msg.view === 'simulator') {
          postToFrame(dom.frameSimulator, {
            source: 'smc-iot-shell',
            type: 'SMC_VISIBILITY',
            active: state.activeView === 'simulator'
          });
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        if (state.specsOpen) setSpecsModalOpen(false);
        if (state.drawerOpen) closeHistoryDrawer();
        if (state.mobileSidebarOpen) setMobileSidebarOpen(false);
      }
    });
  }

  function init() {
    // Collapse safety dock by default on smartphones to preserve map canvas
    if (window.innerWidth < 768 && dom.safetyDock && dom.dockToggle) {
      dom.safetyDock.classList.add('is-collapsed');
      dom.dockToggle.setAttribute('aria-expanded', 'false');
    }

    setupResponsiveMapHandling();
    initLayerCatalog();
    initCentralAndSimulatedNodes();
    bindEvents();
    updateSafetyDock();

    fetchLiveTelemetry();
    setInterval(fetchLiveTelemetry, LIVE_POLL_INTERVAL_MS);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
