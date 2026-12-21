/**
 * 堺市 公式通学区域 高精度住所突合エンジン v2 (Client-side & Node compatible)
 *
 * 1. 堺市公式 市立小・中学校通学区域ルール（全510小学校・97中学校ルール）の完全AST評価
 *    - 街区＋括弧内号指定/除外（例: 1街区（14、15、20から25号）、17街区（1号を除く。））
 *    - 枝番付きタプル範囲（例: 1995-5から2044-47, 1133-1･2･4･5から1229-1･6から9, 2511-3から41）
 * 2. 道路・線路境界8箇所のGIS空間判定（MLIT 街区レベル位置参照情報 23.0a × 国土数値情報 A27-16 / N02-23）
 * 3. 統計集計向け「町丁の主たる学区への仮割当」オプション対応
 */

const WARDS = ['堺区', '中区', '東区', '西区', '南区', '北区', '美原区'];

const KANJI_DIGIT = {
  '〇': '0', '零': '0', '一': '1', '二': '2', '三': '3', '四': '4',
  '五': '5', '六': '6', '七': '7', '八': '8', '九': '9',
};

function kanjiToNumStr(k) {
  if (KANJI_DIGIT[k]) return KANJI_DIGIT[k];
  if (k === '十') return '10';
  if (k.length === 2 && k[0] === '十' && KANJI_DIGIT[k[1]]) return String(10 + Number(KANJI_DIGIT[k[1]]));
  if (k.length === 2 && KANJI_DIGIT[k[0]] && k[1] == '十') return String(Number(KANJI_DIGIT[k[0]]) * 10);
  if ([...k].every((c) => KANJI_DIGIT[c])) return [...k].map((c) => KANJI_DIGIT[c]).join('');
  return k;
}

export function toHalfWidth(str) {
  return String(str || '')
    .replace(/[０-９Ａ-Ｚａ-ｚ]/g, (s) => String.fromCharCode(s.charCodeAt(0) - 0xfee0))
    .replace(/[－‐―ー−–—]/g, '-')
    .replace(/[　\s]+/g, ' ')
    .trim();
}

export function normalizeTown(str) {
  let s = toHalfWidth(str).replace(/\s+/g, '');
  const pairs = [
    ['ヶ', 'ケ'], ['ヵ', 'ケ'], ['ノ', '之'], ['曾', '曽'], ['檜', '桧'],
    ['篭', '籠'], ['濱', '浜'], ['澤', '沢'], ['邊', '辺'], ['邉', '辺'], ['髙', '高'],
  ];
  for (const [a, b] of pairs) s = s.split(a).join(b);
  s = s.replace(/([〇零一二三四五六七八九十]{1,3})(丁目|丁)/g, (_, k) => `${kanjiToNumStr(k)}丁`);
  s = s.replace(/丁目/g, '丁');
  return s;
}

/** 括弧の外側だけで区切り文字（、 , 及び）分割する */
function splitTopLevel(text) {
  const parts = [];
  let buf = '';
  let depth = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '（' || ch === '(') {
      depth++;
      buf += ch;
    } else if (ch === '）' || ch === ')') {
      depth = Math.max(0, depth - 1);
      buf += ch;
    } else if (depth === 0 && (ch === '、' || ch === ',')) {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
    } else if (depth === 0 && text.slice(i, i + 2) === '及び') {
      if (buf.trim()) parts.push(buf.trim());
      buf = '';
      i++;
    } else {
      buf += ch;
    }
  }
  if (buf.trim()) parts.push(buf.trim());
  return parts;
}

/** 枝番/号リスト文字列 "1・2・4・5" or "6から9・14・15" を [lo, hi][] にパース */
function parseSubList(str) {
  const ranges = [];
  const clean = str.replace(/号|番地|番/g, '').trim();
  for (const part of splitTopLevel(clean).flatMap((p) => p.split('・'))) {
    const t = part.trim();
    if (!t) continue;
    const mr = t.match(/^(\d+)から(\d+)$/);
    if (mr) ranges.push([Number(mr[1]), Number(mr[2])]);
    else if (/^\d+$/.test(t)) ranges.push([Number(t), Number(t)]);
  }
  return ranges;
}

function subMatchesRanges(subNum, ranges) {
  if (subNum == null) return null; // 枝番/号が未入力
  for (const [lo, hi] of ranges) {
    if (subNum >= lo && subNum <= hi) return true;
  }
  return false;
}

