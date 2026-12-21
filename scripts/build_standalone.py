#!/usr/bin/env python3
"""
ワークスペースの Web アプリ + 堺市公式データバンドルを結合し、
完全オフライン・単一HTMLファイルで動作する配布版 & アーティファクト版をビルドする。
"""

import os
import re
import sys

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB_DIR = os.path.join(BASE_DIR, "web")
DATA_FILE = os.path.join(BASE_DIR, "data", "sakai_app_bundle.json")
DIST_DIR = os.path.join(BASE_DIR, "dist")
os.makedirs(DIST_DIR, exist_ok=True)


def build_html():
    html = open(os.path.join(WEB_DIR, "index.html"), encoding="utf-8").read()
    css = open(os.path.join(WEB_DIR, "styles.css"), encoding="utf-8").read()
    matcher_js = open(os.path.join(WEB_DIR, "matcher.js"), encoding="utf-8").read()
    app_js = open(os.path.join(WEB_DIR, "app.js"), encoding="utf-8").read()
    bundle_json = open(DATA_FILE, encoding="utf-8").read()

    # Convert ES module exports/imports to inline IIFE-safe code
    matcher_inline = re.sub(r"\bexport\s+(?=(function|class|const|let|var))", "", matcher_js)
    app_inline = re.sub(r"^import\s+\{[^}]+\}\s+from\s+['\"][^'\"]+['\"];?\s*\n?", "", app_js, flags=re.M)

    # Prevent </script> injection in embedded JSON
    safe_json = bundle_json.replace("</", "<\\/")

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

    # Inline bundle + scripts (isolate matcher.js scope to prevent identifier collisions)
    app_script_body = (
        f"{theme_sync}\n"
        f"(function() {{\n'use strict';\n"
        f"const {{ SakaiAddressMatcher }} = (function() {{\n{matcher_inline}\nreturn {{ SakaiAddressMatcher }};\n}})();\n"
        f"{app_inline}\n"
        f"}})();\n"
    )
    inline_scripts = (
        f"<script>window.__SAKAI_BUNDLE__ = {safe_json};</script>\n"
        f"<script>\n{app_script_body}</script>"
    )
    html = html.replace('<script type="module" src="./app.js"></script>', inline_scripts)
    return html, app_script_body


def main():
    import subprocess, tempfile
    out_html, app_script_body = build_html()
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

    dist_path = os.path.join(DIST_DIR, "sakai_school_district_analytics.html")
    with open(dist_path, "w", encoding="utf-8") as f:
        f.write(out_html)
    print(f"Built standalone HTML: {dist_path} ({len(out_html.encode('utf-8')):,} bytes)")

    if len(sys.argv) > 1:
        extra_out = sys.argv[1]
        with open(extra_out, "w", encoding="utf-8") as f:
            f.write(out_html)
        print(f"Synced artifact HTML: {extra_out} ({len(out_html.encode('utf-8')):,} bytes)")


if __name__ == "__main__":
    main()
