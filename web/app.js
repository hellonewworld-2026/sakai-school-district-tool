import { SakaiAddressMatcher } from './matcher.js';

// ============================================================================
// Sakai City School District Mapping & Statistical Analytics Tool (v4)
// ============================================================================

const IDB_NAME = 'SakaiSchoolDistrictDB';
const IDB_STORE = 'bundles';
const IDB_KEY = 'sakai_app_bundle_v4';
const WARDS = ['堺区', '中区', '東区', '西区', '南区', '北区', '美原区'];

// All available metrics (Base + Census + Kinki Bureau Medical + BODIK Facilities + Dynamic)
const BUILDER_METRICS = [
  { key: 'pop_total', label: '総人口', unit: '人', group: '人口・年齢', format: 'int' },
  {
    key: 'pop_0_14',
    label: '年少人口 (0-14歳)',
    unit: '人',
    group: '人口・年齢',
    format: 'int',
    calc: (p) => (Number(p.age_0_5) || 0) + (Number(p.age_6_11) || 0) + (Number(p.age_12_14) || 0),
    formula: '0-5歳 + 6-11歳 + 12-14歳'
  },
  { key: 'age_0_5', label: '乳幼児 (0-5歳)', unit: '人', group: '人口・年齢', format: 'int' },
  { key: 'age_6_11', label: '小学生年代 (6-11歳)', unit: '人', group: '人口・年齢', format: 'int' },
  { key: 'age_12_14', label: '中学生年代 (12-14歳)', unit: '人', group: '人口・年齢', format: 'int' },
  { key: 'age_15_64', label: '生産年齢人口 (15-64歳)', unit: '人', group: '人口・年齢', format: 'int' },
  { key: 'age_65_plus', label: '老年人口 (65歳以上)', unit: '人', group: '人口・年齢', format: 'int' },
  { key: 'area_km2', label: '面積', unit: 'km²', group: '人口・年齢', format: 'dec2' },
  { key: 'density', label: '人口密度', unit: '人/km²', group: '人口・年齢', format: 'dec1', numKey: 'pop_total', denKey: 'area_km2', scale: 1, formula: '総人口 ÷ 面積(km²)' },
  { key: 'aging_rate', label: '高齢化率', unit: '%', group: '人口・年齢', format: 'dec1', numKey: 'age_65_plus', denKey: 'pop_total', scale: 100, formula: '65歳以上 ÷ 総人口 × 100' },
  { key: 'child_rate', label: '年少人口割合', unit: '%', group: '人口・年齢', format: 'dec1', numKey: 'pop_0_14', denKey: 'pop_total', scale: 100, formula: '0-14歳 ÷ 総人口 × 100' },
  { key: 'future_ratio', label: '将来児童比', unit: '倍', group: '人口・年齢', format: 'dec2', numKey: 'age_0_5', denKey: 'age_6_11', scale: 1, formula: '0-5歳 ÷ 6-11歳' },

  // 国勢調査（小地域集計）
  { key: 'households', label: '一般世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'single_hh', label: '単独世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'single_hh_rate', label: '単独世帯割合', unit: '%', group: '国勢調査（世帯・住居・暮らし）', format: 'dec1', numKey: 'single_hh', denKey: 'households', scale: 100, formula: '単独世帯 ÷ 一般世帯 × 100' },
  { key: 'child_hh_u6', label: '6歳未満世帯員のいる世帯', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'child_hh_u18', label: '18歳未満世帯員のいる世帯', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'elderly_single_hh', label: '高齢単身世帯', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'owned_homes', label: '持ち家世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'owned_rate', label: '持ち家率', unit: '%', group: '国勢調査（世帯・住居・暮らし）', format: 'dec1', numKey: 'owned_homes', denKey: 'households', scale: 100, formula: '持ち家 ÷ 一般世帯 × 100' },
  { key: 'rented_homes', label: '借家世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'detached_homes', label: '一戸建世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'apartment_homes', label: '共同住宅世帯数', unit: '世帯', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'apartment_rate', label: '共同住宅率', unit: '%', group: '国勢調査（世帯・住居・暮らし）', format: 'dec1', numKey: 'apartment_homes', denKey: 'households', scale: 100, formula: '共同住宅 ÷ 一般世帯 × 100' },
  { key: 'labor_force', label: '労働力人口', unit: '人', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'commute_rail', label: '鉄道通勤通学者', unit: '人', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'rail_commute_rate', label: '鉄道通勤通学率', unit: '%', group: '国勢調査（世帯・住居・暮らし）', format: 'dec1', numKey: 'commute_rail', denKey: 'labor_force', scale: 100, formula: '鉄道通勤 ÷ 労働力人口 × 100' },
  { key: 'commute_car', label: '自動車通勤通学者', unit: '人', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'res_under_5y', label: '居住5年未満人口', unit: '人', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },
  { key: 'res_under5_rate', label: '転入・居住5年未満率', unit: '%', group: '国勢調査（世帯・住居・暮らし）', format: 'dec1', numKey: 'res_under_5y', denKey: 'pop_total', scale: 100, formula: '居住5年未満 ÷ 総人口 × 100' },
  { key: 'res_20y_plus', label: '居住20年以上人口', unit: '人', group: '国勢調査（世帯・住居・暮らし）', format: 'int' },

  // 医療・介護（近畿厚生局・厚労省一次データ＋BODIK）
  { key: 'med_total', label: '医科医療機関数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'med_hospitals', label: '病院数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'med_clinics', label: '医科診療所数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'med_beds', label: '病床数合計', unit: '床', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'dental_count', label: '歯科診療所数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'pharmacy_count', label: '薬局数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'visiting_nurse_count', label: '訪問看護ステーション数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },
  { key: 'kaigo_count', label: '介護事業所数', unit: '施設', group: '医療・介護（近畿厚生局・厚労省）', format: 'int' },

  // 1万人あたり主要指標（ワンクリックパターン統合用）
  { key: 'med_per_10k', label: '医科施設/1万人', unit: '施設/万人', group: '医療・介護（近畿厚生局・厚労省）', format: 'dec2', numKey: 'med_total', denKey: 'pop_total', scale: 10000, formula: '医科数 ÷ 総人口 × 10,000' },
  { key: 'dental_per_10k', label: '歯科/1万人', unit: '施設/万人', group: '医療・介護（近畿厚生局・厚労省）', format: 'dec2', numKey: 'dental_count', denKey: 'pop_total', scale: 10000, formula: '歯科数 ÷ 総人口 × 10,000' },
  { key: 'pharmacy_per_10k', label: '薬局/1万人', unit: '施設/万人', group: '医療・介護（近畿厚生局・厚労省）', format: 'dec2', numKey: 'pharmacy_count', denKey: 'pop_total', scale: 10000, formula: '薬局数 ÷ 総人口 × 10,000' },
  { key: 'childcare_per_1k_u5', label: '保育施設/乳幼児千人', unit: '施設/千人', group: '子育て・防災・公園', format: 'dec2', numKey: 'childcare_count', denKey: 'age_0_5', scale: 1000, formula: '保育等 ÷ 0-5歳人口 × 1,000' },

  // 子育て・防災・公園
  { key: 'childcare_count', label: '保育・こども園・幼稚園', unit: '施設', group: '子育て・防災・公園', format: 'int' },
  { key: 'shelter_count', label: '指定避難所数', unit: '箇所', group: '子育て・防災・公園', format: 'int' },
  { key: 'aed_count', label: 'AED設置施設数', unit: '箇所', group: '子育て・防災・公園', format: 'int' },
  { key: 'park_count', label: '公園数', unit: '箇所', group: '子育て・防災・公園', format: 'int' },
  { key: 'park_area_ha', label: '公園面積', unit: 'ha', group: '子育て・防災・公園', format: 'dec2' },

  // 取り込みデータ
  { key: 'csv_count', label: '取り込みデータ件数', unit: '件', group: '取り込みデータ（CSV/Excel）', format: 'int', requiresBatch: true },
  { key: 'match_rate', label: '取り込み構成比', unit: '%', group: '取り込みデータ（CSV/Excel）', format: 'dec1', requiresBatch: true, formula: '当該校区件数 ÷ 読込総件数 × 100' }
];

// One-click major patterns (integrated formula display, replacing fx button)
const QUICK_PATTERNS = [
  { key: 'aging_rate', label: '高齢化率', formula: '65歳以上 ÷ 総人口 × 100' },
  { key: 'child_rate', label: '年少人口割合', formula: '0-14歳 ÷ 総人口 × 100' },
  { key: 'future_ratio', label: '将来児童比', formula: '0-5歳 ÷ 6-11歳' },
  { key: 'density', label: '人口密度', formula: '総人口 ÷ 面積(km²)' },
  { key: 'owned_rate', label: '持ち家率', formula: '持ち家 ÷ 一般世帯 × 100' },
  { key: 'single_hh_rate', label: '単独世帯割合', formula: '単独世帯 ÷ 一般世帯 × 100' },
  { key: 'med_per_10k', label: '医科 / 1万人', formula: '医科数 ÷ 総人口 × 10,000' },
  { key: 'dental_per_10k', label: '歯科 / 1万人', formula: '歯科数 ÷ 総人口 × 10,000' },
  { key: 'pharmacy_per_10k', label: '薬局 / 1万人', formula: '薬局数 ÷ 総人口 × 10,000' },
  { key: 'childcare_per_1k_u5', label: '保育 / 乳幼児千人', formula: '保育等 ÷ 0-5歳 × 1,000' }
];

const SAMPLE_DATA_ROWS = [
  ['施設名', '区分', '種別', '住所', '定員・数値'],
  ['堺市立総合医療センター', '医療', '病院', '堺市西区家原寺町1丁1番1号', '487'],
  ['ベルランド総合病院', '医療', '病院', '堺市中区東山500番地3', '477'],
  ['大阪労災病院', '医療', '病院', '堺市北区長曽根町1179番地3', '678'],
  ['近畿中央呼吸器センター', '医療', '病院', '堺市北区長曽根町1180番地', '355'],
  ['馬場記念病院', '医療', '病院', '堺市西区浜寺船尾町東4丁244番地', '275'],
  ['清恵会病院', '医療', '病院', '堺市堺区南安井町1丁1番1号', '310'],
  ['耳原総合病院', '医療', '病院', '堺市堺区協和町4丁465番地', '386'],
  ['浅香山病院', '医療', '病院', '堺市堺区今池町3丁3番16号', '634'],
  ['堺咲花病院', '医療', '病院', '堺市中区深井清水町3800', '180'],
  ['林医院', '医療', '診療所', '堺市中区八田寺町２４４－５', '19'],
  ['堺市役所', '行政', '庁舎', '堺市堺区南瓦町3番1号', '1'],
  ['堺区役所', '行政', '区役所', '堺市堺区南瓦町3番1号', '1'],
  ['中区役所', '行政', '区役所', '堺市中区深井沢町2470番地7', '1'],
  ['東区役所', '行政', '区役所', '堺市東区日置荘原寺町195番地1', '1'],
  ['西区役所', '行政', '区役所', '堺市西区鳳東町6丁600番地', '1'],
  ['南区役所', '行政', '区役所', '堺市南区桃山台1丁1番1号', '1'],
  ['北区役所', '行政', '区役所', '堺市北区新金岡町5丁1番4号', '1'],
  ['美原区役所', '行政', '区役所', '堺市美原区黒山167番地1', '1'],
  ['大浜公園', '公園', '総合公園', '堺市堺区大浜北町4丁3番50号', '1'],
  ['浜寺公園', '公園', '府営公園', '堺市西区浜寺公園町', '1'],
  ['大仙公園', '公園', '総合公園', '堺市堺区百舌鳥夕雲町2丁204', '1'],
  ['荒山公園', '公園', '総合公園', '堺市南区宮山台2丁3番1号', '1'],
  ['白鷺公園', '公園', '近隣公園', '堺市東区白鷺町1丁', '1'],
  ['金岡公園', '公園', '総合公園', '堺市北区長曽根町1179-18', '1'],
  ['黒姫山古墳', '文化', '史跡', '堺市美原区黒山', '1'],
  ['堺市立東文化会館', '文化', 'ホール', '堺市東区北野田1084-136', '427'],
  ['堺市立西文化会館', '文化', 'ホール', '堺市西区鳳東町6丁600', '512'],
  ['堺市立美原文化会館', '文化', 'ホール', '堺市美原区黒山167-1', '503'],
  ['ビッグバン', '子育て', '児童館', '堺市南区茶山台1丁9番1号', '1'],
  ['ハーベストの丘', '公園', '農業公園', '堺市南区鉢ヶ峯寺2405-1', '1'],
  ['イオンモール堺北花田', '商業', 'モール', '堺市北区東浅香山町4丁1-12', '1'],
  ['イオンモール堺鉄砲町', '商業', 'モール', '堺市堺区鉄砲町1', '1'],
  ['アリオ鳳', '商業', 'モール', '堺市西区鳳南町3丁199-12', '1'],
  ['ららぽーと堺', '商業', 'モール', '堺市美原区黒山22-1', '1'],
  ['泉北高速鉄道泉ヶ丘駅', '交通', '駅', '堺市南区竹城台1丁1-1', '1']
];

const state = {
  bundle: null,
  matcher: null,
  activeTab: 'map',
  layerType: 'elementary',
  mapMetric: 'pop_total',
  mapWardFocus: 'ALL',
  selectedId: null,
  viewBox: { x: 0, y: 0, w: 1000, h: 1000 },
  baseBox: { x: 0, y: 0, w: 1000, h: 1000 },
  proj: null,
  // Tab 2
  dbView: 'elementary',
  // Tab 3
  rawWorkbook: null,
  rawMatrix: [],
  headerRowIdx: 0,
  headers: [],
  dataRows: [],
  addrColIdx: 0,
  catColIdxs: [],
  numColConfigs: [],
  batchResults: [],
  batchTab: 'detail',
  // Tab 4: Initial display is ONLY pop_total!
  aggUnit: 'elementary',
  builderWard: 'ALL',
  selectedMetrics: ['pop_total'],
  customMetrics: [],
  builderSortCol: 'pop_total',
  builderSortDir: 'desc',
  // Filters
  filterSearch: '',
  filterMetric: 'pop_total',
  filterOp: 'all',
  filterVal: '',
  // Charts
  chartType: 'bar', // 'bar' | 'stacked' | 'combo' | 'scatter'
  // Crosstab
  crosstabLastMatrix: [],
  compareIds: []
};

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function fmtNum(val, format = 'int') {
  if (val === null || val === undefined || Number.isNaN(Number(val))) return '—';
  const n = Number(val);
  if (format === 'int') return Math.round(n).toLocaleString('ja-JP');
  if (format === 'dec1') return n.toLocaleString('ja-JP', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (format === 'dec2') return n.toLocaleString('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return n.toLocaleString('ja-JP');
}

function getAllMetricDefs() {
  const dynamicCats = [];
  const dynamicNums = [];

  if (state.batchResults.length > 0) {
    state.catColIdxs.forEach((cIdx) => {
      const colName = state.headers[cIdx] || `列${cIdx + 1}`;
      const vals = new Set();
      state.batchResults.forEach((r) => vals.add(String(r.rawRow?.[cIdx] ?? '').trim() || '(空欄)'));
      Array.from(vals).slice(0, 30).forEach((v) => {
        dynamicCats.push({
          key: `cat_${cIdx}_${v}`,
          label: `[${colName}] ${v}`,
          unit: '件',
          group: `区分集計: ${colName}`,
          format: 'int',
          isDynamicCat: true,
          isImported: true,
          colIdx: cIdx,
          catVal: v
        });
      });
    });

    state.numColConfigs.forEach((cfg) => {
      const colName = state.headers[cfg.idx] || `列${cfg.idx + 1}`;
      const aggLabel = { sum: '合計', avg: '平均', count: '有効件数', max: '最大', min: '最小' }[cfg.agg] || cfg.agg;
      dynamicNums.push({
        key: `num_${cfg.idx}_${cfg.agg}`,
        label: `[${colName}] (${aggLabel})`,
        unit: '',
        group: '数値項目集計（CSV/Excel）',
        format: cfg.agg === 'avg' ? 'dec1' : 'int',
        isDynamicNum: true,
        isImported: true,
        colIdx: cfg.idx,
        agg: cfg.agg
      });
    });
  }

  return [...BUILDER_METRICS, ...dynamicCats, ...dynamicNums, ...state.customMetrics];
}

// ============================================================================
// IndexedDB
// ============================================================================
function openIDB() {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return reject(new Error('IndexedDB not supported'));
    const req = indexedDB.open(IDB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbGetBundle() {
  try {
    const db = await openIDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });
  } catch { return null; }
}

async function idbSetBundle(bundle) {
  try {
    const db = await openIDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).put(bundle, IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

async function idbClearBundle() {
  try {
    const db = await openIDB();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).delete(IDB_KEY);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });
  } catch {}
}

// ============================================================================
// Bootstrap
// ============================================================================
async function bootstrap() {
  bindEvents();

  let bundle = null;
  if (window.__SAKAI_BUNDLE__) {
    bundle = window.__SAKAI_BUNDLE__;
  } else {
    for (const url of ['./data/sakai_app_bundle.json', '../data/sakai_app_bundle.json']) {
      try {
        const res = await fetch(url);
        if (res.ok) { bundle = await res.json(); break; }
      } catch {}
    }
  }
  if (!bundle) bundle = await idbGetBundle();

  if (bundle) await initWithBundle(bundle);
  else showOfflineGate(true);
}

function showOfflineGate(show) {
  const gate = $('offline-gate');
  if (!gate) return;
  gate.hidden = !show;
  gate.style.display = show ? 'flex' : 'none';
}

async function handleDbFileUpload(file, remember = true) {
  const errEl = $('offline-db-error');
  if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
  try {
    const parsed = JSON.parse(await file.text());
    if (!parsed || !Array.isArray(parsed.elementary) || !Array.isArray(parsed.junior_high)) {
      throw new Error('堺市校区データベースJSONの形式が正しくありません。');
    }
    if (remember) await idbSetBundle(parsed);
    await initWithBundle(parsed);
    showOfflineGate(false);
    $('dialog-offline')?.close();
  } catch (err) {
    if (errEl) { errEl.hidden = false; errEl.textContent = err.message || 'JSONの読み込みに失敗しました。'; }
    else alert(err.message || 'JSONの読み込みに失敗しました。');
  }
}

async function initWithBundle(bundle) {
  state.bundle = bundle;
  state.matcher = new SakaiAddressMatcher(bundle);
  showOfflineGate(false);

  const totalPop = (bundle.elementary || []).reduce((s, f) => s + (Number(f.properties?.pop_total) || 0), 0);
  if ($('hdr-pop')) $('hdr-pop').textContent = `${totalPop.toLocaleString('ja-JP')}人`;
  if ($('hdr-schools')) $('hdr-schools').textContent = `小${bundle.elementary?.length || 0} / 中${bundle.junior_high?.length || 0}`;

  setupProjection();
  renderWardChips();
  populateSelectOptions();
  renderMap();
  renderDatabaseTable();
  renderAnalyticsAll();
}

// ============================================================================
// Events
// ============================================================================
function bindEvents() {
  document.querySelectorAll('[data-tab]').forEach((btn) => btn.addEventListener('click', () => switchTab(btn.dataset.tab)));

  $('btn-theme')?.addEventListener('click', () => {
    const next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', next);
    if ($('theme-label')) $('theme-label').textContent = next === 'dark' ? 'ライト' : 'ダーク';
  });

  $('btn-help')?.addEventListener('click', () => $('dialog-help')?.showModal());
  $('btn-close-help')?.addEventListener('click', () => $('dialog-help')?.close());
  $('btn-sources')?.addEventListener('click', () => $('dialog-sources')?.showModal());
  $('btn-close-sources')?.addEventListener('click', () => $('dialog-sources')?.close());
  $('btn-offline-menu')?.addEventListener('click', () => $('dialog-offline')?.showModal());
  $('btn-close-offline')?.addEventListener('click', () => $('dialog-offline')?.close());

  $('btn-dl-db-json')?.addEventListener('click', () => {
    if (!state.bundle) return alert('データベースがまだ読み込まれていません。');
    downloadText(JSON.stringify(state.bundle), 'sakai_school_district_db.json', 'application/json');
  });
  $('modal-db-file-input')?.addEventListener('change', (e) => { if (e.target.files?.[0]) handleDbFileUpload(e.target.files[0], true); });
  $('btn-clear-cached-db')?.addEventListener('click', async () => { await idbClearBundle(); alert('ブラウザ記憶をクリアしました。'); });

  const gateDrop = $('offline-db-dropzone');
  const gateInput = $('offline-db-input');
  if (gateDrop && gateInput) {
    gateDrop.addEventListener('click', () => gateInput.click());
    gateDrop.addEventListener('dragover', (e) => { e.preventDefault(); gateDrop.classList.add('dragover'); });
    gateDrop.addEventListener('dragleave', () => gateDrop.classList.remove('dragover'));
    gateDrop.addEventListener('drop', (e) => {
      e.preventDefault(); gateDrop.classList.remove('dragover');
      if (e.dataTransfer?.files?.[0]) handleDbFileUpload(e.dataTransfer.files[0], $('chk-remember-db')?.checked !== false);
    });
    gateInput.addEventListener('change', (e) => { if (e.target.files?.[0]) handleDbFileUpload(e.target.files[0], $('chk-remember-db')?.checked !== false); });
  }

  $('btn-open-drawer')?.addEventListener('click', () => { $('map-sidebar')?.classList.add('open'); $('map-drawer-backdrop')?.classList.add('open'); });
  const closeDrawer = () => { $('map-sidebar')?.classList.remove('open'); $('map-drawer-backdrop')?.classList.remove('open'); };
  $('btn-close-drawer')?.addEventListener('click', closeDrawer);
  $('map-drawer-backdrop')?.addEventListener('click', closeDrawer);

  $('map-quick-search-form')?.addEventListener('submit', (e) => { e.preventDefault(); runMapQuickSearch(); });

  const setLayerType = (type) => {
    state.layerType = type; state.selectedId = null;
    document.querySelectorAll('[data-layer-type]').forEach((b) => b.classList.toggle('active', b.dataset.layerType === type));
    document.querySelectorAll('[data-mobile-layer]').forEach((b) => b.classList.toggle('btn-active', b.dataset.mobileLayer === type));
    renderMap();
  };
  document.querySelectorAll('[data-layer-type]').forEach((b) => b.addEventListener('click', () => setLayerType(b.dataset.layerType)));
  document.querySelectorAll('[data-mobile-layer]').forEach((b) => b.addEventListener('click', () => setLayerType(b.dataset.mobileLayer)));

  $('map-metric')?.addEventListener('change', (e) => { state.mapMetric = e.target.value; renderMap(); });
  ['chk-wards', 'chk-railways', 'chk-schools', 'chk-labels', 'chk-matched-pins'].forEach((id) => $(id)?.addEventListener('change', renderMap));
  $('btn-zoom-in')?.addEventListener('click', () => zoomMap(0.75));
  $('btn-zoom-out')?.addEventListener('click', () => zoomMap(1.33));
  $('btn-zoom-reset')?.addEventListener('click', resetZoom);
  setupSvgPanZoom();

  // Tab 2
  document.querySelectorAll('[data-db-view]').forEach((btn) => btn.addEventListener('click', () => {
    state.dbView = btn.dataset.dbView;
    document.querySelectorAll('[data-db-view]').forEach((b) => b.classList.toggle('btn-active', b.dataset.dbView === state.dbView));
    renderDatabaseTable();
  }));
  $('db-ward-filter')?.addEventListener('change', renderDatabaseTable);
  $('db-search')?.addEventListener('input', renderDatabaseTable);
  $('btn-db-export')?.addEventListener('click', exportDatabaseCsv);

  // Tab 3
  $('btn-load-sample-csv')?.addEventListener('click', () => setRawMatrix(SAMPLE_DATA_ROWS.map((r) => [...r]), null));
  const dropZone = $('csv-dropzone'), fileInput = $('csv-file-input');
  if (dropZone && fileInput) {
    dropZone.addEventListener('click', () => fileInput.click());
    dropZone.addEventListener('dragover', (e) => { e.preventDefault(); dropZone.classList.add('dragover'); });
    dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
    dropZone.addEventListener('drop', (e) => { e.preventDefault(); dropZone.classList.remove('dragover'); if (e.dataTransfer?.files?.[0]) loadUploadedFile(e.dataTransfer.files[0]); });
    fileInput.addEventListener('change', (e) => { if (e.target.files?.[0]) loadUploadedFile(e.target.files[0]); });
  }
  $('btn-parse-paste')?.addEventListener('click', () => {
    const txt = $('csv-paste-area')?.value || '';
    if (!txt.trim()) return alert('テキストエリアにデータを貼り付けてください。');
    setRawMatrix(parseDelimitedToMatrix(txt), null);
  });
  $('xlsx-sheet-sel')?.addEventListener('change', (e) => {
    if (!state.rawWorkbook || !window.XLSX) return;
    const sheetName = e.target.value;
    setRawMatrix(window.XLSX.utils.sheet_to_json(state.rawWorkbook.Sheets[sheetName], { header: 1, defval: '' }), state.rawWorkbook, sheetName);
  });
  $('format-header-row')?.addEventListener('change', (e) => { state.headerRowIdx = parseInt(e.target.value, 10) || 0; refreshFormatWizardColumns(); });
  $('csv-addr-col')?.addEventListener('change', (e) => { state.addrColIdx = parseInt(e.target.value, 10) || 0; });
  $('btn-run-match')?.addEventListener('click', runBatchMatch);
  document.querySelectorAll('[data-batch-tab]').forEach((btn) => btn.addEventListener('click', () => {
    state.batchTab = btn.dataset.batchTab;
    document.querySelectorAll('[data-batch-tab]').forEach((b) => b.classList.toggle('btn-active', b.dataset.batchTab === state.batchTab));
    renderBatchTable();
  }));
  $('btn-apply-to-map')?.addEventListener('click', () => {
    state.mapMetric = 'csv_count';
    if ($('map-metric')) $('map-metric').value = 'csv_count';
    switchTab('map'); renderMap();
  });
  $('btn-goto-builder')?.addEventListener('click', () => {
    addAllImportedMetricsToSelection();
    switchTab('analytics');
  });
  $('btn-export-match-detail')?.addEventListener('click', exportBatchDetailCsv);
  $('btn-export-match-agg')?.addEventListener('click', exportBatchAggCsv);

  // Tab 4: Builder, Filters, Imported Bridge, Charts, Crosstab, Exports
  $('btn-goto-matcher')?.addEventListener('click', () => switchTab('matcher'));
  $('btn-add-all-imported')?.addEventListener('click', () => { addAllImportedMetricsToSelection(); renderAnalyticsAll(); });
  $('btn-imported-to-chart')?.addEventListener('click', () => {
    setChartType('stacked');
    if ($('chart-stack-group')) $('chart-stack-group').value = 'imported_cats';
    renderAnalyticsChart();
  });

  document.querySelectorAll('[data-agg-unit]').forEach((btn) => btn.addEventListener('click', () => {
    state.aggUnit = btn.dataset.aggUnit;
    document.querySelectorAll('[data-agg-unit]').forEach((b) => b.classList.toggle('active', b.dataset.aggUnit === state.aggUnit));
    renderAnalyticsAll();
  }));
  $('builder-ward-filter')?.addEventListener('change', (e) => { state.builderWard = e.target.value; renderAnalyticsAll(); });

  // Filters
  $('builder-search')?.addEventListener('input', (e) => { state.filterSearch = e.target.value.trim(); renderBuilderTable(); renderAnalyticsChart(); });
  $('builder-filter-metric')?.addEventListener('change', (e) => { state.filterMetric = e.target.value; renderBuilderTable(); renderAnalyticsChart(); });
  $('builder-filter-op')?.addEventListener('change', (e) => {
    state.filterOp = e.target.value;
    if ($('builder-filter-val')) $('builder-filter-val').hidden = !['gte', 'lte'].includes(state.filterOp);
    renderBuilderTable(); renderAnalyticsChart();
  });
  $('builder-filter-val')?.addEventListener('input', (e) => { state.filterVal = e.target.value; renderBuilderTable(); renderAnalyticsChart(); });
  $('btn-builder-filter-reset')?.addEventListener('click', () => {
    state.filterSearch = ''; state.filterOp = 'all'; state.filterVal = '';
    if ($('builder-search')) $('builder-search').value = '';
    if ($('builder-filter-op')) $('builder-filter-op').value = 'all';
    if ($('builder-filter-val')) { $('builder-filter-val').value = ''; $('builder-filter-val').hidden = true; }
    renderBuilderTable(); renderAnalyticsChart();
  });

  $('btn-add-custom-metric')?.addEventListener('click', addCustomMetric);
  $('btn-clear-metrics')?.addEventListener('click', () => {
    state.selectedMetrics = [];
    renderQuickPatterns(); renderBuilderChips(); renderBuilderTable();
  });
  $('btn-reset-metrics')?.addEventListener('click', () => {
    state.selectedMetrics = ['pop_total'];
    renderQuickPatterns(); renderBuilderChips(); renderBuilderTable();
  });
  $('btn-builder-to-map')?.addEventListener('click', () => {
    const sel = $('builder-map-col-sel')?.value;
    if (sel) { state.mapMetric = sel; if ($('map-metric')) $('map-metric').value = sel; }
    if (state.aggUnit === 'elementary' || state.aggUnit === 'junior_high') setLayerType(state.aggUnit);
    switchTab('map'); renderMap();
  });

  // Exports
  $('btn-builder-export')?.addEventListener('click', exportBuilderCsv);
  $('btn-builder-export-xlsx')?.addEventListener('click', exportBuilderExcel);
  $('btn-builder-export-pptx')?.addEventListener('click', exportBuilderPptx);
  $('btn-builder-export-pdf')?.addEventListener('click', exportBuilderPdf);
  $('btn-export-ward-stats')?.addEventListener('click', exportWardStatsCsv);

  // Charts
  document.querySelectorAll('[data-chart-type]').forEach((btn) => btn.addEventListener('click', () => setChartType(btn.dataset.chartType)));
  ['chart-bar-metric', 'chart-bar-order', 'chart-stack-group', 'chart-stack-mode', 'chart-combo-bar', 'chart-combo-line', 'chart-scatter-x', 'chart-scatter-y']
    .forEach((id) => $(id)?.addEventListener('change', renderAnalyticsChart));

  // Crosstab
  ['crosstab-row', 'crosstab-col', 'crosstab-val', 'crosstab-mode'].forEach((id) => $(id)?.addEventListener('change', renderCrosstab));
  $('btn-export-crosstab-csv')?.addEventListener('click', exportCrosstabCsv);
  $('btn-export-crosstab-xlsx')?.addEventListener('click', exportCrosstabExcel);

  // Compare
  $('compare-school-select')?.addEventListener('change', (e) => {
    const id = e.target.value;
    if (id && !state.compareIds.includes(id)) {
      if (state.compareIds.length >= 6) state.compareIds.shift();
      state.compareIds.push(id);
      renderCompareTable();
    }
    e.target.value = '';
  });
}

function switchTab(tabName) {
  state.activeTab = tabName;
  document.querySelectorAll('[data-tab]').forEach((b) => {
    const active = b.dataset.tab === tabName;
    b.classList.toggle('active', active);
    b.setAttribute('aria-selected', active ? 'true' : 'false');
  });
  document.querySelectorAll('[data-panel]').forEach((p) => {
    if (p.dataset.panel === tabName) p.removeAttribute('hidden');
    else p.setAttribute('hidden', 'until-found');
  });
}

function setChartType(type) {
  state.chartType = type;
  document.querySelectorAll('[data-chart-type]').forEach((b) => b.classList.toggle('active', b.dataset.chartType === type));
  ['bar', 'stacked', 'combo', 'scatter'].forEach((t) => {
    const el = $(`chart-opt-${t}`);
    if (el) el.style.display = t === type ? 'flex' : 'none';
  });
  renderAnalyticsChart();
}

// ============================================================================
// SVG Projection & Map
// ============================================================================
function setupProjection() {
  const b = state.bundle?.meta?.bounds || [135.40, 34.42, 135.59, 34.61];
  const [minLng, minLat, maxLng, maxLat] = b;
  const pad = 0.008;
  const lng0 = minLng - pad, lng1 = maxLng + pad, lat0 = minLat - pad, lat1 = maxLat + pad;
  const cosLat = Math.cos(((lat0 + lat1) / 2) * Math.PI / 180);
  const wDeg = (lng1 - lng0) * cosLat, hDeg = (lat1 - lat0);
  const W = 1000, H = Math.round((hDeg / wDeg) * W);

  state.proj = (lng, lat) => [((lng - lng0) * cosLat / wDeg) * W, ((lat1 - lat) / hDeg) * H];
  state.baseBox = { x: 0, y: 0, w: W, h: H };
  state.viewBox = { x: 0, y: 0, w: W, h: H };
}

function zoomMap(factor) {
  const vb = state.viewBox;
  const nw = vb.w * factor, nh = vb.h * factor;
  vb.x += (vb.w - nw) / 2; vb.y += (vb.h - nh) / 2;
  vb.w = nw; vb.h = nh;
  applyViewBox();
}

function resetZoom() { state.viewBox = { ...state.baseBox }; applyViewBox(); }

function applyViewBox() {
  const svg = $('sakai-map-svg');
  if (!svg) return;
  svg.setAttribute('viewBox', `${state.viewBox.x.toFixed(1)} ${state.viewBox.y.toFixed(1)} ${state.viewBox.w.toFixed(1)} ${state.viewBox.h.toFixed(1)}`);
}

function setupSvgPanZoom() {
  const svg = $('sakai-map-svg');
  if (!svg) return;
  let dragging = false, startX = 0, startY = 0;
  svg.addEventListener('pointerdown', (e) => {
    if (e.target.closest('[data-dist-id]')) return;
    dragging = true; startX = e.clientX; startY = e.clientY;
    svg.setPointerCapture(e.pointerId);
  });
  svg.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const rect = svg.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    state.viewBox.x -= ((e.clientX - startX) / rect.width) * state.viewBox.w;
    state.viewBox.y -= ((e.clientY - startY) / rect.height) * state.viewBox.h;
    startX = e.clientX; startY = e.clientY;
    applyViewBox();
  });
  svg.addEventListener('pointerup', () => { dragging = false; });
  svg.addEventListener('wheel', (e) => { e.preventDefault(); zoomMap(e.deltaY > 0 ? 1.15 : 0.87); }, { passive: false });
}

