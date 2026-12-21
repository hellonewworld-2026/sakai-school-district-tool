#!/usr/bin/env python3
"""
堺市 公式データ統合・GISデータベース生成スクリプト

出典:
1. 堺市公式 市立小学校・中学校の通学区域 / 指定校変更許可区域表 (2026年10月更新)
2. 堺市公式オープンデータ 小学校区別年齢別人口統計表 (令和8年10月末 / CC BY 4.0)
3. 堺市公式オープンデータ(BODIK) 小学校一覧・中学校一覧 (CC BY 4.0)
4. 総務省統計局 e-Stat 令和2年国勢調査 小地域(町丁・字等別)境界データ (堺市7区)
5. 国土交通省 国土数値情報 鉄道データ (N02-23)
"""

import csv
import glob
import io
import json
import math
import os
import re
import zipfile
from collections import defaultdict

import shapefile
import xlrd
from bs4 import BeautifulSoup
from shapely.geometry import LineString, MultiPolygon, Point, Polygon, box, mapping, shape
from shapely.ops import unary_union

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, "raw_data")
OUT_DIR = os.path.join(BASE_DIR, "data")
os.makedirs(OUT_DIR, exist_ok=True)

WARDS = ["堺区", "中区", "東区", "西区", "南区", "北区", "美原区"]
WARD_CODES = {
    "27141": "堺区",
    "27142": "中区",
    "27143": "東区",
    "27144": "西区",
    "27145": "南区",
    "27146": "北区",
    "27147": "美原区",
}

KANJI_DIGIT = {"〇": "0", "零": "0", "一": "1", "二": "2", "三": "3", "四": "4", "五": "5", "六": "6", "七": "7", "八": "8", "九": "9"}


def kanji_to_int_str(k: str) -> str:
    if k in KANJI_DIGIT:
        return KANJI_DIGIT[k]
    if k == "十":
        return "10"
    if len(k) == 2 and k[0] == "十" and k[1] in KANJI_DIGIT:
        return str(10 + int(KANJI_DIGIT[k[1]]))
    if len(k) == 2 and k[0] in KANJI_DIGIT and k[1] == "十":
        return str(int(KANJI_DIGIT[k[0]]) * 10)
    if all(ch in KANJI_DIGIT for ch in k):
        return "".join(KANJI_DIGIT[ch] for ch in k)
    return k


def normalize_town_str(s: str) -> str:
    s = re.sub(r"\s+", "", s)
    # Fullwidth digits to ASCII
    s = s.translate(str.maketrans("０１２３４５６７８９", "0123456789"))
    # Character variants
    for a, b in [
        ("ヶ", "ケ"), ("ヵ", "ケ"), ("ノ", "之"), ("曾", "曽"), ("檜", "桧"),
        ("篭", "籠"), ("濱", "浜"), ("澤", "沢"), ("邊", "辺"), ("邉", "辺"), ("髙", "高"),
    ]:
        s = s.replace(a, b)
    # Convert kanji chome numbers before 丁目/丁 (e.g. 一〇丁 -> 10丁, 一丁 -> 1丁, 十二丁 -> 12丁)
    s = re.sub(
        r"([〇零一二三四五六七八九十]{1,3})(丁目|丁)",
        lambda m: kanji_to_int_str(m.group(1)) + "丁",
        s,
    )
    s = s.replace("丁目", "丁")
    return s


def norm_school_name(name: str, kind: str = "elem") -> str:
    s = re.sub(r"\s+", "", name)
    s = s.replace("檜", "檜")
    if kind == "elem":
        if s.endswith("小") and not s.endswith("小学校"):
            s += "学校"
    elif kind == "jhs":
        if s.endswith("中") and not s.endswith("中学校"):
            s += "学校"
    return s


def parse_html_table_with_rowspan(table):
    rows = table.find_all("tr")
    grid = []
    spans = {}
    for r_idx, tr in enumerate(rows):
        row_data = []
        c_idx = 0
        for cell in tr.find_all(["th", "td"]):
            while (r_idx, c_idx) in spans:
                row_data.append(spans.pop((r_idx, c_idx)))
                c_idx += 1
            text = cell.get_text(" ", strip=True)
            rs = int(cell.get("rowspan") or 1)
            cs = int(cell.get("colspan") or 1)
            for dr in range(rs):
                for dc in range(cs):
                    if dr == 0:
                        row_data.append(text)
                    else:
                        spans[(r_idx + dr, c_idx + dc)] = text
            c_idx += cs
        while (r_idx, c_idx) in spans:
            row_data.append(spans.pop((r_idx, c_idx)))
            c_idx += 1
        grid.append(row_data)
    return grid


def expand_town_pattern(town_raw: str):
    """
    Return (kind, value) where:
      - ("PREFIX", base_norm) for 各丁 / 各丁目
      - ("LIST", [norm1, norm2, ...]) for 1丁から4丁及び7丁, 1丁･2丁, etc.
      - ("EXACT", norm) for a single town or chome
    """
    s = re.sub(r"\s+", "", town_raw)
    s = s.translate(str.maketrans("０１２３４５６７８９", "0123456789"))
    s = s.replace("･", "・").replace("～", "から").replace("〜", "から").replace("及び", "・").replace("、", "・")
    m = re.match(r"^(.+?)各丁目?$", s)
    if m:
        return ("PREFIX", normalize_town_str(m.group(1)))

    # Check if pattern has base + chome specifiers (ranges and/or bullets)
    m = re.match(r"^(.+?)(\d+丁目?(?:(?:から|・)\d+丁目?)+)$", s)
    if m:
        base = normalize_town_str(m.group(1))
        spec = m.group(2)
        nums = []
        for part in spec.split("・"):
            rm = re.match(r"^(\d+)丁目?から(\d+)丁目?$", part)
            if rm:
                a, b = int(rm.group(1)), int(rm.group(2))
                nums.extend(range(a, b + 1))
            else:
                nm = re.match(r"^(\d+)丁目?$", part)
                if nm:
                    nums.append(int(nm.group(1)))
        if nums:
            return ("LIST", [f"{base}{n}丁" for n in nums])

    return ("EXACT", normalize_town_str(s))


