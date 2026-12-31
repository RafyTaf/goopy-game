#!/usr/bin/env python3
"""Create a clean side-by-side comparison of Reference Drawing vs 3D Front Render."""
import os
from PIL import Image, ImageDraw, ImageFont

BASE_DIR = "/workspace/goopy-game/art/goopy"
ref_path = os.path.join(BASE_DIR, "reference.jpg")
front_path = os.path.join(BASE_DIR, "renders", "front.png")
out_path = os.path.join(BASE_DIR, "renders", "comparison.png")

ref = Image.open(ref_path).convert("RGB").resize((1024, 1024), Image.LANCZOS)
front = Image.open(front_path).convert("RGB").resize((1024, 1024), Image.LANCZOS)

header_h = 72
gap = 16
W = 1024 * 2 + gap
H = 1024 + header_h

canvas = Image.new("RGB", (W, H), (24, 28, 36))
canvas.paste(ref, (0, header_h))
canvas.paste(front, (1024 + gap, header_h))

draw = ImageDraw.Draw(canvas)
font_path = "/usr/share/fonts/truetype/sand-box/google/Albert Sans/AlbertSans-VariableFont_wght.ttf"
try:
    font = ImageFont.truetype(font_path, 34)
except Exception:
    font = ImageFont.load_default()

draw.text((1024 // 2, header_h // 2), "Reference Drawing", fill=(240, 244, 250), font=font, anchor="mm")
draw.text((1024 + gap + 1024 // 2, header_h // 2), "3D Blender Model (Front)", fill=(240, 244, 250), font=font, anchor="mm")

canvas.save(out_path)
print(f"Saved {out_path}")