/**
 * 1つの数値トークン（街区号・枝番タプル範囲・複合枝番リスト・単一範囲）を評価関数群に変換
 */
function parseClauseToken(rawTok) {
  const tok = rawTok.trim();
  if (!tok) return null;

  // 1. 街区（括弧内号指定/除外）例: "1街区（14、15、20から25号）" / "17街区（1号を除く。）"
  const mBlockParen = tok.match(/^(\d+)街区[（(](.+)[）)]$/);
  if (mBlockParen) {
    const block = Number(mBlockParen[1]);
    const inner = mBlockParen[2];
    const isInnerExcl = /を除く/.test(inner);
    const subRanges = parseSubList(inner.replace(/を除く。?/g, ''));
    return { kind: 'BLOCK_GO', block, isInnerExcl, subRanges };
  }

  // Strip unit suffixes for standard banchi/block tokens
  const clean = tok.replace(/番地|街区|番|号/g, '').trim();
  if (!clean) return null;

  // 2. 複合範囲: "<left>から<right>" ここで left/right に枝番リストを含むケース
  // 例A: "1133-1・2・4・5から1229-1・6から9・14・15"
  // 例B: "1995-5から2044-47"
  // 例C: "227-22から858"
  // 例D: "41から244-8・10・11"
  // 例E: "2511-3から41" (同一親番の枝番範囲! 注意: 41 < 2511 なので枝番範囲)
  // 例F: "188-2・15から18・23から29" (単一親番の枝番リスト!)
  // 判定: ハイフンを含む複合トークンを「親番をまたぐ範囲」か「同一親番の枝番リスト」かに正確に識別する
  const mMainPrefix = clean.match(/^(\d+)-(.+)$/);
  if (mMainPrefix) {
    const startMain = Number(mMainPrefix[1]);
    const rest = mMainPrefix[2];

    // Check if there is a second "<bigMain>-<subs>" after "から" (e.g. 1133-1・2から1229-1・6から9 or 1995-5から2044-47)
    const mCrossMainSub = rest.match(/^(.*?)から(\d+)-(.+)$/);
    if (mCrossMainSub) {
      const leftSubsStr = mCrossMainSub[1];
      const endMain = Number(mCrossMainSub[2]);
      const rightSubsStr = mCrossMainSub[3];
      if (endMain > startMain) {
        return {
          kind: 'CROSS_MAIN_RANGE',
          startMain,
          startSubs: parseSubList(leftSubsStr),
          endMain,
          endSubs: parseSubList(rightSubsStr),
        };
      }
    }

    // Check "227-22から858" where trailing number > startMain (and no ・ after it)
    const mCrossToPlain = rest.match(/^(\d+)から(\d+)$/);
    if (mCrossToPlain) {
      const aSub = Number(mCrossToPlain[1]);
      const bNum = Number(mCrossToPlain[2]);
      if (bNum > startMain) {
        return {
          kind: 'TUPLE_TO_MAIN',
          startMain,
          startSubMin: aSub,
          endMain: bNum,
        };
      }
      // Same main number branch range e.g. 2511-3から41
      return {
        kind: 'MAIN_SUBS',
        main: startMain,
        subs: [[aSub, bNum]],
      };
    }

    // Otherwise single main with sub list/ranges e.g. 188-2・15から18・23から29
    return {
      kind: 'MAIN_SUBS',
      main: startMain,
      subs: parseSubList(rest),
    };
  }

  // 3. "41から244-8・10・11" (plain startMain to endMain with sub list)
  const mPlainToSub = clean.match(/^(\d+)から(\d+)-(.+)$/);
  if (mPlainToSub) {
    return {
      kind: 'MAIN_TO_SUBS',
      startMain: Number(mPlainToSub[1]),
      endMain: Number(mPlainToSub[2]),
      endSubs: parseSubList(mPlainToSub[3]),
    };
  }

  // 4. Plain range "1から1132"
  const mRange = clean.match(/^(\d+)から(\d+)$/);
  if (mRange) {
    return { kind: 'RANGE', a: Number(mRange[1]), b: Number(mRange[2]) };
  }

  // 5. Single integer "520"
  const mSingle = clean.match(/^(\d+)$/);
  if (mSingle) {
    const n = Number(mSingle[1]);
    return { kind: 'RANGE', a: n, b: n };
  }

  return null;
}

