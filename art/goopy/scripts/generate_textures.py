#!/usr/bin/env python3
"""Generate stylized PBR textures for Goopy (hat dome + eyes)."""
import os
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT_DIR = "/workspace/goopy-game/art/goopy/textures"
os.makedirs(OUT_DIR, exist_ok=True)


def make_hat_texture():
    """
    2048x1024 UV texture for the hemispherical hat dome.
    u = 0.5 is front (-Y in Blender); v = 0 is brim (bottom), v = 1 is apex (top).
    Deeper slate tones so under studio lighting + AgX they read faithfully as #4F5D78 / #8A96AB.
    """
    W, H = 2048, 1024
    # Deep rich slate blue-grey base (#3B4861 -> reads as #4F5D78 under studio lights)
    img = Image.new("RGBA", (W, H), (59, 72, 97, 255))

    # Softer lighter blue-grey arch on lower-mid front (#6E7D96 -> reads as #8A96AB)
    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(band)
    bdraw.ellipse(
        [int(W * 0.18), int(H * 0.36), int(W * 0.82), int(H * 1.42)],
        fill=(112, 126, 152, 235),
    )
    band = band.filter(ImageFilter.GaussianBlur(radius=42))
    img = Image.alpha_composite(img, band)

    # Subtle darker crown shadow at very bottom rim
    rim_shadow = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rdraw = ImageDraw.Draw(rim_shadow)
    rdraw.rectangle([0, int(H * 0.94), W, H], fill=(28, 35, 50, 175))
    rim_shadow = rim_shadow.filter(ImageFilter.GaussianBlur(radius=12))
    img = Image.alpha_composite(img, rim_shadow)

    font_candidates = [
        "/usr/share/fonts/truetype/sand-box/google/Caveat Brush/CaveatBrush-Regular.ttf",
        "/usr/share/fonts/truetype/sand-box/google/Gochi Hand/GochiHand-Regular.ttf",
        "/usr/share/fonts/truetype/sand-box/google/Kalam/Kalam-Bold.ttf",
    ]
    font_path = next((p for p in font_candidates if os.path.exists(p)), None)
    if font_path is None:
        raise RuntimeError("No handwritten font found")

    # Render bold "Goopy" onto a scratch canvas and stretch vertically (1.42x) to counteract
    # spherical dome foreshortening so it reads tall, bold, and super crisp from front & top-down!
    scratch = Image.new("RGBA", (900, 420), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(scratch)
    font = ImageFont.truetype(font_path, 175)
    text = "Goopy"
    bbox = sdraw.textbbox((0, 0), text, font=font, stroke_width=7)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    sdraw.text(
        ((900 - tw) // 2 - bbox[0], (420 - th) // 2 - bbox[1]),
        text,
        font=font,
        fill=(10, 12, 16, 255),
        stroke_width=7,
        stroke_fill=(10, 12, 16, 255),
    )
    # Stretch vertically and rotate slightly counter-clockwise (~4 deg) like the drawing
    stretched = scratch.resize((int(900 * 0.88), int(420 * 1.38)), Image.LANCZOS)
    stretched = stretched.rotate(4.0, resample=Image.BICUBIC, expand=True)

    cx = W // 2
    cy = int(H * 0.67)  # positioned cleanly above the front button
    px = cx - stretched.width // 2
    py = cy - stretched.height // 2
    img.alpha_composite(stretched, (px, py))

    out_path = os.path.join(OUT_DIR, "hat_albedo.png")
    img.convert("RGB").save(out_path)
    print(f"Saved {out_path} using {os.path.basename(font_path)}")


def make_eye_texture():
    """
    1024x1024 UV texture for Goopy's eyeball (planar front projection).
    Warm off-white sclera (#F6F0E4) + rich saturated red pupil (#C40804)
    sitting low at the bottom edge so it peeks up like a sleepy semicircle.
    """
    W, H = 1024, 1024
    img = Image.new("RGB", (W, H), (246, 240, 228))
    draw = ImageDraw.Draw(img)

    cx = W // 2
    py = int(H * 0.81)  # low at bottom edge of eye
    pr = int(W * 0.175)

    # Crisp black outline ring around pupil (matches drawing's bold ink outline)
    draw.ellipse([cx - pr - 12, py - pr - 12, cx + pr + 12, py + pr + 12], fill=(16, 12, 12))
    # Deep saturated red pupil (stays rich red under AgX lighting)
    draw.ellipse([cx - pr, py - pr, cx + pr, py + pr], fill=(152, 4, 2))

    out_path = os.path.join(OUT_DIR, "eye_albedo.png")
    img.save(out_path)
    print(f"Saved {out_path}")


if __name__ == "__main__":
    make_hat_texture()
    make_eye_texture()