function geomToSvgPath(geometry) {
  if (!geometry || !state.proj) return '';
  const ringToD = (ring) => ring.map((pt, i) => {
    const [x, y] = state.proj(pt[0], pt[1]);
    return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
  }).join('') + 'Z';
  if (geometry.type === 'Polygon') return geometry.coordinates.map(ringToD).join(' ');
  if (geometry.type === 'MultiPolygon') return geometry.coordinates.map((poly) => poly.map(ringToD).join(' ')).join(' ');
  return '';
}

function getColorScale(val, min, max) {
  if (val === null || val === undefined || Number.isNaN(val)) return '#e2e8f0';
  if (max <= min) return '#3b82f6';
  const t = Math.max(0, Math.min(1, (val - min) / (max - min)));
  const palette = ['#eff6ff', '#bfdbfe', '#60a5fa', '#2563eb', '#1e40af', '#1e3a8a'];
  return palette[Math.min(palette.length - 1, Math.floor(t * palette.length))];
}

function renderWardChips() {
  const wrap = $('map-ward-chips');
  if (!wrap) return;
  wrap.innerHTML = ['ALL', ...WARDS].map((w) => `
    <button type="button" class="ward-chip ${state.mapWardFocus === w ? 'active' : ''}" data-ward="${esc(w)}">${w === 'ALL' ? '全域' : esc(w)}</button>
  `).join('');
  wrap.querySelectorAll('.ward-chip').forEach((btn) => btn.addEventListener('click', () => {
    state.mapWardFocus = btn.dataset.ward;
    renderWardChips(); renderMap();
  }));
}