function evalClause(c, mainNum, subNum) {
  if (c.kind === 'RANGE') {
    return mainNum >= c.a && mainNum <= c.b;
  }
  if (c.kind === 'MAIN_SUBS') {
    if (mainNum !== c.main) return false;
    return subMatchesRanges(subNum, c.subs);
  }
  if (c.kind === 'BLOCK_GO') {
    if (mainNum !== c.block) return false;
    const hit = subMatchesRanges(subNum, c.subRanges);
    if (hit === null) return null;
    return c.isInnerExcl ? !hit : hit;
  }
  if (c.kind === 'TUPLE_TO_MAIN') {
    if (mainNum > c.startMain && mainNum <= c.endMain) return true;
    if (mainNum === c.startMain) {
      if (subNum == null) return null;
      return subNum >= c.startSubMin;
    }
    return false;
  }
  if (c.kind === 'MAIN_TO_SUBS') {
    if (mainNum >= c.startMain && mainNum < c.endMain) return true;
    if (mainNum === c.endMain) {
      // 「41から244-8・10・11」の最初の「-8」は 244-1〜8 の上限を意味する
      const normalizedEndSubs = c.endSubs.map((rng, idx) =>
        idx === 0 && rng[0] === rng[1] ? [1, rng[1]] : rng
      );
      return subMatchesRanges(subNum, normalizedEndSubs);
    }
    return false;
  }
  if (c.kind === 'CROSS_MAIN_RANGE') {
    if (mainNum > c.startMain && mainNum < c.endMain) return true;
    if (mainNum === c.startMain) {
      // e.g. 1995-5から2044-47 (single sub -> >= 5) vs 1133-1・2・4・5から1229-... (list -> membership)
      if (c.startSubs.length === 1 && c.startSubs[0][0] === c.startSubs[0][1]) {
        if (subNum == null) return null;
        return subNum >= c.startSubs[0][0];
      }
      return subMatchesRanges(subNum, c.startSubs);
    }
    if (mainNum === c.endMain) {
      const normalizedEndSubs = c.endSubs.map((rng, idx) =>
        idx === 0 && rng[0] === rng[1] ? [1, rng[1]] : rng
      );
      return subMatchesRanges(subNum, normalizedEndSubs);
    }
    return false;
  }
  return false;
}

/** 備考テキスト全体を構造化パース */
function parseNumericSpec(noteText) {
  if (!noteText) return { type: 'NONE' };
  const s = toHalfWidth(noteText)
    .replace(/※/g, '')
    .replace(/･/g, '・')
    .replace(/～|〜/g, 'から')
    .trim();
  if (!s) return { type: 'NONE' };

  const hasGeoText = /以[北南東西]|国道|府道|号線|高野線|環状線|八田西町線|深井沢線|泉北1号線/.test(s);
  const isOtherSchoolExclude = /小学校区.*を除く|中学校区.*を除く/.test(s);

  if (isOtherSchoolExclude && !/\d/.test(s)) {
    return { type: 'EXCLUDE_OTHER_SCHOOL', raw: s };
  }

  // Extract explicit numeric clauses even if combined with geoText (for priority exceptions like 福田/草部/深井清水町)
  if (hasGeoText) {
    // Check parenthesized numeric exclusions e.g. "（1280から1284、1350、1462及び1464番地を除く。）"
    const parenExcl = s.match(/[（(]([^）)]+?)を除く。?[）)]/);
    const exclClauses = parenExcl
      ? splitTopLevel(parenExcl[1]).map(parseClauseToken).filter(Boolean)
      : [];
    // Check explicit additive banchi e.g. "並びに484、496、500...番地"
    const addMatch = s.match(/並びに([0-9、,・から及び\-番地]+)$/);
    const addClauses = addMatch
      ? splitTopLevel(addMatch[1]).map(parseClauseToken).filter(Boolean)
      : [];
    return {
      type: 'GEO_BOUNDARY',
      exclClauses,
      addClauses,
      raw: s,
    };
  }

  // Pure numeric rule: check if top-level ends with "を除く。"
  // Distinguish "17街区（1号を除く。）" (inner exclusion) from "696、724から735及び786番地を除く。" (top-level exclusion)
  const strippedParens = s.replace(/[（(][^）)]*[）)]/g, '');
  const isTopExclude = /を除く/.test(strippedParens);

  const body = s
    .replace(/小学校区.*|中学校区.*/g, '')
    .replace(/を除く。?$/g, '')
    .replace(/に限る。?$/g, '')
    .trim();

  const clauses = splitTopLevel(body).map(parseClauseToken).filter(Boolean);
  if (clauses.length === 0) {
    return { type: 'TEXT_ONLY', raw: s };
  }

  return {
    type: isTopExclude ? 'EXCLUDE_NUMS' : 'INCLUDE_NUMS',
    clauses,
    raw: s,
  };
}

