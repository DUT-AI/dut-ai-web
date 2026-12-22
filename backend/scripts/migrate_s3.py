"""Copy an existing bucket, verify every object, then optionally rewrite web URLs.

Dry-run is the default. Credentials come only from dotenv files, never the report.
The source bucket and its policies are never modified.
"""

import argparse
import hashlib
import json
import re
import sys
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import UTC, datetime
from pathlib import Path
from tempfile import SpooledTemporaryFile
from urllib.parse import quote, urlsplit

import psycopg
import urllib3
from dotenv import dotenv_values
from minio import Minio
from minio.error import S3Error
from psycopg import sql
from psycopg.types.json import Jsonb

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.core.storage import object_url, storage_key


def make_client(config):
    endpoint = config["MINIO_ENDPOINT"]
    if "://" not in endpoint:
        secure = config.get("MINIO_SECURE", "true").lower() == "true"
        endpoint = f"{'https' if secure else 'http'}://{endpoint}"
    parsed = urlsplit(endpoint)
    client = Minio(
        parsed.netloc,
        access_key=config["MINIO_ACCESS_KEY"],
        secret_key=config["MINIO_SECRET_KEY"],
        secure=parsed.scheme == "https",
        region=config.get("MINIO_REGION", "us-east-1"),
        http_client=urllib3.PoolManager(
            timeout=urllib3.Timeout(connect=15, read=90),
            retries=urllib3.Retry(
                total=3, backoff_factor=0.8, status_forcelist=[429, 500, 502, 503, 504]
            ),
        ),
    )
    client.set_app_info("DUT-AI-Web-Migration", "1.0")
    return client


def read_object(client, bucket, key, output=None):
    response = client.get_object(bucket, key)
    digest = hashlib.sha256()
    size = 0
    try:
        for chunk in response.stream(1024 * 1024):
            digest.update(chunk)
            size += len(chunk)
            if output is not None:
                output.write(chunk)
        headers = {k.lower(): v for k, v in response.headers.items()}
        return digest.hexdigest(), size, headers
    finally:
        response.close()
        response.release_conn()


def preserved_metadata(headers):
    return {
        key: value
        for key, value in headers.items()
        if key.startswith("x-amz-meta-")
        or key
        in {
            "cache-control",
            "content-disposition",
            "content-encoding",
            "content-language",
            "expires",
        }
    }


def copy_object(source, target, source_bucket, target_bucket, item):
    with SpooledTemporaryFile(max_size=8 * 1024 * 1024) as body:
        digest, size, headers = read_object(
            source, source_bucket, item.object_name, body
        )
        content_type = headers.get("content-type", "application/octet-stream")
        key = storage_key(item.object_name, content_type)
        existing = None
        try:
            existing = read_object(target, target_bucket, key)
        except S3Error as exc:
            if exc.code not in {"NoSuchKey", "NoSuchObject", "NotFound"}:
                raise
        if existing is None:
            body.seek(0)
            target.put_object(
                target_bucket,
                key,
                body,
                size,
                content_type=content_type,
                metadata=preserved_metadata(headers),
            )
            existing = read_object(target, target_bucket, key)
            status = "copied"
        else:
            status = "already_verified"
        target_digest, target_size, target_headers = existing
        if (digest, size) != (target_digest, target_size):
            raise ValueError(
                f"Destination content differs; refusing to overwrite: {key}"
            )
        if content_type != target_headers.get("content-type") or preserved_metadata(
            headers
        ) != preserved_metadata(target_headers):
            raise ValueError(f"Destination metadata differs: {key}")
        return {
            "source_key": item.object_name,
            "key": key,
            "bytes": size,
            "sha256": digest,
            "content_type": content_type,
            "status": status,
            "source_etag": item.etag,
        }


def build_url_mapping(objects, source, target):
    endpoint = source["MINIO_ENDPOINT"].split("://")[-1].rstrip("/")
    bases = {f"http://{endpoint}", f"https://{endpoint}"}
    if source.get("MINIO_PUBLIC_URL"):
        bases.add(source["MINIO_PUBLIC_URL"].rstrip("/"))
    mapping = {}
    for item in objects:
        new_url = object_url(item["key"], target.get("MINIO_PROXY_URL", "/api/storage"))
        for base in bases:
            for key in {item["source_key"], quote(item["source_key"], safe="/")}:
                mapping[f"{base}/{source['MINIO_BUCKET_NAME']}/{key}"] = new_url
    return mapping


