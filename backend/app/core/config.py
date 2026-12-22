from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    POSTGRES_USER: str
    POSTGRES_PASSWORD: str
    POSTGRES_DB: str
    POSTGRES_HOST: str
    POSTGRES_PORT: str = "5432"

    # Admin
    ADMIN_USERNAME: str = ""
    ADMIN_PASSWORD: str = ""
    SECRET_KEY: str = ""

    # External API
    DUT_MANAGER_API_KEY: str = ""

    # MinIO
    MINIO_ENDPOINT: str = "https://s3.dutai.io.vn"
    MINIO_ACCESS_KEY: str = ""
    MINIO_SECRET_KEY: str = ""
    MINIO_BUCKET_NAME: str = "web-clb-dev"
    MINIO_SECURE: bool = True
    MINIO_REGION: str = "us-east-1"
    MINIO_PUBLIC_URL: str = "https://s3.dutai.io.vn"
    MINIO_PROXY_URL: str = "/api/storage"

    @property
    def DATABASE_URL(self) -> str:
        return (
            f"postgresql+psycopg://{self.POSTGRES_USER}:{self.POSTGRES_PASSWORD}"
            f"@{self.POSTGRES_HOST}:{self.POSTGRES_PORT}/{self.POSTGRES_DB}"
        )

    model_config = SettingsConfigDict(
        env_file=Path(__file__).parent.parent.parent.parent / ".env",
        extra="ignore",
    )


settings = Settings()
