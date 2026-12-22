import importlib.util
import unittest
from pathlib import Path
from unittest.mock import MagicMock, patch

from app.core.storage import object_url, storage_key
from app.v1.media.service import MinioService

spec = importlib.util.spec_from_file_location(
    "migrate_s3", Path(__file__).parents[1] / "scripts/migrate_s3.py"
)
migration = importlib.util.module_from_spec(spec)
spec.loader.exec_module(migration)


class StorageTests(unittest.TestCase):
    def test_tiers_and_idempotence(self):
        for key, mime, expected in [
            ("events/photo.JPG", "image/jpeg", "ssd/events/photo.JPG"),
            ("projects/no-extension", "image/png", "ssd/projects/no-extension"),
            ("resumes/cv.pdf", "application/pdf", "hdd/resumes/cv.pdf"),
            (
                "homework-submissions/screenshot.png",
                "image/png",
                "hdd/homework-submissions/screenshot.png",
            ),
            ("uploads/video.mp4", "video/mp4", "hdd/uploads/video.mp4"),
            ("ssd/events/a.png", "image/png", "ssd/events/a.png"),
        ]:
            with self.subTest(key=key):
                self.assertEqual(storage_key(key, mime), expected)

    def test_invalid_keys(self):
        for key in [
            "../secret",
            "events/../a.png",
            "events//a.png",
            "events\\a.png",
            "events/\x00.png",
        ]:
            with self.assertRaises(ValueError):
                storage_key(key)

    def test_encoded_urls(self):
        self.assertEqual(
            object_url("ssd/blogs/a b#.png", "/api/storage"),
            "/api/storage/ssd/blogs/a%20b%23.png",
        )
        self.assertEqual(
            object_url("ssd/projects/images (3).jpeg", "/api/storage"),
            "/api/storage/ssd/projects/images%20%283%29.jpeg",
        )

    def test_backend_does_not_change_bucket_policies(self):
        with patch("app.v1.media.service.Minio") as client:
            service = MinioService()
            client.return_value.set_bucket_policy.assert_not_called()
            client.return_value.make_bucket.assert_not_called()
            url = service.upload_file(b"image", "events/photo.png", "image/png")
            self.assertEqual(url, "/api/storage/ssd/events/photo.png")
            self.assertEqual(
                client.return_value.put_object.call_args.kwargs["object_name"],
                "ssd/events/photo.png",
            )

    def test_url_rewrite_nested_arrays_and_markdown(self):
        mapping = {"https://old/bucket/photo.png": "/api/storage/ssd/photo.png"}
        value = {
            "images": ["https://old/bucket/photo.png,https://old/bucket/photo.png"],
            "md": "![x](https://old/bucket/photo.png)",
        }
        result = migration.replace_urls(value, mapping)
        self.assertEqual(
            result["images"], ["/api/storage/ssd/photo.png,/api/storage/ssd/photo.png"]
        )
        self.assertEqual(result["md"], "![x](/api/storage/ssd/photo.png)")
        self.assertEqual(
            migration.replace_urls("https://old/bucket/photo.png.other", mapping),
            "https://old/bucket/photo.png.other",
        )

    def test_conflicting_destination_is_never_overwritten(self):
        source, target = MagicMock(), MagicMock()
        item = MagicMock(object_name="events/photo.png", etag="original")
        with (
            patch.object(
                migration,
                "read_object",
                side_effect=[
                    ("source-sha", 5, {"content-type": "image/png"}),
                    ("different-sha", 5, {"content-type": "image/png"}),
                ],
            ),
            self.assertRaises(ValueError),
        ):
            migration.copy_object(source, target, "source", "target", item)
        target.put_object.assert_not_called()


if __name__ == "__main__":
    unittest.main()