def replace_urls(value, mapping):
    if isinstance(value, str):
        for old, new in sorted(
            mapping.items(), key=lambda pair: len(pair[0]), reverse=True
        ):
            value = re.sub(
                re.escape(old) + r"""(?=$|[\s,"'<>)\]}?#])""",
                lambda _, replacement=new: replacement,
                value,
            )
        return value
    if isinstance(value, list):
        return [replace_urls(item, mapping) for item in value]
    if isinstance(value, dict):
        return {key: replace_urls(item, mapping) for key, item in value.items()}
    return value


def database_connection(config):
    return psycopg.connect(
        host=config["POSTGRES_HOST"],
        port=config.get("POSTGRES_PORT", "5432"),
        dbname=config["POSTGRES_DB"],
        user=config["POSTGRES_USER"],
        password=config["POSTGRES_PASSWORD"],
    )


def referenced_objects(items, source_config, target_config, database_config):
    texts = []
    with database_connection(database_config) as connection:  # noqa: SIM117 - separate transaction/cursor scopes
        with connection.cursor() as cursor:
            cursor.execute("""SELECT table_name, column_name FROM information_schema.columns
                WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'ARRAY', 'jsonb')""")
            for table, column in cursor.fetchall():
                cursor.execute(
                    sql.SQL("SELECT {}::text FROM {} WHERE {}::text LIKE %s").format(
                        sql.Identifier(column),
                        sql.Identifier(table),
                        sql.Identifier(column),
                    ),
                    ("%" + source_config["MINIO_BUCKET_NAME"] + "%",),
                )
                texts.extend(row[0] for row in cursor.fetchall())
    selected = []
    for item in items:
        mappings = build_url_mapping(
            [{"source_key": item.object_name, "key": storage_key(item.object_name)}],
            source_config,
            target_config,
        )
        if any(replace_urls(text, mappings) != text for text in texts):
            selected.append(item)
    return selected


def rewrite_database(config, mapping, output, apply):
    kwargs = {
        "host": config["POSTGRES_HOST"],
        "port": config.get("POSTGRES_PORT", "5432"),
        "dbname": config["POSTGRES_DB"],
        "user": config["POSTGRES_USER"],
        "password": config["POSTGRES_PASSWORD"],
    }
    changes = []
    with psycopg.connect(**kwargs) as connection:  # noqa: SIM117 - separate transaction/cursor scopes
        with connection.cursor() as cursor:
            cursor.execute("SET LOCAL lock_timeout = '5s'")
            cursor.execute("""SELECT table_name, column_name, data_type FROM information_schema.columns
                WHERE table_schema = 'public' AND data_type IN ('text', 'character varying', 'ARRAY', 'jsonb')""")
            columns = cursor.fetchall()
            for table, column, kind in columns:
                cursor.execute(
                    sql.SQL(
                        "SELECT ctid::text, {} FROM {} WHERE {}::text LIKE %s FOR UPDATE"
                    ).format(
                        sql.Identifier(column),
                        sql.Identifier(table),
                        sql.Identifier(column),
                    ),
                    (
                        "%"
                        + config["MINIO_ENDPOINT"].split("://")[-1].rstrip("/")
                        + "%",
                    ),
                )
                for row_id, before in cursor.fetchall():
                    after = replace_urls(before, mapping)
                    if before != after:
                        changes.append(
                            {
                                "table": table,
                                "column": column,
                                "row_id": row_id,
                                "kind": kind,
                                "before": before,
                                "after": after,
                            }
                        )
            # Persist the before-values before issuing any updates, even if the transaction fails.
            stamp = datetime.now(UTC).strftime("%Y%m%dT%H%M%S%fZ")
            write_json(output / f"database-before-{stamp}.json", changes)
            if apply:
                # Updating ctid changes it. Merge edits to the same row into one statement.
                rows = {}
                for change in changes:
                    rows.setdefault((change["table"], change["row_id"]), []).append(
                        change
                    )
                for (table, row_id), edits in rows.items():
                    assignments = sql.SQL(", ").join(
                        sql.SQL("{} = %s").format(sql.Identifier(e["column"]))
                        for e in edits
                    )
                    values = [
                        Jsonb(e["after"]) if e["kind"] == "jsonb" else e["after"]
                        for e in edits
                    ]
                    cursor.execute(
                        sql.SQL("UPDATE {} SET {} WHERE ctid = %s::tid").format(
                            sql.Identifier(table),
                            assignments,
                        ),
                        [*values, row_id],
                    )
                    if cursor.rowcount != 1:
                        raise RuntimeError(
                            "A web row changed during migration; transaction rolled back"
                        )
            else:
                connection.rollback()
    return [{k: change[k] for k in ("table", "column")} for change in changes]


