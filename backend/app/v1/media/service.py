"""MinIO Storage Service for file uploads."""

from io import BytesIO
from typing import Optional

from minio import Minio
from minio.error import S3Error
from loguru import logger

from app.core.config import settings
from app.core.exceptions import AppUserError, ErrorCategory
import json


class MinioService:
    """Service for handling file uploads to MinIO storage."""

    # Allowed image extensions
    ALLOWED_IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".gif", ".webp", ".svg"}
    # Maximum file size in bytes (5MB for images)
    MAX_IMAGE_SIZE = 5 * 1024 * 1024
    # Prefix for project images
    PROJECTS_PREFIX = "projects"

    def __init__(self):
        self.client = Minio(
            endpoint=settings.MINIO_ENDPOINT,
            access_key=settings.MINIO_ACCESS_KEY,
            secret_key=settings.MINIO_SECRET_KEY,
            secure=settings.MINIO_SECURE,
        )
        logger.debug(
            f"MinIO client initialized with endpoint: {settings.MINIO_ENDPOINT}, bucket: {settings.MINIO_BUCKET_NAME}"
        )
        self.bucket_name = settings.MINIO_BUCKET_NAME
        self._ensure_bucket_exists()

    def _ensure_bucket_exists(self) -> None:
        """Create bucket if it doesn't exist and set public read policy."""
        try:
            if not self.client.bucket_exists(self.bucket_name):
                self.client.make_bucket(self.bucket_name)
                logger.info(f"Created MinIO bucket: {self.bucket_name}")

            # Set bucket policy for public read access
            policy = {
                "Version": "2012-10-17",
                "Statement": [
                    {
                        "Effect": "Allow",
                        "Principal": {"AWS": "*"},
                        "Action": ["s3:GetObject"],
                        "Resource": [f"arn:aws:s3:::{self.bucket_name}/*"],
                    }
                ],
            }

            self.client.set_bucket_policy(self.bucket_name, json.dumps(policy))
            logger.info(f"Set public read policy for bucket: {self.bucket_name}")
        except S3Error as e:
            logger.error(f"Failed to ensure bucket exists: {e}")
            raise

    def validate_image(self, filename: str, file_size: int) -> Optional[str]:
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
        try:
            data = BytesIO(file_data)
            self.client.put_object(
                bucket_name=self.bucket_name,
                object_name=filename,
                data=data,
                length=len(file_data),
                content_type=content_type,
            )
            logger.info(f"Uploaded file to MinIO: {filename}")
            return self.get_public_url(filename)
        except S3Error as e:
            logger.error(f"Failed to upload file to MinIO: {e}")
            raise AppUserError(
                "Không thể tải tệp lên lúc này. Vui lòng thử lại sau ít phút.",
                category=ErrorCategory.SERVICE_UNAVAILABLE,
            ) from e

    def get_public_url(self, filename: str) -> str:
        """Get the public URL for a file in MinIO."""
        protocol = "https" if settings.MINIO_SECURE else "http"
        return f"{protocol}://{settings.MINIO_ENDPOINT}/{self.bucket_name}/{filename}"

    def delete_file(self, filename: str) -> bool:
        """Delete a file from MinIO."""
        try:
            self.client.remove_object(self.bucket_name, filename)
            logger.info(f"Deleted file from MinIO: {filename}")
            return True
        except S3Error as e:
            logger.error(f"Failed to delete file from MinIO: {e}")
            return False
