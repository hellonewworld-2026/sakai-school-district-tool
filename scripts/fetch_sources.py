#!/usr/bin/env python3
"""
一次情報源（近畿厚生局・厚生労働省・堺市BODIKオープンデータ）から最新データを直接自動取得するスクリプト。
sakai-medical-map の成果物には依存せず、常に公的機関の一次ソースから取得・更新します。
"""

from __future__ import annotations

import argparse
import csv
import io
import json
import re
import unicodedata
import urllib.parse
import urllib.request
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

import openpyxl

REPO_ROOT = Path(__file__).resolve().parent.parent
RAW_DIR = REPO_ROOT / "raw_data"
KINKI_DIR = RAW_DIR / "kinki_primary"
BODIK_FAC_DIR = RAW_DIR / "bodik_facilities"
BODIK_CEN_DIR = RAW_DIR / "bodik_census"

KINKI_LIST_PAGE = "https://kouseikyoku.mhlw.go.jp/kinki/tyousa/shinkishitei.html"
MHLW_KAIGO_PAGE = "https://www.mhlw.go.jp/stf/kaigo-kouhyou_opendata.html"
MHLW_KAIGO_VN_FALLBACK = "https://www.mhlw.go.jp/content/12300000/jigyosho_130_all_20260709180342.csv"
BODIK_API_SEARCH = "https://data.bodik.jp/api/3/action/package_search"

USER_AGENT = "SakaiSchoolDistrictTool/4.0 (+https://github.com/hellonewworld-2026/sakai-school-district-tool)"
WARDS = ["堺区", "中区", "東区", "西区", "南区", "北区", "美原区"]
JST = timezone(timedelta(hours=9))


def http_get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def norm_str(s: Any) -> str:
    return unicodedata.normalize("NFKC", str(s or "")).strip()


def extract_ward(text: str) -> str:
    t = norm_str(text)
    for w in WARDS:
        if f"堺市{w}" in t or w in t:
            return w
    return ""


def parse_kinki_ika_zip(zip_bytes: bytes) -> list[dict[str, Any]]:
    """近畿厚生局 kikanzentai_ika.zip から堺市の医科医療機関（病院/診療所/病床数）を抽出"""
    facilities: list[dict[str, Any]] = []
    seen_codes: set[str] = set()

    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        osaka_files = [
            n for n in zf.namelist()
            if ("osaka" in n.lower() or "27" in n or "大阪" in n) and n.endswith(".xlsx")
        ]
        if not osaka_files:
            osaka_files = [n for n in zf.namelist() if n.endswith(".xlsx")]

        for fname in osaka_files:
            wb = openpyxl.load_workbook(io.BytesIO(zf.read(fname)), read_only=True, data_only=True)
            ws = wb[wb.sheetnames[0]]

            for row in ws.iter_rows(min_row=6, values_only=True):
                if not row or len(row) < 5:
                    continue
                vals = [norm_str(c) for c in row]
                code_m = re.search(r"(\d{2})[-－]?(\d{5})", vals[1] if len(vals) > 1 else "")
                if not code_m:
                    continue
                addr_raw = vals[3] if len(vals) > 3 else ""
                if "堺市" not in addr_raw:
                    continue
                code = code_m.group(1) + code_m.group(2)
                if code in seen_codes:
                    continue
                seen_codes.add(code)

                addr = re.sub(r"^〒?\d{3}-?\d{4}\s*", "", addr_raw).strip()
                name = vals[2] if len(vals) > 2 else ""
                ward = extract_ward(addr) or "堺区"

                bed_text = vals[8] if len(vals) > 8 else ""
                m_beds = re.findall(r"(?:一般|療養|精神|結核|感染)[^\d]{0,20}(\d+)", bed_text)
                beds = sum(int(x) for x in m_beds) if m_beds else 0
                kind_col = vals[9] if len(vals) > 9 else ""
                is_hospital = ("病院" in kind_col) or beds >= 20 or ("病院" in name and "診療所" not in name)
                facilities.append({
                    "code": code,
                    "name": name,
                    "ward": ward,
                    "address": addr,
                    "type": "hospital" if is_hospital else "clinic",
                    "beds": beds,
                })
    return facilities


