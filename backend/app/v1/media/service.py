"""MinIO Storage Service for file uploads."""

from io import BytesIO
from urllib.parse import urlsplit

import urllib3
from loguru import logger
from minio import Minio
from minio.error import S3Error

from app.core.config import settings
from app.core.exceptions import AppUserError, ErrorCategory
from app.core.storage import object_url, storage_key


class MinioService:
    """Service for handling file uploads to MinIO storage."""

    # Allowed image extensions
    ALLOWED_IMAGE_EXTENSIONS = frozenset(
        {".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"}
    )
    # Maximum file size in bytes (5MB for images)
    MAX_IMAGE_SIZE = 5 * 1024 * 1024
    # Prefix for project images
    PROJECTS_PREFIX = "projects"

    def __init__(self):
        endpoint = urlsplit(
            settings.MINIO_ENDPOINT
            if "://" in settings.MINIO_ENDPOINT
            else f"{'https' if settings.MINIO_SECURE else 'http'}://{settings.MINIO_ENDPOINT}"
        )
        self.client = Minio(
            endpoint=endpoint.netloc,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=endpoint.scheme == "https",
            region=settings.MINIO_REGION,
            http_client=urllib3.PoolManager(
                timeout=urllib3.Timeout(connect=10, read=60),
                retries=urllib3.Retry(
                    total=3,
                    backoff_factor=0.5,
                    status_forcelist=[429, 500, 502, 503, 504],
                ),
            ),
        )
        self.client.set_app_info("DUT-AI-Web", "1.0")
        logger.debug(
            f"MinIO client initialized with endpoint: {settings.MINIO_ENDPOINT}, bucket: {settings.MINIO_BUCKET_NAME}"
        )
        self.bucket_name = settings.MINIO_BUCKET_NAME

    def validate_image(self, filename: str, file_size: int) -> str | None:
        """Validate image file. Returns error message if invalid, None if valid."""
        filename_lower = filename.lower()
        is_valid = any(
            filename_lower.endswith(ext) for ext in self.ALLOWED_IMAGE_EXTENSIONS
        )
        if not is_valid:
            return (
                "Định dạng tệp chưa được hỗ trợ. Chỉ chấp nhận: "
                f"{', '.join(self.ALLOWED_IMAGE_EXTENSIONS)}"
            )

        if file_size > self.MAX_IMAGE_SIZE:
            max_mb = self.MAX_IMAGE_SIZE / (1024 * 1024)
            return f"Tệp quá lớn. Giới hạn tối đa: {max_mb:.0f}MB"

        return None

    def upload_file(
        self,
        file_data: bytes,
        filename: str,
        content_type: str = "application/octet-stream",
    ) -> str:
        """Upload file to MinIO and return the public URL."""
        key = storage_key(filename, content_type)
        try:
            data = BytesIO(file_data)
            self.client.put_object(
                bucket_name=self.bucket_name,
                object_name=key,
                data=data,
                length=len(file_data),
                content_type=content_type,
            )
            logger.info(f"Uploaded file to MinIO: {filename}")
            return self.get_public_url(key)
        except S3Error as e:
            logger.error(f"Failed to upload file to MinIO: {e}")
            raise AppUserError(
                "Không thể tải tệp lên lúc này. Vui lòng thử lại sau ít phút.",
                category=ErrorCategory.SERVICE_UNAVAILABLE,
            ) from e

    def get_public_url(self, filename: str) -> str:
        """Get the public URL for a file in MinIO."""
        return object_url(storage_key(filename), settings.MINIO_PROXY_URL)

    def delete_file(self, filename: str) -> bool:
        """Delete a file from MinIO."""
        try:
            self.client.remove_object(self.bucket_name, storage_key(filename))
            logger.info(f"Deleted file from MinIO: {filename}")
            return True
        except S3Error as e:
            logger.error(f"Failed to delete file from MinIO: {e}")
            return False
