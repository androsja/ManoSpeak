#!/usr/bin/env python3
"""Render a short VOZUAL social video from the saved brand and sign assets."""

from __future__ import annotations

import hashlib
import json
import math
import subprocess
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps


MOBILE_ROOT = Path(__file__).resolve().parents[1]
VIDEO_DIR = MOBILE_ROOT / "assets" / "videos"
IMAGE_DIR = MOBILE_ROOT / "assets" / "images" / "vozual"
OUTPUT = VIDEO_DIR / "vozual-hook-v1.mp4"
MANIFEST = VIDEO_DIR / "vozual-hook-v1.manifest.json"
WIDTH, HEIGHT, FPS, DURATION = 1080, 1920, 30, 12
FONT_PATH = Path("/System/Library/Fonts/Avenir Next.ttc")
WHITE = (246, 250, 255, 255)
CYAN = (28, 211, 220, 255)
MUTED = (174, 199, 213, 255)


def font(size: int, index: int = 0) -> ImageFont.FreeTypeFont:
    return ImageFont.truetype(str(FONT_PATH), size=size, index=index)


def make_background() -> Image.Image:
    top = (3, 13, 31)
    bottom = (5, 36, 53)
    image = Image.new("RGB", (WIDTH, HEIGHT))
    draw = ImageDraw.Draw(image)
    for y in range(HEIGHT):
        amount = y / (HEIGHT - 1)
        color = tuple(round(a + (b - a) * amount) for a, b in zip(top, bottom))
        draw.line((0, y, WIDTH, y), fill=color)

    glow = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    glow_draw = ImageDraw.Draw(glow)
    glow_draw.ellipse((90, 450, 990, 1350), fill=(0, 192, 216, 44))
    glow = glow.filter(ImageFilter.GaussianBlur(190))
    image = Image.alpha_composite(image.convert("RGBA"), glow)

    return image


def draw_centered(
    draw: ImageDraw.ImageDraw,
    text: str,
    y: int,
    selected_font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    spacing: int = 16,
) -> None:
    box = draw.multiline_textbbox((0, 0), text, font=selected_font, align="center", spacing=spacing)
    width = box[2] - box[0]
    draw.multiline_text(
        ((WIDTH - width) / 2, y),
        text,
        font=selected_font,
        fill=fill,
        align="center",
        spacing=spacing,
        stroke_width=1 if selected_font.size > 70 else 0,
        stroke_fill=(0, 15, 28, fill[3]),
    )


def fade_text(
    draw: ImageDraw.ImageDraw,
    text: str,
    y: int,
    selected_font: ImageFont.FreeTypeFont,
    fill: tuple[int, int, int, int],
    local_time: float,
    start: float,
    duration: float = 0.35,
) -> None:
    progress = max(0.0, min(1.0, (local_time - start) / duration))
    if progress <= 0:
        return
    alpha = round(fill[3] * progress)
    draw_centered(draw, text, y + round(18 * (1 - progress)), selected_font, (*fill[:3], alpha))


def decode_video(path: Path) -> list[Image.Image]:
    result = subprocess.run(
        [
            "ffmpeg", "-v", "error", "-i", str(path), "-an",
            "-vf", f"fps={FPS},scale=900:506:flags=lanczos",
            "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1",
        ],
        check=True,
        capture_output=True,
    )
    frame_bytes = 900 * 506 * 3
    raw = result.stdout
    frames = []
    for offset in range(0, len(raw) - frame_bytes + 1, frame_bytes):
        frame = Image.frombytes("RGB", (900, 506), raw[offset : offset + frame_bytes])
        frames.append(ImageOps.colorize(frame.convert("L"), black="#263341", mid="#8296a3", white="#f1fbff"))
    return frames


def wordmark_cutout(path: Path) -> Image.Image:
    image = Image.open(path).convert("RGBA")
    pixels = image.load()
    for y in range(image.height):
        for x in range(image.width):
            red, green, blue, _ = pixels[x, y]
            brightness = max(red, green, blue)
            pixels[x, y] = (red, green, blue, max(0, min(255, (brightness - 75) * 2)))
    return image