def parse_shotsugaku():
    soup = BeautifulSoup(open(os.path.join(RAW_DIR, "shotsugaku.html"), encoding="utf-8", errors="replace"), "html.parser")
    rules = []
    current_ward = None
    for el in soup.find_all(["h2", "table"]):
        if el.name == "h2":
            t = el.get_text(strip=True)
            if t in WARDS:
                current_ward = t
        elif el.name == "table" and current_ward:
            grid = parse_html_table_with_rowspan(el)
            for row in grid:
                if len(row) < 4:
                    continue
                if row[0] in ("学校名", "区名") or row[1] in ("区名", "町名"):
                    continue
                school = norm_school_name(row[0], "elem")
                area_ward = row[1].strip()
                town_raw = row[2].strip()
                note = row[3].strip()
                kind, pat = expand_town_pattern(town_raw)
                rules.append({
                    "school_ward": current_ward,
                    "school": school,
                    "area_ward": area_ward,
                    "town_raw": town_raw,
                    "pattern_kind": kind,
                    "pattern_val": pat,
                    "note": note,
                })
    return rules


def parse_chutsugaku():
    soup = BeautifulSoup(open(os.path.join(RAW_DIR, "chutsugaku.html"), encoding="utf-8", errors="replace"), "html.parser")
    rules = []
    current_ward = None
    for el in soup.find_all(["h2", "table"]):
        if el.name == "h2":
            t = el.get_text(strip=True)
            if t in WARDS:
                current_ward = t
        elif el.name == "table" and current_ward:
            grid = parse_html_table_with_rowspan(el)
            for row in grid:
                if len(row) < 3:
                    continue
                if row[0] in ("学校名", "小学校区名") or row[1] in ("小学校区名", "備考"):
                    continue
                rules.append({
                    "school_ward": current_ward,
                    "jhs": norm_school_name(row[0], "jhs"),
                    "elem": norm_school_name(row[1], "elem"),
                    "note": row[2].strip(),
                })
    return rules


def parse_kyokakuiki():
    soup = BeautifulSoup(open(os.path.join(RAW_DIR, "kyokakuiki.html"), encoding="utf-8", errors="replace"), "html.parser")
    rules = []
    current_ward = None
    for el in soup.find_all(["h2", "table"]):
        if el.name == "h2":
            t = el.get_text(strip=True)
            if t in WARDS:
                current_ward = t
        elif el.name == "table" and current_ward:
            grid = parse_html_table_with_rowspan(el)
            for row in grid:
                if len(row) < 6:
                    continue
                if "町" in row[0] and "名" in row[0]:
                    continue
                if row[2] in ("小学校", "中学校"):
                    continue
                town_raw = row[0].strip()
                kind, pat = expand_town_pattern(town_raw)
                rules.append({
                    "ward": current_ward,
                    "town_raw": town_raw,
                    "pattern_kind": kind,
                    "pattern_val": pat,
                    "note": row[1].strip(),
                    "designated_elem": "" if row[2].strip() in ("-", "―", "－", "") else norm_school_name(row[2].strip() + "小", "elem"),
                    "designated_jhs": "" if row[3].strip() in ("-", "―", "－", "") else norm_school_name(row[3].strip() + "中", "jhs"),
                    "permitted_elem": "" if row[4].strip() in ("-", "―", "－", "") else norm_school_name(row[4].strip() + "小", "elem"),
                    "permitted_jhs": "" if row[5].strip() in ("-", "―", "－", "") else norm_school_name(row[5].strip() + "中", "jhs"),
                })
    return rules


def parse_school_coords():
    def read_csv_list(fname, kind):
        res = {}
        path = os.path.join(RAW_DIR, fname)
        with open(path, encoding="utf-8-sig") as f:
            for row in csv.DictReader(f):
                name = norm_school_name(row["施設名"], kind)
                try:
                    lat = float(row["緯度"])
                    lng = float(row["経度"])
                except Exception:
                    lat, lng = None, None
                res[name] = {
                    "postal": row.get("郵便番号", "").strip(),
                    "ward": row.get("区名", "").strip(),
                    "address": row.get("住所", "").strip(),
                    "tel": row.get("電話番号", "").strip(),
                    "url": row.get("ホームページURL", "").strip(),
                    "lat": lat,
                    "lng": lng,
                }
        return res

    elem_info = read_csv_list("sakai_elementary_list.csv", "elem")
    jhs_info = read_csv_list("sakai_junior_high_list.csv", "jhs")
    return elem_info, jhs_info


def parse_population_r0810():
    pop = {}
    for xf in sorted(glob.glob(os.path.join(RAW_DIR, "R08.10_SGKBNBJ/**/*.xls"), recursive=True)):
        wb = xlrd.open_workbook(xf)
        sh = wb.sheet_by_index(0)
        r = 0
        while r < sh.nrows:
            if str(sh.cell_value(r, 0)).strip() == "年齢":
                cols = []
                for c in [1, 4, 7, 10]:
                    if c < sh.ncols:
                        sname = str(sh.cell_value(r, c)).strip()
                        if sname:
                            cols.append((c, norm_school_name(sname, "elem")))
                rr = r + 2
                stats = {
                    sname: {
                        "total": 0, "male": 0, "female": 0,
                        "age_0_5": 0, "age_6_11": 0, "age_12_14": 0,
                        "age_15_64": 0, "age_65_plus": 0,
                    }
                    for _, sname in cols
                }
                while rr < sh.nrows:
                    age_val = sh.cell_value(rr, 0)
                    age_str = str(age_val).strip()
                    if age_str == "年齢" or "小学校区別年齢別人口" in age_str:
                        break
                    if age_str in ("合計", "総数", "計"):
                        for c, sname in cols:
                            stats[sname]["total"] = int(sh.cell_value(rr, c) or 0)
                            stats[sname]["male"] = int(sh.cell_value(rr, c + 1) or 0)
                            stats[sname]["female"] = int(sh.cell_value(rr, c + 2) or 0)
                        rr += 1
                        break
                    age_num = None
                    if isinstance(age_val, (int, float)):
                        age_num = int(age_val)
                    elif age_str.isdigit():
                        age_num = int(age_str)
                    elif "100" in age_str:
                        age_num = 100
                    if age_num is not None:
                        for c, sname in cols:
                            cnt = int(sh.cell_value(rr, c) or 0)
                            if 0 <= age_num <= 5:
                                stats[sname]["age_0_5"] += cnt
                            elif 6 <= age_num <= 11:
                                stats[sname]["age_6_11"] += cnt
                            elif 12 <= age_num <= 14:
                                stats[sname]["age_12_14"] += cnt
                            elif 15 <= age_num <= 64:
                                stats[sname]["age_15_64"] += cnt
                            else:
                                stats[sname]["age_65_plus"] += cnt
                    rr += 1
                for sname, st in stats.items():
                    if st["total"] == 0:
                        st["total"] = st["age_0_5"] + st["age_6_11"] + st["age_12_14"] + st["age_15_64"] + st["age_65_plus"]
                    pop[sname] = st
                r = rr
            else:
                r += 1
    return pop


