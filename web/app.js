import { SakaiAddressMatcher } from './matcher.js';

const WARDS = ['堺区', '中区', '東区', '西区', '南区', '北区', '美原区'];
const WARD_COLORS = {
  '堺区': '#3b82f6',
  '中区': '#10b981',
  '東区': '#f59e0b',
  '西区': '#06b6d4',
  '南区': '#8b5cf6',
  '北区': '#ef4444',
  '美原区': '#ec4899',
};

const SAMPLE_ADDRESSES_CSV = `ID,名称,住所,カテゴリ,スコア値
S01,堺市役所付近,大阪府堺市堺区南瓦町3-1,行政,92
S02,浅香山エリア拠点,堺市堺区浅香山町2-5-1,調査点,78
S03,三宝エリア拠点,堺区神南辺町1丁1,調査点,64
S04,緑ヶ丘中町(神石小・街区号),堺区緑ヶ丘中町1丁1街区20号,住宅,85
S05,三国丘駅周辺,堺区向陵中町2丁4-10,商業,95
S06,深井駅周辺,中区深井沢町3290,商業,88
S07,深井清水町(道路GIS・東深井小),中区深井清水町3800,商業,91
S08,深井清水町(道路GIS・深井小),中区深井清水町1070,住宅,74
S09,陶器北(道路GIS・東陶器小),中区陶器北236,調査点,68
S10,福田(道路GIS・福田小),中区福田700,住宅,72
S11,深井北町(枝番・深井小),中区深井北町637-35,住宅,80
S12,深井北町(枝番・深井西小),中区深井北町637-34,住宅,77
S13,北野田駅周辺(高野線GIS),東区北野田79,商業,90
S14,白鷺エリアA(中百舌鳥中),東区白鷺町1丁5-2,住宅,83
S15,白鷺エリアB(東百舌鳥中),東区野尻町100,住宅,79
S16,丈六エリア(登美丘中),東区丈六40,住宅,71
S17,初芝エリア,東区日置荘西町2丁1-1,商業,84
S18,鳳駅周辺,西区鳳東町1丁20,商業,93
S19,鳳北町(浜寺東小側),西区鳳北町9丁520,住宅,76
S20,鳳北町(鳳小側),西区鳳北町9丁100,住宅,82
S21,浜寺公園エリア,西区浜寺公園町2丁,施設,89
S22,草部(道路GIS・福泉上小),西区草部1553,住宅,70
S23,草部(番地・福泉東小),西区草部956,住宅,75
S24,泉ケ丘エリア,南区茶山台1丁2-1,商業,94
S25,栂・美木多エリア,南区原山台2丁2-1,商業,86
S26,光明池エリア,南区新檜尾台2丁1-1,商業,88
S27,高倉台エリア,南区高倉台3丁5-1,住宅,73
S28,晴美台エリア,南区晴美台2丁1-1,住宅,69
S29,中百舌鳥駅周辺,北区中百舌鳥町2丁100,商業,97
S30,新金岡(新金岡東小),北区新金岡町1丁2街区,住宅,81
S31,新金岡(新金岡小),北区新金岡町1丁4街区,住宅,84
S32,金岡町(番地なし・仮割当デモ),北区金岡町,調査点,60
S33,長曽根町(道路GIS・東三国丘小),北区長曽根町1935,住宅,87
S34,美原区黒山(道路GIS・美原北小),美原区黒山706,行政,78
S35,美原区南余部(黒山小・美原西中),美原区南余部100,住宅,66`;

const BUILDER_METRICS = [
  { key: 'pop_total', label: '総人口', fmt: 'int', defaultOn: true },
  { key: 'age_0_5', label: '0-5歳', fmt: 'int', defaultOn: false },
  { key: 'age_6_11', label: '6-11歳', fmt: 'int', defaultOn: true },
  { key: 'age_12_14', label: '12-14歳', fmt: 'int', defaultOn: false },
  { key: 'age_15_64', label: '15-64歳', fmt: 'int', defaultOn: false },
  { key: 'age_65_plus', label: '65歳以上', fmt: 'int', defaultOn: false },
  { key: 'aging_rate', label: '高齢化率%', fmt: 'pct', defaultOn: true },
  { key: 'child_rate', label: '年少率%', fmt: 'pct', defaultOn: false },
  { key: 'future_ratio', label: '将来児童比%', fmt: 'pct', defaultOn: true },
  { key: 'area_km2', label: '面積km²', fmt: 'dec2', defaultOn: false },
  { key: 'density', label: '人口密度', fmt: 'int', defaultOn: false },
  { key: 'match_count', label: '突合件数', fmt: 'int', defaultOn: true },
  { key: 'match_rate', label: '人口1万人あたり', fmt: 'dec2', defaultOn: true },
];

const collator = new Intl.Collator('ja', { numeric: true, sensitivity: 'base' });
const fmtNum = (n) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('ja-JP'));
const fmtDec = (n, d = 1) => (n == null || Number.isNaN(Number(n)) ? '—' : Number(n).toLocaleString('ja-JP', { minimumFractionDigits: d, maximumFractionDigits: d }));