function evalClauseList(clauses, mainNum, subNum) {
  if (mainNum == null) return null;
  let sawNull = false;
  for (const c of clauses) {
    const r = evalClause(c, mainNum, subNum);
    if (r === true) return true;
    if (r === null) sawNull = true;
  }
  return sawNull ? null : false;
}

function matchesNumericSpec(spec, mainNum, subNum) {
  if (mainNum == null) return null;
  const hit = evalClauseList(spec.clauses, mainNum, subNum);
  if (hit === null) return null;
  return spec.type === 'EXCLUDE_NUMS' ? !hit : hit;
}

/** 圧縮レンジテーブル [[start, end, idx], ...] から番地番号を検索（完全一致優先、無ければ近傍地番を許容） */
function lookupCompressedGeo(entry, banchiNum) {
  if (!entry || banchiNum == null) return null;
  const ranges = entry.r;
  // Binary search exact hit
  let lo = 0, hi = ranges.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const [a, b, idx] = ranges[mid];
    if (banchiNum < a) hi = mid - 1;
    else if (banchiNum > b) lo = mid + 1;
    else return { school: entry.s[idx], exact: true };
  }
  // Nearest registered banchi check: if within tight neighbor window or both flanking ranges agree
  const left = hi >= 0 ? ranges[hi] : null;
  const right = lo < ranges.length ? ranges[lo] : null;
  if (left && right && left[2] === right[2]) {
    // Surrounded on both sides by the same school
    return { school: entry.s[left[2]], exact: false, interpolated: true };
  }
  const dLeft = left ? banchiNum - left[1] : Infinity;
  const dRight = right ? right[0] - banchiNum : Infinity;
  const minDist = Math.min(dLeft, dRight);
  if (minDist <= 15) {
    const pick = dLeft <= dRight ? left : right;
    return { school: entry.s[pick[2]], exact: false, interpolated: true };
  }
  return null;
}

export function parseAddress(rawAddress) {
  let s = toHalfWidth(rawAddress);
  s = s.replace(/^〒?\s*\d{3}-?\d{4}\s*/, '');
  s = s.replace(/^大阪府\s*/, '').replace(/^堺市\s*/, '');

  let ward = '';
  for (const w of WARDS) {
    if (s.startsWith(w)) {
      ward = w;
      s = s.slice(w.length).trim();
      break;
    }
  }

  const normalized = normalizeTown(s);
  return { raw: rawAddress, ward, rest: normalized };
}

export class SakaiAddressMatcher {
  constructor(bundle) {
    this.bundle = bundle;
    this.elemRules = bundle.elem_rules.map((r) => ({
      ...r,
      parsedNote: parseNumericSpec(r.note),
    }));
    this.jhsRules = bundle.jhs_rules;
    this.kyokaRules = bundle.kyoka_rules;
    this.geoBanchi = bundle.geo_banchi || { elem: {}, tomioka_jhs: {} };
    this.townPrimary = bundle.town_primary || {};

    this.townCandidates = new Map();
    const addCand = (norm, ward) => {
      if (!norm) return;
      if (!this.townCandidates.has(norm)) this.townCandidates.set(norm, new Set());
      this.townCandidates.get(norm).add(ward);
    };

    for (const t of bundle.towns) {
      addCand(t.nm, t.w);
      const base = t.nm.replace(/\d+丁$/, '');
      if (base !== t.nm) addCand(base, t.w);
    }
    for (const r of this.elemRules) {
      if (r.pattern_kind === 'EXACT') {
        addCand(r.pattern_val, r.area_ward);
        const base = r.pattern_val.replace(/\d+丁$/, '');
        if (base !== r.pattern_val) addCand(base, r.area_ward);
      } else if (r.pattern_kind === 'PREFIX') {
        addCand(r.pattern_val, r.area_ward);
      } else if (r.pattern_kind === 'LIST') {
        for (const v of r.pattern_val) {
          addCand(v, r.area_ward);
          const base = v.replace(/\d+丁$/, '');
          if (base !== v) addCand(base, r.area_ward);
        }
      }
    }

    this.sortedTownKeys = [...this.townCandidates.keys()].sort((a, b) => b.length - a.length);

    this.elemToJhs = new Map();
    for (const r of this.jhsRules) {
      if (!this.elemToJhs.has(r.elem)) this.elemToJhs.set(r.elem, []);
      this.elemToJhs.get(r.elem).push(r);
    }

    this.townCoordMap = new Map();
    for (const t of bundle.towns) {
      this.townCoordMap.set(`${t.w}|${t.nm}`, t);
      const base = t.nm.replace(/\d+丁$/, '');
      if (!this.townCoordMap.has(`${t.w}|${base}`)) {
        this.townCoordMap.set(`${t.w}|${base}`, t);
      }
    }
  }

