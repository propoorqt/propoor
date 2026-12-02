# -*- coding: utf-8 -*-
"""Evidence photo/audio storage for household visits (ToR §4.2 "Quản lý hình ảnh/tệp đính kèm").
Files are kept outside static/ and served only through an authenticated, scope-checked endpoint
(main.py's /api/media/{id}/file) -- never through a public static mount -- so RBAC and commune
scoping still apply to photos, matching the project's "không để lộ dữ liệu hộ ... công khai" rule.

GPS/timestamp watermarking burns the text onto the image itself (not just EXIF/DB metadata), per
the ToR's literal "ghi tọa độ/ngày giờ lên ảnh"; it only runs when the caller passes coordinates,
i.e. when a field officer has confirmed and is submitting a GPS fix with the photo."""
import io
import os
import uuid
from datetime import datetime

from PIL import Image, ImageDraw, ImageFont

from paths import DATA_DIR

# MEDIA_DIR mirrors DATABASE_URL's override pattern so tests (and anyone running a second
# instance against a scratch DB) don't write uploads into the real app's storage directory.
UPLOAD_DIR = os.getenv("MEDIA_DIR", os.path.join(DATA_DIR, "media_uploads"))
os.makedirs(UPLOAD_DIR, exist_ok=True)

IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp"}
AUDIO_TYPES = {"audio/mpeg": ".mp3", "audio/mp4": ".m4a", "audio/webm": ".webm",
               "audio/ogg": ".ogg", "audio/wav": ".wav", "audio/x-wav": ".wav",
               # phone voice memos: browsers report .m4a/.aac under these names
               "audio/x-m4a": ".m4a", "audio/m4a": ".m4a", "audio/aac": ".aac"}
MAX_IMAGE_BYTES = 8 * 1024 * 1024
MAX_AUDIO_BYTES = 20 * 1024 * 1024

_FONT_CANDIDATES = [
    r"C:\Windows\Fonts\arial.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf",
]


def _load_font(size):
    for path in _FONT_CANDIDATES:
        if os.path.exists(path):
            try:
                return ImageFont.truetype(path, size)
            except OSError:
                continue
    try:
        return ImageFont.load_default(size=size)  # Pillow >= 10
    except TypeError:
        return ImageFont.load_default()


class MediaError(Exception):
    pass


def validate_upload(content_type: str, size: int, media_type: str):
    if media_type == "photo":
        if content_type not in IMAGE_TYPES:
            raise MediaError("Chỉ chấp nhận ảnh JPEG, PNG hoặc WEBP")
        if size > MAX_IMAGE_BYTES:
            raise MediaError(f"Ảnh vượt quá {MAX_IMAGE_BYTES // (1024 * 1024)} MB")
        return IMAGE_TYPES[content_type]
    if media_type == "audio":
        if content_type not in AUDIO_TYPES:
            raise MediaError("Chỉ chấp nhận âm thanh MP3, M4A, WEBM, OGG hoặc WAV")
        if size > MAX_AUDIO_BYTES:
            raise MediaError(f"Tệp ghi âm vượt quá {MAX_AUDIO_BYTES // (1024 * 1024)} MB")
        return AUDIO_TYPES[content_type]
    raise MediaError("media_type phải là photo hoặc audio")


def is_readable_image(data: bytes) -> bool:
    """The declared content type comes from the client, so check the bytes really are an image."""
    try:
        Image.open(io.BytesIO(data)).verify()
        return True
    except Exception:
        return False


def watermark_jpeg(data: bytes, lat: float, lng: float, when: datetime) -> bytes:
    """Burns a GPS + timestamp label onto the bottom-left corner of the image; returns re-encoded JPEG bytes."""
    img = Image.open(io.BytesIO(data))
    img = img.convert("RGB")
    try:
        from PIL import ImageOps
        img = ImageOps.exif_transpose(img)  # respect the camera's orientation tag before burning text in
    except Exception:
        pass

    label = f"{lat:.5f}°N, {lng:.5f}°E  •  {when.strftime('%Y-%m-%d %H:%M')}  •  MCNV PRO-POOR"
    draw = ImageDraw.Draw(img, "RGBA")
    font_size = max(14, img.width // 45)
    font = _load_font(font_size)
    pad = font_size // 2
    bbox = draw.textbbox((0, 0), label, font=font)
    tw, th = bbox[2] - bbox[0], bbox[3] - bbox[1]
    bar_h = th + pad * 2
    draw.rectangle([0, img.height - bar_h, img.width, img.height], fill=(0, 0, 0, 150))
    draw.text((pad, img.height - bar_h + pad - bbox[1]), label, font=font, fill=(255, 255, 255, 255))

    out = io.BytesIO()
    img.save(out, format="JPEG", quality=88)
    return out.getvalue()


def save_file(data: bytes, ext: str) -> str:
    """Writes data under a random filename (never derived from user input) and returns it."""
    name = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(UPLOAD_DIR, name), "wb") as f:
        f.write(data)
    return name


