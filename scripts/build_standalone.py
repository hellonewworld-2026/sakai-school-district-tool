#!/usr/bin/env python3
"""
ワークスペースの Web アプリ + 堺市公式データバンドルから以下をビルドする:
1. dist/sakai_offline_app.html (DB未同梱・単一HTMLオフライン版: DB JSONをアップロードして使用)
2. dist/sakai_school_district_analytics.html (DB同梱・単一HTML完全版)
3. index.html (GitHub Pages ルート用モジュラーHTML)
"""

import os
import re
import subprocess
import sys
import tempfile

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_DIR = os.path.join(BASE_DIR, "web")
DATA_FILE = os.path.join(BASE_DIR, "data", "sakai_app_bundle.json")
DIST_DIR = os.path.join(BASE_DIR, "dist")
os.makedirs(DIST_DIR, exist_ok=True)


def build_html(embed_bundle: bool = True):
    html = open(os.path.join(WEB_DIR, "index.html"), encoding="utf-8").read()
    css = open(os.path.join(WEB_DIR, "styles.css"), encoding="utf-8").read()
    xlsx_js = open(os.path.join(WEB_DIR, "vendor", "xlsx.mini.min.js"), encoding="utf-8").read()
    pptx_js = open(os.path.join(WEB_DIR, "vendor", "pptxgen.bundle.js"), encoding="utf-8").read()
    matcher_js = open(os.path.join(WEB_DIR, "matcher.js"), encoding="utf-8").read()
    app_js = open(os.path.join(WEB_DIR, "app.js"), encoding="utf-8").read()

    # Convert ES module exports/imports to inline IIFE-safe code
    matcher_inline = re.sub(r"\bexport\s+(?=(function|class|const|let|var))", "", matcher_js)
    app_inline = re.sub(r"^import\s+\{[^}]+\}\s+from\s+['\"][^'\"]+['\"];?\s*\n?", "", app_js, flags=re.M)

    # Theme sync helper for Antigravity artifact iframe host
    theme_sync = """
    (function(){
      function syncHostTheme() {
        const root = document.documentElement;
        if (root.classList.contains('dark')) root.setAttribute('data-theme', 'dark');
        else if (root.classList.contains('light')) root.setAttribute('data-theme', 'light');
      }
      syncHostTheme();
      window.addEventListener('themechange', syncHostTheme);
    })();
    """

    # Inline stylesheet
    html = html.replace(
        '<link rel="stylesheet" href="./styles.css">',
        f"<style>\n{css}\n</style>",
    )

    # Inline SheetJS & PptxGenJS
    safe_xlsx = xlsx_js.replace("</script>", "<\\/script>")
    safe_pptx = pptx_js.replace("</script>", "<\\/script>")
    html = html.replace(
        '<script src="./vendor/xlsx.mini.min.js"></script>',
        f"<script>\n{safe_xlsx}\n</script>",
    )
    html = html.replace(
        '<script src="./vendor/pptxgen.bundle.js"></script>',
        f"<script>\n{safe_pptx}\n</script>",
    )

    # Inline bundle + scripts
    app_script_body = (
        f"{theme_sync}\n"
        f"(function() {{\n'use strict';\n"
        f"const {{ SakaiAddressMatcher }} = (function() {{\n{matcher_inline}\nreturn {{ SakaiAddressMatcher }};\n}})();\n"
        f"{app_inline}\n"
        f"}})();\n"
    )

    if embed_bundle:
        bundle_json = open(DATA_FILE, encoding="utf-8").read()
        safe_json = bundle_json.replace("</", "<\\/")
        inline_scripts = (
            f"<script>window.__SAKAI_BUNDLE__ = {safe_json};</script>\n"
            f"<script>\n{app_script_body}</script>"
        )
    else:
        inline_scripts = f"<script>\n{app_script_body}</script>"

    html = html.replace('<script type="module" src="./app.js"></script>', inline_scripts)
    return html, app_script_body


def build_root_index():
    html = open(os.path.join(WEB_DIR, "index.html"), encoding="utf-8").read()
    html = html.replace('href="./styles.css"', 'href="./web/styles.css"')
    html = html.replace('src="./vendor/xlsx.mini.min.js"', 'src="./web/vendor/xlsx.mini.min.js"')
    html = html.replace('src="./vendor/pptxgen.bundle.js"', 'src="./web/vendor/pptxgen.bundle.js"')
    html = html.replace('src="./app.js"', 'src="./web/app.js"')
    return html


def main():
    offline_html, app_script_body = build_html(embed_bundle=False)
    with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
        tf.write(app_script_body)
        tmp_js = tf.name
    try:
        chk = subprocess.run(["node", "--check", tmp_js], capture_output=True, text=True)
        if chk.returncode != 0:
            raise RuntimeError(f"Inline JS syntax check failed:\n{chk.stderr}")
        print("Inline JS syntax check: PASS")
    finally:
        os.unlink(tmp_js)

    offline_path = os.path.join(DIST_DIR, "sakai_offline_app.html")
    with open(offline_path, "w", encoding="utf-8") as f:
        f.write(offline_html)
    print(f"Built offline HTML (DB upload mode): {offline_path} ({len(offline_html.encode('utf-8')):,} bytes)")

    full_html, _ = build_html(embed_bundle=True)
    dist_path = os.path.join(DIST_DIR, "sakai_school_district_analytics.html")
    with open(dist_path, "w", encoding="utf-8") as f:
        f.write(full_html)
    print(f"Built standalone HTML (embedded DB): {dist_path} ({len(full_html.encode('utf-8')):,} bytes)")

    root_index_html = build_root_index()
    root_index_path = os.path.join(BASE_DIR, "index.html")
    with open(root_index_path, "w", encoding="utf-8") as f:
        f.write(root_index_html)
    print(f"Built root index.html: {root_index_path} ({len(root_index_html.encode('utf-8')):,} bytes)")

    if len(sys.argv) > 1:
        extra_out = sys.argv[1]
        with open(extra_out, "w", encoding="utf-8") as f:
            f.write(full_html)
        print(f"Synced artifact HTML: {extra_out} ({len(full_html.encode('utf-8')):,} bytes)")


if __name__ == "__main__":
    main()