  ruleMatchesTown(rule, ward, townNorm) {
    if (ward && rule.area_ward !== ward) return false;
    const { pattern_kind: kind, pattern_val: pat } = rule;
    if (kind === 'EXACT') {
      if (townNorm === pat) return true;
      if (!/\d+丁$/.test(townNorm) && new RegExp(`^${this._esc(townNorm)}\\d+丁$`).test(pat)) return true;
      if (!/\d+丁$/.test(pat) && new RegExp(`^${this._esc(pat)}\\d+丁$`).test(townNorm)) return true;
      return false;
    }
    if (kind === 'PREFIX') {
      return townNorm === pat || new RegExp(`^${this._esc(pat)}\\d+丁$`).test(townNorm);
    }
    if (kind === 'LIST') {
      return pat.includes(townNorm);
    }
    return false;
  }

  _esc(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  extractNumbers(remainder) {
    if (!remainder) return { mainNum: null, subNum: null };
    const s = remainder.replace(/^[-のノ]+/, '');
    // e.g. "1街区20号" / "1街区-20" / "17街区1"
    const mBlock = s.match(/^(\d+)街区(?:[-のノ]?(\d+))?/);
    if (mBlock) {
      return { mainNum: Number(mBlock[1]), subNum: mBlock[2] ? Number(mBlock[2]) : null };
    }
    // e.g. "1234-5" or "1234番地5" or "1234番5号"
    const mMainSub = s.match(/^(\d+)(?:番地?|[-のノ])(\d+)/);
    if (mMainSub) {
      return { mainNum: Number(mMainSub[1]), subNum: Number(mMainSub[2]) };
    }
    const mSingle = s.match(/^(\d+)/);
    if (mSingle) {
      return { mainNum: Number(mSingle[1]), subNum: null };
    }
    return { mainNum: null, subNum: null };
  }

  /**
   * 住所突合を実行
   * @param {string} rawAddress
   * @param {{ provisional?: boolean }} options
   */
  match(rawAddress, options = {}) {
    const provisionalMode = Boolean(options.provisional);
    const parsed = parseAddress(rawAddress);
    if (!parsed.rest) {
      return this._unmatched(rawAddress, '住所が空です');
    }

    let matchedTown = '';
    let matchedWard = parsed.ward;
    let remainder = '';

    for (const key of this.sortedTownKeys) {
      if (!parsed.rest.startsWith(key)) continue;
      const wards = this.townCandidates.get(key);
      if (parsed.ward && !wards.has(parsed.ward)) continue;

      const rem = parsed.rest.slice(key.length);
      if (rem && !/^[\d\-番街区号のノ]/.test(rem) && !/^(各丁|丁目|丁)/.test(rem)) {
        continue;
      }

      matchedTown = key;
      remainder = rem;
      if (!matchedWard) matchedWard = [...wards][0];
      break;
    }

    // 「浅香山町2-5-1」のように「丁」省略表記を自動補正
    if (matchedTown && !/\d+丁$/.test(matchedTown) && remainder) {
      const mLead = remainder.match(/^(\d+)-(\d+)(?:-(\d+))?/);
      if (mLead) {
        const withChome = `${matchedTown}${mLead[1]}丁`;
        if (this.townCandidates.has(withChome)) {
          const wards = this.townCandidates.get(withChome);
          if (!parsed.ward || wards.has(parsed.ward)) {
            matchedTown = withChome;
            matchedWard = parsed.ward || [...wards][0];
            remainder = mLead[3] ? `${mLead[2]}-${mLead[3]}` : mLead[2];
          }
        }
      }
    }

    if (!matchedTown) {
      return this._unmatched(rawAddress, '堺市内の該当町丁が見つかりませんでした');
    }

    const { mainNum, subNum } = this.extractNumbers(remainder);
    const candidateRules = this.elemRules.filter((r) => this.ruleMatchesTown(r, matchedWard, matchedTown));
    if (candidateRules.length === 0) {
      return this._unmatched(rawAddress, `町丁「${matchedWard}${matchedTown}」の通学区域ルールが見つかりませんでした`);
    }

    const bySchool = new Map();
    for (const r of candidateRules) {
      if (!bySchool.has(r.school)) bySchool.set(r.school, []);
      bySchool.get(r.school).push(r);
    }

    let decidedElems = [];
    let status = 'MATCHED'; // MATCHED | MATCHED_BANCHI | MATCHED_GEO | PROVISIONAL | NEEDS_REVIEW | UNMATCHED
    let reason = '';
    let isProvisional = false;
    const townKey = `${matchedWard}|${matchedTown}`;

    if (bySchool.size === 1) {
      const sc = [...bySchool.keys()][0];
      decidedElems = [sc];
      status = 'MATCHED';
      reason = bySchool.get(sc).map((r) => r.note).filter(Boolean).join(' / ') || '町丁単位で一意確定';
    } else {
      // 複数小学校区にまたがる町丁
      const definiteHits = [];
      const fallbackExclude = [];
      const geoSchools = [];
      const uncertain = [];

      for (const [sc, rules] of bySchool.entries()) {
        let scHit = false;
        let scExplicitExcl = false;
        let scExcludeOther = false;
        let scGeo = false;
        let scUncertain = false;

        for (const r of rules) {
          const pn = r.parsedNote;
          if (pn.type === 'INCLUDE_NUMS' || pn.type === 'EXCLUDE_NUMS') {
            const res = matchesNumericSpec(pn, mainNum, subNum);
            if (res === true) scHit = true;
            else if (res === null) scUncertain = true;
          } else if (pn.type === 'GEO_BOUNDARY') {
            // Check explicit additive banchi first (e.g. 福田 484, 496...)
            if (pn.addClauses.length > 0 && evalClauseList(pn.addClauses, mainNum, subNum) === true) {
              scHit = true;
            } else if (pn.exclClauses.length > 0 && evalClauseList(pn.exclClauses, mainNum, subNum) === true) {
              scExplicitExcl = true;
            } else {
              scGeo = true;
            }
          } else if (pn.type === 'EXCLUDE_OTHER_SCHOOL' || pn.type === 'NONE') {
            scExcludeOther = true;
          } else {
            scUncertain = true;
          }
        }

        if (scHit) definiteHits.push(sc);
        else if (scExplicitExcl) { /* explicitly excluded from this school */ }
        else if (scGeo) geoSchools.push(sc);
        else if (scExcludeOther) fallbackExclude.push(sc);
        else if (scUncertain) uncertain.push(sc);
      }

      if (definiteHits.length === 1) {
        decidedElems = definiteHits;
        status = 'MATCHED_BANCHI';
        reason = `番地・街区条件（${mainNum}${subNum != null ? '-' + subNum : ''}）により確定`;
      } else if (definiteHits.length === 0 && geoSchools.length > 0 && mainNum != null) {
        // Use official GIS spatial lookup (MLIT 23.0a × A27-16 road boundary polygons)
        const geoHit = lookupCompressedGeo(this.geoBanchi.elem[townKey], mainNum);
        if (geoHit && bySchool.has(geoHit.school)) {
          decidedElems = [geoHit.school];
          status = 'MATCHED_GEO';
          reason = geoHit.exact
            ? `道路境界GIS空間判定により確定（MLIT位置参照情報 番地:${mainNum}）`
            : `道路境界GIS空間判定により確定（近傍地番補間 番地:${mainNum}）`;
        } else if (fallbackExclude.length === 1 && uncertain.length === 0) {
          decidedElems = fallbackExclude;
          status = 'MATCHED_BANCHI';
          reason = `他校指定番地外のため除外規定により確定（番地:${mainNum}）`;
        }
      } else if (definiteHits.length === 0 && mainNum != null && uncertain.length === 0 && geoSchools.length === 0 && fallbackExclude.length === 1) {
        decidedElems = fallbackExclude;
        status = 'MATCHED_BANCHI';
        reason = `他校指定番地外のため除外規定により確定（番地:${mainNum}${subNum != null ? '-' + subNum : ''}）`;
      }

      // Still unresolved? Try GIS spatial lookup if available for this town & mainNum
      if (decidedElems.length === 0 && mainNum != null && this.geoBanchi.elem[townKey]) {
        const geoHit = lookupCompressedGeo(this.geoBanchi.elem[townKey], mainNum);
        if (geoHit && bySchool.has(geoHit.school)) {
          decidedElems = [geoHit.school];
          status = 'MATCHED_GEO';
          reason = `道路境界GIS空間判定により確定（番地:${mainNum}）`;
        }
      }

      // Fallback: Provisional assignment or NEEDS_REVIEW
      if (decidedElems.length === 0) {
        const allCands = [...bySchool.keys()];
        const primary = this.townPrimary[townKey] || allCands[0];
        if (provisionalMode) {
          decidedElems = [primary];
          status = 'PROVISIONAL';
          isProvisional = true;
          reason = mainNum == null
            ? `番地未入力のため町丁の主たる学区「${primary}」へ仮割当（候補: ${allCands.join(' / ')}）`
            : `枝番・号の詳細不足のため主たる学区「${primary}」へ仮割当（候補: ${allCands.join(' / ')}）`;
        } else {
          // Put primary candidate first so display is deterministic
          decidedElems = [primary, ...allCands.filter((c) => c !== primary)];
          status = 'NEEDS_REVIEW';
          reason = mainNum == null
            ? '複数小学校区にまたがる町丁です（番地・街区を入力するか、仮割当オプションをONにしてください）'
            : '枝番・号の指定が必要な境界区域です（枝番を入力するか、仮割当オプションをご利用ください）';
        }
      }
    }

    // 中学校区の判定
    const jhsList = [];
    let jhsNote = '';
    for (const elem of decidedElems) {
      const links = this.elemToJhs.get(elem) || [];
      if (links.length === 1) {
        if (!jhsList.includes(links[0].jhs)) jhsList.push(links[0].jhs);
      } else if (links.length > 1) {
        const resolved = this._resolveSplitJhs(elem, matchedWard, matchedTown, mainNum, subNum, links, provisionalMode);
        for (const j of resolved.jhs) {
          if (!jhsList.includes(j)) jhsList.push(j);
        }
        if (resolved.geoMatched && status === 'MATCHED') {
          status = 'MATCHED_GEO';
          reason = `${reason} ／ ${resolved.note}`;
        } else if (resolved.provisional && !isProvisional) {
          status = 'PROVISIONAL';
          isProvisional = true;
          jhsNote = resolved.note;
        } else if (resolved.uncertain && status !== 'NEEDS_REVIEW' && !provisionalMode) {
          status = 'NEEDS_REVIEW';
          jhsNote = resolved.note;
        }
      }
    }

    // 指定校変更許可区域の確認
    const kyokaHits = this.kyokaRules.filter((k) => {
      if (k.ward !== matchedWard) return false;
      if (k.pattern_kind === 'EXACT') return k.pattern_val === matchedTown || matchedTown.startsWith(k.pattern_val);
      if (k.pattern_kind === 'PREFIX') return matchedTown.startsWith(k.pattern_val);
      if (k.pattern_kind === 'LIST') return k.pattern_val.includes(matchedTown);
      return false;
    });

    const notes = [];
    for (const sc of decidedElems) {
      for (const r of (bySchool.get(sc) || [])) {
        if (r.note) notes.push(`${sc}: ${r.note}`);
      }
    }
    if (jhsNote) notes.push(jhsNote);

    const townMeta = this.townCoordMap.get(townKey)
      || this.townCoordMap.get(`${matchedWard}|${matchedTown.replace(/\d+丁$/, '')}`);

    return {
      input: rawAddress,
      status, // MATCHED | MATCHED_BANCHI | MATCHED_GEO | PROVISIONAL | NEEDS_REVIEW | UNMATCHED
      isProvisional,
      ward: matchedWard,
      town: matchedTown,
      banchi: mainNum != null ? `${mainNum}${subNum != null ? '-' + subNum : ''}` : '',
      elementary: decidedElems[0] || '',
      elementaryCandidates: decidedElems,
      juniorHigh: jhsList[0] || '',
      juniorHighCandidates: jhsList,
      reason,
      officialNotes: notes.join(' ｜ '),
      kyoka: kyokaHits.map((k) => ({
        note: k.note,
        permittedElem: k.permitted_elem,
        permittedJhs: k.permitted_jhs,
      })),
      coord: townMeta ? townMeta.c : null,
    };
  }

  _resolveSplitJhs(elem, ward, townNorm, mainNum, subNum, links, provisionalMode) {
    if (elem === '黒山小学校') {
      return { jhs: [townNorm.startsWith('南余部') ? '美原西中学校' : '美原中学校'], uncertain: false, note: '' };
    }
    if (elem === '美原北小学校') {
      return { jhs: [townNorm.startsWith('今井') ? '美原西中学校' : '美原中学校'], uncertain: false, note: '' };
    }
    if (elem === '白鷺小学校') {
      if (townNorm.startsWith('野尻町')) return { jhs: ['東百舌鳥中学校'], uncertain: false, note: '' };
      if (townNorm === '白鷺町3丁') {
        if (mainNum === 14) return { jhs: ['東百舌鳥中学校'], uncertain: false, note: '' };
        if (mainNum != null && mainNum !== 14) return { jhs: ['中百舌鳥中学校'], uncertain: false, note: '' };
        if (provisionalMode) return { jhs: ['中百舌鳥中学校'], uncertain: false, provisional: true, note: '街区未入力のため主たる中学「中百舌鳥中学校」へ仮割当' };
        return { jhs: ['中百舌鳥中学校', '東百舌鳥中学校'], uncertain: true, note: '白鷺町3丁14街区のみ東百舌鳥中学校区' };
      }
      return { jhs: ['中百舌鳥中学校'], uncertain: false, note: '' };
    }
    if (elem === '美原西小学校') {
      if (mainNum != null) {
        const isMihara =
          (townNorm.startsWith('太井') && (mainNum === 548 || mainNum === 652 || mainNum === 653 || (mainNum >= 667 && mainNum <= 692))) ||
          (townNorm.startsWith('北余部') && (mainNum >= 641 && mainNum <= 681));
        return { jhs: [isMihara ? '美原中学校' : '美原西中学校'], uncertain: false, note: '' };
      }
      if (provisionalMode) return { jhs: ['美原西中学校'], uncertain: false, provisional: true, note: '番地未入力のため主たる中学「美原西中学校」へ仮割当' };
      return { jhs: ['美原西中学校', '美原中学校'], uncertain: true, note: '美原区太井・北余部の一部番地のみ美原中学校区' };
    }
    if (elem === '登美丘東小学校') {
      // Check explicit 丈六 banchi rule first
      if (townNorm.startsWith('丈六') && mainNum != null) {
        const isTomioka =
          (mainNum >= 33 && mainNum <= 34) ||
          (mainNum >= 38 && mainNum <= 41) ||
          (mainNum >= 46 && mainNum <= 54) ||
          (mainNum >= 328 && mainNum <= 372);
        if (isTomioka) return { jhs: ['登美丘中学校'], uncertain: false, note: '' };
      }
      // Use Nankai Koya line GIS east/west spatial table
      const tKey = `${ward}|${townNorm}`;
      const koyaHit = lookupCompressedGeo(this.geoBanchi.tomioka_jhs[tKey], mainNum);
      if (koyaHit) {
        return {
          jhs: [koyaHit.school],
          uncertain: false,
          geoMatched: true,
          note: `南海高野線GIS東西判定により${koyaHit.school}確定`,
        };
      }
      // Towns completely west of Koya line
      if (['草尾', '高松', '西野'].includes(townNorm)) {
        return { jhs: ['登美丘中学校'], uncertain: false, geoMatched: true, note: '南海高野線以西のため登美丘中学校確定' };
      }
      if (provisionalMode) {
        const pref = townNorm === '北野田' ? '野田中学校' : '登美丘中学校';
        return { jhs: [pref], uncertain: false, provisional: true, note: `番地未入力のため主たる中学「${pref}」へ仮割当` };
      }
      return { jhs: ['野田中学校', '登美丘中学校'], uncertain: true, note: '高野線以西及び丈六一部番地は登美丘中学校区' };
    }
    return { jhs: links.map((l) => l.jhs), uncertain: true, note: '中学校区の境界確認が必要' };
  }

  _unmatched(rawAddress, reason) {
    return {
      input: rawAddress,
      status: 'UNMATCHED',
      isProvisional: false,
      ward: '',
      town: '',
      banchi: '',
      elementary: '',
      elementaryCandidates: [],
      juniorHigh: '',
      juniorHighCandidates: [],
      reason,
      officialNotes: '',
      kyoka: [],
      coord: null,
    };
  }
}
