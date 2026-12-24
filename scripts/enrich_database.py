#!/usr/bin/env python3
"""
堺市 公式国勢調査(小地域集計)・施設オープンデータ・sakai-medical-map 統合スクリプト
data/sakai_app_bundle.json, GeoJSON, CSV に以下の公式・地域統計を付与する:
  1. 令和2年国勢調査 小地域集計 (世帯・子育て世帯・高齢単身・住宅所有/建て方・労働・通勤・居住期間)
  2. sakai-medical-map 医療機関(医科)・歯科・薬局・訪問看護
  3. 堺市BODIK 保育/幼稚園/こども園・介護事業所・避難所/避難ビル・AED・公園
"""

import csv
import glob
import io
import json
import os
import re
import subprocess
import tempfile
from collections import defaultdict

from shapely.geometry import Point, shape

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RAW_DIR = os.path.join(BASE_DIR, "raw_data")
DATA_DIR = os.path.join(BASE_DIR, "data")


def parse_int(val):
    s = str(val or "").strip().replace(",", "")
    if not s or s in ("-", "X", "x", "…", "*"):
        return 0
    try:
        return int(float(s))
    except Exception:
        return 0


def parse_float(val):
    s = str(val or "").strip().replace(",", "")
    if not s or s in ("-", "X", "x", "…", "*"):
        return 0.0
    try:
        return float(s)
    except Exception:
        return 0.0


def read_csv_auto(path):
    raw = open(path, "rb").read()
    for enc in ("utf-8-sig", "cp932", "utf-8"):
        try:
            txt = raw.decode(enc)
            break
        except Exception:
            pass
    else:
        txt = raw.decode("cp932", errors="replace")
    first_line = txt.splitlines()[0] if txt else ""
    delim = "\t" if first_line.count("\t") > first_line.count(",") else ","
    return list(csv.reader(io.StringIO(txt), delimiter=delim))


def find_header_row(rows, marker="市区町村コード"):
    for idx, r in enumerate(rows[:12]):
        if marker in [c.strip() for c in r]:
            return idx
    return 0


def normalize_town_str(s):
    KANJI_DIGIT = {"〇": "0", "零": "0", "一": "1", "二": "2", "三": "3", "四": "4", "五": "5", "六": "6", "七": "7", "八": "8", "九": "9"}
    def k2n(k):
        if k in KANJI_DIGIT: return KANJI_DIGIT[k]
        if k == "十": return "10"
        if len(k) == 2 and k[0] == "十" and k[1] in KANJI_DIGIT: return str(10 + int(KANJI_DIGIT[k[1]]))
        if len(k) == 2 and k[0] in KANJI_DIGIT and k[1] == "十": return str(int(KANJI_DIGIT[k[0]]) * 10)
        return k
    s = re.sub(r"\s+", "", str(s or "")).translate(str.maketrans("０１２３４５６７８９", "0123456789"))
    for a, b in [("ヶ", "ケ"), ("ヵ", "ケ"), ("ノ", "之"), ("曾", "曽"), ("檜", "桧"), ("篭", "籠"), ("濱", "浜"), ("澤", "沢"), ("邊", "辺"), ("邉", "辺"), ("髙", "高")]:
        s = s.replace(a, b)
    s = re.sub(r"([〇零一二三四五六七八九十]{1,3})(丁目|丁)", lambda m: k2n(m.group(1)) + "丁", s)
    return s.replace("丁目", "丁")