def write_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_suffix(".tmp")
    temporary.write_text(
        json.dumps(value, indent=2, ensure_ascii=True), encoding="utf-8"
    )
    temporary.replace(path)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source-env", required=True)
    parser.add_argument("--target-env", required=True)
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--rewrite-database", action="store_true")
    parser.add_argument("--database-env")
    parser.add_argument(
        "--referenced-only",
        action="store_true",
        help="Only copy objects referenced by the web database",
    )
    parser.add_argument("--workers", type=int, default=4)
    parser.add_argument("--prefix", default="")
    parser.add_argument("--output", default="output/s3-migration")
    args = parser.parse_args()
    source_config = dotenv_values(args.source_env)
    target_config = dotenv_values(args.target_env)
    source, target = make_client(source_config), make_client(target_config)
    source_bucket, target_bucket = (
        source_config["MINIO_BUCKET_NAME"],
        target_config["MINIO_BUCKET_NAME"],
    )
    if (source_config["MINIO_ENDPOINT"].split("://")[-1], source_bucket) == (
        target_config["MINIO_ENDPOINT"].split("://")[-1],
        target_bucket,
    ):
        raise ValueError("Source and destination must differ")
    output = Path(args.output)
    output.mkdir(parents=True, exist_ok=True)
    items = [
        item
        for item in source.list_objects(
            source_bucket, prefix=args.prefix, recursive=True
        )
        if not item.is_dir
    ]
    if args.referenced_only:
        if not args.database_env:
            parser.error("--referenced-only requires --database-env")
        items = referenced_objects(
            items, source_config, target_config, dotenv_values(args.database_env)
        )
    report = {
        "source_bucket": source_bucket,
        "target_bucket": target_bucket,
        "started_at": datetime.now(UTC).isoformat(),
        "apply": args.apply,
        "count": len(items),
        "bytes": sum(item.size for item in items),
        "objects": [],
        "errors": [],
    }
    if not args.apply:
        report["objects"] = [
            {
                "source_key": item.object_name,
                "key": storage_key(item.object_name),
                "bytes": item.size,
            }
            for item in items
        ]
    else:
        with ThreadPoolExecutor(max_workers=max(1, min(args.workers, 8))) as executor:
            futures = {
                executor.submit(
                    copy_object, source, target, source_bucket, target_bucket, item
                ): item
                for item in items
            }
            for future in as_completed(futures):
                item = futures[future]
                try:
                    report["objects"].append(future.result())
                except Exception as exc:  # noqa: BLE001 - preserve a failure receipt for each object
                    # Avoid printing HTTP bodies or credentials in reports.
                    report["errors"].append(
                        {
                            "source_key": item.object_name,
                            "error_type": type(exc).__name__,
                        }
                    )
                completed = len(report["objects"]) + len(report["errors"])
                if completed % 10 == 0 or completed == len(items):
                    print(
                        f"Verified {len(report['objects'])}/{len(items)}, errors {len(report['errors'])}",
                        flush=True,
                    )
                    write_json(output / "migration-result.json", report)
        # Detect concurrent source writes before permitting a cutover.
        current = {
            o.object_name: (o.etag, o.size)
            for o in source.list_objects(
                source_bucket, prefix=args.prefix, recursive=True
            )
            if not o.is_dir
        }
        original = {o.object_name: (o.etag, o.size) for o in items}
        if args.referenced_only:
            current = {key: value for key, value in current.items() if key in original}
        if current != original:
            report["errors"].append({"error_type": "SourceChangedDuringMigration"})
    if not report["errors"]:
        mapping = build_url_mapping(report["objects"], source_config, target_config)
        write_json(output / "url-mapping.json", mapping)
        if args.rewrite_database:
            if not args.database_env:
                parser.error("--rewrite-database requires --database-env")
            db_config = {**source_config, **dotenv_values(args.database_env)}
            report["database_changes"] = rewrite_database(
                db_config, mapping, output, args.apply
            )
    report["finished_at"] = datetime.now(UTC).isoformat()
    write_json(
        output / ("migration-result.json" if args.apply else "dry-run.json"), report
    )
    print(
        json.dumps(
            {
                k: v
                for k, v in report.items()
                if k not in {"objects", "errors", "database_changes"}
            }
        )
    )
    if report["errors"]:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