def draw_waveform(draw: ImageDraw.ImageDraw, time: float) -> None:
    center_y = 1335
    count = 25
    for index in range(count):
        phase = time * 7.5 + index * 0.48
        height = 28 + round((math.sin(phase) * 0.5 + 0.5) * 78)
        x = 225 + index * 26
        color = CYAN if index % 3 else (122, 243, 248, 235)
        draw.rounded_rectangle(
            (x, center_y - height // 2, x + 9, center_y + height // 2),
            radius=5,
            fill=color,
        )


def draw_clip_card(
    canvas: Image.Image,
    clip_frame: Image.Image,
    label: str,
    subtitle: str,
) -> None:
    draw = ImageDraw.Draw(canvas)
    card = (62, 574, 1018, 1132)
    draw.rounded_rectangle(card, radius=42, fill=(4, 19, 35, 255), outline=(29, 216, 225, 220), width=5)
    mask = Image.new("L", clip_frame.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, 899, 505), radius=32, fill=255)
    clip = clip_frame.convert("RGBA")
    clip.putalpha(mask)
    canvas.alpha_composite(clip, (90, 600))

    draw = ImageDraw.Draw(canvas)
    label_font = font(44, 0)
    label_box = draw.textbbox((0, 0), label, font=label_font)
    label_width = label_box[2] - label_box[0]
    left = (WIDTH - label_width) // 2 - 28
    draw.rounded_rectangle((left, 1195, left + label_width + 56, 1275), radius=40, fill=(10, 94, 112, 235))
    draw.text(((WIDTH - label_width) / 2, 1208), label, font=label_font, fill=WHITE)
    draw_centered(draw, subtitle, 1325, font(36, 7), MUTED)


def clip_at(frames: list[Image.Image], elapsed: float) -> Image.Image:
    index = min(len(frames) - 1, max(0, int(elapsed * FPS)))
    return frames[index]