function renderMap() {
  const svg = $('sakai-map-svg');
  if (!svg || !state.bundle || !state.proj) return;
  applyViewBox();

  const features = state.bundle[state.layerType] || [];
  const dataset = computeBuilderDataset(state.layerType, 'ALL');
  const valMap = new Map();
  const vals = [];
  dataset.forEach((row) => {
    const v = row.values[state.mapMetric];
    if (typeof v === 'number' && !Number.isNaN(v)) { valMap.set(row.id, v); vals.push(v); }
  });
  const min = vals.length ? Math.min(...vals) : 0;
  const max = vals.length ? Math.max(...vals) : 1;
  const metricDef = getAllMetricDefs().find((m) => m.key === state.mapMetric) || { label: state.mapMetric, unit: '', format: 'dec1' };

  let html = '<g class="layer-districts">';
  features.forEach((f) => {
    const p = f.properties || {};
    const d = geomToSvgPath(f.geometry);
    if (!d) return;
    const dim = state.mapWardFocus !== 'ALL' && p.ward !== state.mapWardFocus;
    const fill = getColorScale(valMap.get(p.id), min, max);
    const isSel = state.selectedId === p.id;
    html += `<path d="${d}" data-dist-id="${esc(p.id)}" fill="${fill}" fill-opacity="${dim ? 0.2 : 0.78}" stroke="${isSel ? '#dc2626' : '#334155'}" stroke-width="${isSel ? 2.4 : 0.7}" style="cursor:pointer;" />`;
  });
  html += '</g>';

  if ($('chk-wards')?.checked && Array.isArray(state.bundle.wards)) {
    html += '<g class="layer-wards" pointer-events="none">';
    state.bundle.wards.forEach((wf) => {
      const d = geomToSvgPath(wf.geometry);
      if (d) html += `<path d="${d}" fill="none" stroke="#0f172a" stroke-width="1.4" stroke-dasharray="4 3" opacity="0.55" />`;
    });
    html += '</g>';
  }
  if ($('chk-railways')?.checked && state.bundle.railways) {
    html += '<g class="layer-railways" pointer-events="none">';
    (state.bundle.railways.lines || []).forEach((ln) => {
      const pts = (ln.coords || []).map((c, i) => {
        const [x, y] = state.proj(c[0], c[1]);
        return `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      }).join('');
      if (pts) html += `<path d="${pts}" fill="none" stroke="#475569" stroke-width="1.2" opacity="0.7" />`;
    });
    (state.bundle.railways.stations || []).forEach((st) => {
      const [x, y] = state.proj(st.lng, st.lat);
      html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2" fill="#f8fafc" stroke="#334155" stroke-width="0.9" />`;
    });
    html += '</g>';
  }
  const showSchools = $('chk-schools')?.checked, showLabels = $('chk-labels')?.checked;
  if (showSchools || showLabels) {
    html += '<g class="layer-schools" pointer-events="none">';
    features.forEach((f) => {
      const p = f.properties || {};
      if (state.mapWardFocus !== 'ALL' && p.ward !== state.mapWardFocus) return;
      const lng = p.lng ?? p.centroid?.[0], lat = p.lat ?? p.centroid?.[1];
      if (!lng || !lat) return;
      const [x, y] = state.proj(lng, lat);
      if (showSchools) html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.6" fill="#dc2626" stroke="#fff" stroke-width="0.8" />`;
      if (showLabels) {
        const shortName = (p.name || '').replace(/(小学校|中学校)$/, '');
        html += `<text x="${x.toFixed(1)}" y="${(y - 4).toFixed(1)}" font-size="7.5" font-weight="600" text-anchor="middle" fill="#0f172a" stroke="#ffffff" stroke-width="2" paint-order="stroke">${esc(shortName)}</text>`;
      }
    });
    html += '</g>';
  }
  if ($('chk-matched-pins')?.checked && state.batchResults.length > 0) {
    html += '<g class="layer-matched" pointer-events="none">';
    state.batchResults.forEach((r) => {
      if (r.coord?.lng && r.coord?.lat) {
        const [x, y] = state.proj(r.coord.lng, r.coord.lat);
        html += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="#16a34a" stroke="#fff" stroke-width="1" />`;
      }
    });
    html += '</g>';
  }

  svg.innerHTML = html;
  const tooltip = $('map-tooltip');
  const propMap = new Map(features.map((f) => [f.properties.id, f.properties]));
  svg.querySelectorAll('[data-dist-id]').forEach((el) => {
    const id = el.dataset.distId, p = propMap.get(id);
    if (!p) return;
    el.addEventListener('mouseenter', () => {
      if (!tooltip) return;
      tooltip.innerHTML = `<strong>${esc(p.name)}</strong> (${esc(p.ward)})<br>${esc(metricDef.label)}: ${fmtNum(valMap.get(id), metricDef.format)} ${esc(metricDef.unit || '')}`;
      tooltip.style.display = 'block';
    });
    el.addEventListener('mousemove', (e) => {
      if (!tooltip) return;
      const stage = svg.parentElement.getBoundingClientRect();
      tooltip.style.left = `${e.clientX - stage.left + 12}px`;
      tooltip.style.top = `${e.clientY - stage.top + 12}px`;
    });
    el.addEventListener('mouseleave', () => { if (tooltip) tooltip.style.display = 'none'; });
    el.addEventListener('click', () => { state.selectedId = id; renderMap(); renderInspector(p); });
  });

  if ($('map-legend')) {
    $('map-legend').innerHTML = `
      <div style="font-weight:700;font-size:12px;margin-bottom:4px;">${esc(metricDef.label)}</div>
      <div style="font-size:11px;color:var(--text-muted);">${fmtNum(min, metricDef.format)} 〜 ${fmtNum(max, metricDef.format)} ${esc(metricDef.unit || '')}</div>
    `;
  }
}

function renderInspector(p) {
  const box = $('map-inspector');
  if (!box) return;
  if (!p) {
    box.innerHTML = '<div style="padding:14px;color:var(--text-muted);font-size:12.5px;">地図上の校区をクリックすると詳細データが表示されます。</div>';
    return;
  }
  const pop014 = (Number(p.age_0_5) || 0) + (Number(p.age_6_11) || 0) + (Number(p.age_12_14) || 0);
  box.innerHTML = `
    <div style="padding:14px;">
      <div style="font-size:11px;color:var(--primary);font-weight:700;">${esc(p.ward)}</div>
      <h2 style="margin:2px 0 8px;font-size:16px;">${esc(p.name)}</h2>
      ${p.jhs_str ? `<div style="font-size:12px;color:var(--text-muted);margin-bottom:10px;">進学先中学校: <strong>${esc(p.jhs_str)}</strong></div>` : ''}
      <div class="inspector-grid">
        <div><span>総人口</span><strong>${fmtNum(p.pop_total)}人</strong></div>
        <div><span>年少(0-14歳)</span><strong>${fmtNum(pop014)}人</strong></div>
        <div><span>老年(65歳以上)</span><strong>${fmtNum(p.age_65_plus)}人</strong></div>
        <div><span>一般世帯数</span><strong>${fmtNum(p.households)}世帯</strong></div>
        <div><span>6歳未満世帯</span><strong>${fmtNum(p.child_hh_u6)}世帯</strong></div>
        <div><span>高齢単身世帯</span><strong>${fmtNum(p.elderly_single_hh)}世帯</strong></div>
        <div><span>医科(近畿厚生局)</span><strong>${fmtNum(p.med_total)}施設</strong></div>
        <div><span>歯科診療所</span><strong>${fmtNum(p.dental_count)}施設</strong></div>
        <div><span>薬局</span><strong>${fmtNum(p.pharmacy_count)}施設</strong></div>
        <div><span>訪問看護</span><strong>${fmtNum(p.visiting_nurse_count)}施設</strong></div>
        <div><span>保育・幼稚園</span><strong>${fmtNum(p.childcare_count)}施設</strong></div>
        <div><span>介護事業所</span><strong>${fmtNum(p.kaigo_count)}施設</strong></div>
        <div><span>指定避難所</span><strong>${fmtNum(p.shelter_count)}箇所</strong></div>
        <div><span>公園</span><strong>${fmtNum(p.park_count)}箇所</strong></div>
      </div>
    </div>
  `;
}

function runMapQuickSearch() {
  const q = ($('map-quick-search')?.value || '').trim();
  const out = $('map-quick-result');
  if (!out || !state.bundle || !state.matcher) return;
  if (!q) { out.innerHTML = ''; return; }

  const allF = [...(state.bundle.elementary || []), ...(state.bundle.junior_high || [])];
  const schoolHit = allF.find((f) => f.properties.name.includes(q));
  if (schoolHit && !/[0-9０-９番町丁]/.test(q)) {
    state.layerType = schoolHit.properties.name.endsWith('中学校') ? 'junior_high' : 'elementary';
    state.selectedId = schoolHit.properties.id;
    renderMap(); renderInspector(schoolHit.properties);
    out.innerHTML = `<div class="quick-res-box"><strong>${esc(schoolHit.properties.name)}</strong> (${esc(schoolHit.properties.ward)}) を選択しました。</div>`;
    return;
  }

  const res = state.matcher.match(q, { provisional: true });
  const statusLabel = {
    MATCHED: '確定', MATCHED_BANCHI: '番地確定', MATCHED_GEO: '街区GIS確定',
    PROVISIONAL: '仮割当', AMBIGUOUS: '要確認', UNMATCHED: '未判定'
  }[res.status] || res.status;

  out.innerHTML = `
    <div class="quick-res-box">
      <div style="font-weight:700;margin-bottom:4px;">[${esc(statusLabel)}] ${esc(res.ward || '')} ${esc(res.town || '')}</div>
      <div>小学校区: <strong>${esc(res.elementary || (res.elementaryCandidates || []).join(' / ') || '—')}</strong></div>
      <div>中学校区: <strong>${esc(res.juniorHigh || (res.juniorHighCandidates || []).join(' / ') || '—')}</strong></div>
      ${res.reason ? `<div style="font-size:11px;color:var(--text-muted);margin-top:3px;">${esc(res.reason)}</div>` : ''}
    </div>
  `;

  const targetName = state.layerType === 'elementary' ? res.elementary : res.juniorHigh;
  if (targetName) {
    const f = (state.bundle[state.layerType] || []).find((x) => x.properties.name === targetName);
    if (f) { state.selectedId = f.properties.id; renderMap(); renderInspector(f.properties); }
  }
}

// ============================================================================
// Tab 2: Database
// ============================================================================
function renderDatabaseTable() {
  const table = $('db-table');
  if (!table || !state.bundle) return;
  const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
  const ward = $('db-ward-filter')?.value || 'ALL';
  const q = ($('db-search')?.value || '').trim();

  if (state.dbView === 'elementary' || state.dbView === 'junior_high') {
    const rows = (state.bundle[state.dbView] || [])
      .map((f) => f.properties)
      .filter((p) => (ward === 'ALL' || p.ward === ward) && (!q || p.name.includes(q) || (p.address || '').includes(q)));

    thead.innerHTML = `
      <tr>
        <th>区</th><th>学校名</th><th class="num">総人口</th><th class="num">年少(0-14)</th><th class="num">老年(65+)</th>
        <th class="num">一般世帯</th><th class="num">医科</th><th class="num">歯科</th><th class="num">薬局</th><th class="num">訪看</th><th class="num">保育等</th><th class="num">介護</th>
      </tr>
    `;
    tbody.innerHTML = rows.map((p) => {
      const pop014 = (Number(p.age_0_5) || 0) + (Number(p.age_6_11) || 0) + (Number(p.age_12_14) || 0);
      return `
        <tr data-jump-id="${esc(p.id)}" style="cursor:pointer;">
          <td>${esc(p.ward)}</td><td><strong>${esc(p.name)}</strong></td>
          <td class="num">${fmtNum(p.pop_total)}</td><td class="num">${fmtNum(pop014)}</td><td class="num">${fmtNum(p.age_65_plus)}</td>
          <td class="num">${fmtNum(p.households)}</td><td class="num">${fmtNum(p.med_total)}</td><td class="num">${fmtNum(p.dental_count)}</td>
          <td class="num">${fmtNum(p.pharmacy_count)}</td><td class="num">${fmtNum(p.visiting_nurse_count)}</td>
          <td class="num">${fmtNum(p.childcare_count)}</td><td class="num">${fmtNum(p.kaigo_count)}</td>
        </tr>
      `;
    }).join('');
    tbody.querySelectorAll('[data-jump-id]').forEach((tr) => tr.addEventListener('click', () => {
      state.layerType = state.dbView; state.selectedId = tr.dataset.jumpId; switchTab('map'); renderMap();
    }));
  } else if (state.dbView === 'rules') {
    const rules = (state.bundle.elem_rules || []).filter((r) => (ward === 'ALL' || r.area_ward === ward) && (!q || r.town_raw.includes(q) || r.school.includes(q)));
    thead.innerHTML = '<tr><th>区</th><th>町丁表記</th><th>指定小学校</th><th>種別</th><th>備考</th></tr>';
    tbody.innerHTML = rules.slice(0, 500).map((r) => `<tr><td>${esc(r.area_ward)}</td><td>${esc(r.town_raw)}</td><td><strong>${esc(r.school)}</strong></td><td>${esc(r.pattern_kind)}</td><td>${esc(r.note)}</td></tr>`).join('');
  } else if (state.dbView === 'kyoka') {
    const kyoka = (state.bundle.kyoka_rules || []).filter((k) => (ward === 'ALL' || k.ward === ward) && (!q || k.town_raw.includes(q) || k.designated_elem.includes(q) || k.permitted_elem.includes(q)));
    thead.innerHTML = '<tr><th>区</th><th>町丁表記</th><th>指定小学校</th><th>許可小学校</th><th>指定中学校</th><th>許可中学校</th></tr>';
    tbody.innerHTML = kyoka.map((k) => `<tr><td>${esc(k.ward)}</td><td>${esc(k.town_raw)}</td><td>${esc(k.designated_elem)}</td><td><strong>${esc(k.permitted_elem)}</strong></td><td>${esc(k.designated_jhs)}</td><td><strong>${esc(k.permitted_jhs)}</strong></td></tr>`).join('');
  }
}

function exportDatabaseCsv() {
  if (!state.bundle) return;
  const view = state.dbView === 'junior_high' ? 'junior_high' : 'elementary';
  const rows = (state.bundle[view] || []).map((f) => f.properties);
  const cols = ['ward', 'name', 'pop_total', 'age_0_5', 'age_6_11', 'age_12_14', 'age_15_64', 'age_65_plus', 'households', 'child_hh_u6', 'elderly_single_hh', 'med_total', 'dental_count', 'pharmacy_count', 'visiting_nurse_count', 'childcare_count', 'kaigo_count', 'shelter_count', 'park_count'];
  const lines = [cols.join(',')];
  rows.forEach((p) => lines.push(cols.map((c) => `"${String(p[c] ?? '').replace(/"/g, '""')}"`).join(',')));
  downloadText('\uFEFF' + lines.join('\n'), `sakai_${view}_database.csv`, 'text/csv;charset=utf-8');
}

// ============================================================================
// Tab 3: Format Wizard & Batch Matcher
// ============================================================================
function parseDelimitedToMatrix(text) {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const delim = (lines[0].split('\t').length > lines[0].split(',').length) ? '\t' : ',';
  return lines.map((line) => {
    if (delim === '\t') return line.split('\t').map((c) => c.trim());
    const row = []; let cur = '', inQ = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inQ) {
        if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') inQ = false;
        else cur += ch;
      } else {
        if (ch === '"') inQ = true;
        else if (ch === ',') { row.push(cur.trim()); cur = ''; }
        else cur += ch;
      }
    }
    row.push(cur.trim());
    return row;
  });
}

async function loadUploadedFile(file) {
  const name = file.name.toLowerCase();
  if (name.endsWith('.xlsx') || name.endsWith('.xls')) {
    if (!window.XLSX) return alert('Excel読み込みライブラリが読み込まれていません。');
    const wb = window.XLSX.read(await file.arrayBuffer(), { type: 'array' });
    const first = wb.SheetNames[0];
    setRawMatrix(window.XLSX.utils.sheet_to_json(wb.Sheets[first], { header: 1, defval: '' }), wb, first);
  } else {
    const buf = await file.arrayBuffer();
    let text = new TextDecoder('utf-8').decode(buf);
    if (text.includes('\uFFFD')) { try { text = new TextDecoder('shift_jis').decode(buf); } catch {} }
    setRawMatrix(parseDelimitedToMatrix(text), null);
  }
}

function setRawMatrix(matrix, workbook = null, activeSheet = '') {
  state.rawWorkbook = workbook;
  state.rawMatrix = matrix.filter((r) => Array.isArray(r) && r.some((c) => String(c ?? '').trim() !== ''));
  if (!state.rawMatrix.length) return alert('データ行が見つかりませんでした。');
  if ($('format-wizard')) $('format-wizard').hidden = false;

  const sheetWrap = $('xlsx-sheet-wrap'), sheetSel = $('xlsx-sheet-sel');
  if (sheetWrap && sheetSel) {
    if (workbook && workbook.SheetNames.length > 0) {
      sheetWrap.hidden = false;
      sheetSel.innerHTML = workbook.SheetNames.map((s) => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
      if (activeSheet) sheetSel.value = activeSheet;
    } else sheetWrap.hidden = true;
  }

  const headerSel = $('format-header-row');
  if (headerSel) {
    const maxH = Math.min(9, state.rawMatrix.length - 1);
    headerSel.innerHTML = '';
    for (let i = 0; i <= maxH; i++) {
      const opt = document.createElement('option');
      opt.value = String(i);
      opt.textContent = `${i + 1}行目: ${state.rawMatrix[i].slice(0, 4).map((c) => String(c ?? '')).join(' | ').slice(0, 45)}`;
      headerSel.appendChild(opt);
    }
    state.headerRowIdx = 0; headerSel.value = '0';
  }
  refreshFormatWizardColumns();
}

function refreshFormatWizardColumns() {
  const rawH = state.rawMatrix[state.headerRowIdx] || [];
  state.headers = rawH.map((c, idx) => String(c ?? '').trim() || `列${idx + 1}`);
  state.dataRows = state.rawMatrix.slice(state.headerRowIdx + 1);
  if ($('format-row-count')) $('format-row-count').textContent = `${state.dataRows.length.toLocaleString('ja-JP')} 件`;

  let guessedAddr = state.headers.findIndex((h) => /住所|所在地|address|addr/i.test(h));
  if (guessedAddr < 0) guessedAddr = 0;
  state.addrColIdx = guessedAddr;

  if ($('csv-addr-col')) {
    $('csv-addr-col').innerHTML = state.headers.map((h, i) => `<option value="${i}">${esc(h)}</option>`).join('');
    $('csv-addr-col').value = String(guessedAddr);
  }
  if ($('format-cat-cols')) {
    $('format-cat-cols').innerHTML = state.headers.map((h, i) => {
      if (i === guessedAddr) return '';
      const chk = /区分|種別|分類|カテゴリ|type|category/i.test(h) ? 'checked' : '';
      return `<label class="check-pill"><input type="checkbox" class="chk-cat-col" value="${i}" ${chk}> ${esc(h)}</label>`;
    }).join('');
  }
  if ($('format-num-cols')) {
    $('format-num-cols').innerHTML = state.headers.map((h, i) => {
      if (i === guessedAddr) return '';
      const sample = state.dataRows.slice(0, 15).map((r) => String(r[i] ?? '').replace(/,/g, '').trim()).filter(Boolean);
      const isNum = sample.length > 0 && sample.every((v) => !Number.isNaN(Number(v)));
      const chk = (isNum || /数|額|定員|面積|人口|件|bed|count/i.test(h)) ? 'checked' : '';
      return `
        <div class="num-col-row">
          <label class="check-pill"><input type="checkbox" class="chk-num-col" value="${i}" ${chk}> ${esc(h)}</label>
          <select class="sel-num-agg" data-col-idx="${i}" aria-label="${esc(h)}の集計方法">
            <option value="sum">合計 (SUM)</option><option value="avg">平均 (AVG)</option>
            <option value="count">有効件数 (COUNT)</option><option value="max">最大 (MAX)</option><option value="min">最小 (MIN)</option>
          </select>
        </div>
      `;
    }).join('');
  }
}

function runBatchMatch() {
  if (!state.matcher || !state.dataRows.length) return;
  state.addrColIdx = parseInt($('csv-addr-col')?.value ?? '0', 10);
  state.catColIdxs = Array.from(document.querySelectorAll('.chk-cat-col:checked')).map((el) => parseInt(el.value, 10));
  state.numColConfigs = Array.from(document.querySelectorAll('.chk-num-col:checked')).map((el) => {
    const idx = parseInt(el.value, 10);
    return { idx, agg: document.querySelector(`.sel-num-agg[data-col-idx="${idx}"]`)?.value || 'sum' };
  });

  const provisional = $('chk-provisional-mode')?.checked !== false;
  state.batchResults = state.dataRows.map((row) => {
    const addr = String(row[state.addrColIdx] ?? '').trim();
    const m = addr ? state.matcher.match(addr, { provisional }) : { status: 'UNMATCHED', input: '' };
    return { ...m, rawRow: row };
  });

  if ($('batch-results-area')) $('batch-results-area').hidden = false;
  if ($('batch-empty-guide')) $('batch-empty-guide').hidden = true;
  if ($('tab-match-count')) { $('tab-match-count').hidden = false; $('tab-match-count').textContent = String(state.batchResults.length); }

  const importedDefs = getAllMetricDefs().filter((d) => d.isImported || d.requiresBatch);
  if ($('batch-bridge-desc')) {
    $('batch-bridge-desc').textContent = `生成された項目 (${importedDefs.length}件): 取り込み件数、区分別内訳、数値集計項目が自由統計・クロス集計・グラフで利用できます。`;
  }

  renderBatchKpis();
  renderBatchTable();
  populateSelectOptions();
  renderAnalyticsAll();
}

function addAllImportedMetricsToSelection() {
  const importedKeys = getAllMetricDefs().filter((d) => d.isImported || d.requiresBatch).map((d) => d.key);
  importedKeys.forEach((k) => { if (!state.selectedMetrics.includes(k)) state.selectedMetrics.push(k); });
}

function renderBatchKpis() {
  const box = $('batch-kpi-cards');
  if (!box) return;
  const total = state.batchResults.length;
  const exact = state.batchResults.filter((r) => ['MATCHED', 'MATCHED_BANCHI', 'MATCHED_GEO'].includes(r.status)).length;
  const prov = state.batchResults.filter((r) => r.status === 'PROVISIONAL').length;
  const amb = state.batchResults.filter((r) => r.status === 'AMBIGUOUS').length;
  const unm = state.batchResults.filter((r) => !r.status || r.status === 'UNMATCHED').length;
  box.innerHTML = `
    <div class="summary-card"><div class="summary-val">${total}</div><div class="summary-lbl">読込総件数</div></div>
    <div class="summary-card"><div class="summary-val" style="color:var(--ok);">${exact}</div><div class="summary-lbl">確定判定</div></div>
    <div class="summary-card"><div class="summary-val" style="color:var(--warn);">${prov}</div><div class="summary-lbl">仮割当</div></div>
    <div class="summary-card"><div class="summary-val">${amb + unm}</div><div class="summary-lbl">要確認 / 未判定</div></div>
  `;
}

function renderBatchTable() {
  const table = $('batch-table');
  if (!table) return;
  const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
  if (state.batchTab === 'detail') {
    thead.innerHTML = '<tr><th>#</th><th>入力住所</th><th>判定</th><th>小学校区</th><th>中学校区</th><th>判定理由</th></tr>';
    tbody.innerHTML = state.batchResults.slice(0, 300).map((r, i) => `
      <tr>
        <td>${i + 1}</td><td>${esc(r.input)}</td><td>${esc(r.status)}</td>
        <td><strong>${esc(r.elementary || (r.elementaryCandidates || []).join(' / ') || '—')}</strong></td>
        <td>${esc(r.juniorHigh || (r.juniorHighCandidates || []).join(' / ') || '—')}</td>
        <td style="font-size:11.5px;color:var(--text-muted);">${esc(r.reason || '')}</td>
      </tr>
    `).join('');
  } else {
    const unit = state.batchTab === 'agg_jhs' ? 'junior_high' : 'elementary';
    const dataset = computeBuilderDataset(unit, 'ALL');
    thead.innerHTML = '<tr><th>区</th><th>校区名</th><th class="num">該当件数</th><th class="num">総人口</th></tr>';
    tbody.innerHTML = dataset.filter((d) => (d.values.csv_count || 0) > 0)
      .sort((a, b) => (b.values.csv_count || 0) - (a.values.csv_count || 0))
      .map((d) => `<tr><td>${esc(d.ward)}</td><td><strong>${esc(d.name)}</strong></td><td class="num"><strong>${fmtNum(d.values.csv_count)}</strong></td><td class="num">${fmtNum(d.values.pop_total)}</td></tr>`).join('');
  }
}

function exportBatchDetailCsv() {
  if (!state.batchResults.length) return;
  const headers = [...state.headers, '判定結果', '小学校区', '中学校区', '判定理由'];
  const lines = [headers.map((h) => `"${String(h).replace(/"/g, '""')}"`).join(',')];
  state.batchResults.forEach((r) => {
    const row = [...(r.rawRow || []), r.status, r.elementary || (r.elementaryCandidates || []).join(' / '), r.juniorHigh || (r.juniorHighCandidates || []).join(' / '), r.reason || ''];
    lines.push(row.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','));
  });
  downloadText('\uFEFF' + lines.join('\n'), 'sakai_matched_detail.csv', 'text/csv;charset=utf-8');
}

function exportBatchAggCsv() {
  const unit = state.batchTab === 'agg_jhs' ? 'junior_high' : 'elementary';
  const dataset = computeBuilderDataset(unit, 'ALL');
  const lines = ['区,校区名,該当件数,総人口'];
  dataset.forEach((d) => lines.push(`"${d.ward}","${d.name}",${d.values.csv_count || 0},${d.values.pop_total || 0}`));
  downloadText('\uFEFF' + lines.join('\n'), `sakai_matched_agg_${unit}.csv`, 'text/csv;charset=utf-8');
}

// ============================================================================
// Tab 4: Free Builder, Filters, Quick Patterns, Crosstab, 4 Charts, Exports
// ============================================================================
function populateSelectOptions() {
  const defs = getAllMetricDefs();
  const grouped = new Map();
  defs.forEach((d) => {
    if (d.requiresBatch && state.batchResults.length === 0) return;
    const g = d.group || 'その他';
    if (!grouped.has(g)) grouped.set(g, []);
    grouped.get(g).push(d);
  });

  const fillGrouped = (selEl, currentVal) => {
    if (!selEl) return;
    const prev = selEl.value;
    selEl.innerHTML = '';
    grouped.forEach((items, groupName) => {
      const og = document.createElement('optgroup');
      og.label = groupName;
      items.forEach((it) => {
        const opt = document.createElement('option');
        opt.value = it.key;
        opt.textContent = it.unit ? `${it.label} (${it.unit})` : it.label;
        og.appendChild(opt);
      });
      selEl.appendChild(og);
    });
    const target = (prev && Array.from(selEl.options).some((o) => o.value === prev)) ? prev : currentVal;
    if (target && Array.from(selEl.options).some((o) => o.value === target)) selEl.value = target;
  };

  fillGrouped($('map-metric'), state.mapMetric);
  fillGrouped($('builder-map-col-sel'), state.mapMetric);
  fillGrouped($('builder-filter-metric'), state.filterMetric);
  fillGrouped($('cm-num'), 'dental_count');
  fillGrouped($('cm-den'), 'pop_total');
  fillGrouped($('chart-bar-metric'), 'pop_total');
  fillGrouped($('chart-combo-bar'), 'pop_total');
  fillGrouped($('chart-combo-line'), 'aging_rate');
  fillGrouped($('chart-scatter-x'), 'pop_total');
  fillGrouped($('chart-scatter-y'), 'med_total');

  // Compare select
  const cmpSel = $('compare-school-select');
  if (cmpSel && state.bundle) {
    cmpSel.innerHTML = '<option value="">＋ 比較する小学校区を追加…</option>';
    (state.bundle.elementary || []).forEach((f) => {
      const opt = document.createElement('option');
      opt.value = f.properties.id;
      opt.textContent = `${f.properties.name} (${f.properties.ward})`;
      cmpSel.appendChild(opt);
    });
  }

  // Crosstab axes
  const rowSel = $('crosstab-row'), colSel = $('crosstab-col'), valSel = $('crosstab-val');
  if (rowSel && colSel && valSel) {
    const prevR = rowSel.value, prevC = colSel.value, prevV = valSel.value;
    const catCols = state.batchResults.length > 0
      ? state.catColIdxs.map((idx) => ({ value: `cat_${idx}`, label: `[読込区分] ${state.headers[idx] || `列${idx + 1}`}` }))
      : [];

    rowSel.innerHTML = [
      { value: 'ward', label: '行政区（7区）' },
      { value: 'elementary', label: '小学校区（92校）' },
      { value: 'junior_high', label: '中学校区（43校）' },
      ...catCols
    ].map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (prevR && Array.from(rowSel.options).some((o) => o.value === prevR)) rowSel.value = prevR;

    colSel.innerHTML = [
      { value: 'medical4', label: '医療・介護（医科/歯科/薬局/訪看）' },
      { value: 'age3', label: '年齢3区分（年少/生産/老年）' },
      { value: 'housing_tenure', label: '住居所有（持ち家/借家）' },
      { value: 'ward', label: '行政区（7区）' },
      ...catCols
    ].map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (prevC && Array.from(colSel.options).some((o) => o.value === prevC)) colSel.value = prevC;
    else if (catCols.length > 0) colSel.value = catCols[0].value;

    const numCols = state.batchResults.length > 0
      ? state.numColConfigs.map((cfg) => ({ value: `num_${cfg.idx}`, label: `[読込数値合計] ${state.headers[cfg.idx] || `列${cfg.idx + 1}`}` }))
      : [];
    valSel.innerHTML = [{ value: 'count', label: '件数・人数・施設数' }, ...numCols]
      .map((o) => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
    if (prevV && Array.from(valSel.options).some((o) => o.value === prevV)) valSel.value = prevV;
  }
}

function computeBuilderDataset(unitOverride = null, wardOverride = null) {
  if (!state.bundle) return [];
  const unit = unitOverride || state.aggUnit;
  const wardFilter = wardOverride || state.builderWard;
  const defs = getAllMetricDefs();

  let baseRows = [];
  if (unit === 'ward') {
    const byWard = new Map(WARDS.map((w) => [w, { id: w, ward: w, name: w }]));
    (state.bundle.elementary || []).forEach((f) => {
      const p = f.properties || {};
      const target = byWard.get(p.ward);
      if (!target) return;
      Object.keys(p).forEach((k) => {
        if (typeof p[k] === 'number' && !['lat', 'lng', 'density', 'aging_rate', 'child_rate'].includes(k)) {
          target[k] = (target[k] || 0) + p[k];
        }
      });
    });
    baseRows = Array.from(byWard.values()).filter((r) => wardFilter === 'ALL' || r.ward === wardFilter);
  } else {
    baseRows = (state.bundle[unit] || []).map((f) => f.properties).filter((p) => wardFilter === 'ALL' || p.ward === wardFilter);
  }

  const batchMap = new Map();
  let totalBatch = 0;
  state.batchResults.forEach((r) => {
    const key = unit === 'ward' ? r.ward : (unit === 'elementary' ? r.elementary : r.juniorHigh);
    if (!key) return;
    totalBatch++;
    if (!batchMap.has(key)) batchMap.set(key, []);
    batchMap.get(key).push(r);
  });

  return baseRows.map((p) => {
    const rows = batchMap.get(p.name) || [];
    const values = {};

    defs.forEach((d) => {
      if (d.isCustom) return;
      if (d.isDynamicCat) {
        values[d.key] = rows.filter((r) => (String(r.rawRow?.[d.colIdx] ?? '').trim() || '(空欄)') === d.catVal).length;
      } else if (d.isDynamicNum) {
        const nums = rows.map((r) => Number(String(r.rawRow?.[d.colIdx] ?? '').replace(/,/g, '').trim())).filter((n) => !Number.isNaN(n));
        if (!nums.length) values[d.key] = 0;
        else if (d.agg === 'sum') values[d.key] = nums.reduce((a, b) => a + b, 0);
        else if (d.agg === 'avg') values[d.key] = nums.reduce((a, b) => a + b, 0) / nums.length;
        else if (d.agg === 'count') values[d.key] = nums.length;
        else if (d.agg === 'max') values[d.key] = Math.max(...nums);
        else if (d.agg === 'min') values[d.key] = Math.min(...nums);
      } else if (d.key === 'csv_count') values[d.key] = rows.length;
      else if (d.key === 'match_rate') values[d.key] = totalBatch > 0 ? (rows.length / totalBatch) * 100 : 0;
      else if (d.calc) values[d.key] = d.calc(p);
      else if (!(d.numKey && d.denKey)) values[d.key] = p[d.key] !== undefined ? Number(p[d.key]) : null;
    });

    defs.forEach((d) => {
      if (!d.isCustom && d.numKey && d.denKey) {
        const num = Number(values[d.numKey] ?? p[d.numKey] ?? 0);
        const den = Number(values[d.denKey] ?? p[d.denKey] ?? 0);
        values[d.key] = den > 0 ? (num / den) * (d.scale || 1) : null;
      }
    });

    state.customMetrics.forEach((cm) => {
      const num = Number(values[cm.numKey] ?? 0);
      const den = Number(values[cm.denKey] ?? 0);
      values[cm.key] = den > 0 ? (num / den) * (cm.scale || 1) : null;
    });

    return { id: p.id, ward: p.ward || '', name: p.name || p.id, props: p, values };
  });
}

function getFilteredBuilderDataset() {
  const raw = computeBuilderDataset();
  const metric = state.filterMetric || 'pop_total';
  const op = state.filterOp || 'all';
  const valNum = parseFloat(state.filterVal);
  const q = state.filterSearch;

  const validVals = raw.map((r) => r.values[metric]).filter((v) => typeof v === 'number' && !Number.isNaN(v));
  const avg = validVals.length ? validVals.reduce((a, b) => a + b, 0) / validVals.length : 0;

  const filtered = raw.filter((r) => {
    if (q && !r.name.includes(q) && !r.ward.includes(q)) return false;
    const v = r.values[metric];
    if (op === 'above_avg') return typeof v === 'number' && v >= avg;
    if (op === 'below_avg') return typeof v === 'number' && v < avg;
    if (op === 'gte' && !Number.isNaN(valNum)) return typeof v === 'number' && v >= valNum;
    if (op === 'lte' && !Number.isNaN(valNum)) return typeof v === 'number' && v <= valNum;
    return true;
  });

  if ($('builder-filter-status')) {
    $('builder-filter-status').textContent = `表示: ${filtered.length} / ${raw.length} 件`;
  }
  return filtered;
}

function renderImportedDataCard() {
  const card = $('imported-data-card'), pills = $('imported-metric-pills');
  if (!card || !pills) return;
  const imported = getAllMetricDefs().filter((d) => d.isImported || d.requiresBatch);
  if (state.batchResults.length === 0 || imported.length === 0) {
    card.hidden = true;
    return;
  }
  card.hidden = false;
  pills.innerHTML = imported.map((d) => {
    const active = state.selectedMetrics.includes(d.key);
    return `<button type="button" class="metric-chip ${active ? 'active' : ''}" data-imp-key="${esc(d.key)}">${esc(d.label)}</button>`;
  }).join('');
  pills.querySelectorAll('[data-imp-key]').forEach((btn) => btn.addEventListener('click', () => {
    const k = btn.dataset.impKey;
    if (state.selectedMetrics.includes(k)) state.selectedMetrics = state.selectedMetrics.filter((x) => x !== k);
    else state.selectedMetrics.push(k);
    renderImportedDataCard(); renderBuilderChips(); renderBuilderTable();
  }));
}

function renderQuickPatterns() {
  const wrap = $('quick-pattern-chips');
  if (!wrap) return;
  wrap.innerHTML = QUICK_PATTERNS.map((p) => {
    const active = state.selectedMetrics.includes(p.key);
    return `
      <button type="button" class="pattern-chip ${active ? 'active' : ''}" data-pat-key="${esc(p.key)}">
        <span class="pattern-chip-title">${esc(p.label)}</span>
        <span class="pattern-chip-formula">${esc(p.formula)}</span>
      </button>
    `;
  }).join('');
  wrap.querySelectorAll('[data-pat-key]').forEach((btn) => btn.addEventListener('click', () => {
    const k = btn.dataset.patKey;
    if (state.selectedMetrics.includes(k)) state.selectedMetrics = state.selectedMetrics.filter((x) => x !== k);
    else state.selectedMetrics.push(k);
    renderQuickPatterns(); renderBuilderChips(); renderBuilderTable();
  }));
}

function addCustomMetric() {
  const numKey = $('cm-num')?.value, denKey = $('cm-den')?.value;
  const rawScale = $('cm-scale')?.value || '10000';
  const isPct = rawScale === '100_pct', scale = isPct ? 100 : Number(rawScale);
  const customName = ($('cm-name')?.value || '').trim();
  if (!numKey || !denKey) return;

  const defs = getAllMetricDefs();
  const numDef = defs.find((d) => d.key === numKey), denDef = defs.find((d) => d.key === denKey);
  if (!numDef || !denDef) return;

  const scaleLabel = scale === 1 ? '' : isPct ? ' (%)' : ` (${scale.toLocaleString('ja-JP')}あたり)`;
  const label = customName || `${numDef.label} ÷ ${denDef.label}${scaleLabel}`;
  const key = `custom_${Date.now()}`;
  const formula = scale === 1 ? `${numDef.label} ÷ ${denDef.label}` : `${numDef.label} ÷ ${denDef.label} × ${scale.toLocaleString('ja-JP')}`;

  state.customMetrics.push({ key, label, unit: isPct ? '%' : '', group: 'カスタム指標（自由作成）', format: 'dec2', isCustom: true, numKey, denKey, scale, formula });
  state.selectedMetrics.push(key);
  if ($('cm-name')) $('cm-name').value = '';

  renderCustomMetricList(); populateSelectOptions(); renderBuilderChips(); renderBuilderTable(); renderAnalyticsChart();
}

function renderCustomMetricList() {
  const wrap = $('custom-metric-list');
  if (!wrap) return;
  wrap.innerHTML = state.customMetrics.map((cm) => `
    <span class="custom-metric-tag" title="${esc(cm.formula)}">
      <span>${esc(cm.label)} <small style="opacity:0.75;">(${esc(cm.formula)})</small></span>
      <button type="button" class="btn-del-cm" data-cm-key="${esc(cm.key)}" aria-label="削除">×</button>
    </span>
  `).join('');
  wrap.querySelectorAll('.btn-del-cm').forEach((btn) => btn.addEventListener('click', () => {
    const k = btn.dataset.cmKey;
    state.customMetrics = state.customMetrics.filter((c) => c.key !== k);
    state.selectedMetrics = state.selectedMetrics.filter((s) => s !== k);
    renderCustomMetricList(); populateSelectOptions(); renderBuilderChips(); renderBuilderTable(); renderAnalyticsChart();
  }));
}

function renderAnalyticsAll() {
  renderAnalyticsKpis();
  renderImportedDataCard();
  renderQuickPatterns();
  renderBuilderChips();
  renderBuilderTable();
  renderAnalyticsChart();
  renderCrosstab();
  renderWardChart();
  renderCompareTable();
}

function renderAnalyticsKpis() {
  const box = $('analytics-kpis');
  if (!box || !state.bundle) return;
  const dataset = computeBuilderDataset();
  const sumPop = dataset.reduce((s, r) => s + (r.values.pop_total || 0), 0);
  const sumHH = dataset.reduce((s, r) => s + (r.values.households || 0), 0);
  const sum014 = dataset.reduce((s, r) => s + (r.values.pop_0_14 || 0), 0);
  const sum65 = dataset.reduce((s, r) => s + (r.values.age_65_plus || 0), 0);
  const agRate = sumPop > 0 ? (sum65 / sumPop) * 100 : 0;
  box.innerHTML = `
    <div class="summary-card"><div class="summary-val">${dataset.length}</div><div class="summary-lbl">集計対象数</div></div>
    <div class="summary-card"><div class="summary-val">${fmtNum(sumPop)}</div><div class="summary-lbl">総人口</div></div>
    <div class="summary-card"><div class="summary-val">${fmtNum(sumHH)}</div><div class="summary-lbl">一般世帯数</div></div>
    <div class="summary-card"><div class="summary-val">${fmtNum(sum014)} / ${fmtNum(agRate, 'dec1')}%</div><div class="summary-lbl">年少人口 / 高齢化率</div></div>
  `;
}

function renderBuilderChips() {
  const wrap = $('builder-metric-chips');
  if (!wrap) return;
  const defs = getAllMetricDefs();
  const grouped = new Map();
  defs.forEach((d) => {
    if (d.requiresBatch && state.batchResults.length === 0) return;
    const g = d.group || 'その他';
    if (!grouped.has(g)) grouped.set(g, []);
    grouped.get(g).push(d);
  });

  let html = '';
  grouped.forEach((items, groupName) => {
    html += `<div class="metric-group-label">${esc(groupName)}</div><div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:6px;">`;
    items.forEach((d) => {
      const active = state.selectedMetrics.includes(d.key);
      html += `<button type="button" class="metric-chip ${active ? 'active' : ''}" data-metric-key="${esc(d.key)}" title="${esc(d.formula || d.label)}">${esc(d.label)}</button>`;
    });
    html += '</div>';
  });
  wrap.innerHTML = html;

  wrap.querySelectorAll('[data-metric-key]').forEach((btn) => btn.addEventListener('click', () => {
    const k = btn.dataset.metricKey;
    if (state.selectedMetrics.includes(k)) state.selectedMetrics = state.selectedMetrics.filter((x) => x !== k);
    else state.selectedMetrics.push(k);
    renderQuickPatterns(); renderImportedDataCard(); renderBuilderChips(); renderBuilderTable();
  }));
}

function renderBuilderTable() {
  const table = $('builder-table');
  if (!table || !state.bundle) return;
  const dataset = getFilteredBuilderDataset();
  const defs = getAllMetricDefs();
  const activeDefs = state.selectedMetrics.map((k) => defs.find((d) => d.key === k)).filter(Boolean);

  dataset.sort((a, b) => {
    const va = (state.builderSortCol === 'ward' || state.builderSortCol === 'name') ? a[state.builderSortCol] : (a.values[state.builderSortCol] ?? -Infinity);
    const vb = (state.builderSortCol === 'ward' || state.builderSortCol === 'name') ? b[state.builderSortCol] : (b.values[state.builderSortCol] ?? -Infinity);
    if (typeof va === 'string' && typeof vb === 'string') return state.builderSortDir === 'asc' ? va.localeCompare(vb, 'ja') : vb.localeCompare(va, 'ja');
    return state.builderSortDir === 'asc' ? (va - vb) : (vb - va);
  });

  const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
  thead.innerHTML = `
    <tr>
      <th scope="col" data-sort="ward" style="cursor:pointer;">区</th>
      <th scope="col" data-sort="name" style="cursor:pointer;">校区・行政区名</th>
      ${activeDefs.map((d) => `
        <th scope="col" class="num" data-sort="${esc(d.key)}" style="cursor:pointer;" title="${esc(d.formula || '')}">
          <span>${esc(d.label)}</span>
          ${d.formula ? `<span class="th-formula-sub">${esc(d.formula)}</span>` : ''}
        </th>
      `).join('')}
    </tr>
  `;
  thead.querySelectorAll('th[data-sort]').forEach((th) => th.addEventListener('click', () => {
    const col = th.dataset.sort;
    if (state.builderSortCol === col) state.builderSortDir = state.builderSortDir === 'asc' ? 'desc' : 'asc';
    else { state.builderSortCol = col; state.builderSortDir = 'desc'; }
    renderBuilderTable();
  }));

  if (activeDefs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="2" style="text-align:center;padding:18px;color:var(--text-muted);">項目が選択されていません。上の「ワンクリック主要パターン」または「表に表示する全項目」から選択してください。</td></tr>`;
    return;
  }

  tbody.innerHTML = dataset.map((row) => `
    <tr>
      <td>${esc(row.ward)}</td>
      <th><strong>${esc(row.name)}</strong></th>
      ${activeDefs.map((d) => `<td class="num">${fmtNum(row.values[d.key], d.format)}</td>`).join('')}
    </tr>
  `).join('');
}

// ============================================================================
// 4-Mode SVG Visual Charts (Bar / Stacked / Combo / Scatter)
// ============================================================================
function renderAnalyticsChart() {
  const svg = $('analytics-chart-svg');
  const note = $('chart-summary-note');
  const tooltip = $('chart-tooltip');
  if (!svg || !state.bundle) return;

  const dataset = getFilteredBuilderDataset();
  const defs = getAllMetricDefs();
  const W = 780, H = 340, padL = 62, padR = 58, padT = 34, padB = 72;
  const plotW = W - padL - padR, plotH = H - padT - padB;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);

  if (dataset.length === 0) {
    svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#64748b" font-size="13">絞り込み条件に一致するデータがありません。</text>`;
    if (note) note.textContent = '';
    return;
  }

  let html = '';

  if (state.chartType === 'bar') {
    const key = $('chart-bar-metric')?.value || 'pop_total';
    const order = $('chart-bar-order')?.value || 'desc';
    const def = defs.find((d) => d.key === key) || { label: key, unit: '', format: 'dec1' };
    const valid = dataset.filter((r) => typeof r.values[key] === 'number' && !Number.isNaN(r.values[key]));
    const avg = valid.length ? valid.reduce((s, r) => s + r.values[key], 0) / valid.length : 0;
    const sorted = [...valid].sort((a, b) => order === 'asc' ? a.values[key] - b.values[key] : b.values[key] - a.values[key]).slice(0, 15);
    const maxV = Math.max(...sorted.map((r) => r.values[key]), avg, 1);

    const bw = Math.max(12, Math.floor(plotW / Math.max(sorted.length, 1)) - 8);
    const step = plotW / Math.max(sorted.length, 1);

    // Gridlines
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      const v = maxV * (1 - i / 4);
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      html += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#64748b">${fmtNum(v, def.format)}</text>`;
    }

    sorted.forEach((r, i) => {
      const v = r.values[key];
      const bh = (v / maxV) * plotH;
      const x = padL + i * step + (step - bw) / 2;
      const y = padT + plotH - bh;
      const shortN = r.name.replace(/(小学校|中学校)$/, '').slice(0, 6);
      html += `<rect class="chart-hit" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="3" fill="#2563eb" data-tip="${esc(r.name)}: ${fmtNum(v, def.format)} ${esc(def.unit)}"/>`;
      html += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - padB + 14}" text-anchor="end" transform="rotate(-35 ${(x + bw / 2).toFixed(1)} ${H - padB + 14})" font-size="10" fill="#334155">${esc(shortN)}</text>`;
    });

    // City average dashed line
    const avgY = padT + plotH - (avg / maxV) * plotH;
    html += `<line x1="${padL}" y1="${avgY.toFixed(1)}" x2="${W - padR}" y2="${avgY.toFixed(1)}" stroke="#dc2626" stroke-width="1.8" stroke-dasharray="5 4"/>`;
    html += `<text x="${W - padR}" y="${avgY - 5}" text-anchor="end" font-size="10.5" font-weight="700" fill="#dc2626">平均: ${fmtNum(avg, def.format)} ${esc(def.unit)}</text>`;
    if (note) note.textContent = `${def.label}（赤破線＝対象平均 ${fmtNum(avg, def.format)}${def.unit}）`;

  } else if (state.chartType === 'stacked') {
    const grp = $('chart-stack-group')?.value || 'age3';
    const mode = $('chart-stack-mode')?.value || 'pct';
    let series = [];
    if (grp === 'age3') {
      series = [
        { key: 'pop_0_14', label: '年少(0-14)', color: '#3b82f6' },
        { key: 'age_15_64', label: '生産(15-64)', color: '#10b981' },
        { key: 'age_65_plus', label: '老年(65+)', color: '#f59e0b' }
      ];
    } else if (grp === 'housing_tenure') {
      series = [
        { key: 'owned_homes', label: '持ち家', color: '#2563eb' },
        { key: 'rented_homes', label: '借家', color: '#f97316' }
      ];
    } else if (grp === 'housing_type') {
      series = [
        { key: 'detached_homes', label: '一戸建', color: '#059669' },
        { key: 'apartment_homes', label: '共同住宅', color: '#6366f1' }
      ];
    } else if (grp === 'medical4') {
      series = [
        { key: 'med_total', label: '医科', color: '#2563eb' },
        { key: 'dental_count', label: '歯科', color: '#06b6d4' },
        { key: 'pharmacy_count', label: '薬局', color: '#10b981' },
        { key: 'visiting_nurse_count', label: '訪看', color: '#f59e0b' }
      ];
    } else if (grp === 'imported_cats') {
      const palette = ['#2563eb', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4', '#ec4899'];
      const dynCats = defs.filter((d) => d.isDynamicCat).slice(0, 7);
      series = dynCats.map((d, i) => ({ key: d.key, label: d.catVal, color: palette[i % palette.length] }));
    }

    if (series.length === 0) {
      svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" fill="#64748b" font-size="13">取り込みデータの区分列がまだありません（タブ3で読み込んでください）。</text>`;
      return;
    }

    const items = dataset.slice(0, 15);
    const maxSum = mode === 'pct' ? 100 : Math.max(...items.map((r) => series.reduce((s, sr) => s + (r.values[sr.key] || 0), 0)), 1);
    const step = plotW / Math.max(items.length, 1);
    const bw = Math.max(12, Math.floor(step) - 8);

    // Legend top
    series.forEach((sr, idx) => {
      const lx = padL + idx * 105;
      html += `<rect x="${lx}" y="8" width="10" height="10" rx="2" fill="${sr.color}"/><text x="${lx + 14}" y="17" font-size="10.5" fill="#334155">${esc(sr.label)}</text>`;
    });

    items.forEach((r, i) => {
      const tot = series.reduce((s, sr) => s + (r.values[sr.key] || 0), 0) || 1;
      let curY = padT + plotH;
      const x = padL + i * step + (step - bw) / 2;
      series.forEach((sr) => {
        const rawV = r.values[sr.key] || 0;
        const val = mode === 'pct' ? (rawV / tot) * 100 : rawV;
        const h = (val / maxSum) * plotH;
        curY -= h;
        html += `<rect class="chart-hit" x="${x.toFixed(1)}" y="${curY.toFixed(1)}" width="${bw}" height="${h.toFixed(1)}" fill="${sr.color}" data-tip="${esc(r.name)} / ${esc(sr.label)}: ${fmtNum(rawV)} (${fmtNum((rawV / tot) * 100, 'dec1')}%)"/>`;
      });
      const shortN = r.name.replace(/(小学校|中学校)$/, '').slice(0, 6);
      html += `<text x="${(x + bw / 2).toFixed(1)}" y="${H - padB + 14}" text-anchor="end" transform="rotate(-35 ${(x + bw / 2).toFixed(1)} ${H - padB + 14})" font-size="10" fill="#334155">${esc(shortN)}</text>`;
    });
    if (note) note.textContent = mode === 'pct' ? '100% 構成比積み上げ（上位15表示）' : '実数積み上げ';

  } else if (state.chartType === 'combo') {
    const bKey = $('chart-combo-bar')?.value || 'pop_total';
    const lKey = $('chart-combo-line')?.value || 'aging_rate';
    const bDef = defs.find((d) => d.key === bKey) || { label: bKey, unit: '', format: 'int' };
    const lDef = defs.find((d) => d.key === lKey) || { label: lKey, unit: '', format: 'dec1' };

    const items = [...dataset].sort((a, b) => (b.values[bKey] || 0) - (a.values[bKey] || 0)).slice(0, 15);
    const maxB = Math.max(...items.map((r) => r.values[bKey] || 0), 1);
    const maxL = Math.max(...items.map((r) => r.values[lKey] || 0), 1);
    const step = plotW / Math.max(items.length, 1);
    const bw = Math.max(12, Math.floor(step) - 8);

    // Legend
    html += `<rect x="${padL}" y="8" width="10" height="10" fill="#93c5fd"/><text x="${padL + 14}" y="17" font-size="10.5" fill="#1e40af">棒(左軸): ${esc(bDef.label)}</text>`;
    html += `<line x1="${padL + 220}" y1="13" x2="${padL + 240}" y2="13" stroke="#dc2626" stroke-width="2.5"/><text x="${padL + 245}" y="17" font-size="10.5" fill="#dc2626">折線(右軸): ${esc(lDef.label)}</text>`;

    // Left/Right axis ticks
    for (let i = 0; i <= 4; i++) {
      const y = padT + (plotH * i) / 4;
      html += `<line x1="${padL}" y1="${y}" x2="${W - padR}" y2="${y}" stroke="#e2e8f0" stroke-width="1"/>`;
      html += `<text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="10" fill="#2563eb">${fmtNum(maxB * (1 - i / 4), bDef.format)}</text>`;
      html += `<text x="${W - padR + 6}" y="${y + 4}" text-anchor="start" font-size="10" fill="#dc2626">${fmtNum(maxL * (1 - i / 4), lDef.format)}</text>`;
    }

    const pts = [];
    items.forEach((r, i) => {
      const bv = r.values[bKey] || 0, lv = r.values[lKey] || 0;
      const bh = (bv / maxB) * plotH;
      const x = padL + i * step + (step - bw) / 2;
      const y = padT + plotH - bh;
      const cx = x + bw / 2;
      const ly = padT + plotH - (lv / maxL) * plotH;
      pts.push(`${cx.toFixed(1)},${ly.toFixed(1)}`);
      html += `<rect class="chart-hit" x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw}" height="${bh.toFixed(1)}" rx="3" fill="#93c5fd" stroke="#3b82f6" data-tip="${esc(r.name)} | ${esc(bDef.label)}: ${fmtNum(bv, bDef.format)} / ${esc(lDef.label)}: ${fmtNum(lv, lDef.format)}"/>`;
      const shortN = r.name.replace(/(小学校|中学校)$/, '').slice(0, 6);
      html += `<text x="${cx.toFixed(1)}" y="${H - padB + 14}" text-anchor="end" transform="rotate(-35 ${cx.toFixed(1)} ${H - padB + 14})" font-size="10" fill="#334155">${esc(shortN)}</text>`;
    });

    html += `<polyline fill="none" stroke="#dc2626" stroke-width="2.5" points="${pts.join(' ')}"/>`;
    items.forEach((r, i) => {
      const [cx, ly] = pts[i].split(',');
      html += `<circle class="chart-hit" cx="${cx}" cy="${ly}" r="4" fill="#dc2626" stroke="#fff" stroke-width="1.5" data-tip="${esc(r.name)} | ${esc(lDef.label)}: ${fmtNum(r.values[lKey], lDef.format)}"/>`;
    });
    if (note) note.textContent = `2軸複合チャート（左: ${bDef.label} / 右: ${lDef.label}）`;

  } else if (state.chartType === 'scatter') {
    const xKey = $('chart-scatter-x')?.value || 'pop_total';
    const yKey = $('chart-scatter-y')?.value || 'med_total';
    const xDef = defs.find((d) => d.key === xKey) || { label: xKey, unit: '', format: 'int' };
    const yDef = defs.find((d) => d.key === yKey) || { label: yKey, unit: '', format: 'int' };

    const pts = dataset.filter((r) => typeof r.values[xKey] === 'number' && typeof r.values[yKey] === 'number');
    const maxX = Math.max(...pts.map((r) => r.values[xKey]), 1);
    const maxY = Math.max(...pts.map((r) => r.values[yKey]), 1);
    const avgX = pts.length ? pts.reduce((s, r) => s + r.values[xKey], 0) / pts.length : 0;
    const avgY = pts.length ? pts.reduce((s, r) => s + r.values[yKey], 0) / pts.length : 0;

    // Axes & 4-quadrant average lines
    html += `<rect x="${padL}" y="${padT}" width="${plotW}" height="${plotH}" fill="#f8fafc" stroke="#cbd5e1"/>`;
    const axX = padL + (avgX / maxX) * plotW;
    const axY = padT + plotH - (avgY / maxY) * plotH;
    html += `<line x1="${axX.toFixed(1)}" y1="${padT}" x2="${axX.toFixed(1)}" y2="${padT + plotH}" stroke="#dc2626" stroke-dasharray="4 4" stroke-width="1.4"/>`;
    html += `<line x1="${padL}" y1="${axY.toFixed(1)}" x2="${padL + plotW}" y2="${axY.toFixed(1)}" stroke="#dc2626" stroke-dasharray="4 4" stroke-width="1.4"/>`;
    html += `<text x="${padL + plotW / 2}" y="${H - 18}" text-anchor="middle" font-size="11" font-weight="700" fill="#334155">X: ${esc(xDef.label)} (${esc(xDef.unit)})</text>`;
    html += `<text x="16" y="${padT + plotH / 2}" text-anchor="middle" transform="rotate(-90 16 ${padT + plotH / 2})" font-size="11" font-weight="700" fill="#334155">Y: ${esc(yDef.label)} (${esc(yDef.unit)})</text>`;

    pts.forEach((r) => {
      const cx = padL + (r.values[xKey] / maxX) * plotW;
      const cy = padT + plotH - (r.values[yKey] / maxY) * plotH;
      html += `<circle class="chart-hit" cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="5" fill="#2563eb" fill-opacity="0.72" stroke="#fff" stroke-width="1" data-tip="${esc(r.name)} (${esc(r.ward)})<br>${esc(xDef.label)}: ${fmtNum(r.values[xKey], xDef.format)} / ${esc(yDef.label)}: ${fmtNum(r.values[yKey], yDef.format)}"/>`;
    });
    if (note) note.textContent = `全${pts.length}件の相関・市平均4象限（赤破線＝X/Yそれぞれの平均）`;
  }

  svg.innerHTML = html;
  svg.querySelectorAll('.chart-hit').forEach((el) => {
    el.addEventListener('mouseenter', () => {
      if (!tooltip) return;
      tooltip.innerHTML = el.dataset.tip;
      tooltip.style.display = 'block';
    });
    el.addEventListener('mousemove', (e) => {
      if (!tooltip) return;
      const wrap = svg.parentElement.getBoundingClientRect();
      tooltip.style.left = `${e.clientX - wrap.left + 12}px`;
      tooltip.style.top = `${e.clientY - wrap.top + 12}px`;
    });
    el.addEventListener('mouseleave', () => { if (tooltip) tooltip.style.display = 'none'; });
  });
}

// ============================================================================
// 2-Axis Cross-Tabulation
// ============================================================================
function renderCrosstab() {
  const table = $('crosstab-table');
  if (!table || !state.bundle) return;
  const rowAxis = $('crosstab-row')?.value || 'ward';
  const colAxis = $('crosstab-col')?.value || 'medical4';
  const valMode = $('crosstab-val')?.value || 'count';
  const dispMode = $('crosstab-mode')?.value || 'abs';

  // Determine col categories
  let colCats = [];
  if (colAxis === 'medical4') colCats = ['医科', '歯科', '薬局', '訪問看護'];
  else if (colAxis === 'age3') colCats = ['年少(0-14)', '生産(15-64)', '老年(65+)'];
  else if (colAxis === 'housing_tenure') colCats = ['持ち家', '借家'];
  else if (colAxis === 'ward') colCats = [...WARDS];
  else if (colAxis.startsWith('cat_') && state.batchResults.length > 0) {
    const cIdx = parseInt(colAxis.slice(4), 10);
    colCats = Array.from(new Set(state.batchResults.map((r) => String(r.rawRow?.[cIdx] ?? '').trim() || '(空欄)'))).slice(0, 15);
  }

  // Build row buckets
  const matrix = new Map(); // rowKey -> Map(colKey -> number)
  const ensureRow = (rk) => {
    if (!matrix.has(rk)) matrix.set(rk, new Map(colCats.map((c) => [c, 0])));
    return matrix.get(rk);
  };

  if (rowAxis.startsWith('cat_') || colAxis.startsWith('cat_')) {
    // Batch-driven crosstab
    const rCatIdx = rowAxis.startsWith('cat_') ? parseInt(rowAxis.slice(4), 10) : -1;
    const cCatIdx = colAxis.startsWith('cat_') ? parseInt(colAxis.slice(4), 10) : -1;
    const nIdx = valMode.startsWith('num_') ? parseInt(valMode.slice(4), 10) : -1;

    state.batchResults.forEach((r) => {
      const rk = rCatIdx >= 0 ? (String(r.rawRow?.[rCatIdx] ?? '').trim() || '(空欄)')
        : rowAxis === 'ward' ? (r.ward || '不明')
          : rowAxis === 'elementary' ? (r.elementary || '未判定')
            : (r.juniorHigh || '未判定');
      const ck = cCatIdx >= 0 ? (String(r.rawRow?.[cCatIdx] ?? '').trim() || '(空欄)') : (r.ward || '不明');
      if (!colCats.includes(ck)) return;
      const inc = nIdx >= 0 ? (Number(String(r.rawRow?.[nIdx] ?? '').replace(/,/g, '').trim()) || 0) : 1;
      const m = ensureRow(rk);
      m.set(ck, (m.get(ck) || 0) + inc);
    });
  } else {
    // Official DB crosstab
    const unit = rowAxis === 'ward' ? 'ward' : (rowAxis === 'junior_high' ? 'junior_high' : 'elementary');
    const dataset = computeBuilderDataset(unit, state.builderWard);
    dataset.forEach((d) => {
      const m = ensureRow(d.name);
      if (colAxis === 'medical4') {
        m.set('医科', d.values.med_total || 0);
        m.set('歯科', d.values.dental_count || 0);
        m.set('薬局', d.values.pharmacy_count || 0);
        m.set('訪問看護', d.values.visiting_nurse_count || 0);
      } else if (colAxis === 'age3') {
        m.set('年少(0-14)', d.values.pop_0_14 || 0);
        m.set('生産(15-64)', d.values.age_15_64 || 0);
        m.set('老年(65+)', d.values.age_65_plus || 0);
      } else if (colAxis === 'housing_tenure') {
        m.set('持ち家', d.values.owned_homes || 0);
        m.set('借家', d.values.rented_homes || 0);
      } else if (colAxis === 'ward') {
        if (colCats.includes(d.ward)) m.set(d.ward, (m.get(d.ward) || 0) + (d.values.pop_total || 0));
      }
    });
  }

  const rowKeys = Array.from(matrix.keys());
  const colTotals = colCats.map((c) => rowKeys.reduce((s, rk) => s + (matrix.get(rk).get(c) || 0), 0));
  const grandTotal = colTotals.reduce((a, b) => a + b, 0);

  const thead = table.querySelector('thead'), tbody = table.querySelector('tbody');
  thead.innerHTML = `<tr><th>行軸 ＼ 列軸</th>${colCats.map((c) => `<th class="num">${esc(c)}</th>`).join('')}<th class="num">合計</th></tr>`;

  const exportRows = [['行軸', ...colCats, '合計']];
  tbody.innerHTML = rowKeys.map((rk) => {
    const rowMap = matrix.get(rk);
    const rSum = colCats.reduce((s, c) => s + (rowMap.get(c) || 0), 0);
    const cells = colCats.map((c, ci) => {
      const raw = rowMap.get(c) || 0;
      if (dispMode === 'row_pct') return rSum > 0 ? `${((raw / rSum) * 100).toFixed(1)}%` : '0.0%';
      if (dispMode === 'col_pct') return colTotals[ci] > 0 ? `${((raw / colTotals[ci]) * 100).toFixed(1)}%` : '0.0%';
      return fmtNum(raw);
    });
    const totStr = dispMode === 'row_pct' ? '100.0%' : dispMode === 'col_pct' ? (grandTotal > 0 ? `${((rSum / grandTotal) * 100).toFixed(1)}%` : '0.0%') : fmtNum(rSum);
    exportRows.push([rk, ...cells, totStr]);
    return `<tr><th><strong>${esc(rk)}</strong></th>${cells.map((v) => `<td class="num">${esc(v)}</td>`).join('')}<td class="num"><strong>${esc(totStr)}</strong></td></tr>`;
  }).join('') + `
    <tr style="background:var(--surface-subtle);font-weight:700;">
      <th>総計</th>
      ${colTotals.map((ct) => `<td class="num">${dispMode === 'col_pct' ? '100.0%' : fmtNum(ct)}</td>`).join('')}
      <td class="num">${fmtNum(grandTotal)}</td>
    </tr>
  `;
  state.crosstabLastMatrix = exportRows;
}

// ============================================================================
// Ward Chart & School Comparison
// ============================================================================
function renderWardChart() {
  const box = $('ward-chart-box');
  if (!box || !state.bundle) return;
  const dataset = computeBuilderDataset('ward', 'ALL');
  const maxPop = Math.max(...dataset.map((r) => r.values.pop_total || 0), 1);
  box.innerHTML = dataset.map((r) => {
    const pop = r.values.pop_total || 0, p014 = r.values.pop_0_14 || 0, p65 = r.values.age_65_plus || 0;
    const wPct = Math.round((pop / maxPop) * 100);
    return `
      <div style="margin-bottom:8px;">
        <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:2px;">
          <strong>${esc(r.ward)}</strong>
          <span>${fmtNum(pop)}人 (年少 ${fmtNum(p014)} / 老年 ${fmtNum(p65)})</span>
        </div>
        <div style="height:10px;background:var(--surface-2);border-radius:5px;overflow:hidden;">
          <div style="width:${wPct}%;height:100%;background:var(--primary);"></div>
        </div>
      </div>
    `;
  }).join('');
}

function renderCompareTable() {
  const box = $('compare-table-box');
  if (!box || !state.bundle) return;
  if (state.compareIds.length === 0) {
    box.innerHTML = '<div style="font-size:12.5px;color:var(--text-muted);">上のドロップダウンから小学校区を追加すると、指標を横並び比較できます。</div>';
    return;
  }
  const dataset = computeBuilderDataset('elementary', 'ALL');
  const rows = state.compareIds.map((id) => dataset.find((d) => d.id === id)).filter(Boolean);
  const defs = getAllMetricDefs();
  const activeDefs = state.selectedMetrics.map((k) => defs.find((d) => d.key === k)).filter(Boolean);
  box.innerHTML = `
    <table class="data-table">
      <thead><tr><th>指標</th>${rows.map((r) => `<th>${esc(r.name)}</th>`).join('')}</tr></thead>
      <tbody>
        ${activeDefs.map((d) => `<tr><td><strong>${esc(d.label)}</strong></td>${rows.map((r) => `<td class="num">${fmtNum(r.values[d.key], d.format)} ${esc(d.unit || '')}</td>`).join('')}</tr>`).join('')}
      </tbody>
    </table>
  `;
}

// ============================================================================
// Exports: CSV / Excel (.xlsx) / PowerPoint (.pptx) / PDF (Print)
// ============================================================================
function getBuilderExportAoa() {
  const dataset = getFilteredBuilderDataset();
  const defs = getAllMetricDefs();
  const activeDefs = state.selectedMetrics.map((k) => defs.find((d) => d.key === k)).filter(Boolean);
  const headers = ['区', '名称', ...activeDefs.map((d) => d.label)];
  const rows = dataset.map((row) => [row.ward, row.name, ...activeDefs.map((d) => row.values[d.key] ?? '')]);
  return [headers, ...rows];
}

function exportBuilderCsv() {
  const aoa = getBuilderExportAoa();
  const lines = aoa.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','));
  downloadText('\uFEFF' + lines.join('\n'), `sakai_${state.aggUnit}_stats.csv`, 'text/csv;charset=utf-8');
}