def load_census_by_town(bundle):
    """Load Census small-area tables keyed by KEY_CODE (or ward|norm fallback)."""
    # Build lookup from KEY_CODE -> town entry, and ward|norm -> town entry
    town_by_key = {t["k"]: t for t in bundle["towns"]}
    town_by_name = {}
    for t in bundle["towns"]:
        town_by_name[f"{t['w']}|{t['nm']}"] = t
        base = re.sub(r"\d+丁$", "", t["nm"])
        if f"{t['w']}|{base}" not in town_by_name:
            town_by_name[f"{t['w']}|{base}"] = t

    WARD_MAP = {
        "27141": "堺区", "27142": "中区", "27143": "東区", "27144": "西区",
        "27145": "南区", "27146": "北区", "27147": "美原区",
    }

    census_town = defaultdict(lambda: defaultdict(int))

    def iter_census_rows(fname, filter_col0=None):
        rows = read_csv_auto(os.path.join(RAW_DIR, "bodik_census", fname))
        hidx = find_header_row(rows)
        headers = [c.strip() for c in rows[hidx]]
        c_city = headers.index("市区町村コード")
        c_town = headers.index("町丁字コード")
        c_lvl = headers.index("地域階層レベル")
        c_ooaza = headers.index("大字・町名")
        c_chome = headers.index("字・丁目名")
        for r in rows[hidx + 1:]:
            if len(r) <= c_chome:
                continue
            if filter_col0 is not None and r[0].strip() != filter_col0:
                continue
            lvl = r[c_lvl].strip()
            # Level 4 = chome/town leaf; Level 3 = oaza without chome
            if lvl not in ("3", "4"):
                continue
            city_code = r[c_city].strip()
            tcode = r[c_town].strip()
            key_code = city_code + tcode.zfill(6) if tcode.isdigit() else ""
            ward = WARD_MAP.get(city_code, "")
            tname = normalize_town_str(r[c_ooaza].strip() + r[c_chome].strip())
            # Match to bundle town
            t_obj = town_by_key.get(key_code) or town_by_name.get(f"{ward}|{tname}")
            if not t_obj and lvl == "3":
                # Level 3 is parent summary if level 4 exists; skip if any level 4 exists for this ooaza
                continue
            if t_obj:
                yield t_obj, headers, r

    # Note: some towns have level=3 only (no chome, e.g. 草部, 福田). Let's detect which ooaza have level 4.
    def iter_leaf_rows(fname, filter_col0=None):
        rows = read_csv_auto(os.path.join(RAW_DIR, "bodik_census", fname))
        hidx = find_header_row(rows)
        headers = [c.strip() for c in rows[hidx]]
        c_city = headers.index("市区町村コード")
        c_town = headers.index("町丁字コード")
        c_lvl = headers.index("地域階層レベル")
        c_ooaza = headers.index("大字・町名")
        c_chome = headers.index("字・丁目名")

        has_lvl4 = set()
        for r in rows[hidx + 1:]:
            if len(r) > c_ooaza and r[c_lvl].strip() == "4":
                if filter_col0 is None or r[0].strip() == filter_col0:
                    has_lvl4.add((r[c_city].strip(), r[c_ooaza].strip()))

        for r in rows[hidx + 1:]:
            if len(r) <= c_chome:
                continue
            if filter_col0 is not None and r[0].strip() != filter_col0:
                continue
            lvl = r[c_lvl].strip()
            city_code = r[c_city].strip()
            ooaza = r[c_ooaza].strip()
            if lvl == "3" and (city_code, ooaza) in has_lvl4:
                continue
            if lvl not in ("2", "3", "4"):
                continue
            tcode = r[c_town].strip()
            if tcode.isdigit():
                key_code = city_code + (tcode.zfill(4) if lvl in ("2", "3") and len(tcode) <= 4 else tcode.zfill(6))
            else:
                key_code = ""
            ward = WARD_MAP.get(city_code, "")
            tname = normalize_town_str(ooaza + r[c_chome].strip())
            t_obj = town_by_key.get(key_code) or town_by_name.get(f"{ward}|{tname}")
            if t_obj:
                yield t_obj["k"], headers, r

    # 1. T5-2: households, single_hh
    for k, h, r in iter_leaf_rows("t5_2_household_size.csv"):
        census_town[k]["households"] += parse_int(r[h.index("総数")])
        census_town[k]["single_hh"] += parse_int(r[h.index("世帯人員が1人")])

    # 2. T6-1: family types
    for k, h, r in iter_leaf_rows("t6_1_family_type.csv", "総数"):
        census_town[k]["elderly_single_hh"] += parse_int(r[h.index("（再掲）65歳以上の単独世帯")])
    for k, h, r in iter_leaf_rows("t6_1_family_type.csv", "うち6歳未満世帯員のいる一般世帯"):
        census_town[k]["child_hh_u6"] += parse_int(r[h.index("総数")])
    for k, h, r in iter_leaf_rows("t6_1_family_type.csv", "うち18歳未満世帯員のいる一般世帯"):
        census_town[k]["child_hh_u18"] += parse_int(r[h.index("総数")])

    # 3. T7-1: housing tenure
    for k, h, r in iter_leaf_rows("t7_1_housing_tenure.csv"):
        census_town[k]["owned_homes"] += parse_int(r[h.index("持ち家")])
        census_town[k]["rented_homes"] += parse_int(r[h.index("民営の借家")]) + parse_int(r[h.index("公営・都市再生機構・公社の借家")])

    # 4. T8-1: housing type
    for k, h, r in iter_leaf_rows("t8_1_housing_type.csv"):
        census_town[k]["detached_homes"] += parse_int(r[h.index("一戸建")])
        census_town[k]["apartment_homes"] += parse_int(r[h.index("共同住宅")])

    # 5. T9: labor force
    for k, h, r in iter_leaf_rows("t9_labor.csv", "総数"):
        census_town[k]["labor_force"] += parse_int(r[h.index("労働力人口")])

    # 6. T17-1: commute mode
    for k, h, r in iter_leaf_rows("t17_1_commute.csv"):
        census_town[k]["commute_rail"] += parse_int(r[h.index("鉄道・電車")])
        census_town[k]["commute_car"] += parse_int(r[h.index("自家用車")])

    # 7. T18: residence duration
    for k, h, r in iter_leaf_rows("t18_residence_duration.csv", "総数"):
        census_town[k]["res_under_5y"] += parse_int(r[h.index("1年未満")]) + parse_int(r[h.index("1年以上5年未満")])
        census_town[k]["res_20y_plus"] += parse_int(r[h.index("出生時から")]) + parse_int(r[h.index("20年以上")])

    # 8. T2: Foreign population (optional)
    if os.path.exists(os.path.join(RAW_DIR, "bodik_census", "t2_pop_foreign.csv")):
        for k, h, r in iter_leaf_rows("t2_pop_foreign.csv"):
            if len(r) > 13:
                census_town[k]["foreign_pop"] += parse_int(r[13])

    # 9. T3: Age 75+ & Total Age for weighted Average Age (optional)
    if os.path.exists(os.path.join(RAW_DIR, "bodik_census", "t3_age5_avg.csv")):
        for k, h, r in iter_leaf_rows("t3_age5_avg.csv", "総数"):
            if len(r) > 40:
                census_town[k]["census_age_75_plus"] += parse_int(r[37])
                known_pop = max(0, parse_int(r[11]) - parse_int(r[33]))
                census_town[k]["census_age_known_pop"] += known_pop
                census_town[k]["census_total_age_sum"] += parse_float(r[40])

    # 10. T11: Industry Employment (optional)
    if os.path.exists(os.path.join(RAW_DIR, "bodik_census", "t11_industry.csv")):
        for k, h, r in iter_leaf_rows("t11_industry.csv", "総数"):
            if len(r) > 28:
                census_town[k]["employed_total"] += parse_int(r[11])
                census_town[k]["emp_manufacturing"] += parse_int(r[17])
                census_town[k]["emp_retail"] += parse_int(r[21])
                census_town[k]["emp_education"] += parse_int(r[27])
                census_town[k]["emp_medical_welfare"] += parse_int(r[28])

    # 11. T19: 5-year Migration Inflow from outside Sakai City (optional)
    if os.path.exists(os.path.join(RAW_DIR, "bodik_census", "t19_migration_5y.csv")):
        for k, h, r in iter_leaf_rows("t19_migration_5y.csv", "総数"):
            if len(r) > 20:
                census_town[k]["inflow_other_city"] += parse_int(r[18]) + parse_int(r[19]) + parse_int(r[20])

    return census_town


