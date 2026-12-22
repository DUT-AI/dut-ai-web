"""Object naming shared by uploads and the migration script."""

import mimetypes
from pathlib import PurePosixPath
from urllib.parse import quote

IMAGE_EXTENSIONS = {
    ".jpg",
    ".jpeg",
    ".png",
    ".gif",
    ".webp",
    ".avif",
    ".svg",
    ".ico",
    ".bmp",
}
ARCHIVE_FOLDERS = {
    "resumes",
    "homeworks",
    "homework-submissions",
    "duties",
    "meetings",
    "tts",
}


def storage_key(filename: str, content_type: str = "") -> str:
    parts = filename.split("/")
    if (
        any(part in {"", ".", ".."} for part in parts)
        or "\\" in filename
        or any(ord(c) < 32 or ord(c) == 127 for c in filename)
    ):
        raise ValueError("Invalid object key")
    if parts[0] in {"ssd", "hdd"}:
        return filename
    mime = content_type or mimetypes.guess_type(filename)[0] or ""
    is_image = (
        mime.startswith("image/")
        or PurePosixPath(filename).suffix.lower() in IMAGE_EXTENSIONS
    )
    tier = "ssd" if is_image and parts[0] not in ARCHIVE_FOLDERS else "hdd"
    return f"{tier}/{filename}"


def object_url(key: str, proxy_url: str) -> str:
    return f"{proxy_url.rstrip('/')}/{quote(key, safe='/')}"