function escHtml(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function downloadCsv(filename, headers, rows) {
  const escapeCell = (v) => {
    const s = String(v ?? '');
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const r of rows) lines.push(r.map(escapeCell).join(','));
  const blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function parseDelimitedText(text) {
  const clean = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
  if (!clean) return { headers: [], rows: [] };
  const firstLine = clean.split('\n')[0];
  const delim = (firstLine.match(/\t/g) || []).length > (firstLine.match(/,/g) || []).length ? '\t' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') { cell += '"'; i++; }
        else inQuotes = false;
      } else cell += ch;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delim) {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\n') {
      row.push(cell.trim());
      if (row.some((c) => c !== '')) rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  row.push(cell.trim());
  if (row.some((c) => c !== '')) rows.push(row);
  if (rows.length === 0) return { headers: [], rows: [] };
  const firstLooksLikeAddr = rows[0].length === 1 && /(堺|区|町|丁|台|番|\d)/.test(rows[0][0]) && !/住所|address|所在地/i.test(rows[0][0]);
  return firstLooksLikeAddr ? { headers: ['住所'], rows } : { headers: rows[0], rows: rows.slice(1) };
}

function rampColor(t, palette) {
  const clamped = Math.max(0, Math.min(1, t));
  const idx = clamped * (palette.length - 1);
  const lo = Math.floor(idx);
  const hi = Math.min(palette.length - 1, lo + 1);
  const f = idx - lo;
  const c1 = palette[lo];
  const c2 = palette[hi];
  return `rgb(${Math.round(c1[0] + (c2[0] - c1[0]) * f)}, ${Math.round(c1[1] + (c2[1] - c1[1]) * f)}, ${Math.round(c1[2] + (c2[2] - c1[2]) * f)})`;
}

const PALETTES = {
  blue: [[239, 246, 255], [191, 219, 254], [96, 165, 250], [37, 99, 235], [30, 58, 138]],
  teal: [[240, 253, 250], [153, 246, 228], [45, 212, 191], [13, 148, 136], [19, 78, 74]],
  amber: [[255, 251, 235], [253, 230, 138], [251, 191, 36], [217, 119, 6], [120, 53, 15]],
  rose: [[255, 241, 242], [254, 205, 211], [251, 113, 133], [225, 29, 72], [136, 19, 55]],
  violet: [[245, 243, 255], [221, 214, 254], [167, 139, 250], [124, 58, 237], [76, 29, 149]],
};

function statusBadgeHtml(status) {
  switch (status) {
    case 'MATCHED': return '<span class="pill pill-ok">確定</span>';
    case 'MATCHED_BANCHI': return '<span class="pill pill-banchi">番地確定</span>';
    case 'MATCHED_GEO': return '<span class="pill pill-geo">GIS境界確定</span>';
    case 'PROVISIONAL': return '<span class="pill pill-prov">仮割当</span>';
    case 'NEEDS_REVIEW': return '<span class="pill pill-warn">要確認</span>';
    default: return '<span class="pill pill-err">未一致</span>';
  }
}

class SakaiApp {
  constructor(bundle) {
    this.bundle = bundle;
    this.matcher = new SakaiAddressMatcher(bundle);

    // Map state
    this.activeTab = 'map';
    this.layerType = 'elementary';
    this.metric = 'ward';
    this.selectedWard = 'ALL';
    this.selectedId = null;
    this.showWards = true;
    this.showRailways = true;
    this.showSchools = true;
    this.showLabels = true;
    this.showMatchedPins = true;

    // Database state
    this.dbView = 'elementary';
    this.dbWard = 'ALL';
    this.dbQuery = '';

    // Batch match state
    this.provisionalMode = true;
    this.batchRaw = null;
    this.batchAddrCol = 0;
    this.batchResults = [];
    this.batchCountsElem = new Map();
    this.batchCountsJhs = new Map();
    this.batchSubTab = 'detail';

    // Free statistical builder state
    this.aggUnit = 'elementary'; // elementary | junior_high | ward
    this.builderWard = 'ALL';
    this.builderPivotCol = '';
    this.builderNumCol = '';
    this.builderNumFn = 'sum';
    this.builderMetrics = new Set(BUILDER_METRICS.filter((m) => m.defaultOn).map((m) => m.key));
    this.customMapValues = new Map(); // schoolName -> numeric value for map choropleth
    this.customMapLabel = 'カスタム集計値';

    // Analytics state
    this.rankMetric = 'pop_total';
    this.rankOrder = 'desc';
    this.compareIds = [];

    // Projection
    const [minLng, minLat, maxLng, maxLat] = bundle.meta.bounds;
    this.cosLat = Math.cos((34.55 * Math.PI) / 180);
    const padX = (maxLng - minLng) * 0.06;
    const padY = (maxLat - minLat) * 0.06;
    this.projMinX = (minLng - padX) * this.cosLat;
    this.projMaxX = (maxLng + padX) * this.cosLat;
    this.projMinY = minLat - padY;
    this.projMaxY = maxLat + padY;
    this.svgW = 1000;
    this.svgH = Math.round(((this.projMaxY - this.projMinY) / (this.projMaxX - this.projMinX)) * this.svgW);

    // ViewBox & pointer/pinch state
    this.vb = { x: 0, y: 0, w: this.svgW, h: this.svgH };
    this.activePointers = new Map();
    this.pinchStartDist = null;
    this.pinchStartVb = null;
    this.isDragging = false;
    this.dragMoved = false;
    this.capturedPointerId = null;
    this.dragStart = null;
    this.quickPin = null;

    // Lookups
    this.elemById = new Map(bundle.elementary.map((f) => [f.properties.id, f]));
    this.elemByName = new Map(bundle.elementary.map((f) => [f.properties.name, f]));
    this.jhsById = new Map(bundle.junior_high.map((f) => [f.properties.id, f]));
    this.jhsByName = new Map(bundle.junior_high.map((f) => [f.properties.name, f]));

    this.compareIds = ['浅香山小学校', '深井小学校', '白鷺小学校', '鳳小学校', '中百舌鳥小学校']
      .map((n) => this.elemByName.get(n)?.properties.id)
      .filter(Boolean);
  }

  project(lng, lat) {
    const x = ((lng * this.cosLat - this.projMinX) / (this.projMaxX - this.projMinX)) * this.svgW;
    const y = ((this.projMaxY - lat) / (this.projMaxY - this.projMinY)) * this.svgH;
    return [x, y];
  }

  geomToSvgPath(geometry) {
    const ringsToPath = (rings) =>
      rings.map((ring) => {
        let d = '';
        for (let i = 0; i < ring.length; i++) {
          const [x, y] = this.project(ring[i][0], ring[i][1]);
          d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        }
        return d + 'Z';
      }).join('');
    if (geometry.type === 'Polygon') return ringsToPath(geometry.coordinates);
    if (geometry.type === 'MultiPolygon') return geometry.coordinates.map(ringsToPath).join('');
    return '';
  }

  getFeatureBounds(feature) {
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    const visit = (coords) => {
      if (typeof coords[0] === 'number') {
        const [x, y] = this.project(coords[0], coords[1]);
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      } else {
        for (const c of coords) visit(c);
      }
    };
    visit(feature.geometry.coordinates);
    return { minX, minY, maxX, maxY };
  }

  init() {
    this.bindHeaderAndTabs();
    this.bindMapControls();
    this.bindDatabaseControls();
    this.bindMatcherControls();
    this.bindAnalyticsControls();
    this.setupDialogFallbacks();

    const totalPop = this.bundle.elementary.reduce((s, f) => s + f.properties.pop_total, 0);
    document.getElementById('hdr-pop').textContent = `${fmtNum(totalPop)}人`;
    document.getElementById('hdr-schools').textContent = `小${this.bundle.elementary.length} / 中${this.bundle.junior_high.length}`;

    this.renderMap();
    this.renderInspector();
    this.renderDatabaseTable();
    this.renderAnalytics();
  }

  /* ===================== TABS & HEADER ===================== */
  bindHeaderAndTabs() {
    const tabs = [...document.querySelectorAll('.tab-btn')];
    const panels = [...document.querySelectorAll('[role="tabpanel"]')];

    const activate = (tabId) => {
      this.activeTab = tabId;
      for (const t of tabs) {
        const isSel = t.dataset.tab === tabId;
        t.setAttribute('aria-selected', String(isSel));
        t.toggleAttribute('focusgroupstart', isSel);
      }
      for (const p of panels) {
        const isSel = p.dataset.panel === tabId;
        if (isSel) {
          p.removeAttribute('hidden');
          p.setAttribute('tabindex', '0');
        } else {
          p.setAttribute('hidden', 'until-found');
          p.removeAttribute('tabindex');
        }
      }
      if (tabId === 'analytics') this.renderAnalytics();
    };
    this.activateTab = activate;

    tabs.forEach((btn, idx) => {
      btn.addEventListener('click', () => activate(btn.dataset.tab));
      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
          tabs[next].focus();
          activate(tabs[next].dataset.tab);
        }
      });
    });

    panels.forEach((p) => p.addEventListener('beforematch', () => activate(p.dataset.panel)));

    const themeBtn = document.getElementById('btn-theme');
    const themeLabel = document.getElementById('theme-label');
    themeBtn.addEventListener('click', () => {
      const cur = document.documentElement.getAttribute('data-theme');
      const isDark = cur === 'dark' || (!cur && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.setAttribute('data-theme', isDark ? 'light' : 'dark');
      themeLabel.textContent = isDark ? 'ダーク' : 'ライト';
    });

    const dlg = document.getElementById('dialog-sources');
    document.getElementById('btn-sources').addEventListener('click', () => { if (!dlg.open) dlg.showModal(); });
    document.getElementById('btn-close-sources').addEventListener('click', () => dlg.close());
  }

  setupDialogFallbacks() {
    if (!('closedBy' in HTMLDialogElement.prototype)) {
      const outside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => { pressedOutside = outside(e, dialog); });
        dialog.addEventListener('pointerup', (e) => { if (pressedOutside && outside(e, dialog)) dialog.close(); });
      }
    }
  }

  /* ===================== MAP VIEW ===================== */
  bindMapControls() {
    const sidebar = document.getElementById('map-sidebar');
    const backdrop = document.getElementById('map-drawer-backdrop');
    const setDrawer = (open) => {
      sidebar.classList.toggle('open', open);
      backdrop.classList.toggle('open', open);
    };
    document.getElementById('btn-open-drawer')?.addEventListener('click', () => setDrawer(true));
    document.getElementById('btn-close-drawer')?.addEventListener('click', () => setDrawer(false));
    backdrop?.addEventListener('click', () => setDrawer(false));

    const switchLayer = (type) => {
      this.layerType = type;
      this.selectedId = null;
      document.querySelectorAll('[data-layer-type]').forEach((b) => b.classList.toggle('active', b.dataset.layerType === type));
      document.querySelectorAll('[data-mobile-layer]').forEach((b) => b.classList.toggle('btn-active', b.dataset.mobileLayer === type));
      this.renderMap();
      this.renderInspector();
    };
    this.switchLayer = switchLayer;

    document.querySelectorAll('[data-layer-type]').forEach((btn) => btn.addEventListener('click', () => switchLayer(btn.dataset.layerType)));
    document.querySelectorAll('[data-mobile-layer]').forEach((btn) => btn.addEventListener('click', () => switchLayer(btn.dataset.mobileLayer)));

    const metricSel = document.getElementById('map-metric');
    metricSel.addEventListener('change', () => {
      this.metric = metricSel.value;
      this.renderMap();
    });

    const wardBox = document.getElementById('map-ward-chips');
    wardBox.innerHTML = `<button type="button" class="chip active" data-ward="ALL">全域</button>` +
      WARDS.map((w) => `<button type="button" class="chip" data-ward="${w}"><span class="chip-dot" style="background:${WARD_COLORS[w]}"></span>${w}</button>`).join('');

    wardBox.addEventListener('click', (e) => {
      const btn = e.target.closest('.chip');
      if (!btn) return;
      this.selectedWard = btn.dataset.ward;
      wardBox.querySelectorAll('.chip').forEach((c) => c.classList.toggle('active', c === btn));
      if (this.selectedWard === 'ALL') this.resetZoom();
      else {
        const wf = this.bundle.wards.find((f) => f.properties.ward === this.selectedWard);
        if (wf) this.zoomToFeature(wf, 1.35);
      }
      setDrawer(false);
      this.renderMap();
    });

    const bindChk = (id, key) => {
      const el = document.getElementById(id);
      el.addEventListener('change', () => { this[key] = el.checked; this.renderMap(); });
    };
    bindChk('chk-wards', 'showWards');
    bindChk('chk-railways', 'showRailways');
    bindChk('chk-schools', 'showSchools');
    bindChk('chk-labels', 'showLabels');
    bindChk('chk-matched-pins', 'showMatchedPins');

    const qForm = document.getElementById('map-quick-search-form');
    const qInput = document.getElementById('map-quick-search');
    const qRes = document.getElementById('map-quick-result');
    qForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const val = qInput.value.trim();
      if (!val) { qRes.innerHTML = ''; this.quickPin = null; this.renderMap(); return; }

      const normQ = val.replace(/小$/, '小学校').replace(/中$/, '中学校');
      const findSchool = (list) =>
        list.find((f) => f.properties.name === normQ || f.properties.name === val) ||
        list.find((f) => f.properties.name.startsWith(val) || f.properties.name.startsWith(normQ)) ||
        list.find((f) => f.properties.name.includes(val));
      const byElem = findSchool(this.bundle.elementary);
      const byJhs = findSchool(this.bundle.junior_high);
      if ((val.includes('小') || val.includes('中')) && (byElem || byJhs)) {
        if (val.includes('中') && byJhs) {
          this.focusDistrict('junior_high', byJhs.properties.id);
          qRes.innerHTML = `<div class="rule-item"><strong>${escHtml(byJhs.properties.name)}</strong>（${escHtml(byJhs.properties.ward)}）にフォーカスしました</div>`;
          setDrawer(false);
          return;
        }
        if (byElem) {
          this.focusDistrict('elementary', byElem.properties.id);
          qRes.innerHTML = `<div class="rule-item"><strong>${escHtml(byElem.properties.name)}</strong>（${escHtml(byElem.properties.ward)}）にフォーカスしました</div>`;
          setDrawer(false);
          return;
        }
      }

      const m = this.matcher.match(val, { provisional: this.provisionalMode });
      if (m.status === 'UNMATCHED') {
        qRes.innerHTML = `<div class="rule-item"><span class="pill pill-err">未一致</span> ${escHtml(m.reason)}</div>`;
        this.quickPin = null;
        this.renderMap();
        return;
      }
      qRes.innerHTML = `
        <div class="rule-item">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:4px;">
            <strong>${escHtml(m.ward)} ${escHtml(m.town)}</strong>
            ${statusBadgeHtml(m.status)}
          </div>
          <div>小学校区：<strong>${escHtml(m.elementaryCandidates.join(' / '))}</strong></div>
          <div>中学校区：<strong>${escHtml(m.juniorHighCandidates.join(' / '))}</strong></div>
          <div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${escHtml(m.reason)}</div>
        </div>`;

      if (m.coord) this.quickPin = { lng: m.coord[0], lat: m.coord[1], label: `${m.ward}${m.town}` };
      const targetFeat = this.layerType === 'elementary'
        ? this.elemByName.get(m.elementary)
        : this.jhsByName.get(m.juniorHigh);
      if (targetFeat) {
        this.selectedId = targetFeat.properties.id;
        this.zoomToFeature(targetFeat, 2.5);
        setDrawer(false);
        this.renderMap();
        this.renderInspector();
      }
    });

    // Zoom, Pan & 2-Finger Touch Pinch on SVG
    const svg = document.getElementById('sakai-map-svg');
    document.getElementById('btn-zoom-in').addEventListener('click', () => this.zoomBy(0.72));
    document.getElementById('btn-zoom-out').addEventListener('click', () => this.zoomBy(1.38));
    document.getElementById('btn-zoom-reset').addEventListener('click', () => this.resetZoom());

    svg.addEventListener('wheel', (e) => {
      e.preventDefault();
      const rect = svg.getBoundingClientRect();
      this.zoomBy(e.deltaY < 0 ? 0.84 : 1.19, (e.clientX - rect.left) / rect.width, (e.clientY - rect.top) / rect.height);
    }, { passive: false });

    svg.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.activePointers.size === 2) {
        const pts = [...this.activePointers.values()];
        this.pinchStartDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        this.pinchStartVb = { ...this.vb };
        this.isDragging = false;
        this.dragMoved = true;
        return;
      }
      this.isDragging = true;
      this.dragMoved = false;
      this.capturedPointerId = null;
      this.dragStart = { x: e.clientX, y: e.clientY, vbx: this.vb.x, vby: this.vb.y };
    });

    svg.addEventListener('pointermove', (e) => {
      if (this.activePointers.has(e.pointerId)) {
        this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (this.activePointers.size === 2 && this.pinchStartDist && this.pinchStartVb) {
        const pts = [...this.activePointers.values()];
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (dist > 10) {
          const factor = this.pinchStartDist / dist;
          const newW = Math.max(this.svgW * 0.08, Math.min(this.svgW * 1.4, this.pinchStartVb.w * factor));
          const newH = (newW / this.svgW) * this.svgH;
          this.vb.x = this.pinchStartVb.x + (this.pinchStartVb.w - newW) * 0.5;
          this.vb.y = this.pinchStartVb.y + (this.pinchStartVb.h - newH) * 0.5;
          this.vb.w = newW;
          this.vb.h = newH;
          this.applyViewBox();
        }
        return;
      }
      if (!this.isDragging || !this.dragStart) return;
      const dx = e.clientX - this.dragStart.x;
      const dy = e.clientY - this.dragStart.y;
      if (!this.dragMoved && Math.hypot(dx, dy) > 4) {
        this.dragMoved = true;
        this.capturedPointerId = e.pointerId;
        svg.classList.add('dragging');
        try { svg.setPointerCapture(e.pointerId); } catch {}
      }
      if (!this.dragMoved) return;
      const rect = svg.getBoundingClientRect();
      const scale = Math.max(this.vb.w / rect.width, this.vb.h / rect.height);
      this.vb.x = this.dragStart.vbx - dx * scale;
      this.vb.y = this.dragStart.vby - dy * scale;
      this.applyViewBox();
    });

    const endDrag = (e) => {
      this.activePointers.delete(e.pointerId);
      if (this.activePointers.size < 2) {
        this.pinchStartDist = null;
        this.pinchStartVb = null;
      }
      if (!this.isDragging) return;
      this.isDragging = false;
      svg.classList.remove('dragging');
      if (this.capturedPointerId != null) {
        try { svg.releasePointerCapture(this.capturedPointerId); } catch {}
        this.capturedPointerId = null;
      }
    };
    svg.addEventListener('pointerup', endDrag);
    svg.addEventListener('pointercancel', endDrag);
  }

  applyViewBox() {
    const svg = document.getElementById('sakai-map-svg');
    svg.setAttribute('viewBox', `${this.vb.x.toFixed(1)} ${this.vb.y.toFixed(1)} ${this.vb.w.toFixed(1)} ${this.vb.h.toFixed(1)}`);
  }

  zoomBy(factor, rx = 0.5, ry = 0.5) {
    const newW = Math.max(this.svgW * 0.08, Math.min(this.svgW * 1.4, this.vb.w * factor));
    const newH = (newW / this.svgW) * this.svgH;
    this.vb.x += (this.vb.w - newW) * rx;
    this.vb.y += (this.vb.h - newH) * ry;
    this.vb.w = newW;
    this.vb.h = newH;
    this.applyViewBox();
  }

  resetZoom() {
    this.vb = { x: 0, y: 0, w: this.svgW, h: this.svgH };
    this.applyViewBox();
  }

  zoomToFeature(feature, padFactor = 2.0) {
    const b = this.getFeatureBounds(feature);
    const bw = Math.max(40, (b.maxX - b.minX) * padFactor);
    const bh = Math.max(40, (b.maxY - b.minY) * padFactor);
    const aspect = this.svgW / this.svgH;
    let w = bw, h = bh;
    if (w / h > aspect) h = w / aspect;
    else w = h * aspect;
    w = Math.min(this.svgW, w);
    h = Math.min(this.svgH, h);
    this.vb = { x: (b.minX + b.maxX) / 2 - w / 2, y: (b.minY + b.maxY) / 2 - h / 2, w, h };
    this.applyViewBox();
  }

  focusDistrict(type, id) {
    this.activateTab('map');
    if (this.layerType !== type) {
      this.layerType = type;
      document.querySelectorAll('[data-layer-type]').forEach((b) => b.classList.toggle('active', b.dataset.layerType === type));
      document.querySelectorAll('[data-mobile-layer]').forEach((b) => b.classList.toggle('btn-active', b.dataset.mobileLayer === type));
    }
    this.selectedWard = 'ALL';
    document.querySelectorAll('#map-ward-chips .chip').forEach((c) => c.classList.toggle('active', c.dataset.ward === 'ALL'));
    this.selectedId = id;
    const feat = type === 'elementary' ? this.elemById.get(id) : this.jhsById.get(id);
    if (feat) this.zoomToFeature(feat, 2.4);
    this.renderMap();
    this.renderInspector();
  }

  getMetricValue(props) {
    const counts = this.layerType === 'elementary' ? this.batchCountsElem : this.batchCountsJhs;
    if (this.metric === 'match_count') return counts.get(props.name) || 0;
    if (this.metric === 'match_rate') {
      const c = counts.get(props.name) || 0;
      return props.pop_total > 0 ? (c / props.pop_total) * 10000 : 0;
    }
    if (this.metric === 'custom_value') {
      return this.customMapValues.get(props.name) || 0;
    }
    return props[this.metric] ?? 0;
  }

  renderMap() {
    const svg = document.getElementById('sakai-map-svg');
    const features = this.layerType === 'elementary' ? this.bundle.elementary : this.bundle.junior_high;
    const tooltip = document.getElementById('map-tooltip');

    let minVal = Infinity, maxVal = -Infinity;
    if (this.metric !== 'ward') {
      for (const f of features) {
        const v = this.getMetricValue(f.properties);
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
      if (!Number.isFinite(minVal)) { minVal = 0; maxVal = 1; }
      if (maxVal === minVal) maxVal = minVal + 1;
    }

    const paletteKey = {
      pop_total: 'blue', age_6_11: 'teal', age_0_5: 'teal',
      aging_rate: 'rose', density: 'amber',
      match_count: 'violet', match_rate: 'violet', custom_value: 'teal',
    }[this.metric] || 'blue';
    const pal = PALETTES[paletteKey];

    let html = '<g id="layer-districts">';
    for (const f of features) {
      const p = f.properties;
      const d = this.geomToSvgPath(f.geometry);
      let fill = '#cbd5e1', fillOpacity = 0.85;
      if (this.metric === 'ward') {
        fill = WARD_COLORS[p.ward] || '#94a3b8';
        fillOpacity = 0.42;
      } else {
        const v = this.getMetricValue(p);
        const t = (v - minVal) / (maxVal - minVal);
        fill = ((this.metric.startsWith('match_') || this.metric === 'custom_value') && v === 0) ? '#e2e8f0' : rampColor(t, pal);
        fillOpacity = 0.88;
      }
      const dimmed = this.selectedWard !== 'ALL' && p.ward !== this.selectedWard;
      const selected = this.selectedId === p.id;
      html += `<path class="district-path${dimmed ? ' dimmed' : ''}${selected ? ' selected' : ''}" data-id="${p.id}" d="${d}" fill="${fill}" fill-opacity="${fillOpacity}" stroke-width="1"></path>`;
    }
    html += '</g>';

    if (this.showWards) {
      html += '<g id="layer-wards">';
      for (const wf of this.bundle.wards) html += `<path class="ward-outline" d="${this.geomToSvgPath(wf.geometry)}"></path>`;
      html += '</g>';
    }

    if (this.showRailways) {
      html += '<g id="layer-railways">';
      for (const ln of this.bundle.railways.lines) {
        let d = '';
        for (let i = 0; i < ln.coords.length; i++) {
          const [x, y] = this.project(ln.coords[i][0], ln.coords[i][1]);
          d += `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
        }
        html += `<path class="rail-line" d="${d}"></path>`;
      }
      for (const st of this.bundle.railways.stations) {
        const [x, y] = this.project(st.lng, st.lat);
        html += `<circle class="station-dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" style="pointer-events:none;"></circle>`;
        html += `<text x="${(x + 4).toFixed(1)}" y="${(y + 2).toFixed(1)}" fill="var(--text)" font-size="7.5" font-weight="600" style="pointer-events:none;paint-order:stroke;stroke:var(--surface);stroke-width:2px;opacity:0.84;">${escHtml(st.name)}</text>`;
      }
      html += '</g>';
    }

    if (this.showSchools) {
      html += '<g id="layer-schools" style="pointer-events:none;">';
      const pinColor = this.layerType === 'elementary' ? '#1d4ed8' : '#0f766e';
      for (const f of features) {
        const p = f.properties;
        if (this.selectedWard !== 'ALL' && p.ward !== this.selectedWard) continue;
        const [x, y] = this.project(p.lng, p.lat);
        html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.1" fill="${pinColor}" stroke="#ffffff" stroke-width="1.2"></circle>`;
      }
      html += '</g>';
    }

    if (this.showLabels) {
      html += '<g id="layer-labels" style="pointer-events:none;">';
      for (const f of features) {
        const p = f.properties;
        if (this.selectedWard !== 'ALL' && p.ward !== this.selectedWard) continue;
        const [x, y] = this.project(p.centroid[0], p.centroid[1]);
        const shortName = p.name.replace(/小学校$/, '小').replace(/中学校$/, '中');
        const fs = this.layerType === 'elementary' ? 8.5 : 10.5;
        html += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="var(--text)" font-size="${fs}" font-weight="700" style="paint-order:stroke;stroke:var(--surface);stroke-width:2.5px;">${escHtml(shortName)}</text>`;
      }
      html += '</g>';
    }

    if (this.showMatchedPins && this.batchResults.length > 0) {
      html += '<g id="layer-matched-pins" style="pointer-events:none;">';
      const byCoord = new Map();
      for (const item of this.batchResults) {
        if (!item.match.coord || !this._isCountableMatch(item.match)) continue;
        const key = `${item.match.coord[0]},${item.match.coord[1]}`;
        byCoord.set(key, { coord: item.match.coord, count: (byCoord.get(key)?.count || 0) + 1 });
      }
      for (const { coord, count } of byCoord.values()) {
        const [x, y] = this.project(coord[0], coord[1]);
        const r = Math.min(11, 3.8 + Math.sqrt(count) * 1.8);
        html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${r.toFixed(1)}" fill="#e11d48" fill-opacity="0.82" stroke="#ffffff" stroke-width="1.4"></circle>`;
        if (count > 1) {
          html += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" dominant-baseline="central" fill="#ffffff" font-size="7.5" font-weight="800">${count}</text>`;
        }
      }
      html += '</g>';
    }

    if (this.quickPin) {
      const [x, y] = this.project(this.quickPin.lng, this.quickPin.lat);
      html += `<g style="pointer-events:none;">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="7" fill="#f59e0b" fill-opacity="0.35"></circle>
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#d97706" stroke="#ffffff" stroke-width="1.5"></circle>
      </g>`;
    }

    svg.innerHTML = html;
    this.applyViewBox();

    const mapById = this.layerType === 'elementary' ? this.elemById : this.jhsById;
    const stageRect = () => document.querySelector('.map-stage').getBoundingClientRect();

    svg.querySelectorAll('.district-path').forEach((pathEl) => {
      const feat = mapById.get(pathEl.dataset.id);
      if (!feat) return;
      const p = feat.properties;

      pathEl.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch') return;
        const mc = (this.layerType === 'elementary' ? this.batchCountsElem : this.batchCountsJhs).get(p.name) || 0;
        const cv = this.customMapValues.get(p.name);
        tooltip.innerHTML = `
          <div class="map-tooltip-title">${escHtml(p.name)} <span style="font-weight:500;opacity:0.8;">(${escHtml(p.ward)})</span></div>
          <div class="map-tooltip-grid">
            <span>総人口</span><strong>${fmtNum(p.pop_total)}人</strong>
            <span>小学生世代(6-11歳)</span><strong>${fmtNum(p.age_6_11)}人</strong>
            <span>高齢化率</span><strong>${fmtDec(p.aging_rate)}%</strong>
            <span>${this.layerType === 'elementary' ? '進学先中学' : '所属小学校'}</span><strong>${escHtml(this.layerType === 'elementary' ? p.jhs_str : p.elem_count + '校')}</strong>
            ${this.batchResults.length > 0 ? `<span>突合件数</span><strong>${fmtNum(mc)}件</strong>` : ''}
            ${this.metric === 'custom_value' && cv != null ? `<span>${escHtml(this.customMapLabel)}</span><strong>${fmtDec(cv, 1)}</strong>` : ''}
          </div>`;
        tooltip.classList.add('visible');
      });

      pathEl.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch') return;
        const r = stageRect();
        let left = e.clientX - r.left + 14;
        let top = e.clientY - r.top + 14;
        if (left + 265 > r.width) left = Math.max(8, e.clientX - r.left - 270);
        if (top + 160 > r.height) top = Math.max(8, e.clientY - r.top - 160);
        tooltip.style.left = `${left}px`;
        tooltip.style.top = `${top}px`;
      });

      pathEl.addEventListener('pointerleave', () => tooltip.classList.remove('visible'));

      pathEl.addEventListener('click', () => {
        if (this.dragMoved) return;
        this.selectedId = p.id;
        this.renderMap();
        this.renderInspector();
        if (window.innerWidth <= 760) {
          document.getElementById('map-inspector')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });

    this.renderLegend(minVal, maxVal, pal);
  }

  renderLegend(minVal, maxVal, pal) {
    const el = document.getElementById('map-legend');
    const metricLabels = {
      ward: '行政区（7区色分け）',
      pop_total: '総人口（令和8年10月末）',
      age_6_11: '小学生世代人口（6〜11歳）',
      age_0_5: '未就学児人口（0〜5歳）',
      aging_rate: '高齢化率（65歳以上％）',
      density: '人口密度（人/km²）',
      match_count: '突合データ件数（件）',
      match_rate: '突合率（人口1万人あたり）',
      custom_value: this.customMapLabel,
    };

    if (this.metric === 'ward') {
      el.innerHTML = `<div class="legend-title">${metricLabels.ward}</div>` +
        `<div style="display:flex;flex-wrap:wrap;gap:5px 9px;">` +
        WARDS.map((w) => `<span style="display:inline-flex;align-items:center;gap:4px;"><span class="chip-dot" style="background:${WARD_COLORS[w]};opacity:0.75;"></span>${w}</span>`).join('') +
        `</div>`;
      return;
    }

    const grad = `linear-gradient(to right, ${pal.map((c) => `rgb(${c[0]},${c[1]},${c[2]})`).join(', ')})`;
    const fmt = (v) => this.metric === 'aging_rate' ? `${fmtDec(v)}%`
      : ((this.metric === 'match_rate' || this.metric === 'custom_value') ? `${fmtDec(v, 1)}` : fmtNum(Math.round(v)));

    el.innerHTML = `
      <div class="legend-title">${escHtml(metricLabels[this.metric])}</div>
      <div class="legend-bar" style="background:${grad};"></div>
      <div class="legend-ticks">
        <span>${fmt(minVal)}</span>
        <span>${fmt((minVal + maxVal) / 2)}</span>
        <span>${fmt(maxVal)}</span>
      </div>`;
  }

  renderInspector() {
    const box = document.getElementById('map-inspector');
    if (!this.selectedId) {
      const totalPop = this.bundle.elementary.reduce((s, f) => s + f.properties.pop_total, 0);
      const totalKids = this.bundle.elementary.reduce((s, f) => s + f.properties.age_6_11, 0);
      const totalPre = this.bundle.elementary.reduce((s, f) => s + f.properties.age_0_5, 0);
      const totalSen = this.bundle.elementary.reduce((s, f) => s + f.properties.age_65_plus, 0);
      box.innerHTML = `
        <div class="inspector-empty">
          <div style="font-weight:700;color:var(--text);margin-bottom:4px;">地図上の学区をクリック／タップ</div>
          <div style="font-size:12px;">小学校区（92区）または中学校区（43区）を選択すると、人口統計・年齢構成・進学関係・公式町丁ルールを表示します。</div>
        </div>
        <div class="sidebar-section">
          <div class="section-label">堺市全域サマリー（令和8年10月末）</div>
          <div class="kpi-mini-grid">
            <div class="kpi-mini"><div class="kpi-mini-label">総人口</div><div class="kpi-mini-val">${fmtNum(totalPop)}人</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">学区数</div><div class="kpi-mini-val">小92 / 中43</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">小学生世代(6-11歳)</div><div class="kpi-mini-val">${fmtNum(totalKids)}人</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">未就学児(0-5歳)</div><div class="kpi-mini-val">${fmtNum(totalPre)}人</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">高齢化率(65歳+)</div><div class="kpi-mini-val">${fmtDec((totalSen / totalPop) * 100)}%</div></div>
            <div class="kpi-mini"><div class="kpi-mini-label">突合済データ</div><div class="kpi-mini-val">${fmtNum(this.batchResults.length)}件</div></div>
          </div>
        </div>`;
      return;
    }

    const feat = this.layerType === 'elementary' ? this.elemById.get(this.selectedId) : this.jhsById.get(this.selectedId);
    if (!feat) return;
    const p = feat.properties;
    const isElem = this.layerType === 'elementary';
    const matchCnt = (isElem ? this.batchCountsElem : this.batchCountsJhs).get(p.name) || 0;
    const tot = Math.max(1, p.pop_total);
    const pct = (v) => ((v / tot) * 100).toFixed(1);

    const ageSegments = [
      { label: '0〜5歳（未就学）', val: p.age_0_5, color: '#06b6d4' },
      { label: '6〜11歳（小学生）', val: p.age_6_11, color: '#2563eb' },
      { label: '12〜14歳（中学生）', val: p.age_12_14, color: '#7c3aed' },
      { label: '15〜64歳（生産年齢）', val: p.age_15_64, color: '#64748b' },
      { label: '65歳以上（高齢者）', val: p.age_65_plus, color: '#e11d48' },
    ];

    const linksHtml = isElem
      ? `<div class="sidebar-section">
          <div class="section-label">進学先中学校区 ${p.jhs_split ? '（区域により分割）' : ''}</div>
          <div>${p.jhs_notes.map((j) => {
            const jf = this.jhsByName.get(j.jhs);
            return `<button type="button" class="link-pill" data-jump-type="junior_high" data-jump-id="${jf?.properties.id || ''}">${escHtml(j.jhs)} ↗</button>` +
              (j.note ? `<div class="rule-note" style="margin-bottom:4px;">${escHtml(j.note)}</div>` : '');
          }).join('')}</div>
        </div>`
      : `<div class="sidebar-section">
          <div class="section-label">所属小学校区（${p.elem_count}校）</div>
          <div>${p.elem_notes.map((e) => {
            const ef = this.elemByName.get(e.elem);
            return `<button type="button" class="link-pill" data-jump-type="elementary" data-jump-id="${ef?.properties.id || ''}">${escHtml(e.elem)} ↗</button>` +
              (e.note ? `<div class="rule-note" style="margin-bottom:4px;">${escHtml(e.note)}</div>` : '');
          }).join('')}</div>
          ${p.pop_estimated_split ? `<div style="font-size:11px;color:var(--text-muted);margin-top:4px;">※複数中学に分割される小学校区はe-Stat小地域人口比率で按分集計しています。</div>` : ''}
        </div>`;

    const rulesHtml = (isElem && p.rules) ? `
      <div class="sidebar-section">
        <div class="section-label">公式通学区域 町丁一覧（${p.rules.length}件）</div>
        <div class="rule-list">
          ${p.rules.map((r) => `<div class="rule-item"><strong>${escHtml(r.ward)} ${escHtml(r.town)}</strong>${r.note ? `<div class="rule-note">${escHtml(r.note)}</div>` : ''}</div>`).join('')}
        </div>
      </div>` : '';

    const kyokaHits = this.bundle.kyoka_rules.filter((k) =>
      isElem ? (k.designated_elem === p.name || k.permitted_elem === p.name) : (k.designated_jhs === p.name || k.permitted_jhs === p.name)
    );
    const kyokaHtml = kyokaHits.length > 0 ? `
      <div class="sidebar-section">
        <div class="section-label">関連する指定校変更許可区域（${kyokaHits.length}件）</div>
        <div class="rule-list">
          ${kyokaHits.map((k) => `<div class="rule-item"><strong>${escHtml(k.ward)} ${escHtml(k.town_raw)}</strong> ${k.note ? `<span style="color:var(--text-muted)">(${escHtml(k.note)})</span>` : ''}<div style="font-size:11.5px;margin-top:2px;">指定：${escHtml(k.designated_elem || '—')} / ${escHtml(k.designated_jhs || '—')} → 許可：<strong>${escHtml(k.permitted_elem || '—')} / ${escHtml(k.permitted_jhs || '—')}</strong></div></div>`).join('')}
        </div>
      </div>` : '';

    box.innerHTML = `
      <div class="insp-header">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span class="insp-ward-pill"><span class="chip-dot" style="background:${WARD_COLORS[p.ward]}"></span>${escHtml(p.ward)} ・ ${isElem ? '小学校区' : '中学校区'}</span>
          <button type="button" class="btn btn-sm" id="btn-insp-zoom">ズーム</button>
        </div>
        <h2 class="insp-title">${escHtml(p.name)}</h2>
        ${p.address ? `<div style="font-size:12px;color:var(--text-muted);">〒${escHtml(p.postal)} ${escHtml(p.address)}</div>` : ''}
      </div>

      <div class="kpi-mini-grid">
        <div class="kpi-mini"><div class="kpi-mini-label">総人口（R8.10）</div><div class="kpi-mini-val">${fmtNum(p.pop_total)}人</div></div>
        <div class="kpi-mini"><div class="kpi-mini-label">面積 / 人口密度</div><div class="kpi-mini-val" style="font-size:14px;">${fmtDec(p.area_km2, 2)}km²<br><span style="font-weight:600;color:var(--text-muted);font-size:11.5px;">${fmtNum(Math.round(p.density))}人/km²</span></div></div>
        <div class="kpi-mini"><div class="kpi-mini-label">小学生世代(6-11歳)</div><div class="kpi-mini-val">${fmtNum(p.age_6_11)}人</div></div>
        <div class="kpi-mini"><div class="kpi-mini-label">高齢化率(65歳+)</div><div class="kpi-mini-val">${fmtDec(p.aging_rate)}%</div></div>
        ${this.batchResults.length > 0 ? `
          <div class="kpi-mini" style="grid-column:1/-1;background:var(--primary-soft);border-color:var(--primary);">
            <div class="kpi-mini-label" style="color:var(--primary);">突合データ件数 / 人口1万人あたり</div>
            <div class="kpi-mini-val" style="color:var(--primary);">${fmtNum(matchCnt)}件 <span style="font-size:12.5px;font-weight:600;">(${fmtDec(p.pop_total > 0 ? (matchCnt / p.pop_total) * 10000 : 0, 2)}件/万人)</span></div>
          </div>` : ''}
      </div>

      <div class="sidebar-section">
        <div class="section-label">年齢階層別 人口構成（男 ${fmtNum(p.pop_male)} / 女 ${fmtNum(p.pop_female)}）</div>
        <div class="age-bar-track">
          ${ageSegments.map((s) => `<div style="width:${pct(s.val)}%;background:${s.color};" title="${s.label}: ${fmtNum(s.val)}人 (${pct(s.val)}%)"></div>`).join('')}
        </div>
        <div class="age-legend">
          ${ageSegments.map((s) => `<div><span class="age-dot" style="background:${s.color}"></span>${s.label}</div><div style="text-align:right;font-weight:700;">${fmtNum(s.val)}人</div><div style="text-align:right;color:var(--text-muted);">${pct(s.val)}%</div>`).join('')}
        </div>
      </div>

      ${linksHtml}
      ${rulesHtml}
      ${kyokaHtml}

      <div style="display:flex;flex-wrap:wrap;gap:10px;font-size:12px;">
        ${p.tel ? `<span style="color:var(--text-muted);">TEL: ${escHtml(p.tel)}</span>` : ''}
        ${p.url ? `<a href="${escHtml(p.url)}" target="_blank" rel="noopener noreferrer" style="color:var(--primary);font-weight:600;">公式HP ↗</a>` : ''}
      </div>`;

    document.getElementById('btn-insp-zoom')?.addEventListener('click', () => this.zoomToFeature(feat, 2.2));
    box.querySelectorAll('[data-jump-type]').forEach((btn) => {
      btn.addEventListener('click', () => { if (btn.dataset.jumpId) this.focusDistrict(btn.dataset.jumpType, btn.dataset.jumpId); });
    });
  }

  /* ===================== DATABASE VIEW ===================== */
  bindDatabaseControls() {
    document.querySelectorAll('[data-db-view]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.dbView = btn.dataset.dbView;
        document.querySelectorAll('[data-db-view]').forEach((b) => b.classList.toggle('btn-active', b === btn));
        this.renderDatabaseTable();
      });
    });
    document.getElementById('db-ward-filter').addEventListener('change', (e) => { this.dbWard = e.target.value; this.renderDatabaseTable(); });
    document.getElementById('db-search').addEventListener('input', (e) => { this.dbQuery = e.target.value.trim(); this.renderDatabaseTable(); });
    document.getElementById('btn-db-export').addEventListener('click', () => this.exportCurrentDatabase());
  }

  getFilteredDbRows() {
    const q = this.dbQuery.toLowerCase();
    const w = this.dbWard;
    if (this.dbView === 'elementary') {
      return this.bundle.elementary.map((f) => f.properties).filter((p) => (w === 'ALL' || p.ward === w) && (!q || `${p.name} ${p.ward} ${p.jhs_str} ${p.address}`.toLowerCase().includes(q)));
    }
    if (this.dbView === 'junior_high') {
      return this.bundle.junior_high.map((f) => f.properties).filter((p) => (w === 'ALL' || p.ward === w) && (!q || `${p.name} ${p.ward} ${p.elem_list.join(' ')} ${p.address}`.toLowerCase().includes(q)));
    }
    if (this.dbView === 'rules') {
      return this.bundle.elem_rules.filter((r) => (w === 'ALL' || r.area_ward === w || r.school_ward === w) && (!q || `${r.school} ${r.area_ward} ${r.town_raw} ${r.note}`.toLowerCase().includes(q)));
    }
    return this.bundle.kyoka_rules.filter((k) => (w === 'ALL' || k.ward === w) && (!q || `${k.ward} ${k.town_raw} ${k.note} ${k.designated_elem} ${k.permitted_elem} ${k.designated_jhs} ${k.permitted_jhs}`.toLowerCase().includes(q)));
  }

  renderDatabaseTable() {
    const rows = this.getFilteredDbRows();
    const table = document.getElementById('db-table');
    const caption = document.getElementById('db-table-caption');
    const thead = table.tHead;
    const tbody = table.tBodies[0];

    let cols = [], bodyHtml = '';
    if (this.dbView === 'elementary') {
      caption.textContent = `堺市立小学校区マスタデータベース（${rows.length} / ${this.bundle.elementary.length}校・令和8年10月末人口）`;
      cols = [
        { label: '区', type: 'text' }, { label: '小学校名', type: 'text' }, { label: '進学先中学校', type: 'text' },
        { label: '総人口', type: 'number' }, { label: '0-5歳', type: 'number' }, { label: '6-11歳', type: 'number' },
        { label: '12-14歳', type: 'number' }, { label: '高齢化率', type: 'number' }, { label: '面積(km²)', type: 'number' },
        { label: '人口密度', type: 'number' }, { label: '突合件数', type: 'number' },
      ];
      bodyHtml = rows.map((p) => {
        const mc = this.batchCountsElem.get(p.name) || 0;
        return `<tr class="clickable" data-jump-type="elementary" data-jump-id="${p.id}">
          <td><span class="chip-dot" style="display:inline-block;background:${WARD_COLORS[p.ward]};margin-right:5px;"></span>${escHtml(p.ward)}</td>
          <td><strong>${escHtml(p.name)}</strong></td>
          <td>${escHtml(p.jhs_str)}</td>
          <td class="num" data-value="${p.pop_total}">${fmtNum(p.pop_total)}</td>
          <td class="num" data-value="${p.age_0_5}">${fmtNum(p.age_0_5)}</td>
          <td class="num" data-value="${p.age_6_11}">${fmtNum(p.age_6_11)}</td>
          <td class="num" data-value="${p.age_12_14}">${fmtNum(p.age_12_14)}</td>
          <td class="num" data-value="${p.aging_rate}">${fmtDec(p.aging_rate)}%</td>
          <td class="num" data-value="${p.area_km2}">${fmtDec(p.area_km2, 2)}</td>
          <td class="num" data-value="${p.density}">${fmtNum(Math.round(p.density))}</td>
          <td class="num" data-value="${mc}">${mc > 0 ? `<strong>${fmtNum(mc)}</strong>` : '0'}</td>
        </tr>`;
      }).join('');
    } else if (this.dbView === 'junior_high') {
      caption.textContent = `堺市立中学校区マスタデータベース（${rows.length} / ${this.bundle.junior_high.length}校）`;
      cols = [
        { label: '区', type: 'text' }, { label: '中学校名', type: 'text' }, { label: '所属小学校区', type: 'text' },
        { label: '校数', type: 'number' }, { label: '総人口', type: 'number' }, { label: '6-11歳', type: 'number' },
        { label: '12-14歳', type: 'number' }, { label: '高齢化率', type: 'number' }, { label: '面積(km²)', type: 'number' },
        { label: '突合件数', type: 'number' },
      ];
      bodyHtml = rows.map((p) => {
        const mc = this.batchCountsJhs.get(p.name) || 0;
        return `<tr class="clickable" data-jump-type="junior_high" data-jump-id="${p.id}">
          <td><span class="chip-dot" style="display:inline-block;background:${WARD_COLORS[p.ward]};margin-right:5px;"></span>${escHtml(p.ward)}</td>
          <td><strong>${escHtml(p.name)}</strong></td>
          <td style="max-width:260px;">${escHtml(p.elem_list.map((n) => n.replace(/小学校$/, '小')).join('・'))}</td>
          <td class="num" data-value="${p.elem_count}">${p.elem_count}</td>
          <td class="num" data-value="${p.pop_total}">${fmtNum(p.pop_total)}</td>
          <td class="num" data-value="${p.age_6_11}">${fmtNum(p.age_6_11)}</td>
          <td class="num" data-value="${p.age_12_14}">${fmtNum(p.age_12_14)}</td>
          <td class="num" data-value="${p.aging_rate}">${fmtDec(p.aging_rate)}%</td>
          <td class="num" data-value="${p.area_km2}">${fmtDec(p.area_km2, 2)}</td>
          <td class="num" data-value="${mc}">${mc > 0 ? `<strong>${fmtNum(mc)}</strong>` : '0'}</td>
        </tr>`;
      }).join('');
    } else if (this.dbView === 'rules') {
      caption.textContent = `堺市公式 町丁・通学区域ルール一覧（${rows.length} / ${this.bundle.elem_rules.length}件）`;
      cols = [
        { label: '対象区', type: 'text' }, { label: '町丁名（公式表記）', type: 'text' },
        { label: '指定小学校', type: 'text' }, { label: '進学先中学校', type: 'text' }, { label: '公式備考（番地・道路境界等）', type: 'text' },
      ];
      bodyHtml = rows.map((r) => {
        const ef = this.elemByName.get(r.school);
        return `<tr class="clickable" data-jump-type="elementary" data-jump-id="${ef?.properties.id || ''}">
          <td>${escHtml(r.area_ward)}</td>
          <td><strong>${escHtml(r.town_raw)}</strong></td>
          <td>${escHtml(r.school)}</td>
          <td>${escHtml(ef?.properties.jhs_str || '')}</td>
          <td style="font-size:12px;color:var(--text-muted);max-width:380px;">${escHtml(r.note || '—')}</td>
        </tr>`;
      }).join('');
    } else {
      caption.textContent = `堺市公式 指定校変更許可区域表（${rows.length} / ${this.bundle.kyoka_rules.length}件）`;
      cols = [
        { label: '区', type: 'text' }, { label: '町名', type: 'text' }, { label: '備考', type: 'text' },
        { label: '指定小学校', type: 'text' }, { label: '指定中学校', type: 'text' }, { label: '許可小学校', type: 'text' }, { label: '許可中学校', type: 'text' },
      ];
      bodyHtml = rows.map((k) => {
        const ef = this.elemByName.get(k.designated_elem);
        return `<tr class="clickable" data-jump-type="elementary" data-jump-id="${ef?.properties.id || ''}">
          <td>${escHtml(k.ward)}</td>
          <td><strong>${escHtml(k.town_raw)}</strong></td>
          <td>${escHtml(k.note || '全域')}</td>
          <td>${escHtml(k.designated_elem || '—')}</td>
          <td>${escHtml(k.designated_jhs || '—')}</td>
          <td><strong>${escHtml(k.permitted_elem || '—')}</strong></td>
          <td><strong>${escHtml(k.permitted_jhs || '—')}</strong></td>
        </tr>`;
      }).join('');
    }

    thead.innerHTML = `<tr>${cols.map((c) => `<th scope="col" data-type="${c.type}"><button type="button" aria-description="ソート可能"><span>${escHtml(c.label)}</span><span class="sort-icon" aria-hidden="true"></span></button></th>`).join('')}</tr>`;
    tbody.innerHTML = bodyHtml || `<tr><td colspan="${cols.length}" style="text-align:center;padding:24px;color:var(--text-muted);">条件に一致するデータがありません</td></tr>`;
    this.wireSortableTable(table, document.getElementById('db-sort-status'));
    tbody.querySelectorAll('tr[data-jump-id]').forEach((tr) => tr.addEventListener('click', () => {
      if (tr.dataset.jumpId) this.focusDistrict(tr.dataset.jumpType, tr.dataset.jumpId);
    }));
  }

  wireSortableTable(table, statusEl) {
    const tbody = table.tBodies[0];
    table.tHead.querySelectorAll('button').forEach((btn) => {
      btn.addEventListener('click', () => {
        const th = btn.closest('th');
        const dir = th.getAttribute('aria-sort') === 'ascending' ? 'descending' : 'ascending';
        for (const h of table.tHead.rows[0].cells) h.removeAttribute('aria-sort');
        th.setAttribute('aria-sort', dir);

        const idx = th.cellIndex;
        const type = th.dataset.type || 'text';
        const factor = dir === 'ascending' ? 1 : -1;
        const rows = [...tbody.rows].map((row) => ({
          row,
          val: row.cells[idx]?.dataset.value ?? row.cells[idx]?.textContent.trim() ?? '',
        }));
        rows.sort((a, b) => factor * (type === 'number' ? (Number(a.val) || 0) - (Number(b.val) || 0) : collator.compare(a.val, b.val)));
        for (const { row } of rows) {
          if (typeof tbody.moveBefore === 'function') tbody.moveBefore(row, null);
          else tbody.appendChild(row);
        }
        if (statusEl) statusEl.textContent = `${btn.textContent.trim()}で${dir === 'ascending' ? '昇順' : '降順'}に並べ替えました（${rows.length}件）`;
      });
    });
  }

  exportCurrentDatabase() {
    const rows = this.getFilteredDbRows();
    if (this.dbView === 'elementary') {
      downloadCsv('sakai_elementary_districts.csv',
        ['ID', '区', '小学校名', '進学先中学校', '総人口_R810', '男', '女', '0-5歳', '6-11歳', '12-14歳', '15-64歳', '65歳以上', '高齢化率%', '面積km2', '人口密度', '突合件数', '住所', '電話', 'URL'],
        rows.map((p) => [p.id, p.ward, p.name, p.jhs_str, p.pop_total, p.pop_male, p.pop_female, p.age_0_5, p.age_6_11, p.age_12_14, p.age_15_64, p.age_65_plus, p.aging_rate, p.area_km2, p.density, this.batchCountsElem.get(p.name) || 0, p.address, p.tel, p.url])
      );
    } else if (this.dbView === 'junior_high') {
      downloadCsv('sakai_junior_high_districts.csv',
        ['ID', '区', '中学校名', '所属小学校区', '校数', '総人口_R810', '6-11歳', '12-14歳', '高齢化率%', '面積km2', '突合件数', '住所', '電話', 'URL'],
        rows.map((p) => [p.id, p.ward, p.name, p.elem_list.join(' / '), p.elem_count, p.pop_total, p.age_6_11, p.age_12_14, p.aging_rate, p.area_km2, this.batchCountsJhs.get(p.name) || 0, p.address, p.tel, p.url])
      );
    } else if (this.dbView === 'rules') {
      downloadCsv('sakai_school_address_rules.csv',
        ['対象区', '町丁名', '指定小学校', '進学先中学校', '公式備考'],
        rows.map((r) => [r.area_ward, r.town_raw, r.school, this.elemByName.get(r.school)?.properties.jhs_str || '', r.note])
      );
    } else {
      downloadCsv('sakai_kyoka_areas.csv',
        ['区', '町名', '備考', '指定小学校', '指定中学校', '許可小学校', '許可中学校'],
        rows.map((k) => [k.ward, k.town_raw, k.note, k.designated_elem, k.designated_jhs, k.permitted_elem, k.permitted_jhs])
      );
    }
  }

  /* ===================== ADDRESS MATCHER VIEW ===================== */
  _isCountableMatch(m) {
    if (m.status === 'UNMATCHED') return false;
    if (m.status === 'NEEDS_REVIEW' && !this.provisionalMode) return false;
    return Boolean(m.elementary);
  }

  bindMatcherControls() {
    const sForm = document.getElementById('single-match-form');
    const sInput = document.getElementById('single-match-input');
    const sOut = document.getElementById('single-match-output');
    const provChk = document.getElementById('chk-provisional-mode');

    const runSingle = (addr) => {
      const m = this.matcher.match(addr, { provisional: this.provisionalMode });
      if (m.status === 'UNMATCHED') {
        sOut.innerHTML = `<div class="rule-item"><span class="pill pill-err">未一致</span> ${escHtml(m.reason)}</div>`;
        return;
      }
      const ef = this.elemByName.get(m.elementary);
      const jf = this.jhsByName.get(m.juniorHigh);
      sOut.innerHTML = `
        <div class="card" style="background:var(--surface-subtle);padding:12px;">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;">
            <div><strong>${escHtml(m.ward)} ${escHtml(m.town)}</strong> ${m.banchi ? `（番地・街区: ${escHtml(m.banchi)}）` : ''}</div>
            ${statusBadgeHtml(m.status)}
          </div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(165px,1fr));gap:8px;margin-bottom:8px;">
            <div class="kpi-mini" style="background:var(--surface);"><div class="kpi-mini-label">小学校区</div><div style="font-weight:800;font-size:15px;">${escHtml(m.elementaryCandidates.join(' / '))}</div></div>
            <div class="kpi-mini" style="background:var(--surface);"><div class="kpi-mini-label">中学校区</div><div style="font-weight:800;font-size:15px;">${escHtml(m.juniorHighCandidates.join(' / '))}</div></div>
          </div>
          <div style="font-size:12px;color:var(--text-muted);margin-bottom:6px;">判定根拠：${escHtml(m.reason)}</div>
          ${m.officialNotes ? `<div class="rule-note" style="margin-bottom:6px;">公式備考：${escHtml(m.officialNotes)}</div>` : ''}
          ${m.kyoka.length > 0 ? `<div style="font-size:12px;color:var(--teal);margin-bottom:8px;">指定校変更許可区域該当：${m.kyoka.map((k) => `${k.permittedElem || '—'}/${k.permittedJhs || '—'}${k.note ? `(${k.note})` : ''}`).join('、')}</div>` : ''}
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            ${ef ? `<button type="button" class="btn btn-sm btn-primary" data-sjump="elementary" data-sid="${ef.properties.id}">小学校区を地図で見る</button>` : ''}
            ${jf ? `<button type="button" class="btn btn-sm" data-sjump="junior_high" data-sid="${jf.properties.id}">中学校区を地図で見る</button>` : ''}
          </div>
        </div>`;
      sOut.querySelectorAll('[data-sjump]').forEach((b) => {
        b.addEventListener('click', () => {
          if (m.coord) this.quickPin = { lng: m.coord[0], lat: m.coord[1], label: `${m.ward}${m.town}` };
          this.focusDistrict(b.dataset.sjump, b.dataset.sid);
        });
      });
    };

    sForm.addEventListener('submit', (e) => { e.preventDefault(); if (sInput.value.trim()) runSingle(sInput.value.trim()); });
    document.querySelectorAll('[data-sample-addr]').forEach((btn) => {
      btn.addEventListener('click', () => { sInput.value = btn.dataset.sampleAddr; runSingle(btn.dataset.sampleAddr); });
    });

    provChk.addEventListener('change', () => {
      this.provisionalMode = provChk.checked;
      if (sInput.value.trim()) runSingle(sInput.value.trim());
      if (this.batchRaw) this.executeBatchMatch();
    });

    const fileInput = document.getElementById('csv-file-input');
    const dropzone = document.getElementById('csv-dropzone');
    const pasteArea = document.getElementById('csv-paste-area');
    const colSelect = document.getElementById('csv-addr-col');

    const loadCsvText = (text) => {
      const parsed = parseDelimitedText(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) return;
      this.batchRaw = parsed;

      let bestCol = parsed.headers.findIndex((h) => /住所|所在地|address|addr|町名|場所/i.test(h));
      if (bestCol < 0) {
        let bestScore = -1;
        bestCol = 0;
        for (let c = 0; c < parsed.headers.length; c++) {
          let score = 0;
          for (const r of parsed.rows.slice(0, 15)) if (/(堺|区|町|丁|台)/.test(r[c] || '')) score++;
          if (score > bestScore) { bestScore = score; bestCol = c; }
        }
      }
      this.batchAddrCol = bestCol;
      colSelect.innerHTML = parsed.headers.map((h, i) => `<option value="${i}" ${i === bestCol ? 'selected' : ''}>${escHtml(h || `列${i + 1}`)}</option>`).join('');
      document.getElementById('batch-col-row').hidden = false;

      // Populate custom analytics builder CSV column selectors
      this.populateBuilderCsvColumns(parsed);
      this.executeBatchMatch();
    };

    const readFileSmart = (file) => {
      const reader = new FileReader();
      reader.onload = () => {
        const buf = new Uint8Array(reader.result);
        let text = new TextDecoder('utf-8', { fatal: false }).decode(buf);
        if ((text.match(/\uFFFD/g) || []).length > 3) {
          try { text = new TextDecoder('shift-jis').decode(buf); } catch {}
        }
        pasteArea.value = text;
        loadCsvText(text);
      };
      reader.readAsArrayBuffer(file);
    };

    dropzone.addEventListener('click', () => fileInput.click());
    dropzone.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileInput.click(); } });
    dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
    dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
    dropzone.addEventListener('drop', (e) => { e.preventDefault(); dropzone.classList.remove('dragover'); if (e.dataTransfer.files[0]) readFileSmart(e.dataTransfer.files[0]); });
    fileInput.addEventListener('change', () => { if (fileInput.files[0]) readFileSmart(fileInput.files[0]); });

    document.getElementById('btn-run-paste').addEventListener('click', () => loadCsvText(pasteArea.value));
    document.getElementById('btn-load-sample-csv').addEventListener('click', () => {
      pasteArea.value = SAMPLE_ADDRESSES_CSV;
      loadCsvText(SAMPLE_ADDRESSES_CSV);
    });
    colSelect.addEventListener('change', () => { this.batchAddrCol = Number(colSelect.value); this.executeBatchMatch(); });

    document.querySelectorAll('[data-batch-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.batchSubTab = btn.dataset.batchTab;
        document.querySelectorAll('[data-batch-tab]').forEach((b) => b.classList.toggle('btn-active', b === btn));
        this.renderBatchResults();
      });
    });

    document.getElementById('btn-apply-to-map').addEventListener('click', () => {
      this.metric = 'match_count';
      document.getElementById('map-metric').value = 'match_count';
      this.activateTab('map');
      this.resetZoom();
      this.renderMap();
      this.renderInspector();
    });

    document.getElementById('btn-goto-builder').addEventListener('click', () => {
      this.activateTab('analytics');
      this.renderAnalytics();
    });

    document.getElementById('btn-export-match-detail').addEventListener('click', () => {
      if (!this.batchRaw || this.batchResults.length === 0) return;
      const headers = [...this.batchRaw.headers, '突合ステータス', '仮割当フラグ', '判定区', '判定町丁', '番地・街区', '小学校区', '小学校区候補', '中学校区', '中学校区候補', '指定校変更許可', '判定根拠', '公式備考'];
      const rows = this.batchResults.map(({ row, match }) => [
        ...this.batchRaw.headers.map((_, i) => row[i] ?? ''),
        match.status,
        match.isProvisional ? '仮割当' : '',
        match.ward, match.town, match.banchi,
        match.elementary, match.elementaryCandidates.join(' / '),
        match.juniorHigh, match.juniorHighCandidates.join(' / '),
        match.kyoka.map((k) => `${k.permittedElem || ''}/${k.permittedJhs || ''}`).join('・'),
        match.reason, match.officialNotes,
      ]);
      downloadCsv('sakai_address_matched_detail.csv', headers, rows);
    });

    document.getElementById('btn-export-match-agg').addEventListener('click', () => {
      if (this.batchResults.length === 0) return;
      const isJhs = this.batchSubTab === 'agg_jhs';
      const list = isJhs ? this.bundle.junior_high : this.bundle.elementary;
      const counts = isJhs ? this.batchCountsJhs : this.batchCountsElem;
      const totalMatched = [...counts.values()].reduce((a, b) => a + b, 0);
      downloadCsv(
        isJhs ? 'sakai_jhs_district_summary.csv' : 'sakai_elem_district_summary.csv',
        ['区', isJhs ? '中学校区' : '小学校区', '突合件数', '構成比%', '総人口_R810', '小学生世代(6-11歳)', '高齢化率%', '人口1万人あたり件数', '小学生100人あたり件数'],
        list.map((f) => {
          const p = f.properties;
          const cnt = counts.get(p.name) || 0;
          return [p.ward, p.name, cnt, totalMatched > 0 ? ((cnt / totalMatched) * 100).toFixed(2) : '0.00', p.pop_total, p.age_6_11, p.aging_rate, p.pop_total > 0 ? ((cnt / p.pop_total) * 10000).toFixed(2) : '0.00', p.age_6_11 > 0 ? ((cnt / p.age_6_11) * 100).toFixed(2) : '0.00'];
        })
      );
    });
  }

  executeBatchMatch() {
    if (!this.batchRaw) return;
    this.batchCountsElem = new Map();
    this.batchCountsJhs = new Map();
    this.batchResults = this.batchRaw.rows.map((row) => {
      const addr = row[this.batchAddrCol] || '';
      const match = this.matcher.match(addr, { provisional: this.provisionalMode });
      if (this._isCountableMatch(match)) {
        if (match.elementary) this.batchCountsElem.set(match.elementary, (this.batchCountsElem.get(match.elementary) || 0) + 1);
        if (match.juniorHigh) this.batchCountsJhs.set(match.juniorHigh, (this.batchCountsJhs.get(match.juniorHigh) || 0) + 1);
      }
      return { row, match };
    });

    const badge = document.getElementById('tab-match-count');
    badge.textContent = String(this.batchResults.length);
    badge.hidden = false;

    this.renderBatchResults();
    this.renderMap();
    this.renderDatabaseTable();
    this.renderAnalytics();
  }

  renderBatchResults() {
    const outSection = document.getElementById('batch-results-area');
    if (this.batchResults.length === 0) { outSection.hidden = true; return; }
    outSection.hidden = false;

    const total = this.batchResults.length;
    const cExact = this.batchResults.filter((x) => x.match.status === 'MATCHED').length;
    const cBanchi = this.batchResults.filter((x) => x.match.status === 'MATCHED_BANCHI').length;
    const cGeo = this.batchResults.filter((x) => x.match.status === 'MATCHED_GEO').length;
    const cProv = this.batchResults.filter((x) => x.match.status === 'PROVISIONAL').length;
    const cRev = this.batchResults.filter((x) => x.match.status === 'NEEDS_REVIEW').length;
    const cUnm = this.batchResults.filter((x) => x.match.status === 'UNMATCHED').length;
    const countable = total - cUnm - (this.provisionalMode ? 0 : cRev);

    document.getElementById('batch-kpi-cards').innerHTML = `
      <div class="kpi-card"><div class="kpi-card-label">集計対象 / 総件数</div><div class="kpi-card-value">${fmtNum(countable)}<span style="font-size:13px;font-weight:600;color:var(--text-muted);">/${total}</span></div><div class="kpi-card-sub">集計反映率 ${fmtDec((countable / total) * 100)}%</div></div>
      <div class="kpi-card"><div class="kpi-card-label">町丁・番地確定</div><div class="kpi-card-value" style="color:var(--primary);">${fmtNum(cExact + cBanchi)}</div><div class="kpi-card-sub">町丁${cExact} / 番地${cBanchi}</div></div>
      <div class="kpi-card"><div class="kpi-card-label">道路・線路GIS確定</div><div class="kpi-card-value" style="color:var(--teal);">${fmtNum(cGeo)}</div><div class="kpi-card-sub">8境界エリア自動判定</div></div>
      <div class="kpi-card"><div class="kpi-card-label">${this.provisionalMode ? '仮割当（主学区）' : '要確認（未集計）'}</div><div class="kpi-card-value" style="color:var(--amber);">${fmtNum(this.provisionalMode ? cProv : cRev)}</div><div class="kpi-card-sub">${this.provisionalMode ? '統計集計に含む' : '厳密モード'}</div></div>
      <div class="kpi-card"><div class="kpi-card-label">未一致</div><div class="kpi-card-value" style="color:var(--danger);">${fmtNum(cUnm)}</div><div class="kpi-card-sub">堺市外または不正</div></div>
    `;

    const table = document.getElementById('batch-table');
    const caption = document.getElementById('batch-table-caption');
    const thead = table.tHead;
    const tbody = table.tBodies[0];

    if (this.batchSubTab === 'detail') {
      caption.textContent = `住所突合 明細結果（全${total}件・行クリックで地図へフォーカス）`;
      const cols = [
        { label: '#', type: 'number' }, { label: '入力住所', type: 'text' }, { label: 'ステータス', type: 'text' },
        { label: '区・町丁', type: 'text' }, { label: '小学校区', type: 'text' }, { label: '中学校区', type: 'text' },
        { label: '判定根拠', type: 'text' },
      ];
      thead.innerHTML = `<tr>${cols.map((c) => `<th scope="col" data-type="${c.type}"><button type="button" aria-description="ソート可能"><span>${c.label}</span><span class="sort-icon" aria-hidden="true"></span></button></th>`).join('')}</tr>`;
      tbody.innerHTML = this.batchResults.map(({ row, match }, i) => {
        const ef = this.elemByName.get(match.elementary);
        return `<tr class="${ef ? 'clickable' : ''}" data-jump-type="elementary" data-jump-id="${ef?.properties.id || ''}">
          <td class="num" data-value="${i + 1}">${i + 1}</td>
          <td>${escHtml(row[this.batchAddrCol] || '')}</td>
          <td>${statusBadgeHtml(match.status)}</td>
          <td>${escHtml(match.ward)} ${escHtml(match.town)}</td>
          <td><strong>${escHtml(match.elementaryCandidates.join(' / ') || '—')}</strong></td>
          <td>${escHtml(match.juniorHighCandidates.join(' / ') || '—')}</td>
          <td style="font-size:12px;color:var(--text-muted);max-width:290px;">${escHtml(match.reason)}</td>
        </tr>`;
      }).join('');
    } else {
      const isJhs = this.batchSubTab === 'agg_jhs';
      const list = isJhs ? this.bundle.junior_high : this.bundle.elementary;
      const counts = isJhs ? this.batchCountsJhs : this.batchCountsElem;
      const totalMatched = [...counts.values()].reduce((a, b) => a + b, 0);
      const aggRows = list.map((f) => ({ p: f.properties, cnt: counts.get(f.properties.name) || 0 })).filter((x) => x.cnt > 0).sort((a, b) => b.cnt - a.cnt);

      caption.textContent = `${isJhs ? '中学校区' : '小学校区'}別 集計統計テーブル（該当${aggRows.length}学区 / 計${totalMatched}件）`;
      const cols = [
        { label: '区', type: 'text' }, { label: isJhs ? '中学校区' : '小学校区', type: 'text' },
        { label: '突合件数', type: 'number' }, { label: '構成比', type: 'number' },
        { label: '総人口', type: 'number' }, { label: '1万人あたり', type: 'number' }, { label: '小学生100人比', type: 'number' },
      ];
      thead.innerHTML = `<tr>${cols.map((c) => `<th scope="col" data-type="${c.type}"><button type="button" aria-description="ソート可能"><span>${c.label}</span><span class="sort-icon" aria-hidden="true"></span></button></th>`).join('')}</tr>`;
      tbody.innerHTML = aggRows.map(({ p, cnt }) => {
        const share = totalMatched > 0 ? (cnt / totalMatched) * 100 : 0;
        const per10k = p.pop_total > 0 ? (cnt / p.pop_total) * 10000 : 0;
        const per100kids = p.age_6_11 > 0 ? (cnt / p.age_6_11) * 100 : 0;
        return `<tr class="clickable" data-jump-type="${isJhs ? 'junior_high' : 'elementary'}" data-jump-id="${p.id}">
          <td>${escHtml(p.ward)}</td>
          <td><strong>${escHtml(p.name)}</strong></td>
          <td class="num" data-value="${cnt}"><strong>${fmtNum(cnt)}件</strong></td>
          <td class="num" data-value="${share}">${fmtDec(share)}%</td>
          <td class="num" data-value="${p.pop_total}">${fmtNum(p.pop_total)}</td>
          <td class="num" data-value="${per10k}">${fmtDec(per10k, 2)}</td>
          <td class="num" data-value="${per100kids}">${fmtDec(per100kids, 2)}</td>
        </tr>`;
      }).join('') || `<tr><td colspan="7" style="text-align:center;padding:20px;color:var(--text-muted);">突合された学区がありません</td></tr>`;
    }

    this.wireSortableTable(table, document.getElementById('batch-sort-status'));
    tbody.querySelectorAll('tr[data-jump-id]').forEach((tr) => tr.addEventListener('click', () => {
      if (tr.dataset.jumpId) this.focusDistrict(tr.dataset.jumpType, tr.dataset.jumpId);
    }));
  }

  /* ===================== FREE STATISTICAL ANALYTICS & BUILDER ===================== */
  populateBuilderCsvColumns(parsed) {
    const pivotSel = document.getElementById('builder-pivot-col');
    const numSel = document.getElementById('builder-num-col');
    const otherCols = parsed.headers.map((h, i) => ({ h: h || `列${i + 1}`, i })).filter((x) => x.i !== this.batchAddrCol);

    // Detect likely category col (low cardinality <= 12) and numeric col
    let autoPivot = '';
    let autoNum = '';
    for (const col of otherCols) {
      const vals = parsed.rows.map((r) => (r[col.i] || '').trim()).filter(Boolean);
      const uniq = new Set(vals);
      const numHits = vals.filter((v) => /^-?\d+(?:\.\d+)?$/.test(v.replace(/,/g, ''))).length;
      if (vals.length > 0 && numHits / vals.length >= 0.8 && !autoNum && !/^id$/i.test(col.h)) {
        autoNum = String(col.i);
      } else if (uniq.size >= 2 && uniq.size <= 12 && !autoPivot && !/^id$|名称|名前/i.test(col.h)) {
        autoPivot = String(col.i);
      }
    }

    pivotSel.innerHTML = `<option value="">なし</option>` + otherCols.map((c) => `<option value="${c.i}" ${String(c.i) === autoPivot ? 'selected' : ''}>${escHtml(c.h)}</option>`).join('');
    numSel.innerHTML = `<option value="">なし</option>` + otherCols.map((c) => `<option value="${c.i}" ${String(c.i) === autoNum ? 'selected' : ''}>${escHtml(c.h)}</option>`).join('');
    this.builderPivotCol = autoPivot;
    this.builderNumCol = autoNum;
  }

  bindAnalyticsControls() {
    // Builder unit switch (小学校区 / 中学校区 / 行政区)
    document.querySelectorAll('[data-agg-unit]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.aggUnit = btn.dataset.aggUnit;
        document.querySelectorAll('[data-agg-unit]').forEach((b) => b.classList.toggle('active', b === btn));
        this.renderBuilderTable();
        this.renderRankings();
      });
    });

    document.getElementById('builder-ward-filter').addEventListener('change', (e) => {
      this.builderWard = e.target.value;
      this.renderBuilderTable();
    });
    document.getElementById('builder-pivot-col').addEventListener('change', (e) => {
      this.builderPivotCol = e.target.value;
      this.renderBuilderTable();
    });
    document.getElementById('builder-num-col').addEventListener('change', (e) => {
      this.builderNumCol = e.target.value;
      this.renderBuilderTable();
      this.renderRankings();
    });
    document.getElementById('builder-num-fn').addEventListener('change', (e) => {
      this.builderNumFn = e.target.value;
      this.renderBuilderTable();
      this.renderRankings();
    });

    // Metric toggle chips
    const chipBox = document.getElementById('builder-metric-chips');
    chipBox.innerHTML = BUILDER_METRICS.map((m) =>
      `<button type="button" class="chip ${this.builderMetrics.has(m.key) ? 'active' : ''}" data-bm="${m.key}">${escHtml(m.label)}</button>`
    ).join('');
    chipBox.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-bm]');
      if (!btn) return;
      const k = btn.dataset.bm;
      if (this.builderMetrics.has(k)) {
        if (this.builderMetrics.size > 1) this.builderMetrics.delete(k);
      } else {
        this.builderMetrics.add(k);
      }
      btn.classList.toggle('active', this.builderMetrics.has(k));
      this.renderBuilderTable();
    });

    document.getElementById('btn-builder-to-map').addEventListener('click', () => {
      const { rows, numHeader } = this.computeBuilderDataset();
      const targetLayer = this.aggUnit === 'junior_high' ? 'junior_high' : 'elementary';
      this.customMapValues = new Map();
      if (this.builderNumCol !== '' && this.batchResults.length > 0 && this.aggUnit !== 'ward') {
        for (const r of rows) this.customMapValues.set(r.name, r.customNum || 0);
        this.customMapLabel = numHeader;
        this.metric = 'custom_value';
      } else if (this.batchResults.length > 0) {
        this.metric = 'match_count';
      } else {
        this.metric = 'pop_total';
      }
      this.switchLayer(targetLayer);
      document.getElementById('map-metric').value = this.metric;
      this.activateTab('map');
      this.resetZoom();
      this.renderMap();
      this.renderInspector();
    });

    document.getElementById('btn-builder-export').addEventListener('click', () => {
      const { headers, exportRows } = this.computeBuilderDataset();
      downloadCsv(`sakai_custom_stats_${this.aggUnit}.csv`, headers, exportRows);
    });

    document.getElementById('rank-metric').addEventListener('change', (e) => { this.rankMetric = e.target.value; this.renderRankings(); });
    document.getElementById('rank-order').addEventListener('change', (e) => { this.rankOrder = e.target.value; this.renderRankings(); });

    const cmpSel = document.getElementById('compare-school-select');
    cmpSel.innerHTML = `<option value="">比較する小学校区を追加…</option>` +
      WARDS.map((w) => `<optgroup label="${w}">${this.bundle.elementary.filter((f) => f.properties.ward === w).map((f) => `<option value="${f.properties.id}">${escHtml(f.properties.name)}</option>`).join('')}</optgroup>`).join('');
    cmpSel.addEventListener('change', () => {
      const id = cmpSel.value;
      if (id && !this.compareIds.includes(id) && this.compareIds.length < 6) {
        this.compareIds.push(id);
        this.renderCompareTable();
      }
      cmpSel.value = '';
    });

    document.getElementById('btn-export-ward-stats').addEventListener('click', () => {
      const wardStats = this.computeWardStats();
      downloadCsv('sakai_7wards_statistics_r0810.csv',
        ['行政区', '小学校数', '中学校数', '総人口', '0-5歳', '6-11歳', '12-14歳', '15-64歳', '65歳以上', '高齢化率%', '年少人口率%', '突合件数'],
        wardStats.map((w) => [w.ward, w.elemCount, w.jhsCount, w.total, w.a05, w.a611, w.a1214, w.a1564, w.a65, w.agingRate.toFixed(1), w.childRate.toFixed(1), w.matchCount])
      );
    });
  }

  computeBuilderDataset() {
    const unit = this.aggUnit;
    const wFilter = this.builderWard;
    const pivotIdx = this.builderPivotCol !== '' ? Number(this.builderPivotCol) : -1;
    const numIdx = this.builderNumCol !== '' ? Number(this.builderNumCol) : -1;
    const fn = this.builderNumFn;

    // Collect pivot categories (max 8 distinct values to keep table clean)
    const pivotCats = [];
    if (pivotIdx >= 0 && this.batchResults.length > 0) {
      const catCounts = new Map();
      for (const { row, match } of this.batchResults) {
        if (!this._isCountableMatch(match)) continue;
        const v = (row[pivotIdx] || '未設定').trim() || '未設定';
        catCounts.set(v, (catCounts.get(v) || 0) + 1);
      }
      for (const [k] of [...catCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)) pivotCats.push(k);
    }

    // Group matched CSV records by unit key
    const grpRecords = new Map();
    for (const item of this.batchResults) {
      if (!this._isCountableMatch(item.match)) continue;
      const key = unit === 'elementary' ? item.match.elementary : (unit === 'junior_high' ? item.match.juniorHigh : item.match.ward);
      if (!key) continue;
      if (!grpRecords.has(key)) grpRecords.set(key, []);
      grpRecords.get(key).push(item);
    }

    // Build base entities
    let entities = [];
    if (unit === 'elementary') {
      entities = this.bundle.elementary.map((f) => f.properties).filter((p) => wFilter === 'ALL' || p.ward === wFilter)
        .map((p) => ({ ...p, jumpType: 'elementary', jumpId: p.id, key: p.name }));
    } else if (unit === 'junior_high') {
      entities = this.bundle.junior_high.map((f) => f.properties).filter((p) => wFilter === 'ALL' || p.ward === wFilter)
        .map((p) => ({ ...p, jumpType: 'junior_high', jumpId: p.id, key: p.name }));
    } else {
      entities = this.computeWardStats().filter((w) => wFilter === 'ALL' || w.ward === wFilter).map((w) => {
        const area = this.bundle.elementary.filter((f) => f.properties.ward === w.ward).reduce((s, f) => s + f.properties.area_km2, 0);
        return {
          id: w.ward, key: w.ward, ward: w.ward, name: `${w.ward}（小${w.elemCount}・中${w.jhsCount}）`,
          pop_total: w.total, age_0_5: w.a05, age_6_11: w.a611, age_12_14: w.a1214, age_15_64: w.a1564, age_65_plus: w.a65,
          aging_rate: w.agingRate, child_rate: w.childRate, area_km2: area,
          density: area > 0 ? w.total / area : 0, jumpType: null, jumpId: '',
        };
      });
    }

    const numColName = numIdx >= 0 && this.batchRaw ? (this.batchRaw.headers[numIdx] || `列${numIdx + 1}`) : '';
    const fnLabel = { sum: '合計', avg: '平均', max: '最大', min: '最小' }[fn];
    const numHeader = numColName ? `${numColName}(${fnLabel})` : '';

    const rows = entities.map((e) => {
      const recs = grpRecords.get(e.key) || [];
      const mc = recs.length;
      const pivotMap = {};
      for (const c of pivotCats) pivotMap[c] = 0;
      const nums = [];
      for (const { row } of recs) {
        if (pivotIdx >= 0) {
          const cv = (row[pivotIdx] || '未設定').trim() || '未設定';
          if (cv in pivotMap) pivotMap[cv]++;
        }
        if (numIdx >= 0) {
          const nv = Number(String(row[numIdx] || '').replace(/,/g, ''));
          if (!Number.isNaN(nv) && String(row[numIdx] || '').trim() !== '') nums.push(nv);
        }
      }
      let customNum = null;
      if (nums.length > 0) {
        if (fn === 'sum') customNum = nums.reduce((a, b) => a + b, 0);
        else if (fn === 'avg') customNum = nums.reduce((a, b) => a + b, 0) / nums.length;
        else if (fn === 'max') customNum = Math.max(...nums);
        else customNum = Math.min(...nums);
      }
      return {
        ...e,
        future_ratio: e.age_6_11 > 0 ? (e.age_0_5 / e.age_6_11) * 100 : 0,
        match_count: mc,
        match_rate: e.pop_total > 0 ? (mc / e.pop_total) * 10000 : 0,
        pivotMap,
        customNum,
      };
    });

    const activeMetrics = BUILDER_METRICS.filter((m) => this.builderMetrics.has(m.key));
    const headers = [
      ...(unit !== 'ward' ? ['区'] : []),
      unit === 'elementary' ? '小学校区' : (unit === 'junior_high' ? '中学校区' : '行政区'),
      ...activeMetrics.map((m) => m.label),
      ...pivotCats.map((c) => `カテゴリ:${c}`),
      ...(numHeader ? [numHeader] : []),
    ];

    const exportRows = rows.map((r) => [
      ...(unit !== 'ward' ? [r.ward] : []),
      r.name,
      ...activeMetrics.map((m) => m.fmt === 'pct' ? r[m.key].toFixed(1) : (m.fmt === 'dec2' ? r[m.key].toFixed(2) : Math.round(r[m.key]))),
      ...pivotCats.map((c) => r.pivotMap[c]),
      ...(numHeader ? [r.customNum != null ? Number(r.customNum.toFixed(2)) : ''] : []),
    ]);

    return { rows, activeMetrics, pivotCats, numHeader, headers, exportRows };
  }

  renderBuilderTable() {
    const { rows, activeMetrics, pivotCats, numHeader } = this.computeBuilderDataset();
    const table = document.getElementById('builder-table');
    const caption = document.getElementById('builder-table-caption');
    const unitLabel = { elementary: '小学校区（92）', junior_high: '中学校区（43）', ward: '行政区（7区）' }[this.aggUnit];
    caption.textContent = `自由統計集計テーブル：${unitLabel} — ${rows.length}件（列見出しクリックでソート・行クリックで地図へ）`;

    const cols = [
      ...(this.aggUnit !== 'ward' ? [{ label: '区', type: 'text' }] : []),
      { label: this.aggUnit === 'elementary' ? '小学校区' : (this.aggUnit === 'junior_high' ? '中学校区' : '行政区'), type: 'text' },
      ...activeMetrics.map((m) => ({ label: m.label, type: 'number' })),
      ...pivotCats.map((c) => ({ label: c, type: 'number' })),
      ...(numHeader ? [{ label: numHeader, type: 'number' }] : []),
    ];

    table.tHead.innerHTML = `<tr>${cols.map((c) => `<th scope="col" data-type="${c.type}"><button type="button" aria-description="ソート可能"><span>${escHtml(c.label)}</span><span class="sort-icon" aria-hidden="true"></span></button></th>`).join('')}</tr>`;

    const fmtCell = (val, fmt) => {
      if (fmt === 'pct') return `${fmtDec(val, 1)}%`;
      if (fmt === 'dec2') return fmtDec(val, 2);
      return fmtNum(Math.round(val));
    };

    table.tBodies[0].innerHTML = rows.map((r) => `
      <tr class="${r.jumpId ? 'clickable' : ''}" data-jump-type="${r.jumpType || ''}" data-jump-id="${r.jumpId || ''}">
        ${this.aggUnit !== 'ward' ? `<td><span class="chip-dot" style="display:inline-block;background:${WARD_COLORS[r.ward]};margin-right:5px;"></span>${escHtml(r.ward)}</td>` : ''}
        <td><strong>${escHtml(r.name)}</strong></td>
        ${activeMetrics.map((m) => `<td class="num" data-value="${r[m.key]}">${fmtCell(r[m.key], m.fmt)}</td>`).join('')}
        ${pivotCats.map((c) => `<td class="num" data-value="${r.pivotMap[c]}">${r.pivotMap[c] > 0 ? `<strong>${r.pivotMap[c]}</strong>` : '0'}</td>`).join('')}
        ${numHeader ? `<td class="num" data-value="${r.customNum ?? -1e12}">${r.customNum != null ? `<strong>${fmtDec(r.customNum, 1)}</strong>` : '—'}</td>` : ''}
      </tr>`).join('');

    this.wireSortableTable(table, document.getElementById('builder-sort-status'));
    table.tBodies[0].querySelectorAll('tr[data-jump-id]').forEach((tr) => {
      tr.addEventListener('click', () => {
        if (tr.dataset.jumpId) this.focusDistrict(tr.dataset.jumpType, tr.dataset.jumpId);
      });
    });
  }

  computeWardStats() {
    return WARDS.map((w) => {
      const elems = this.bundle.elementary.filter((f) => f.properties.ward === w).map((f) => f.properties);
      const jhs = this.bundle.junior_high.filter((f) => f.properties.ward === w);
      const total = elems.reduce((s, p) => s + p.pop_total, 0);
      const a05 = elems.reduce((s, p) => s + p.age_0_5, 0);
      const a611 = elems.reduce((s, p) => s + p.age_6_11, 0);
      const a1214 = elems.reduce((s, p) => s + p.age_12_14, 0);
      const a1564 = elems.reduce((s, p) => s + p.age_15_64, 0);
      const a65 = elems.reduce((s, p) => s + p.age_65_plus, 0);
      const matchCount = elems.reduce((s, p) => s + (this.batchCountsElem.get(p.name) || 0), 0);
      return { ward: w, elemCount: elems.length, jhsCount: jhs.length, total, a05, a611, a1214, a1564, a65, agingRate: total > 0 ? (a65 / total) * 100 : 0, childRate: total > 0 ? ((a05 + a611 + a1214) / total) * 100 : 0, matchCount };
    });
  }

  renderAnalytics() {
    const wardStats = this.computeWardStats();
    const grandPop = wardStats.reduce((s, w) => s + w.total, 0);
    const grand05 = wardStats.reduce((s, w) => s + w.a05, 0);
    const grand611 = wardStats.reduce((s, w) => s + w.a611, 0);
    const grand1214 = wardStats.reduce((s, w) => s + w.a1214, 0);
    const grand65 = wardStats.reduce((s, w) => s + w.a65, 0);

    document.getElementById('analytics-kpis').innerHTML = `
      <div class="kpi-card"><div class="kpi-card-label">堺市 総人口（R8.10末）</div><div class="kpi-card-value">${fmtNum(grandPop)}</div><div class="kpi-card-sub">全7区・92小学校区合算</div></div>
      <div class="kpi-card"><div class="kpi-card-label">未就学児（0〜5歳）</div><div class="kpi-card-value" style="color:var(--teal);">${fmtNum(grand05)}</div><div class="kpi-card-sub">構成比 ${fmtDec((grand05 / grandPop) * 100)}%</div></div>
      <div class="kpi-card"><div class="kpi-card-label">小学生世代（6〜11歳）</div><div class="kpi-card-value" style="color:var(--primary);">${fmtNum(grand611)}</div><div class="kpi-card-sub">1校平均 ${fmtNum(Math.round(grand611 / 92))}人</div></div>
      <div class="kpi-card"><div class="kpi-card-label">中学生世代（12〜14歳）</div><div class="kpi-card-value">${fmtNum(grand1214)}</div><div class="kpi-card-sub">1校平均 ${fmtNum(Math.round(grand1214 / 43))}人</div></div>
      <div class="kpi-card"><div class="kpi-card-label">高齢者（65歳以上）</div><div class="kpi-card-value" style="color:var(--rose);">${fmtDec((grand65 / grandPop) * 100)}%</div><div class="kpi-card-sub">${fmtNum(grand65)}人</div></div>
    `;

    const maxWardPop = Math.max(...wardStats.map((w) => w.total));
    document.getElementById('ward-chart-box').innerHTML = wardStats.map((w) => {
      const wPct = (w.total / maxWardPop) * 100;
      const pChild = ((w.a05 + w.a611 + w.a1214) / w.total) * 100;
      const pWork = (w.a1564 / w.total) * 100;
      const pSen = (w.a65 / w.total) * 100;
      return `
        <div style="margin-bottom:10px;">
          <div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:3px;gap:6px;flex-wrap:wrap;">
            <strong><span class="chip-dot" style="display:inline-block;background:${WARD_COLORS[w.ward]};margin-right:5px;"></span>${w.ward} <span style="font-weight:500;color:var(--text-muted);">(小${w.elemCount}・中${w.jhsCount})</span></strong>
            <span style="font-variant-numeric:tabular-nums;"><strong>${fmtNum(w.total)}人</strong> ｜ 年少 ${fmtDec(pChild)}% / 高齢 ${fmtDec(pSen)}%</span>
          </div>
          <div style="width:${wPct.toFixed(1)}%;height:15px;display:flex;border-radius:5px;overflow:hidden;background:var(--surface-subtle);">
            <div style="width:${pChild.toFixed(1)}%;background:#2563eb;" title="年少(0-14歳): ${fmtDec(pChild)}%"></div>
            <div style="width:${pWork.toFixed(1)}%;background:#64748b;" title="生産年齢(15-64歳): ${fmtDec(pWork)}%"></div>
            <div style="width:${pSen.toFixed(1)}%;background:#e11d48;" title="高齢(65歳+): ${fmtDec(pSen)}%"></div>
          </div>
        </div>`;
    }).join('') + `
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:11.5px;color:var(--text-muted);margin-top:8px;">
        <span><span class="age-dot" style="background:#2563eb"></span>0〜14歳（年少）</span>
        <span><span class="age-dot" style="background:#64748b"></span>15〜64歳（生産年齢）</span>
        <span><span class="age-dot" style="background:#e11d48"></span>65歳以上（高齢）</span>
      </div>`;

    this.renderBuilderTable();
    this.renderRankings();
    this.renderCompareTable();
  }

  renderRankings() {
    const m = this.rankMetric;
    const asc = this.rankOrder === 'asc';
    const isJhs = this.aggUnit === 'junior_high';
    document.getElementById('ranking-card-title').textContent = `${isJhs ? '中学校区' : '小学校区'}ランキング（${asc ? '下位' : '上位'}15）`;

    const { rows } = this.computeBuilderDataset();
    const list = this.aggUnit === 'ward'
      ? this.bundle.elementary.map((f) => ({ ...f.properties, future_ratio: f.properties.age_6_11 > 0 ? (f.properties.age_0_5 / f.properties.age_6_11) * 100 : 0, match_count: this.batchCountsElem.get(f.properties.name) || 0, customNum: 0, jumpType: 'elementary', jumpId: f.properties.id }))
      : rows;

    const items = list.map((r) => ({
      r,
      val: m === 'custom_num' ? (r.customNum ?? 0) : (r[m] ?? 0),
    }));
    items.sort((a, b) => asc ? a.val - b.val : b.val - a.val);
    const top = items.slice(0, 15);
    const maxV = Math.max(1, ...top.map((x) => x.val));

    const fmtVal = (v) => {
      if (m === 'aging_rate' || m === 'future_ratio') return `${fmtDec(v)}%`;
      if (m === 'match_count') return `${fmtNum(v)}件`;
      if (m === 'custom_num') return fmtDec(v, 1);
      if (m === 'density') return fmtNum(Math.round(v));
      return `${fmtNum(Math.round(v))}人`;
    };

    const box = document.getElementById('ranking-chart-box');
    box.innerHTML = `<div class="hbar-list">` + top.map(({ r, val }, i) => `
      <div class="hbar-row" data-rjump-type="${r.jumpType || 'elementary'}" data-rjump="${r.jumpId || ''}" title="${escHtml(r.ward)} ${escHtml(r.name)}（クリックで地図へ）">
        <div class="hbar-name">${i + 1}. ${escHtml(r.name.replace(/小学校$/, '小').replace(/中学校$/, '中'))} <span style="font-size:11px;color:var(--text-faint);">${escHtml(r.ward)}</span></div>
        <div class="hbar-track"><div class="hbar-fill" style="width:${((Math.max(0, val) / maxV) * 100).toFixed(1)}%;background:${WARD_COLORS[r.ward]};"></div></div>
        <div class="hbar-val">${fmtVal(val)}</div>
      </div>`).join('') + `</div>`;

    box.querySelectorAll('[data-rjump]').forEach((row) => {
      row.addEventListener('click', () => {
        if (row.dataset.rjump) this.focusDistrict(row.dataset.rjumpType, row.dataset.rjump);
      });
    });
  }

  renderCompareTable() {
    const wrap = document.getElementById('compare-table-box');
    const schools = this.compareIds.map((id) => this.elemById.get(id)?.properties).filter(Boolean);
    if (schools.length === 0) {
      wrap.innerHTML = `<div style="color:var(--text-muted);font-size:13px;">上のドロップダウンから比較したい小学校区を追加してください。</div>`;
      return;
    }

    const metrics = [
      { label: '行政区', fn: (p) => p.ward },
      { label: '進学先中学校', fn: (p) => p.jhs_str },
      { label: '総人口（R8.10末）', fn: (p) => `${fmtNum(p.pop_total)}人` },
      { label: '未就学児（0〜5歳）', fn: (p) => `${fmtNum(p.age_0_5)}人` },
      { label: '小学生世代（6〜11歳）', fn: (p) => `${fmtNum(p.age_6_11)}人` },
      { label: '中学生世代（12〜14歳）', fn: (p) => `${fmtNum(p.age_12_14)}人` },
      { label: '将来児童比率 (0-5歳÷6-11歳)', fn: (p) => p.age_6_11 > 0 ? `${fmtDec((p.age_0_5 / p.age_6_11) * 100)}%` : '—' },
      { label: '高齢化率（65歳以上）', fn: (p) => `${fmtDec(p.aging_rate)}%` },
      { label: '面積 / 人口密度', fn: (p) => `${fmtDec(p.area_km2, 2)}km² / ${fmtNum(Math.round(p.density))}人` },
      { label: '突合データ件数', fn: (p) => `${fmtNum(this.batchCountsElem.get(p.name) || 0)}件` },
    ];

    wrap.innerHTML = `
      <div class="table-wrapper" style="max-block-size:none;" tabindex="0" role="region" aria-label="学区比較テーブル">
        <table class="data-table" style="min-inline-size:520px;">
          <thead>
            <tr>
              <th scope="col">指標</th>
              ${schools.map((p) => `<th scope="col"><div style="display:flex;align-items:center;justify-content:space-between;gap:6px;"><span>${escHtml(p.name)}</span><button type="button" class="btn btn-sm" data-rm-cmp="${p.id}" aria-label="${escHtml(p.name)}を比較から外す" style="padding:1px 6px;min-height:auto;">✕</button></div></th>`).join('')}
            </tr>
          </thead>
          <tbody>
            ${metrics.map((m) => `<tr><th scope="row" style="font-weight:600;background:var(--surface-subtle);">${m.label}</th>${schools.map((p) => `<td>${escHtml(m.fn(p))}</td>`).join('')}</tr>`).join('')}
          </tbody>
        </table>
      </div>`;

    wrap.querySelectorAll('[data-rm-cmp]').forEach((b) => {
      b.addEventListener('click', () => { this.compareIds = this.compareIds.filter((id) => id !== b.dataset.rmCmp); this.renderCompareTable(); });
    });
  }
}

async function bootstrap() {
  let bundle = window.__SAKAI_BUNDLE__;
  if (!bundle) {
    const res = await fetch('../data/sakai_app_bundle.json');
    bundle = await res.json();
  }
  const app = new SakaiApp(bundle);
  window.__sakaiApp = app;
  app.init();
}

bootstrap().catch((err) => {
  console.error(err);
  document.body.insertAdjacentHTML('afterbegin', `<div style="padding:16px;background:#fee2e2;color:#991b1b;font-weight:700;">データ読込エラー: ${err.message}</div>`);
});
