#!/usr/bin/env python3
# Paints government-only portions out of a CUSTOMER background PNG at asset
# level (see interactive-layout.js customerRestrictedRects): the pixels are
# replaced, not covered by an overlay, so they never reach a customer.
#
# Usage: redact_regions.py <in_png> <rects_json_path> <scale_px_per_pt> <out_png>
# rects_json: [{"xPt":..,"yPt":..,"wPt":..,"hPt":..}, ...] in canvas points (top-down)
import json
import sys
from PIL import Image, ImageDraw

in_png, rects_path, scale, out_png = sys.argv[1:5]
scale = float(scale)
with open(rects_path) as f:
    rects = json.load(f)
im = Image.open(in_png).convert("RGB")
d = ImageDraw.Draw(im)
for r in rects:
    x0, y0 = round(r["xPt"] * scale), round(r["yPt"] * scale)
    x1, y1 = round((r["xPt"] + r["wPt"]) * scale), round((r["yPt"] + r["hPt"]) * scale)
    d.rectangle([x0, y0, x1, y1], fill=(236, 233, 226))
    # light diagonal hatch: reads as "intentionally withheld", not as a blank space to fill in
    step = 14
    for k in range(x0 - (y1 - y0), x1, step):
        d.line([(max(k, x0), y0 + max(0, x0 - k)), (min(k + (y1 - y0), x1), y0 + min(y1 - y0, x1 - k))], fill=(222, 218, 209), width=2)
    d.rectangle([x0, y0, x1, y1], outline=(190, 184, 172), width=2)
im.save(out_png, optimize=True)