def batch_match_addresses_node(items):
    """Run SakaiAddressMatcher v2 via Node on a list of {id, address, lat, lng}."""
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as tf:
        json.dump(items, tf, ensure_ascii=False)
        in_path = tf.name
    node_script = f"""
import fs from 'fs';
import {{ SakaiAddressMatcher }} from './web/matcher.js';
const bundle = JSON.parse(fs.readFileSync('./data/sakai_app_bundle.json', 'utf8'));
const items = JSON.parse(fs.readFileSync({json.dumps(in_path)}, 'utf8'));
const m = new SakaiAddressMatcher(bundle);
const out = items.map(it => {{
  const r = m.match(it.address || '', {{ provisional: true }});
  return {{ elem: r.elementary || '', jhs: r.juniorHigh || '', status: r.status }};
}});
process.stdout.write(JSON.stringify(out));
"""
    res = subprocess.run(["node", "--input-type=module", "-e", node_script], cwd=BASE_DIR, capture_output=True, text=True)
    os.unlink(in_path)
    if res.returncode != 0:
        raise RuntimeError(f"Node matcher failed: {res.stderr}")
    return json.loads(res.stdout)


def main():
    bundle_path = os.path.join(DATA_DIR, "sakai_app_bundle.json")
    bundle = json.load(open(bundle_path, encoding="utf-8"))

    # 1. Aggregate Census small-area stats to Elementary & JHS
    print("1. Aggregating Census small-area tables to school districts...")
    census_town = load_census_by_town(bundle)
    print(f"   Matched {len(census_town)}/{len(bundle['towns'])} towns with Census records")

    census_keys = [
        "households", "single_hh", "child_hh_u6", "child_hh_u18", "elderly_single_hh",
        "owned_homes", "rented_homes", "detached_homes", "apartment_homes",
        "labor_force", "commute_rail", "commute_car", "res_under_5y", "res_20y_plus",
        "foreign_pop", "census_age_75_plus", "census_age_known_pop", "census_total_age_sum",
        "employed_total", "emp_manufacturing", "emp_retail", "emp_education", "emp_medical_welfare",
        "inflow_other_city"
    ]
    elem_census = defaultdict(lambda: defaultdict(float))
    jhs_census = defaultdict(lambda: defaultdict(float))

    for t in bundle["towns"]:
        ct = census_town.get(t["k"])
        if not ct:
            continue
        elems = t["e"] or []
        jhss = t["j"] or []
        if elems:
            w = 1.0 / len(elems)
            for sc in elems:
                for ck in census_keys:
                    elem_census[sc][ck] += ct[ck] * w
        if jhss:
            w = 1.0 / len(jhss)
            for jsc in jhss:
                for ck in census_keys:
                    jhs_census[jsc][ck] += ct[ck] * w

    # 2. Prepare polygon fallback lookup for points with lat/lng
    elem_polys = [(f["properties"]["name"], f["properties"]["jhs_list"][0] if f["properties"]["jhs_list"] else "", shape(f["geometry"])) for f in bundle["elementary"]]

    def poly_lookup(lng, lat):
        if not lng or not lat:
            return "", ""
        pt = Point(lng, lat)
        for ename, jname, g in elem_polys:
            if g.contains(pt):
                return ename, jname
        return "", ""

    # 3. Collect all medical + care + BODIK facility items to classify into districts
    items_to_match = []
    meta_records = []

    # 3a. Primary Kinki Bureau medical list (医科: 病院/診療所/病床)
    kinki_med_path = os.path.join(RAW_DIR, "kinki_primary/medical_primary.json")
    if os.path.exists(kinki_med_path):
        med_data = json.load(open(kinki_med_path, encoding="utf-8"))
        for x in med_data.get("items", []):
            items_to_match.append({"address": x.get("address", ""), "lat": x.get("lat"), "lng": x.get("lng")})
            meta_records.append({
                "cat": "med_hospital" if x.get("type") == "hospital" else "med_clinic",
                "beds": parse_int(x.get("beds")),
                "preset_elem": "",
                "preset_jhs": "",
                "lat": x.get("lat"),
                "lng": x.get("lng"),
            })
    else:
        sf_list = json.load(open(os.path.join(RAW_DIR, "sakai_medical_map/sakai_facilities.json"), encoding="utf-8"))
        for x in sf_list:
            if x.get("status") and x["status"] != "現存":
                continue
            items_to_match.append({"address": x.get("address", ""), "lat": x.get("lat"), "lng": x.get("lng")})
            meta_records.append({
                "cat": "med_hospital" if x.get("type") == "病院" else "med_clinic",
                "beds": parse_int(x.get("total_beds")),
                "preset_elem": x.get("elementary_district", ""),
                "preset_jhs": x.get("junior_high_district", ""),
                "lat": x.get("lat"),
                "lng": x.get("lng"),
            })

    # 3b. Primary Kinki Bureau (歯科・薬局) & MHLW (訪問看護)
    kinki_comm_path = os.path.join(RAW_DIR, "kinki_primary/community_primary.json")
    if os.path.exists(kinki_comm_path):
        cc_data = json.load(open(kinki_comm_path, encoding="utf-8"))
        cc_list = cc_data.get("items", [])
    else:
        cc_list = json.load(open(os.path.join(RAW_DIR, "sakai_medical_map/community_care.json"), encoding="utf-8"))
    for x in cc_list:
        items_to_match.append({"address": x.get("address", ""), "lat": x.get("lat"), "lng": x.get("lng")})
        meta_records.append({
            "cat": x.get("kind"),  # dental | pharmacy | visiting_nurse
            "beds": 0,
            "preset_elem": "",
            "preset_jhs": "",
            "lat": x.get("lat"),
            "lng": x.get("lng"),
        })

    # 3c. BODIK Facilities
    def add_bodik_csv(fname, cat, addr_fn, lat_col=None, lng_col=None, area_col=None, school_col=None):
        p = os.path.join(RAW_DIR, "bodik_facilities", fname)
        if not os.path.exists(p):
            return
        rows = read_csv_auto(p)
        if len(rows) < 2:
            return
        hdr = [c.strip() for c in rows[0]]
        for r in rows[1:]:
            if not any(r):
                continue
            d = {hdr[i]: (r[i].strip() if i < len(r) else "") for i in range(len(hdr))}
            addr = addr_fn(d)
            lat = parse_float(d.get(lat_col)) if lat_col else 0.0
            lng = parse_float(d.get(lng_col)) if lng_col else 0.0
            area = parse_float(d.get(area_col)) if area_col else 0.0
            sc_raw = d.get(school_col, "").strip() if school_col else ""
            if sc_raw and not sc_raw.endswith("小学校"):
                sc_raw = sc_raw + "小学校"
            items_to_match.append({"address": addr, "lat": lat, "lng": lng})
            meta_records.append({
                "cat": cat,
                "area": area,
                "preset_elem": sc_raw,
                "preset_jhs": "",
                "lat": lat,
                "lng": lng,
            })

    # Childcare
    for fn in ["kodomoen.csv", "hoikusho.csv", "shokibo_hoiku.csv", "shiritsu_yochien.csv", "shiritsu_pub_yochien.csv"]:
        add_bodik_csv(fn, "childcare", lambda d: d.get("住所", ""), "緯度", "経度")

    # Kaigo
    for fn in ["kaigo_0.csv", "kaigo_1.csv", "kaigo_2.csv"]:
        add_bodik_csv(fn, "kaigo", lambda d: f"{d.get('事業所所在地（区）', '')}{d.get('事業所所在地（町番地）', '')}")
    add_bodik_csv("kaigo_3.csv", "kaigo", lambda d: d.get("事業所所在地", ""))

    # Shelters, AED, Parks
    add_bodik_csv("hinanjo.csv", "shelter", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("hinan_building.csv", "shelter", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("aed.csv", "aed", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("park.csv", "park", lambda d: d.get("所在地", ""), area_col="開設面積（ha）", school_col="校区名")
    add_bodik_csv("food_r8.csv", "food_business", lambda d: d.get("営業所所在地", ""))
    add_bodik_csv("boukasuisou.csv", "boukasuisou", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("bunkazai.csv", "bunkazai", lambda d: d.get("住所", "") or d.get("所在地", ""), "緯度", "経度")
    add_bodik_csv("sports.csv", "sports", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("hall.csv", "public_hall", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("toilet.csv", "public_toilet", lambda d: d.get("住所", ""), "緯度", "経度")
    add_bodik_csv("wifi.csv", "wifi", lambda d: d.get("所在地_連結表記", ""), "緯度", "経度")
    add_bodik_csv("churinzyo.csv", "churinzyo", lambda d: d.get("所在地", ""), "緯度", "経度")
    add_bodik_csv("tourism.csv", "tourism", lambda d: d.get("住所", "") or d.get("所在地", ""), "緯度", "経度")

    print(f"2. Matching {len(items_to_match):,} medical & facility records via v2 SakaiAddressMatcher...")
    matched = batch_match_addresses_node(items_to_match)

    elem_fac = defaultdict(lambda: defaultdict(float))
    jhs_fac = defaultdict(lambda: defaultdict(float))
    elem_to_jhs = {f["properties"]["name"]: (f["properties"]["jhs_list"][0] if f["properties"]["jhs_list"] else "") for f in bundle["elementary"]}

    unmatched_counts = defaultdict(int)
    simple_cat_map = {
        "dental": "dental_count",
        "pharmacy": "pharmacy_count",
        "visiting_nurse": "visiting_nurse_count",
        "childcare": "childcare_count",
        "kaigo": "kaigo_count",
        "shelter": "shelter_count",
        "aed": "aed_count",
        "food_business": "food_business_count",
        "boukasuisou": "boukasuisou_count",
        "bunkazai": "bunkazai_count",
        "sports": "sports_count",
        "public_hall": "public_hall_count",
        "public_toilet": "public_toilet_count",
        "wifi": "wifi_count",
        "churinzyo": "churinzyo_count",
        "tourism": "tourism_count",
    }
    for meta, m in zip(meta_records, matched):
        cat = meta["cat"]
        esc = m["elem"] or meta.get("preset_elem", "")
        jsc = m["jhs"] or meta.get("preset_jhs", "") or elem_to_jhs.get(esc, "")
        if not esc and meta.get("lat") and meta.get("lng"):
            esc, jsc2 = poly_lookup(meta["lng"], meta["lat"])
            jsc = jsc or jsc2
        if not esc:
            unmatched_counts[cat] += 1
            continue

        if cat == "med_hospital":
            elem_fac[esc]["med_hospitals"] += 1
            elem_fac[esc]["med_total"] += 1
            elem_fac[esc]["med_beds"] += meta.get("beds", 0)
            if jsc:
                jhs_fac[jsc]["med_hospitals"] += 1
                jhs_fac[jsc]["med_total"] += 1
                jhs_fac[jsc]["med_beds"] += meta.get("beds", 0)
        elif cat == "med_clinic":
            elem_fac[esc]["med_clinics"] += 1
            elem_fac[esc]["med_total"] += 1
            elem_fac[esc]["med_beds"] += meta.get("beds", 0)
            if jsc:
                jhs_fac[jsc]["med_clinics"] += 1
                jhs_fac[jsc]["med_total"] += 1
                jhs_fac[jsc]["med_beds"] += meta.get("beds", 0)
        elif cat in simple_cat_map:
            field = simple_cat_map[cat]
            elem_fac[esc][field] += 1
            if jsc:
                jhs_fac[jsc][field] += 1
        elif cat == "park":
            elem_fac[esc]["park_count"] += 1
            elem_fac[esc]["park_area_ha"] += meta.get("area", 0.0)
            if jsc:
                jhs_fac[jsc]["park_count"] += 1
                jhs_fac[jsc]["park_area_ha"] += meta.get("area", 0.0)

    print("   Unmatched counts by category:", dict(unmatched_counts))

    # 4. Merge into Elementary & Junior High properties
    fac_int_keys = [
        "med_hospitals", "med_clinics", "med_total", "med_beds",
        "dental_count", "pharmacy_count", "visiting_nurse_count",
        "childcare_count", "kaigo_count", "shelter_count", "aed_count", "park_count",
        "food_business_count", "boukasuisou_count", "bunkazai_count",
        "sports_count", "public_hall_count", "public_toilet_count",
        "wifi_count", "churinzyo_count", "tourism_count"
    ]

    for feat in bundle["elementary"]:
        p = feat["properties"]
        sc = p["name"]
        ec = elem_census[sc]
        ef = elem_fac[sc]
        for ck in census_keys:
            p[ck] = int(round(ec[ck]))
        p["avg_age"] = round(ec["census_total_age_sum"] / ec["census_age_known_pop"], 1) if ec["census_age_known_pop"] > 0 else 0.0
        for fk in fac_int_keys:
            p[fk] = int(ef[fk])
        p["park_area_ha"] = round(ef["park_area_ha"], 2)

    for feat in bundle["junior_high"]:
        p = feat["properties"]
        jsc = p["name"]
        jc = jhs_census[jsc]
        jf = jhs_fac[jsc]
        for ck in census_keys:
            p[ck] = int(round(jc[ck]))
        p["avg_age"] = round(jc["census_total_age_sum"] / jc["census_age_known_pop"], 1) if jc["census_age_known_pop"] > 0 else 0.0
        for fk in fac_int_keys:
            p[fk] = int(jf[fk])
        p["park_area_ha"] = round(jf["park_area_ha"], 2)

    # 4. Ensure every school pin (lng, lat) lies inside its own district polygon
    VERIFIED_SCHOOL_COORDS = {
        "八田荘西小学校": (135.474518, 34.528645),
        "原山ひかり小学校": (135.494629, 34.479984),
        "泉北高倉小学校": (135.526184, 34.493496),
        "三原台中学校": (135.523972, 34.499603),
        "晴美台中学校": (135.528702, 34.486923),
        "若松台中学校": (135.512726, 34.486778),
    }

    def _pip(x, y, poly):
        inside = False
        for ring in poly:
            n = len(ring)
            j = n - 1
            for i in range(n):
                xi, yi = ring[i][0], ring[i][1]
                xj, yj = ring[j][0], ring[j][1]
                if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi + 1e-15) + xi):
                    inside = not inside
                j = i
        return inside

    def _in_geom(x, y, geom):
        if geom["type"] == "Polygon":
            return _pip(x, y, geom["coordinates"])
        if geom["type"] == "MultiPolygon":
            return any(_pip(x, y, poly) for poly in geom["coordinates"])
        return False

    def _snap_into_geom(lng, lat, centroid, geom):
        # Binary/linear search between (lng, lat) and an interior point (centroid or polygon vertex average)
        cx, cy = centroid[0], centroid[1]
        if not _in_geom(cx, cy, geom):
            # Fallback to mean of first ring
            ring = geom["coordinates"][0] if geom["type"] == "Polygon" else geom["coordinates"][0][0]
            cx = sum(pt[0] for pt in ring) / len(ring)
            cy = sum(pt[1] for pt in ring) / len(ring)
        for t in [i / 20.0 for i in range(1, 21)]:
            nx = lng + (cx - lng) * t
            ny = lat + (cy - lat) * t
            if _in_geom(nx, ny, geom):
                # Nudge slightly further inward so it doesn't sit right on the border
                t2 = min(1.0, t + 0.08)
                nx2 = lng + (cx - lng) * t2
                ny2 = lat + (cy - lat) * t2
                return (round(nx2, 6), round(ny2, 6)) if _in_geom(nx2, ny2, geom) else (round(nx, 6), round(ny, 6))
        return (round(cx, 6), round(cy, 6))

    snapped_count = 0
    for kind in ("elementary", "junior_high"):
        for feat in bundle[kind]:
            p = feat["properties"]
            if p["name"] in VERIFIED_SCHOOL_COORDS:
                p["lng"], p["lat"] = VERIFIED_SCHOOL_COORDS[p["name"]]
            lng, lat = p.get("lng"), p.get("lat")
            if not lng or not lat or not _in_geom(lng, lat, feat["geometry"]):
                cent = p.get("centroid") or [135.48, 34.55]
                new_lng, new_lat = _snap_into_geom(lng or cent[0], lat or cent[1], cent, feat["geometry"])
                p["lng"], p["lat"] = new_lng, new_lat
                snapped_count += 1
    print(f"3. Verified school pin containment (adjusted {snapped_count} boundary-edge pins)")

    # Update metadata
    bundle["meta"]["census_source"] = "堺市オープンデータ 令和2年国勢調査 小地域集計（世帯・住宅・労働・通勤・居住期間）"
    bundle["meta"]["medical_source"] = "近畿厚生局 コード内容別医療機関一覧表（医科・歯科・薬局）・厚生労働省 介護サービス情報公表システム（訪問看護）"
    bundle["meta"]["facilities_source"] = "堺市オープンデータ（認定こども園・保育所・幼稚園・介護事業所・避難所・AED・公園）"

    # Print city-wide summary audit
    print("=== ENRICHED CITY-WIDE TOTALS (92 Elementary Sum) ===")
    for k in ["households", "child_hh_u6", "elderly_single_hh", "owned_homes", "apartment_homes",
              "med_hospitals", "med_clinics", "med_total", "med_beds",
              "dental_count", "pharmacy_count", "visiting_nurse_count",
              "childcare_count", "kaigo_count", "shelter_count", "aed_count", "park_count"]:
        tot = sum(f["properties"][k] for f in bundle["elementary"])
        print(f"  {k}: {tot:,}")

    # Save bundle, GeoJSONs, and CSVs
    with open(bundle_path, "w", encoding="utf-8") as f:
        json.dump(bundle, f, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(DATA_DIR, "sakai_elementary_districts.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": bundle["elementary"]}, f, ensure_ascii=False)
    with open(os.path.join(DATA_DIR, "sakai_junior_high_districts.geojson"), "w", encoding="utf-8") as f:
        json.dump({"type": "FeatureCollection", "features": bundle["junior_high"]}, f, ensure_ascii=False)

    # Update CSV exports
    extra_cols = census_keys + fac_int_keys + ["park_area_ha"]
    with open(os.path.join(DATA_DIR, "sakai_elementary_database.csv"), "w", encoding="utf-8-sig", newline="") as f:
        cols = [
            "id", "ward", "name", "jhs_str", "pop_total", "pop_male", "pop_female",
            "age_0_5", "age_6_11", "age_12_14", "age_15_64", "age_65_plus",
            "aging_rate", "child_rate", "area_km2", "density", "town_count", "kyoka_count",
            *extra_cols, "postal", "address", "tel", "url", "lat", "lng"
        ]
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for feat in bundle["elementary"]:
            w.writerow({c: feat["properties"].get(c, "") for c in cols})

    with open(os.path.join(DATA_DIR, "sakai_junior_high_database.csv"), "w", encoding="utf-8-sig", newline="") as f:
        cols = [
            "id", "ward", "name", "elem_count", "pop_total", "pop_male", "pop_female",
            "age_0_5", "age_6_11", "age_12_14", "age_15_64", "age_65_plus",
            "aging_rate", "child_rate", "area_km2", "density", "pop_estimated_split",
            *extra_cols, "postal", "address", "tel", "url", "lat", "lng"
        ]
        w = csv.DictWriter(f, fieldnames=cols)
        w.writeheader()
        for feat in bundle["junior_high"]:
            w.writerow({c: feat["properties"].get(c, "") for c in cols})

    print("Saved enriched bundle, GeoJSONs, and CSV databases successfully!")


if __name__ == "__main__":
    main()