def parse_kinki_simple_zip(zip_bytes: bytes, kind: str) -> list[dict[str, Any]]:
    """近畿厚生局 kikanzentai_{sika,yakkyoku}.zip から堺市の歯科・薬局を抽出"""
    out: list[dict[str, Any]] = []
    seen_codes: set[str] = set()
    with zipfile.ZipFile(io.BytesIO(zip_bytes)) as zf:
        osaka_name = next(
            (n for n in zf.namelist()
             if ("osaka" in n.lower() or "27" in n or "大阪" in n) and n.endswith(".xlsx") and "heisetu" not in n.lower()),
            None,
        )
        if not osaka_name:
            osaka_name = next((n for n in zf.namelist() if n.endswith(".xlsx")), None)
        if not osaka_name:
            return out

        wb = openpyxl.load_workbook(io.BytesIO(zf.read(osaka_name)), read_only=True, data_only=True)
        ws = wb[wb.sheetnames[0]]
        for row in ws.iter_rows(min_row=7, values_only=True):
            if not row or len(row) < 5:
                continue
            vals = [norm_str(c) for c in row[:7]]
            code_m = re.search(r"(\d{2})[-－]?(\d{5})", vals[1])
            if not code_m:
                continue
            addr_raw = vals[3]
            if "堺市" not in addr_raw:
                continue
            code = code_m.group(1) + code_m.group(2)
            if code in seen_codes:
                continue
            seen_codes.add(code)
            addr = re.sub(r"^〒?\d{3}-?\d{4}\s*", "", addr_raw).strip()
            out.append({
                "kind": kind,
                "code": code,
                "name": vals[2],
                "ward": extract_ward(addr) or "堺区",
                "address": addr,
            })
    return out