def build_frame(
    base: Image.Image,
    frame_index: int,
    hola_frames: list[Image.Image],
    gracias_frames: list[Image.Image],
    icon: Image.Image,
    wordmark: Image.Image,
) -> Image.Image:
    time = frame_index / FPS
    canvas = Image.new("RGBA", (WIDTH, HEIGHT), (0, 0, 0, 0))
    draw = ImageDraw.Draw(canvas)

    if time < 2.4:
        for ring in range(3):
            radius = 185 + ring * 78 + round(10 * math.sin(time * 4 + ring))
            draw.ellipse(
                (WIDTH // 2 - radius, 925 - radius, WIDTH // 2 + radius, 925 + radius),
                outline=(32, 204, 218, max(12, 40 - ring * 8)),
                width=3,
            )
        fade_text(draw, "¿Y SI TUS", 490, font(76, 2), WHITE, time, 0.05)
        fade_text(draw, "PALABRAS", 625, font(112, 0), CYAN, time, 0.55)
        fade_text(draw, "PUDIERAN VERSE?", 795, font(76, 0), WHITE, time, 1.15)
        fade_text(draw, "La voz, ahora también se ve.", 1085, font(39, 7), MUTED, time, 1.65)
        draw_waveform(draw, time)
        draw_centered(draw, "ESCUCHA  ·  MIRA  ·  COMUNICA", 1465, font(25, 0), (128, 176, 194, 255))

    elif time < 5.4:
        local = time - 2.4
        fade_text(draw, "DICES", 330, font(30, 0), MUTED, local, 0.0)
        fade_text(draw, "«HOLA»", 392, font(76, 0), WHITE, local, 0.08)
        draw_clip_card(canvas, clip_at(hola_frames, local), "DE VOZ A SEÑA", "Una palabra se vuelve visible.")

    elif time < 8.4:
        local = time - 5.4
        fade_text(draw, "Y TAMBIÉN", 330, font(30, 0), MUTED, local, 0.0)
        fade_text(draw, "«GRACIAS»", 392, font(76, 0), WHITE, local, 0.08)
        draw_clip_card(canvas, clip_at(gracias_frames, local), "LENGUA DE SEÑAS COLOMBIANA", "Cada gesto también cuenta.")

    else:
        local = time - 8.4
        for ring in range(2):
            radius = 330 + ring * 70 + round(8 * math.sin(local * 3 + ring))
            draw.ellipse(
                (WIDTH // 2 - radius, 795 - radius, WIDTH // 2 + radius, 795 + radius),
                outline=(32, 204, 218, 22),
                width=3,
            )

        icon_size = 250
        icon_copy = icon.resize((icon_size, icon_size), Image.Resampling.LANCZOS)
        icon_mask = Image.new("L", icon_copy.size, 0)
        ImageDraw.Draw(icon_mask).rounded_rectangle((0, 0, icon_size - 1, icon_size - 1), radius=52, fill=255)
        icon_copy.putalpha(icon_mask)
        canvas.alpha_composite(icon_copy, ((WIDTH - icon_size) // 2, 330))

        wordmark_size = (630, 181)
        logo = wordmark.resize(wordmark_size, Image.Resampling.LANCZOS)
        canvas.alpha_composite(logo, ((WIDTH - wordmark_size[0]) // 2, 675))
        draw = ImageDraw.Draw(canvas)
        fade_text(draw, "Traductor de voz a", 1000, font(45, 7), MUTED, local, 0.25)
        fade_text(draw, "Lengua de Señas Colombiana", 1073, font(43, 2), WHITE, local, 0.45)
        fade_text(draw, "Haz visible lo que dices.", 1285, font(44, 0), CYAN, local, 0.85)

    return Image.alpha_composite(base, canvas).convert("RGB")


def sha256(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as stream:
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
    return digest.hexdigest()


def main() -> None:
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    temporary = OUTPUT.with_suffix(".rendering.mp4")
    base = make_background()
    hola_frames = decode_video(VIDEO_DIR / "hola.mp4")
    gracias_frames = decode_video(VIDEO_DIR / "gracias.mp4")
    icon = Image.open(IMAGE_DIR / "vozual-app-icon.png").convert("RGBA")
    wordmark = wordmark_cutout(IMAGE_DIR / "vozual-wordmark.png")

    encoder = subprocess.Popen(
        [
            "ffmpeg", "-y", "-v", "error", "-f", "rawvideo", "-pix_fmt", "rgb24",
            "-s", f"{WIDTH}x{HEIGHT}", "-r", str(FPS), "-i", "pipe:0", "-an",
            "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", str(temporary),
        ],
        stdin=subprocess.PIPE,
    )
    assert encoder.stdin is not None
    try:
        for frame_index in range(FPS * DURATION):
            frame = build_frame(base, frame_index, hola_frames, gracias_frames, icon, wordmark)
            encoder.stdin.write(frame.tobytes())
    finally:
        encoder.stdin.close()
    if encoder.wait() != 0:
        temporary.unlink(missing_ok=True)
        raise RuntimeError("FFmpeg could not encode the VOZUAL video.")
    temporary.replace(OUTPUT)

    manifest = {
        "assetId": "vozual-social-hook",
        "version": 1,
        "status": "draft-for-owner-review",
        "language": "es-CO",
        "hook": "¿Y si tus palabras pudieran verse?",
        "copy": [
            "¿Y si tus palabras pudieran verse?",
            "Dices: «Hola».",
            "Y también: «Gracias».",
            "Traductor de voz a Lengua de Señas Colombiana.",
            "Haz visible lo que dices.",
        ],
        "sourceAssets": [
            "assets/videos/hola.mp4",
            "assets/videos/gracias.mp4",
            "assets/images/vozual/vozual-app-icon.png",
            "assets/images/vozual/vozual-wordmark.png",
        ],
        "generator": "tools/create-vozual-hook-video.py",
        "format": {
            "container": "MP4",
            "videoCodec": "H.264",
            "width": WIDTH,
            "height": HEIGHT,
            "frameRate": FPS,
            "durationSeconds": DURATION,
            "audio": "none",
        },
        "file": {
            "name": OUTPUT.name,
            "bytes": OUTPUT.stat().st_size,
            "sha256": sha256(OUTPUT),
        },
    }
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Created {OUTPUT} ({OUTPUT.stat().st_size:,} bytes)")
    print(f"Manifest: {MANIFEST}")


if __name__ == "__main__":
    main()
