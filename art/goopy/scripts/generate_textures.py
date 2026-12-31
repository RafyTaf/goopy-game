#!/usr/bin/env python3
"""
Generate 1:1 faithful stylized textures for Goopy directly matched to reference.jpg:
- hat_albedo.png: two-tone slate (#4E5E78 upper/outer, #8793A3 lower front arch),
  subtle cartoon gloss highlight strokes, and Raphael's exact hand-drawn "Goopy"
  lettering extracted cleanly from reference.jpg!
- eye_albedo.png: matte off-white sclera (#F8F2E6) + solid vibrant red (#D80D06)
  half-circle pupil with bold black outline sitting right at the bottom edge.
"""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

BASE_DIR = "/workspace/goopy-game/art/goopy"
REF_PATH = os.path.join(BASE_DIR, "reference.jpg")
OUT_DIR = os.path.join(BASE_DIR, "textures")
os.makedirs(OUT_DIR, exist_ok=True)


def extract_goopy_logo_from_ref():
    """Extract the crisp black hand-drawn 'Goopy' lettering from reference.jpg as an RGBA mask."""
    ref = Image.open(REF_PATH).convert("RGB")
    arr = np.array(ref)
    # In 1280x1280 reference.jpg, "Goopy" sits roughly in x=[440..845], y=[165..305]
    # Note: the bottom of 'p' and 'y' touches near the dark navy knob around y=280..305,
    # so we exclude pixels inside the knob ellipse (cx=636, cy=342, rx=95, ry=78).
    x0, y0, x1, y1 = 440, 165, 855, 310
    crop = arr[y0:y1, x0:x1]
    h, w, _ = crop.shape

    yy, xx = np.mgrid[y0:y1, x0:x1]
    # Knob exclusion ellipse (with small margin)
    in_knob = (((xx - 636.0) / 96.0) ** 2 + ((yy - 368.0) / 82.0) ** 2) < 1.0
    # Black lettering pixels: very low RGB luminance
    lum = 0.299 * crop[:, :, 0] + 0.587 * crop[:, :, 1] + 0.114 * crop[:, :, 2]
    is_text = (lum < 55) & (~in_knob)

    # Smooth alpha mask
    alpha = np.where(is_text, 255, 0).astype(np.uint8)
    mask_img = Image.fromarray(alpha, mode="L")
    # Slight smooth & threshold to clean JPEG compression edges
    mask_img = mask_img.resize((w * 2, h * 2), Image.BICUBIC)
    mask_img = mask_img.filter(ImageFilter.GaussianBlur(radius=1.0))
    m_arr = np.array(mask_img)
    m_arr = np.clip((m_arr.astype(np.float32) - 90.0) * 2.4, 0, 255).astype(np.uint8)
    mask_img = Image.fromarray(m_arr, mode="L")

    # Tight crop around non-zero pixels
    bbox = mask_img.getbbox()
    if bbox:
        mask_img = mask_img.crop(bbox)

    rgba = Image.new("RGBA", mask_img.size, (10, 11, 14, 255))
    rgba.putalpha(mask_img)
    return rgba


def make_hat_texture():
    """
    2048x1024 UV texture for the hemispherical hat dome.
    u = 0.5 is front (-Y); v = 0 is brim (y=H), v = 1 is apex (y=0).
    """
    W, H = 2048, 1024
    # Rich slate blue-grey (#4E5E78 calibrated slightly deeper for AgX studio lighting)
    img = Image.new("RGBA", (W, H), (64, 78, 102, 255))

    # Crisp two-tone lighter front-lower slate arch (#8793A3) matching the drawing's lighter band
    band = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(band)
    bdraw.ellipse(
        [int(W * 0.22), int(H * 0.42), int(W * 0.78), int(H * 1.35)],
        fill=(128, 140, 160, 240),
    )
    band = band.filter(ImageFilter.GaussianBlur(radius=22))
    img = Image.alpha_composite(img, band)

    # Subtle cartoon white gloss highlight marks on upper-left front of dome (like the drawing's 2 curved ticks)
    hl = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    hdraw = ImageDraw.Draw(hl)
    hdraw.arc([int(W * 0.31), int(H * 0.19), int(W * 0.41), int(H * 0.42)], start=175, end=250, fill=(245, 248, 255, 210), width=11)
    hdraw.arc([int(W * 0.345), int(H * 0.23), int(W * 0.425), int(H * 0.40)], start=185, end=245, fill=(245, 248, 255, 195), width=9)
    hl = hl.filter(ImageFilter.GaussianBlur(radius=1.5))
    img = Image.alpha_composite(img, hl)

    # Paste Raphael's exact hand-drawn "Goopy" lettering onto front center of dome!
    logo = extract_goopy_logo_from_ref()
    # Compensate slightly for spherical UV foreshortening on the curved front dome
    target_w = int(W * 0.215)
    target_h = int(logo.height * (target_w / logo.width) * 1.36)
    logo_resized = logo.resize((target_w, target_h), Image.LANCZOS)

    cx = W // 2
    cy = int(H * 0.72)  # right above the front navy knob!
    img.alpha_composite(logo_resized, (cx - target_w // 2, cy - target_h // 2))

    out_path = os.path.join(OUT_DIR, "hat_albedo.png")
    img.convert("RGB").save(out_path)
    print(f"Saved {out_path} (exact hand-drawn Goopy logo: {logo.size} -> {logo_resized.size})")


def make_eye_texture():
    """
    1024x1024 UV texture for Goopy's eyeball (planar front projection).
    Opaque matte warm off-white sclera (#F8F2E6) + solid vibrant red (#D40B06)
    half-circle pupil with bold black outline sitting right at the bottom edge!
    """
    W, H = 1024, 1024
    img = Image.new("RGB", (W, H), (248, 242, 230))
    draw = ImageDraw.Draw(img)

    # Pupil sits right at the bottom edge of the visible eye circle (peeking up as a bold half-circle!)
    cx = W // 2
    py = int(H * 0.88)
    pr = int(W * 0.195)

    # Thick crisp black outline around pupil
    draw.ellipse([cx - pr - 16, py - pr - 16, cx + pr + 16, py + pr + 16], fill=(10, 10, 12))
    # Solid saturated crimson-red pupil (#D60A05)
    draw.ellipse([cx - pr, py - pr, cx + pr, py + pr], fill=(155, 2, 0))

    out_path = os.path.join(OUT_DIR, "eye_albedo.png")
    img.save(out_path)
    print(f"Saved {out_path}")


if __name__ == "__main__":
    make_hat_texture()
    make_eye_texture()
