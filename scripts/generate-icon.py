"""生成应用图标资源（基于 resources/icon-source.png）。

用法： py -3.12 scripts/generate-icon.py
依赖： Pillow

输出：
- resources/icon.png      512x512 圆角应用图标（窗口/任务栏）
- build/icon.ico          多尺寸 Windows 安装包图标
- resources/logo.png      256x256 面部裁切（标题栏 / 空状态小标）
- resources/tray.png      128x128 圆形头像（托盘）
"""
from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "resources" / "icon-source.png"

ICON_SIZE = 512
ICON_RADIUS = 0.22

# 面部在源图中的大致范围（相对坐标），用于小尺寸头像
FACE_BOX = (0.318, 0.067, 0.807, 0.583)


def center_square(img: Image.Image) -> Image.Image:
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    return img.crop((left, top, left + side, top + side))


def rounded_icon(img: Image.Image, size: int = ICON_SIZE) -> Image.Image:
    img = img.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        [0, 0, size - 1, size - 1], radius=int(size * ICON_RADIUS), fill=255
    )

    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)

    draw = ImageDraw.Draw(out)
    draw.rounded_rectangle(
        [1, 1, size - 2, size - 2],
        radius=int(size * ICON_RADIUS),
        outline=(255, 255, 255, 46),
        width=max(1, size // 256),
    )
    return out


def face_crop(img: Image.Image, size: int = 256) -> Image.Image:
    w, h = img.size
    left, top, right, bottom = FACE_BOX
    box = (int(w * left), int(h * top), int(w * right), int(h * bottom))
    side = min(box[2] - box[0], box[3] - box[1])
    cx = (box[0] + box[2]) // 2
    cy = (box[1] + box[3]) // 2
    crop = img.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2))
    return crop.resize((size, size), Image.LANCZOS)


def circle_avatar(img: Image.Image, size: int = 128) -> Image.Image:
    img = img.resize((size, size), Image.LANCZOS)
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).ellipse([0, 0, size - 1, size - 1], fill=255)

    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)

    draw = ImageDraw.Draw(out)
    draw.ellipse([1, 1, size - 2, size - 2], outline=(255, 255, 255, 90), width=3)
    return out


def main() -> None:
    if not SRC.exists():
        raise SystemExit(f"找不到源图：{SRC}")

    source = Image.open(SRC).convert("RGBA")
    squared = center_square(source)

    icon = rounded_icon(squared)
    (ROOT / "resources").mkdir(parents=True, exist_ok=True)
    (ROOT / "build").mkdir(parents=True, exist_ok=True)
    icon.save(ROOT / "resources" / "icon.png")

    icon.save(
        ROOT / "build" / "icon.ico",
        format="ICO",
        sizes=[(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)],
    )

    face = face_crop(source)
    face.save(ROOT / "resources" / "logo.png")

    circle_avatar(face, 128).save(ROOT / "resources" / "tray.png")

    print("saved resources/icon.png")
    print("saved build/icon.ico")
    print("saved resources/logo.png")
    print("saved resources/tray.png")


if __name__ == "__main__":
    main()