def load_estat_towns():
    towns = []
    for code, ward_name in WARD_CODES.items():
        shp = glob.glob(os.path.join(RAW_DIR, f"estat_2020/{code}/*.shp"))[0]
        sf = shapefile.Reader(shp, encoding="cp932")
        fields = [f[0] for f in sf.fields[1:]]
        for sr in sf.iterShapeRecords():
            rec = dict(zip(fields, sr.record))
            sname = rec["S_NAME"].strip()
            if not sname:
                continue
            geom = shape(sr.shape.__geo_interface__)
            if not geom.is_valid:
                geom = geom.buffer(0)
            towns.append({
                "key": rec["KEY_CODE"],
                "ward": ward_name,
                "ward_code": code,
                "s_name": sname,
                "norm": normalize_town_str(sname),
                "jinko_2020": int(rec["JINKO"] or 0),
                "setai_2020": int(rec["SETAI"] or 0),
                "area_m2": float(rec["AREA"] or 0.0),
                "lng": float(rec["X_CODE"] or geom.centroid.x),
                "lat": float(rec["Y_CODE"] or geom.centroid.y),
                "geom": geom,
            })
    return towns


def rule_matches_town(rule, town_ward, town_norm):
    if rule["area_ward"] != town_ward:
        return False
    kind = rule["pattern_kind"]
    pat = rule["pattern_val"]
    if kind == "EXACT":
        if town_norm == pat:
            return True
        # e.g. e-Stat has 東上野芝町 (without chome) while rule has 東上野芝町1丁 in 堺区 / 2丁 in 北区
        if not re.search(r"\d+丁$", town_norm) and re.match(r"^" + re.escape(town_norm) + r"\d+丁$", pat):
            return True
        # e.g. rule has base town without chome, e-Stat has chome
        if not re.search(r"\d+丁$", pat) and re.match(r"^" + re.escape(pat) + r"\d+丁$", town_norm):
            return True
        return False
    elif kind == "PREFIX":
        return town_norm == pat or bool(re.match(r"^" + re.escape(pat) + r"\d+丁$", town_norm))
    elif kind == "LIST":
        return town_norm in pat
    return False


def round_coords(obj, precision=5):
    if isinstance(obj, (list, tuple)):
        if len(obj) == 2 and isinstance(obj[0], (int, float)) and isinstance(obj[1], (int, float)):
            return [round(obj[0], precision), round(obj[1], precision)]
        return [round_coords(x, precision) for x in obj]
    return obj


def geom_to_compact_geojson(geom, tol=0.00018, precision=5):
    simp = geom.simplify(tol, preserve_topology=True)
    if simp.is_empty:
        simp = geom
    g = mapping(simp)
    g["coordinates"] = round_coords(g["coordinates"], precision)
    return g


def extract_railways(sakai_bounds_box):
    zp = os.path.join(RAW_DIR, "N02-23_GML.zip")
    if not os.path.exists(zp):
        return {"lines": [], "stations": []}
    lines = []
    stations = []
    seen_stations = set()
    with zipfile.ZipFile(zp) as zf:
        sf_sec = shapefile.Reader(
            shp=io.BytesIO(zf.read("Shift-JIS/N02-23_RailroadSection.shp")),
            dbf=io.BytesIO(zf.read("Shift-JIS/N02-23_RailroadSection.dbf")),
            shx=io.BytesIO(zf.read("Shift-JIS/N02-23_RailroadSection.shx")),
            encoding="cp932",
        )
        sec_fields = [f[0] for f in sf_sec.fields[1:]]
        for sr in sf_sec.iterShapeRecords():
            g = shape(sr.shape.__geo_interface__)
            if not g.intersects(sakai_bounds_box):
                continue
            clipped = g.intersection(sakai_bounds_box)
            if clipped.is_empty:
                continue
            props = dict(zip(sec_fields, sr.record))
            line_name = str(props.get("N02_003", "")).strip()
            op_name = str(props.get("N02_004", "")).strip()
            geoms = [clipped] if clipped.geom_type == "LineString" else (list(clipped.geoms) if hasattr(clipped, "geoms") else [])
            for lg in geoms:
                if lg.geom_type == "LineString":
                    simp = lg.simplify(0.00025, preserve_topology=True)
                    coords = round_coords(list(simp.coords), 5)
                    if len(coords) >= 2:
                        lines.append({"line": line_name, "op": op_name, "coords": coords})

        sf_st = shapefile.Reader(
            shp=io.BytesIO(zf.read("Shift-JIS/N02-23_Station.shp")),
            dbf=io.BytesIO(zf.read("Shift-JIS/N02-23_Station.dbf")),
            shx=io.BytesIO(zf.read("Shift-JIS/N02-23_Station.shx")),
            encoding="cp932",
        )
        st_fields = [f[0] for f in sf_st.fields[1:]]
        for sr in sf_st.iterShapeRecords():
            g = shape(sr.shape.__geo_interface__)
            if not g.intersects(sakai_bounds_box):
                continue
            props = dict(zip(st_fields, sr.record))
            st_name = str(props.get("N02_005", "")).strip()
            line_name = str(props.get("N02_003", "")).strip()
            op_name = str(props.get("N02_004", "")).strip()
            c = g.centroid
            key = (st_name, round(c.x, 3), round(c.y, 3))
            if key in seen_stations:
                continue
            seen_stations.add(key)
            stations.append({
                "name": st_name,
                "line": line_name,
                "op": op_name,
                "lng": round(c.x, 5),
                "lat": round(c.y, 5),
            })
    return {"lines": lines, "stations": stations}