function exportBuilderExcel() {
  if (!window.XLSX) return alert('Excel出力ライブラリが読み込まれていません。');
  const wb = window.XLSX.utils.book_new();
  const ws1 = window.XLSX.utils.aoa_to_sheet(getBuilderExportAoa());
  window.XLSX.utils.book_append_sheet(wb, ws1, '自由統計集計');
  if (state.crosstabLastMatrix.length > 0) {
    const ws2 = window.XLSX.utils.aoa_to_sheet(state.crosstabLastMatrix);
    window.XLSX.utils.book_append_sheet(wb, ws2, 'クロス集計');
  }
  window.XLSX.writeFile(wb, `sakai_school_district_stats_${state.aggUnit}.xlsx`);
}

function svgToPngDataUrl(svgEl) {
  return new Promise((resolve) => {
    try {
      const xml = new XMLSerializer().serializeToString(svgEl);
      const svgBlob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
      const url = URL.createObjectURL(svgBlob);
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = 1200; canvas.height = 520;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        URL.revokeObjectURL(url);
        resolve(canvas.toDataURL('image/png'));
      };
      img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
      img.src = url;
    } catch { resolve(null); }
  });
}

async function exportBuilderPptx() {
  if (!window.PptxGenJS) return alert('PowerPoint出力ライブラリ (PptxGenJS) が読み込まれていません。');
  const pptx = new window.PptxGenJS();
  pptx.layout = 'LAYOUT_16x9';
  const nowStr = new Date().toLocaleString('ja-JP');

  // Slide 1: Cover
  const s1 = pptx.addSlide();
  s1.background = { color: '1E3A8A' };
  s1.addText('堺市 小中学校区 統計分析レポート', { x: 0.8, y: 1.8, w: 8.4, h: 1.0, fontSize: 30, bold: true, color: 'FFFFFF' });
  s1.addText(`集計単位: ${state.aggUnit} / エリア: ${state.builderWard}\n作成日時: ${nowStr}`, { x: 0.8, y: 3.1, w: 8.4, h: 1.0, fontSize: 15, color: 'DBEAFE' });

  // Slide 2: Chart
  const s2 = pptx.addSlide();
  s2.addText('ビジュアルグラフ分析', { x: 0.5, y: 0.3, w: 9, h: 0.5, fontSize: 20, bold: true, color: '0F172A' });
  const chartSvg = $('analytics-chart-svg');
  const pngData = chartSvg ? await svgToPngDataUrl(chartSvg) : null;
  if (pngData) {
    s2.addImage({ data: pngData, x: 0.5, y: 0.9, w: 9.0, h: 4.1 });
  }

  // Slide 3: Data Table (Top 16 rows)
  const s3 = pptx.addSlide();
  s3.addText('統計集計一覧（上位16件）', { x: 0.5, y: 0.3, w: 9, h: 0.5, fontSize: 20, bold: true, color: '0F172A' });
  const aoa = getBuilderExportAoa().slice(0, 17).map((row) => row.slice(0, 8).map((c) => String(c ?? '')));
  s3.addTable(aoa, {
    x: 0.4, y: 0.9, w: 9.2, fontSize: 9,
    border: { pt: 0.5, color: 'CBD5E1' },
    fill: { color: 'FFFFFF' },
    rowH: 0.27
  });

  await pptx.writeFile({ fileName: `sakai_school_district_report_${state.aggUnit}.pptx` });
}