def fetch_kinki_and_mhlw() -> dict[str, Any]:
    """近畿厚生局（医科・歯科・薬局）と厚労省（訪問看護）から一次データを取得"""
    KINKI_DIR.mkdir(parents=True, exist_ok=True)
    print("[1/2] 近畿厚生局・厚労省の一次医療データを取得中...")

    list_html = http_get(KINKI_LIST_PAGE, timeout=30).decode("utf-8", errors="ignore")
    zips = re.findall(r'href=["\']([^"\']+\.zip)["\']', list_html, re.I)

    m_asof = re.search(r"(令和\s*[0-9０-９]+年\s*[0-9０-９]+月\s*[0-9０-９]+日現在)", list_html)
    as_of = norm_str(m_asof.group(1)).replace(" ", "") if m_asof else datetime.now(JST).strftime("%Y-%m-%d")

    def find_zip(substr: str) -> str:
        hit = next((z for z in zips if substr in z.lower()), None)
        return urllib.parse.urljoin(KINKI_LIST_PAGE, hit) if hit else ""

    ika_url = find_zip("kikanzentai_ika")
    sika_url = find_zip("kikanzentai_sika")
    yak_url = find_zip("kikanzentai_yakkyoku")

    medical_items: list[dict[str, Any]] = []
    if ika_url:
        print(f"  - 医科ZIP取得: {ika_url}")
        medical_items = parse_kinki_ika_zip(http_get(ika_url, timeout=90))
        print(f"    -> 堺市 医科医療機関: {len(medical_items)}件")

    community_items: list[dict[str, Any]] = []
    if sika_url:
        print(f"  - 歯科ZIP取得: {sika_url}")
        sika_items = parse_kinki_simple_zip(http_get(sika_url, timeout=90), "dental")
        community_items.extend(sika_items)
        print(f"    -> 堺市 歯科診療所: {len(sika_items)}件")

    if yak_url:
        print(f"  - 薬局ZIP取得: {yak_url}")
        yak_items = parse_kinki_simple_zip(http_get(yak_url, timeout=90), "pharmacy")
        community_items.extend(yak_items)
        print(f"    -> 堺市 薬局: {len(yak_items)}件")

    # Visiting Nurse Stations (MHLW Kaigo Open Data 130_訪問看護)
    vn_url = MHLW_KAIGO_VN_FALLBACK
    try:
        rk = http_get(MHLW_KAIGO_PAGE, timeout=20).decode("utf-8", errors="ignore")
        m_vn = re.search(r'href="([^"]+\.csv)"[^>]*>[^<]*130_訪問看護', rk)
        if m_vn:
            vn_url = urllib.parse.urljoin(MHLW_KAIGO_PAGE, m_vn.group(1))
    except Exception:
        pass

    vn_count = 0
    try:
        print(f"  - 訪問看護CSV取得: {vn_url}")
        vn_bytes = http_get(vn_url, timeout=60)
        text = vn_bytes.decode("utf-8-sig", errors="replace")
        reader = csv.reader(io.StringIO(text))
        next(reader, None)
        for row in reader:
            if len(row) < 12:
                continue
            city = row[3]
            addr = row[7]
            if "堺市" not in city and "堺市" not in addr:
                continue
            ward = extract_ward(city + " " + addr)
            if not ward:
                continue
            try:
                lat = float(row[9])
                lng = float(row[10])
            except Exception:
                lat, lng = None, None
            community_items.append({
                "kind": "visiting_nurse",
                "code": row[15] if len(row) > 15 and row[15] else row[1],
                "name": norm_str(row[4]),
                "ward": ward,
                "address": re.sub(r"^大阪府", "", norm_str(addr)),
                "lat": round(lat, 6) if lat else None,
                "lng": round(lng, 6) if lng else None,
            })
            vn_count += 1
        print(f"    -> 堺市 訪問看護: {vn_count}件")
    except Exception as e:
        print(f"  [WARN] 訪問看護CSV取得スキップ: {e}")

    med_out = KINKI_DIR / "medical_primary.json"
    comm_out = KINKI_DIR / "community_primary.json"
    med_out.write_text(json.dumps({
        "source": "近畿厚生局 コード内容別医療機関一覧表（医科）",
        "as_of": as_of,
        "updated_at": datetime.now(JST).isoformat(),
        "items": medical_items,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    comm_out.write_text(json.dumps({
        "source": "近畿厚生局（歯科・薬局）・厚生労働省 介護サービス情報公表システム（訪問看護）",
        "as_of": as_of,
        "updated_at": datetime.now(JST).isoformat(),
        "items": community_items,
    }, ensure_ascii=False, indent=2), encoding="utf-8")

    return {"as_of": as_of, "medical": len(medical_items), "community": len(community_items)}


def fetch_bodik_facilities() -> dict[str, int]:
    """堺市オープンデータ（BODIK CKAN API）から最新施設CSVを取得"""
    BODIK_FAC_DIR.mkdir(parents=True, exist_ok=True)
    print("[2/3] 堺市BODIKオープンデータ（施設CSV）を確認・取得中...")
    pkg_targets = {
        "aed": "271403_sakai_aed",
        "hinanjo": "271403_sakai_shiteihinansho",
        "hinan_building": "271403_sakai_siteihinanbiru-kikikanri",
        "hoikusho": "271403_sakai_minkanhoikusyo-kosei2",
        "kodomoen": "271403_youhorennkei01",
        "shokibo_hoiku": "271403_sakai_shokibohoiku",
        "park": "271403_sakai_park",
        "kaigo": "271403_sakai_kyotakuservice",
        "food_r8": "271403__sakai_food_business_all_r8",
        "boukasuisou": "271403_sakai_boukasuisou",
        "bunkazai": "271403_sakai_bunkazai",
        "sports": "271403_sakai_public_sportsgym",
        "hall": "271403_sakai_public_hall",
        "toilet": "271403_sakai_public_toilet",
        "wifi": "271403_sakai_public_wireless_lan",
        "churinzyo": "271403_sakai_churinzyo",
        "tourism": "271403_sakai_tourism",
    }
    counts: dict[str, int] = {}
    for fname, pkg_id in pkg_targets.items():
        try:
            url = f"https://data.bodik.jp/api/3/action/package_show?id={urllib.parse.quote(pkg_id)}"
            pkg = json.loads(http_get(url, timeout=20).decode("utf-8")).get("result", {})
            saved = 0
            for r in pkg.get("resources", []):
                if (r.get("format") or "").upper() == "CSV" and r.get("url"):
                    csv_bytes = http_get(r["url"], timeout=45)
                    out_name = f"{fname}_{saved}.csv" if fname == "kaigo" else f"{fname}.csv"
                    (BODIK_FAC_DIR / out_name).write_bytes(csv_bytes)
                    saved += 1
                    if fname != "kaigo":
                        break
            counts[fname] = saved
        except Exception as e:
            print(f"  [WARN] BODIK {fname} 取得スキップ: {e}")
    return counts


def fetch_bodik_census() -> dict[str, int]:
    """堺市オープンデータ 令和2年国勢調査 小地域集計CSVを取得"""
    BODIK_CEN_DIR.mkdir(parents=True, exist_ok=True)
    print("[3/3] 堺市BODIK国勢調査（小地域集計CSV）を確認・取得中...")
    census_targets = {
        "t2_pop_foreign.csv": "【第2表】",
        "t3_age5_avg.csv": "【第3表】",
        "t11_industry.csv": "【第11表】",
        "t19_migration_5y.csv": "【第19表】",
    }
    counts: dict[str, int] = {}
    try:
        url = "https://data.bodik.jp/api/3/action/package_show?id=271403_"
        pkg = json.loads(http_get(url, timeout=25).decode("utf-8")).get("result", {})
        for fname, prefix in census_targets.items():
            out_p = BODIK_CEN_DIR / fname
            if out_p.exists() and out_p.stat().st_size > 1000:
                counts[fname] = 1
                continue
            for r in pkg.get("resources", []):
                if prefix in (r.get("name") or "") and r.get("url"):
                    out_p.write_bytes(http_get(r["url"], timeout=45))
                    counts[fname] = 1
                    break
    except Exception as e:
        print(f"  [WARN] BODIK Census 取得スキップ: {e}")
    return counts


def main():
    parser = argparse.ArgumentParser(description="一次ソースからの最新データ自動取得")
    parser.add_argument("--skip-bodik", action="store_true", help="BODIK取得をスキップ")
    args = parser.parse_args()

    kinki_res = fetch_kinki_and_mhlw()
    print(f"Kinki/MHLW 完了: {kinki_res}")
    if not args.skip_bodik:
        bodik_res = fetch_bodik_facilities()
        print(f"BODIK 施設完了: {bodik_res}")
        cen_res = fetch_bodik_census()
        print(f"BODIK 国勢調査完了: {cen_res}")


if __name__ == "__main__":
    main()
