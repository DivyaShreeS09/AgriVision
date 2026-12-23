"""Validate owner-supplied field photos; never classify crop health."""

import hashlib
import struct
import warnings
import zlib
from threading import BoundedSemaphore

import rasterio
from rasterio.io import MemoryFile

MAX_BYTES = 1024 * 1024
SLOT = BoundedSemaphore(1)


class PhotoBusy(ValueError):
    pass


def inspect_photo(data: bytes, media_type: str):
    if not SLOT.acquire(blocking=False):
        raise PhotoBusy("Photo validation is busy; retry after the current upload.")
    try:
        return _inspect_photo(data, media_type)
    finally:
        SLOT.release()


def _inspect_photo(data: bytes, media_type: str):
    if not data or len(data) > MAX_BYTES:
        raise ValueError("Photo must be at most 1 MiB.")
    expected = (
        "PNG"
        if data.startswith(b"\x89PNG\r\n\x1a\n")
        else "JPEG"
        if data.startswith(b"\xff\xd8\xff")
        else None
    )
    if expected is None or media_type != {"PNG": "image/png", "JPEG": "image/jpeg"}[expected]:
        raise ValueError("Upload a PNG or JPEG photo with its correct media type.")
    if expected == "PNG":
        _validate_png(data)
    elif not data.endswith(b"\xff\xd9"):
        raise ValueError("JPEG photo is incomplete.")
    try:
        with warnings.catch_warnings():
            warnings.simplefilter("ignore", rasterio.errors.NotGeoreferencedWarning)
            with MemoryFile(data) as memory, memory.open() as image:
                if (
                    image.driver != expected
                    or image.width > 4096
                    or image.height > 4096
                    or image.width * image.height > 8_000_000
                    or image.count not in (1, 2, 3, 4)
                    or any(dtype != "uint8" for dtype in image.dtypes)
                ):
                    raise ValueError(
                        "Use an 8-bit photo with at most 8 million pixels and 4096 pixels per side."
                    )
                image.read()  # Decode all pixels; headers alone do not establish validity.
                return {
                    "status": "available",
                    "kind": "farmer_uploaded_photo",
                    "sha256": hashlib.sha256(data).hexdigest(),
                    "media_type": media_type,
                    "width": image.width,
                    "height": image.height,
                    "bytes": len(data),
                    "limitations": "Encoding and size validation only. No disease diagnosis, field validation or research consent is inferred.",
                }
    except ValueError:
        raise
    except Exception as exc:
        raise ValueError("Photo could not be decoded. No image has been saved.") from exc


def _validate_png(data):
    """GDAL can tolerate incomplete PNGs. Reject missing/corrupt chunks first."""
    offset = 8
    header = None
    encoded = []
    ended = False
    while offset + 12 <= len(data):
        size = struct.unpack(">I", data[offset : offset + 4])[0]
        tag = data[offset + 4 : offset + 8]
        if offset + 12 + size > len(data):
            raise ValueError("PNG chunk is incomplete.")
        chunk = data[offset + 8 : offset + 8 + size]
        crc = struct.unpack(">I", data[offset + 8 + size : offset + 12 + size])[0]
        if zlib.crc32(tag + chunk) & 0xFFFFFFFF != crc:
            raise ValueError("PNG checksum failed.")
        if header is None:
            if tag != b"IHDR" or size != 13:
                raise ValueError("PNG header is invalid.")
            header = struct.unpack(">IIBBBBB", chunk)
        elif tag == b"IHDR":
            raise ValueError("Duplicate PNG header.")
        if tag == b"IDAT":
            encoded.append(chunk)
        offset += 12 + size
        if tag == b"IEND":
            ended = size == 0 and offset == len(data)
            break
    if not ended or not encoded or header is None:
        raise ValueError("PNG photo is incomplete.")
    width, height, bits, color, compression, filtering, interlace = header
    channels = {0: 1, 2: 3, 3: 1, 4: 2, 6: 4}.get(color)
    if (
        not channels
        or bits not in (1, 2, 4, 8)
        or not width
        or not height
        or width > 4096
        or height > 4096
        or width * height > 8_000_000
        or compression
        or filtering
        or interlace not in (0, 1)
    ):
        raise ValueError("PNG dimensions or encoding are unsupported.")
    passes = (
        [(0, 0, 1, 1)]
        if not interlace
        else [
            (0, 0, 8, 8),
            (4, 0, 8, 8),
            (0, 4, 4, 8),
            (2, 0, 4, 4),
            (0, 2, 2, 4),
            (1, 0, 2, 2),
            (0, 1, 1, 2),
        ]
    )
    expected = 0
    for x, y, dx, dy in passes:
        w = max(0, (width - x + dx - 1) // dx)
        h = max(0, (height - y + dy - 1) // dy)
        if w and h:
            expected += ((w * bits * channels + 7) // 8 + 1) * h
    try:
        decoder = zlib.decompressobj()
        decoded = decoder.decompress(b"".join(encoded), expected + 1)
        if len(decoded) != expected or not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
            raise ValueError("PNG pixel stream is incomplete or oversized.")
    except zlib.error as exc:
        raise ValueError("PNG pixel stream is invalid.") from exc