function exportBuilderPdf() {
  const meta = $('print-report-meta');
  if (meta) {
    meta.textContent = `出力日時: ${new Date().toLocaleString('ja-JP')} | 集計単位: ${state.aggUnit} | 対象エリア: ${state.builderWard}`;
  }
  window.print();
}

function exportCrosstabCsv() {
  if (!state.crosstabLastMatrix.length) return;
  const lines = state.crosstabLastMatrix.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(','));
  downloadText('\uFEFF' + lines.join('\n'), 'sakai_crosstab.csv', 'text/csv;charset=utf-8');
}

function exportCrosstabExcel() {
  if (!window.XLSX || !state.crosstabLastMatrix.length) return;
  const wb = window.XLSX.utils.book_new();
  const ws = window.XLSX.utils.aoa_to_sheet(state.crosstabLastMatrix);
  window.XLSX.utils.book_append_sheet(wb, ws, 'クロス集計');
  window.XLSX.writeFile(wb, 'sakai_crosstab.xlsx');
}

function exportWardStatsCsv() {
  const dataset = computeBuilderDataset('ward', 'ALL');
  const lines = ['区,総人口,年少(0-14),生産年齢(15-64),老年(65+),一般世帯,医科,歯科,薬局,訪看'];
  dataset.forEach((r) => lines.push(`"${r.ward}",${r.values.pop_total || 0},${r.values.pop_0_14 || 0},${r.values.age_15_64 || 0},${r.values.age_65_plus || 0},${r.values.households || 0},${r.values.med_total || 0},${r.values.dental_count || 0},${r.values.pharmacy_count || 0},${r.values.visiting_nurse_count || 0}`));
  downloadText('\uFEFF' + lines.join('\n'), 'sakai_ward_stats.csv', 'text/csv;charset=utf-8');
}

function downloadText(content, filename, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}

document.addEventListener('DOMContentLoaded', bootstrap);
