
import json, os
from PIL import Image, ImageDraw, ImageFont

OUT_DIR = "/workspace/goopy-game/art/animations/previews"
TMP_DIR = os.path.join(OUT_DIR, "_frames")
with open(os.path.join(TMP_DIR, "manifest.json")) as f:
    manifest = json.load(f)

for sheet_name, items in manifest.items():
    cols, rows = 4, 2
    w, h = 360, 360
    sheet = Image.new("RGB", (cols * w, rows * h), (22, 26, 34))
    draw = ImageDraw.Draw(sheet)
    for idx, (path, label) in enumerate(items[:8]):
        im = Image.open(path).convert("RGB")
        r, c = divmod(idx, cols)
        x0, y0 = c * w, r * h
        sheet.paste(im, (x0, y0))
        draw.rectangle([x0, y0, x0 + w, y0 + 28], fill=(15, 20, 30))
        draw.text((x0 + 8, y0 + 7), label, fill=(255, 240, 140))
        draw.rectangle([x0, y0, x0 + w - 1, y0 + h - 1], outline=(50, 60, 75), width=2)
    out_path = os.path.join(OUT_DIR, f"{sheet_name}.png")
    sheet.save(out_path)
    print("Saved", out_path)
