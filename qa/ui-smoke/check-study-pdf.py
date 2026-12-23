"""Offline acceptance check for the fictional study.smoke.cjs export."""
from pathlib import Path
import subprocess
import sys

from playwright.sync_api import sync_playwright

source, target = map(Path, sys.argv[1:])
with sync_playwright() as runner:
    browser = runner.chromium.launch(executable_path="/usr/bin/chromium")
    page = browser.new_page(offline=True, java_script_enabled=False)
    page.set_content(source.read_text(encoding="utf-8"))
    page.pdf(path=str(target), prefer_css_page_size=True, print_background=True)
    browser.close()

raw = subprocess.check_output(["pdftotext", "-layout", str(target), "-"], text=True)
summary, *sections = "".join(raw.split()).split("Scénario")
# The summary table also has a Scénario column.
comparison, a, b, c = sections
for doc, count, first, last, sold, price, rest in [
    (a, 1000, 600, 2700, 950, 3300, 20),
    (b, 1000, 700, 2800, 930, 3400, 0),
    (c, 900, 540, 2340, 864, 3200, 12),
]:
    maize = first + last * 4 // 5
    bran = last // 5
    food = maize * 300 + bran * 250
    purchases = (maize - 120) * 300 + ((bran - 40 + 39) // 40) * 10000
    revenue = sold * price
    margin = revenue - food - count * 1000 - 125000
    closing = 2300000 + revenue - purchases - count * 1000 - 130000
    for amount in (food, purchases, revenue, margin, closing):
        assert f"{amount}FCFA" in doc, (doc[:20], amount)
    assert f"{margin}FCFA" in comparison
    assert f"FinJ16–finSon{bran + rest}kg{bran}kg{rest}kg" in doc
assert "2026-01-15300000FCFA0FCFA494000FCFA" in b
assert "2026-02-242862000FCFA0FCFA3356000FCFA" in b
print("PDF A/B/C vérifié", target)
