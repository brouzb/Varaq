"""Generate clean Apple-HIG-inspired MDView PNGs and multi-size Windows ICO."""

from pathlib import Path
from PIL import Image, ImageDraw

OUT_DIR = Path(__file__).resolve().parent.parent / "src-tauri" / "icons"
OUT_DIR.mkdir(parents=True, exist_ok=True)


def draw_icon(size: int = 1024) -> Image.Image:
    # Supersample 2x for ultra-clean curves when generating smaller mip levels.
    img = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(img)

    pad = int(size * 0.0625)
    radius = int(size * 0.22)
    box = [pad, pad, size - pad, size - pad]

    # Subtle vertical gradient in restrained Apple system blue
    grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(grad)
    top_rgb = (22, 132, 255)
    bot_rgb = (0, 92, 214)
    for y in range(pad, size - pad):
        t = (y - pad) / max(1, (size - 2 * pad))
        r = int(top_rgb[0] * (1 - t) + bot_rgb[0] * t)
        g = int(top_rgb[1] * (1 - t) + bot_rgb[1] * t)
        b = int(top_rgb[2] * (1 - t) + bot_rgb[2] * t)
        gdraw.line([(pad, y), (size - pad, y)], fill=(r, g, b, 255))

    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(box, radius=radius, fill=255)
    img.paste(grad, (0, 0), mask)

    # Top hairline highlight inside rounded tile
    highlight = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    hdraw = ImageDraw.Draw(highlight)
    hdraw.rounded_rectangle(
        [pad + 2, pad + 2, size - pad - 2, size - pad - 2],
        radius=max(1, radius - 2),
        outline=(255, 255, 255, 56),
        width=max(2, size // 256),
    )
    img = Image.alpha_composite(img, highlight)

    # Crisp white rounded sheet inside the tile
    sheet_pad_x = int(size * 0.22)
    sheet_pad_y = int(size * 0.19)
    sheet_box = [sheet_pad_x, sheet_pad_y, size - sheet_pad_x, size - sheet_pad_y]
    sheet_r = int(size * 0.085)

    # Subtle soft drop shadow beneath sheet
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    sdraw = ImageDraw.Draw(shadow)
    off = int(size * 0.016)
    sdraw.rounded_rectangle(
        [sheet_box[0], sheet_box[1] + off, sheet_box[2], sheet_box[3] + off],
        radius=sheet_r,
        fill=(0, 34, 96, 55),
    )
    img = Image.alpha_composite(img, shadow)

    # Sheet fill
    draw = ImageDraw.Draw(img)
    draw.rounded_rectangle(sheet_box, radius=sheet_r, fill=(252, 253, 255, 248))

    # Minimalist Markdown & bilingual typography bars inside the sheet
    x0 = sheet_pad_x + int(size * 0.085)
    x1 = size - sheet_pad_x - int(size * 0.085)
    w = x1 - x0

    # Accent heading bar (top)
    y = sheet_pad_y + int(size * 0.115)
    bar_h = int(size * 0.068)
    draw.rounded_rectangle(
        [x0, y, x0 + int(w * 0.56), y + bar_h],
        radius=bar_h // 2,
        fill=(10, 114, 240, 255),
    )

    # Line 1
    y += int(size * 0.125)
    line_h = int(size * 0.044)
    draw.rounded_rectangle(
        [x0, y, x1, y + line_h],
        radius=line_h // 2,
        fill=(38, 52, 74, 215),
    )

    # Line 2
    y += int(size * 0.088)
    draw.rounded_rectangle(
        [x0, y, x0 + int(w * 0.84), y + line_h],
        radius=line_h // 2,
        fill=(38, 52, 74, 175),
    )

    # Line 3 (shorter)
    y += int(size * 0.088)
    draw.rounded_rectangle(
        [x0, y, x0 + int(w * 0.60), y + line_h],
        radius=line_h // 2,
        fill=(38, 52, 74, 145),
    )

    # Crisp subtle markdown downward chevron accent bottom-right of sheet
    cx = x1 - int(size * 0.055)
    cy = sheet_box[3] - int(size * 0.105)
    aw = int(size * 0.052)
    ah = int(size * 0.048)
    stroke = max(3, int(size * 0.028))
    draw.line([(cx, cy - ah), (cx, cy + ah // 2)], fill=(10, 114, 240, 240), width=stroke)
    draw.line([(cx - aw, cy - ah // 5), (cx, cy + ah // 2)], fill=(10, 114, 240, 240), width=stroke)
    draw.line([(cx + aw, cy - ah // 5), (cx, cy + ah // 2)], fill=(10, 114, 240, 240), width=stroke)

    return img


def main() -> None:
    master = draw_icon(1024)

    png_specs = {
        "icon.png": 512,
        "128x128@2x.png": 256,
        "128x128.png": 128,
        "32x32.png": 32,
    }
    for name, sz in png_specs.items():
        resized = master.resize((sz, sz), Image.Resampling.LANCZOS)
        resized.save(OUT_DIR / name, format="PNG")

    ico_sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    ico_images = [master.resize(sz, Image.Resampling.LANCZOS) for sz in ico_sizes]
    # Save multi-resolution ICO with all frames explicitly via append_images
    ico_images[-1].save(
        OUT_DIR / "icon.ico",
        format="ICO",
        sizes=ico_sizes,
        append_images=ico_images[:-1],
    )
    print(f"Generated icons in {OUT_DIR}")


if __name__ == "__main__":
    main()