def main():
    print("1. Parsing Sakai official HTML & CSV & Excel data...")
    elem_rules = parse_shotsugaku()
    jhs_rules = parse_chutsugaku()
    kyoka_rules = parse_kyokakuiki()
    elem_coords, jhs_coords = parse_school_coords()
    pop_r0810 = parse_population_r0810()
    estat_towns = load_estat_towns()

    elem_names = sorted(set(r["school"] for r in elem_rules))
    jhs_names = sorted(set(r["jhs"] for r in jhs_rules))
    print(f"   Elementary: {len(elem_names)} schools ({len(elem_rules)} rules)")
    print(f"   Junior High: {len(jhs_names)} schools ({len(jhs_rules)} rules)")
    print(f"   Kyoka: {len(kyoka_rules)} rules")
    print(f"   Population R08.10: {len(pop_r0810)} schools, total={sum(v['total'] for v in pop_r0810.values()):,}")
    print(f"   e-Stat towns: {len(estat_towns)} polygons")

    # Map elem -> JHS list
    elem_to_jhs = defaultdict(list)
    jhs_to_elem = defaultdict(list)
    jhs_ward = {}
    for r in jhs_rules:
        elem_to_jhs[r["elem"]].append({"jhs": r["jhs"], "note": r["note"]})
        jhs_to_elem[r["jhs"]].append({"elem": r["elem"], "note": r["note"]})
        jhs_ward[r["jhs"]] = r["school_ward"]

    elem_ward = {}
    for r in elem_rules:
        elem_ward[r["school"]] = r["school_ward"]

    # Match every e-Stat town to elementary school(s)
    unmatched = []
    town_to_elems = {}
    elem_town_geoms_primary = defaultdict(list)
    elem_town_geoms_all = defaultdict(list)
    elem_town_list = defaultdict(list)

    for t in estat_towns:
        hits = []
        for r in elem_rules:
            if rule_matches_town(r, t["ward"], t["norm"]):
                hits.append(r)
        # Deduplicate by school
        by_school = {}
        for r in hits:
            sc = r["school"]
            if sc not in by_school:
                by_school[sc] = []
            if r["note"]:
                by_school[sc].append(r["note"])

        school_list = []
        for sc, notes in by_school.items():
            school_list.append({"school": sc, "note": " / ".join(notes)})

        if not school_list:
            unmatched.append(t)
            town_to_elems[t["key"]] = []
            continue

        town_to_elems[t["key"]] = school_list
        for item in school_list:
            sc = item["school"]
            elem_town_geoms_all[sc].append(t["geom"])
            elem_town_list[sc].append(f"{t['ward']}{t['s_name']}")

        # Choose primary owner for non-overlapping display polygon
        if len(school_list) == 1:
            primary_sc = school_list[0]["school"]
        else:
            # Prefer a school whose note says "を除く" (meaning it's the base/majority school of that town)
            # or no specific banchi restriction, else nearest school coordinate
            excl = [x["school"] for x in school_list if "を除く" in x["note"]]
            plain = [x["school"] for x in school_list if not x["note"] or x["note"] == "※"]
            candidates = excl if len(excl) == 1 else (plain if len(plain) == 1 else [x["school"] for x in school_list])
            if len(candidates) == 1:
                primary_sc = candidates[0]
            else:
                # Pick nearest school by coordinate
                best_sc = candidates[0]
                best_d = 1e18
                for sc in candidates:
                    info = elem_coords.get(sc, {})
                    if info.get("lat") and info.get("lng"):
                        d = (info["lat"] - t["lat"]) ** 2 + (info["lng"] - t["lng"]) ** 2
                        if d < best_d:
                            best_d = d
                            best_sc = sc
                primary_sc = best_sc
        elem_town_geoms_primary[primary_sc].append(t["geom"])

    print(f"2. Town matching: {len(estat_towns) - len(unmatched)}/{len(estat_towns)} matched, {len(unmatched)} unmatched:")
    for u in unmatched:
        print(f"   UNMATCHED: {u['ward']} {u['s_name']} (jinko={u['jinko_2020']})")

    # Check if any elementary school has 0 primary geoms (meaning all its towns were shared and assigned to another school)
    shared_only_schools = [sc for sc in elem_names if len(elem_town_geoms_primary[sc]) == 0]
    print(f"   Elementary schools with 0 exclusive/primary town polygons: {len(shared_only_schools)} -> {shared_only_schools}")

    # For shared-only schools (e.g. 福泉東小, 金岡南小, 光竜寺小 etc.), create clean polygon:
    # Use Voronoi-like clip of their shared town polygons between the schools sharing those towns (using actual school coordinates!)
    # That way EVERY ONE of the 92 elementary schools has a distinct, accurate, clickable territory on the map!
    town_geoms_by_key = {t["key"]: t for t in estat_towns}
    for sc in shared_only_schools:
        # Find towns where sc appears
        shared_towns = [t for t in estat_towns if any(x["school"] == sc for x in town_to_elems[t["key"]])]
        for t in shared_towns:
            co_schools = [x["school"] for x in town_to_elems[t["key"]]]
            sc_info = elem_coords.get(sc, {})
            if sc_info.get("lat") and sc_info.get("lng") and len(co_schools) >= 2:
                # Bisect town polygon using half-planes toward sc vs other schools in same town
                poly = t["geom"]
                sx, sy = sc_info["lng"], sc_info["lat"]
                minx, miny, maxx, maxy = poly.bounds
                pad = max(maxx - minx, maxy - miny) * 3 + 0.05
                region = poly
                for other in co_schools:
                    if other == sc:
                        continue
                    oi = elem_coords.get(other, {})
                    if not (oi.get("lat") and oi.get("lng")):
                        continue
                    ox, oy = oi["lng"], oi["lat"]
                    # Half-plane closer to (sx, sy) than (ox, oy)
                    mx, my = (sx + ox) / 2.0, (sy + oy) / 2.0
                    dx, dy = sx - ox, sy - oy
                    length = math.hypot(dx, dy)
                    if length < 1e-9:
                        continue
                    # Perpendicular vector
                    px, py = -dy / length * pad, dx / length * pad
                    nx, ny = dx / length * pad, dy / length * pad
                    hp = Polygon([
                        (mx + px, my + py),
                        (mx - px, my - py),
                        (mx - px + nx, my - py + ny),
                        (mx + px + nx, my + py + ny),
                    ])
                    clipped = region.intersection(hp)
                    if not clipped.is_empty:
                        region = clipped
                if not region.is_empty and region.area > 0:
                    elem_town_geoms_primary[sc].append(region)
                    # Also subtract from the previous primary owner so polygons don't overlap!
                    for other in co_schools:
                        if other != sc and t["geom"] in elem_town_geoms_primary[other]:
                            idx = elem_town_geoms_primary[other].index(t["geom"])
                            rem = elem_town_geoms_primary[other][idx].difference(region)
                            if not rem.is_empty:
                                elem_town_geoms_primary[other][idx] = rem
                else:
                    elem_town_geoms_primary[sc].append(t["geom"])
            else:
                elem_town_geoms_primary[sc].append(t["geom"])

    # Verify all 92 elementary schools now have polygons
    missing_poly = [sc for sc in elem_names if len(elem_town_geoms_primary[sc]) == 0]
    print(f"   After Voronoi refinement, elementary schools missing polygon: {len(missing_poly)}")

    # Build Elementary GeoJSON features
    elem_features = []
    elem_geom_map = {}
    elem_meta_map = {}

    for idx, sc in enumerate(elem_names, 1):
        u_geom = unary_union(elem_town_geoms_primary[sc]).buffer(0)
        elem_geom_map[sc] = u_geom
        # Compute approximate area in km2 using lat cosine factor at Sakai (34.55 deg)
        # Or sum e-Stat areas for exclusive towns + scaled fallback
        cos_lat = math.cos(math.radians(34.55))
        area_km2 = round(u_geom.area * (111.32 * cos_lat) * 110.94, 3)

        p = pop_r0810.get(sc, {"total": 0, "male": 0, "female": 0, "age_0_5": 0, "age_6_11": 0, "age_12_14": 0, "age_15_64": 0, "age_65_plus": 0})
        info = elem_coords.get(sc, {})
        if not info.get("lat"):
            c = u_geom.centroid
            lat, lng = round(c.y, 6), round(c.x, 6)
        else:
            lat, lng = round(info["lat"], 6), round(info["lng"], 6)

        tot = p["total"]
        aging_rate = round(p["age_65_plus"] / tot * 100, 1) if tot > 0 else 0.0
        child_rate = round((p["age_0_5"] + p["age_6_11"] + p["age_12_14"]) / tot * 100, 1) if tot > 0 else 0.0
        density = round(tot / area_km2, 1) if area_km2 > 0 else 0.0
        jhs_links = elem_to_jhs.get(sc, [])
        jhs_str = " / ".join(x["jhs"] for x in jhs_links)

        # Collect official town rules for this school
        my_rules = [
            {"ward": r["area_ward"], "town": r["town_raw"], "note": r["note"]}
            for r in elem_rules if r["school"] == sc
        ]

        # Collect kyoka rules touching this school
        my_kyoka = [
            k for k in kyoka_rules
            if k["designated_elem"] == sc or k["permitted_elem"] == sc
        ]

        props = {
            "id": f"E{idx:03d}",
            "name": sc,
            "ward": elem_ward[sc],
            "jhs_list": [x["jhs"] for x in jhs_links],
            "jhs_str": jhs_str,
            "jhs_split": len(jhs_links) > 1,
            "jhs_notes": jhs_links,
            "pop_total": tot,
            "pop_male": p["male"],
            "pop_female": p["female"],
            "age_0_5": p["age_0_5"],
            "age_6_11": p["age_6_11"],
            "age_12_14": p["age_12_14"],
            "age_15_64": p["age_15_64"],
            "age_65_plus": p["age_65_plus"],
            "aging_rate": aging_rate,
            "child_rate": child_rate,
            "area_km2": area_km2,
            "density": density,
            "address": info.get("address", ""),
            "postal": info.get("postal", ""),
            "tel": info.get("tel", ""),
            "url": info.get("url", ""),
            "lat": lat,
            "lng": lng,
            "centroid": [round(u_geom.centroid.x, 5), round(u_geom.centroid.y, 5)],
            "town_count": len(my_rules),
            "rules": my_rules,
            "kyoka_count": len(my_kyoka),
            "is_shared_subdivided": sc in shared_only_schools,
        }
        elem_meta_map[sc] = props
        elem_features.append({
            "type": "Feature",
            "properties": props,
            "geometry": geom_to_compact_geojson(u_geom, tol=0.00018),
        })

    # Build Junior High School polygons & statistics
    # Handle the 5 split elementary schools accurately at town level:
    # 1. 黒山小学校: 美原区南余部 -> 美原西中, else 美原中
    # 2. 美原北小学校: 美原区今井 -> 美原西中, else 美原中
    # 3. 白鷺小学校: 東区野尻町 / 白鷺町3丁 -> 東百舌鳥中, else 中百舌鳥中
    # 4. 登美丘東小学校: 丈六・北野田等西側 -> 登美丘中, else 野田中 (assign majority to 野田中 & split town 丈六)
    # 5. 美原西小学校: 大半は美原西中 (一部番地のみ美原中)
    def determine_town_jhs(elem_sc, town_ward, town_norm):
        links = elem_to_jhs.get(elem_sc, [])
        if len(links) == 1:
            return links[0]["jhs"]
        if elem_sc == "黒山小学校":
            return "美原西中学校" if town_norm.startswith("南余部") else "美原中学校"
        if elem_sc == "美原北小学校":
            return "美原西中学校" if town_norm.startswith("今井") else "美原中学校"
        if elem_sc == "白鷺小学校":
            return "東百舌鳥中学校" if (town_norm.startswith("野尻町") or town_norm == "白鷺町3丁") else "中百舌鳥中学校"
        if elem_sc == "美原西小学校":
            return "美原西中学校"
        if elem_sc == "登美丘東小学校":
            return "登美丘中学校" if town_norm.startswith("丈六") else "野田中学校"
        return links[0]["jhs"] if links else ""

    jhs_geoms = defaultdict(list)
    for t in estat_towns:
        sl = town_to_elems[t["key"]]
        if not sl:
            continue
        # Find which primary elementary owns this town
        # Use primary assignment from elem_town_geoms_primary or determine via first match
        primary_sc = sl[0]["school"]
        if len(sl) > 1:
            excl = [x["school"] for x in sl if "を除く" in x["note"]]
            if len(excl) == 1:
                primary_sc = excl[0]
        jhs_sc = determine_town_jhs(primary_sc, t["ward"], t["norm"])
        if jhs_sc:
            jhs_geoms[jhs_sc].append(t["geom"])

    # Also ensure every elementary school's polygon is reflected in its JHS
    for jhs_sc in jhs_names:
        if not jhs_geoms[jhs_sc]:
            for item in jhs_to_elem[jhs_sc]:
                if item["elem"] in elem_geom_map:
                    jhs_geoms[jhs_sc].append(elem_geom_map[item["elem"]])

    jhs_features = []
    for idx, jsc in enumerate(jhs_names, 1):
        u_geom = unary_union(jhs_geoms[jsc]).buffer(0)
        cos_lat = math.cos(math.radians(34.55))
        area_km2 = round(u_geom.area * (111.32 * cos_lat) * 110.94, 3)

        # Aggregate population from constituent elementary schools
        # For split elementary schools, weight by town population ratio (or 0.5 fallback)
        elems = jhs_to_elem[jsc]
        agg = {"total": 0, "male": 0, "female": 0, "age_0_5": 0, "age_6_11": 0, "age_12_14": 0, "age_15_64": 0, "age_65_plus": 0}
        has_split = False
        for item in elems:
            esc = item["elem"]
            ep = pop_r0810.get(esc)
            if not ep:
                continue
            links = elem_to_jhs.get(esc, [])
            if len(links) == 1:
                w = 1.0
            else:
                has_split = True
                # Estimate share from e-Stat 2020 town populations assigned to each JHS
                tot_w = 0
                my_w = 0
                for t in estat_towns:
                    if any(x["school"] == esc for x in town_to_elems[t["key"]]):
                        pop_w = max(t["jinko_2020"], 1)
                        tot_w += pop_w
                        if determine_town_jhs(esc, t["ward"], t["norm"]) == jsc:
                            my_w += pop_w
                w = (my_w / tot_w) if tot_w > 0 else (1.0 / len(links))
            for k in agg:
                agg[k] += round(ep[k] * w)

        info = jhs_coords.get(jsc, {})
        if not info.get("lat"):
            c = u_geom.centroid
            lat, lng = round(c.y, 6), round(c.x, 6)
        else:
            lat, lng = round(info["lat"], 6), round(info["lng"], 6)

        tot = agg["total"]
        aging_rate = round(agg["age_65_plus"] / tot * 100, 1) if tot > 0 else 0.0
        child_rate = round((agg["age_0_5"] + agg["age_6_11"] + agg["age_12_14"]) / tot * 100, 1) if tot > 0 else 0.0
        density = round(tot / area_km2, 1) if area_km2 > 0 else 0.0

        props = {
            "id": f"J{idx:03d}",
            "name": jsc,
            "ward": jhs_ward[jsc],
            "elem_list": [x["elem"] for x in elems],
            "elem_notes": elems,
            "elem_count": len(elems),
            "pop_estimated_split": has_split,
            "pop_total": tot,
            "pop_male": agg["male"],
            "pop_female": agg["female"],
            "age_0_5": agg["age_0_5"],
            "age_6_11": agg["age_6_11"],
            "age_12_14": agg["age_12_14"],
            "age_15_64": agg["age_15_64"],
            "age_65_plus": agg["age_65_plus"],
            "aging_rate": aging_rate,
            "child_rate": child_rate,
            "area_km2": area_km2,
            "density": density,
            "address": info.get("address", ""),
            "postal": info.get("postal", ""),
            "tel": info.get("tel", ""),
            "url": info.get("url", ""),
            "lat": lat,
            "lng": lng,
            "centroid": [round(u_geom.centroid.x, 5), round(u_geom.centroid.y, 5)],
        }
        jhs_features.append({
            "type": "Feature",
            "properties": props,
            "geometry": geom_to_compact_geojson(u_geom, tol=0.00022),
        })

    # Build Ward boundary polygons (7 wards)
    ward_geoms = defaultdict(list)
    for t in estat_towns:
        ward_geoms[t["ward"]].append(t["geom"])
    ward_features = []
    for w in WARDS:
        ug = unary_union(ward_geoms[w]).buffer(0)
        ward_features.append({
            "type": "Feature",
            "properties": {
                "ward": w,
                "centroid": [round(ug.centroid.x, 5), round(ug.centroid.y, 5)],
            },
            "geometry": geom_to_compact_geojson(ug, tol=0.0003),
        })

    # Extract railways inside Sakai city polygon (+ small buffer for border stations)
    all_sakai_geom = unary_union([shape(f["geometry"]) for f in ward_features])
    minx, miny, maxx, maxy = all_sakai_geom.bounds
    sakai_clip = all_sakai_geom.buffer(0.004)
    railways = extract_railways(sakai_clip)
    print(f"3. Railways extracted: {len(railways['lines'])} line segments, {len(railways['stations'])} stations")

    # Build compact town lookup & geometry list
    town_features = []
    for t in estat_towns:
        sl = town_to_elems[t["key"]]
        elems = [x["school"] for x in sl]
        jhs_set = []
        for x in sl:
            j = determine_town_jhs(x["school"], t["ward"], t["norm"])
            if j and j not in jhs_set:
                jhs_set.append(j)
        town_features.append({
            "k": t["key"],
            "w": t["ward"],
            "n": t["s_name"],
            "nm": t["norm"],
            "p": t["jinko_2020"],
            "c": [round(t["lng"], 5), round(t["lat"], 5)],
            "e": elems,
            "j": jhs_set,
            "m": len(elems) > 1,
        })

    # Write output GeoJSONs
    with open(os.path.join(OUT_DIR, "sakai_elementary_districts.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": elem_features}, f, ensure_ascii=False)
    with open(os.path.join(OUT_DIR, "sakai_junior_high_districts.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": jhs_features}, f, ensure_ascii=False)
    with open(os.path.join(OUT_DIR, "sakai_wards.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": ward_features}, f, ensure_ascii=False)

    # Build spatial banchi tables for the 8 road/rail boundary areas + objective town_primary map
    geo_banchi = {"elem": {}, "tomioka_jhs": {}}
    town_primary = {}  # "ward|town_norm" -> primary_elem_school
    a27_zip = os.path.join(RAW_DIR, "A27-16_27_GML.zip")
    mlit_zip = os.path.join(RAW_DIR, "mlit_posref_osaka_23.0a.zip")
    if os.path.exists(a27_zip) and os.path.exists(mlit_zip):
        a27_polys = defaultdict(list)
        with zipfile.ZipFile(a27_zip) as zf:
            sf_a27 = shapefile.Reader(
                shp=io.BytesIO(zf.read("shape/A27-16_27.shp")),
                dbf=io.BytesIO(zf.read("shape/A27-16_27.dbf")),
                shx=io.BytesIO(zf.read("shape/A27-16_27.shx")),
                encoding="cp932",
            )
            f_a27 = [f[0] for f in sf_a27.fields[1:]]
            for sr in sf_a27.iterShapeRecords():
                rec = dict(zip(f_a27, sr.record))
                if str(rec.get("A27_005", "")).startswith("2714"):
                    nm = norm_school_name(rec["A27_007"].strip(), "elem")
                    # Reflect post-2016 school mergers (原山台小/原山台東小 -> 原山ひかり小, 晴美台小/槇塚台小等の現行名)
                    if nm in ("原山台小学校", "原山台東小学校"):
                        nm = "原山ひかり小学校"
                    elif nm == "晴美台小学校":
                        nm = "はるみ小学校"
                    a27_polys[nm].append(shape(sr.shape.__geo_interface__).buffer(0))
        a27_union = {k: unary_union(v).buffer(0) for k, v in a27_polys.items()}

        pts_by_town = defaultdict(list)
        with zipfile.ZipFile(mlit_zip) as zf:
            csv_name = [n for n in zf.namelist() if n.endswith(".csv")][0]
            raw_csv = zf.read(csv_name).decode("cp932", errors="replace")
            for row in csv.DictReader(io.StringIO(raw_csv)):
                city = row["市区町村名"]
                if not city.startswith("堺市"):
                    continue
                ward = city.replace("堺市", "")
                tnorm = normalize_town_str(row["大字・丁目名"])
                pts_by_town[(ward, tnorm)].append((row["街区符号・地番"].strip(), float(row["経度"]), float(row["緯度"])))

        def compress_int_map(banchi_to_idx):
            if not banchi_to_idx:
                return []
            items = sorted(banchi_to_idx.items())
            out = []
            s_num, cur_idx = items[0]
            e_num = s_num
            for num, idx in items[1:]:
                if idx == cur_idx and num == e_num + 1:
                    e_num = num
                else:
                    out.append([s_num, e_num, cur_idx])
                    s_num = e_num = num
                    cur_idx = idx
            out.append([s_num, e_num, cur_idx])
            return out

        road_towns = [
            ("中区", "陶器北"),
            ("中区", "福田"),
            ("中区", "深井清水町"),
            ("西区", "草部"),
            ("南区", "御池台2丁"),
            ("北区", "長曽根町"),
            ("美原区", "黒山"),
        ]
        for ward, tnorm in road_towns:
            cands = sorted(set(
                r["school"] for r in elem_rules if rule_matches_town(r, ward, tnorm)
            ))
            idx_map = {}
            for bstr, lng, lat in pts_by_town[(ward, tnorm)]:
                m = re.match(r"^(\d+)", bstr)
                if not m:
                    continue
                bnum = int(m.group(1))
                pt = Point(lng, lat)
                hit = None
                for i, sc in enumerate(cands):
                    poly = a27_union.get(sc)
                    if poly and poly.contains(pt):
                        hit = i
                        break
                if hit is None:
                    best_d, best_i = 1e18, 0
                    for i, sc in enumerate(cands):
                        poly = a27_union.get(sc)
                        if poly:
                            d = poly.distance(pt)
                            if d < best_d:
                                best_d, best_i = d, i
                    hit = best_i
                idx_map[bnum] = hit
            geo_banchi["elem"][f"{ward}|{tnorm}"] = {"s": cands, "r": compress_int_map(idx_map)}

        # Nankai Koya Line east/west split for 登美丘東小学校区
        koya_pts = []
        for ln in railways["lines"]:
            if "高野" in ln["line"]:
                for lng, lat in ln["coords"]:
                    if 34.50 <= lat <= 34.55:
                        koya_pts.append((lat, lng))
        koya_pts.sort()

        def koya_lng_at(lat):
            if not koya_pts:
                return 135.535
            if lat <= koya_pts[0][0]:
                return koya_pts[0][1]
            if lat >= koya_pts[-1][0]:
                return koya_pts[-1][1]
            for i in range(len(koya_pts) - 1):
                lat1, lng1 = koya_pts[i]
                lat2, lng2 = koya_pts[i + 1]
                if lat1 <= lat <= lat2:
                    return lng1 if lat2 == lat1 else lng1 + (lng2 - lng1) * ((lat - lat1) / (lat2 - lat1))
            return koya_pts[-1][1]

        for tnorm in ["北野田", "草尾", "丈六", "高松", "西野"]:
            idx_map = {}
            for bstr, lng, lat in pts_by_town[("東区", tnorm)]:
                m = re.match(r"^(\d+)", bstr)
                if not m:
                    continue
                bnum = int(m.group(1))
                is_west = lng < koya_lng_at(lat)
                if tnorm == "丈六" and (33 <= bnum <= 34 or 38 <= bnum <= 41 or 46 <= bnum <= 54 or 328 <= bnum <= 372):
                    is_west = True
                idx_map[bnum] = 0 if is_west else 1
            geo_banchi["tomioka_jhs"][f"東区|{tnorm}"] = {"s": ["登美丘中学校", "野田中学校"], "r": compress_int_map(idx_map)}

        # Compute objective primary school for every multi-school town (for provisional assignment mode)
        for t in estat_towns:
            sl = town_to_elems[t["key"]]
            if len(sl) <= 1:
                continue
            cands = [x["school"] for x in sl]
            excl = [x["school"] for x in sl if "を除く" in x["note"]]
            if len(excl) == 1:
                town_primary[f"{t['ward']}|{t['norm']}"] = excl[0]
            else:
                # Count MLIT 23.0a points falling inside each candidate's A27-16 polygon
                votes = defaultdict(int)
                for _, lng, lat in pts_by_town.get((t["ward"], t["norm"]), []):
                    pt = Point(lng, lat)
                    for sc in cands:
                        poly = a27_union.get(sc)
                        if poly and poly.contains(pt):
                            votes[sc] += 1
                            break
                if votes:
                    town_primary[f"{t['ward']}|{t['norm']}"] = max(votes.items(), key=lambda kv: kv[1])[0]
                else:
                    town_primary[f"{t['ward']}|{t['norm']}"] = cands[0]
        print(f"3b. Spatial GIS banchi lookup built: {len(geo_banchi['elem'])} road towns + {len(geo_banchi['tomioka_jhs'])} Koya-line towns, {len(town_primary)} multi-school primary mappings")

    # Write master lookup JSON for Web App (rules + kyoka + towns + railways + spatial lookup + metadata)
    app_bundle = {
        "meta": {
            "generated_at": "2026-12-21",
            "population_as_of": "令和8年（2026年）10月末",
            "rules_source": "堺市公式 市立小・中学校の通学区域（2026年10月更新）",
            "boundaries_source": "総務省統計局 e-Stat 令和2年国勢調査 小地域境界データ × 堺市公式通学区域表",
            "railways_source": "国土交通省 国土数値情報 鉄道データ（N02-23）",
            "spatial_banchi_source": "国土交通省 街区レベル位置参照情報（23.0a）× 国土数値情報（A27-16・N02-23）",
            "bounds": [round(minx, 5), round(miny, 5), round(maxx, 5), round(maxy, 5)],
            "total_elementary": len(elem_features),
            "total_junior_high": len(jhs_features),
            "total_towns": len(estat_towns),
            "total_rules": len(elem_rules),
            "total_kyoka": len(kyoka_rules),
        },
        "wards": ward_features,
        "elementary": elem_features,
        "junior_high": jhs_features,
        "elem_rules": elem_rules,
        "jhs_rules": jhs_rules,
        "kyoka_rules": kyoka_rules,
        "towns": town_features,
        "railways": railways,
        "geo_banchi": geo_banchi,
        "town_primary": town_primary,
    }
    bundle_path = os.path.join(OUT_DIR, "sakai_app_bundle.json")
    with open(bundle_path, "w", encoding="utf-8") as f:
        json.dump(app_bundle, f, ensure_ascii=False, separators=(",", ":"))
    print(f"4. Wrote app bundle: {os.path.getsize(bundle_path):,} bytes")

    # Write UTF-8 BOM CSV databases for Excel / BI analysis
    with open(os.path.join(OUT_DIR, "sakai_elementary_database.csv"), "w", encoding="utf-8-sig", newline="") as f:
        cols = [
            "id", "ward", "name", "jhs_str", "pop_total", "pop_male", "pop_female",
            "age_0_5", "age_6_11", "age_12_14", "age_15_64", "age_65_plus",
            "aging_rate", "child_rate", "area_km2", "density", "town_count",
            "kyoka_count", "postal", "address", "tel", "url", "lat", "lng"
        ]
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for feat in elem_features:
            w.writerow({c: feat["properties"][c] for c in cols})

    with open(os.path.join(OUT_DIR, "sakai_junior_high_database.csv"), "w", encoding="utf-8-sig", newline="") as f:
        cols = [
            "id", "ward", "name", "elem_count", "pop_total", "pop_male", "pop_female",
            "age_0_5", "age_6_11", "age_12_14", "age_15_64", "age_65_plus",
            "aging_rate", "child_rate", "area_km2", "density", "pop_estimated_split",
            "postal", "address", "tel", "url", "lat", "lng"
        ]
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for feat in jhs_features:
            row = {c: feat["properties"][c] for c in cols}
            w.writerow(row)

    with open(os.path.join(OUT_DIR, "sakai_address_rules_master.csv"), "w", encoding="utf-8-sig", newline="") as f:
        cols = ["school_ward", "school", "area_ward", "town_raw", "note", "jhs_list"]
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for r in elem_rules:
            jhs_str = " / ".join(x["jhs"] for x in elem_to_jhs.get(r["school"], []))
            w.writerow({
                "school_ward": r["school_ward"],
                "school": r["school"],
                "area_ward": r["area_ward"],
                "town_raw": r["town_raw"],
                "note": r["note"],
                "jhs_list": jhs_str,
            })

    print("5. All GeoJSON and CSV databases generated successfully!")


if __name__ == "__main__":
    main()
