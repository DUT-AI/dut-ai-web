# Web CLB storage migration

The web application now uploads to `https://s3.dutai.io.vn`, bucket
`web-clb-dev`, using region `us-east-1`, path-style addressing and SigV4.
Credentials are server-only environment variables.

## Architecture

The existing upload API contracts and storage service entry points are retained.
Next.js storage permissions are queried in `features/storage/db/queries.ts`,
following the repository's feature-driven database colocation. The storage route
uses the existing authoritative SSO session helper; SDK calls stay in
`lib/minio.ts`. The shared Image component still wraps Next.js Image and retains
its props. Python object naming is shared by the current media service and the
migration script through `app/core/storage.py`.

No database schema, central Drizzle registry or SSO role definition was changed.
Browser database fixtures are tagged with `[E2E-TEST]` and cleaned up in the
smoke script's `finally` block.

## Storage layout

Images used by the website go to `ssd/<original-key>`. Documents, PDFs,
archives, audio and video go to `hdd/<original-key>`. Existing homework,
submission, meeting, duty, TTS and resume folders stay on HDD, including
images inside those archive folders. Already prefixed keys are preserved.

Both Next.js uploads (including blog/Notion assets and CVs) and FastAPI media
uploads use this layout. Upload responses contain stable `/api/storage/...`
URLs, rather than public bucket URLs or expiring signed URLs.

The bucket stays private. The application streams files using the SDK and
checks public website references or ownership before returning bytes. Private
CVs follow portfolio visibility; referencing another member's file does not
grant access. Responses support single byte ranges and HEAD. Stored files
are downloaded as attachments unless their content type is a supported image
or PDF. Private CV previews stay inside the application.

Managed images use the shared Image component without optimization so browser
cookies reach the storage route. Middleware rejects optimizer requests for
`/api/storage/` to prevent a previously public portfolio image from remaining
in the shared image cache after its visibility changes.

## Completed data transfer, 2026-12-22

| Source | Scope | Objects | Bytes | SSD | HDD |
| --- | --- | ---: | ---: | ---: | ---: |
| `dut-ai-manager-dev` | Entire currently configured bucket | 490 | 179,629,775 | 331 | 159 |
| `dut-ai-manager-prod` | Only objects referenced by the local web database | 26 | 51,347,520 | 26 | 0 |
| Total | | 516 | 230,977,295 | 357 | 159 |

Every object was read back from the destination and verified with SHA-256,
length and content type. Copying also verifies preserved user metadata and
cache/disposition/encoding/language headers. Existing destination objects with
different content or metadata cause an error instead of being overwritten.

Web database references in text, Markdown and arrays were updated in a
transaction after object verification. The local database contains no remaining
`minio.dutai.site` URL. Source objects and source bucket policies were not changed.

Local evidence is Git-ignored under `output/s3-migration/`:

- `migration-result.json`: the 490 dev objects and database changes.
- `prod-references/migration-result.json`: the 26 referenced prod objects.
- `final-verification.json`: the independent destination verification.
- `database-before-*.json`: original values for changed database cells.
- `browser-smoke.json`, `docker-smoke.log`, `cv-iframe-after-migration.png` and `projects-after-migration.png`:
  the Docker/Chromium check results.
- `completion-status.json`: final local Docker completion and fixture cleanup receipt.

Configuration copies and a PostgreSQL custom-format dump were saved in
`.agent/db-backups/web-s3-20261222T072148Z/` before cutover. They contain secrets
and must remain local. Root `.env` and `backend/.env` now use the new endpoint
and bucket. Docker images exclude dotenv files and backup/report directories;
Compose injects secrets only at runtime.

## Running the migration script

Use separate Git-ignored dotenv files for source and destination. Each needs
`MINIO_ENDPOINT`, `MINIO_ACCESS_KEY`, `MINIO_SECRET_KEY`, `MINIO_BUCKET_NAME`,
`MINIO_SECURE` and `MINIO_REGION`. The destination also uses
`MINIO_PROXY_URL=/api/storage`.

From the repository root, first inspect the plan:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/migrate_s3.py `
  --source-env .env.s3-source --target-env .env.s3-target
```

After backing up PostgreSQL, copy and update web references:

```powershell
backend/.venv/Scripts/python.exe backend/scripts/migrate_s3.py `
  --source-env .env.s3-source --target-env .env.s3-target `
  --apply --rewrite-database --database-env .env
```

For a shared source bucket, `--referenced-only --database-env .env` restricts
selection to objects currently referenced by this web database. Use a separate
`--output` directory for each source/run. Once URLs have been rewritten, those
objects are no longer selected by their old URLs; retain the successful report.

The script never deletes source data, creates buckets or changes bucket policies.
Failures prevent the database rewrite. Reruns before cutover verify and skip
identical destination objects. It checks source ETags/sizes again before allowing
the database update. Run during a window without application writes, and rerun
if the source changes. Other deployments need their own database backup and URL
rewrite; the local cutover does not update a production database automatically.

## Docker and validation

The local `.env` uses web port `3001`, backend port `8002`, PostgreSQL port
`5432`, and Redis host port `6382` to avoid the running Quiz stack.

```powershell
docker compose up -d --build
```

To repeat the browser/storage smoke test, run from `frontend/` after building:

```powershell
node --import tsx scripts/smoke-s3.mjs
```

It starts a separate frontend on port `3002` with a fixture identity provider,
while using the real Docker database and S3 destination. It verifies browser
uploads, public image rendering, private CV ownership/visibility, Range/HEAD,
backend uploads, migrated project detail images and managed image deletion. The test
removes its own temporary S3 objects, database rows and frontend container.
The main frontend continues to use the normal identity provider.

The final Docker build and all 8 Chromium checks passed on 2026-12-22, including
visual confirmation of the native PDF viewer and a migrated project image.
The frontend regression suite passed 88 tests; backend passed 14 tests and 6
subtests. Destination verification found exactly 516 objects and zero leftover
smoke objects or database fixtures. The existing `/projects` Coming Soon page
is preserved; the browser test uses `buildProjectPath` to visit a live detail page.

Focused TypeScript/ESLint checks, the frontend regression suite and backend
tests cover storage routing, URL encoding, access checks and migration conflicts.
The repository API heuristic also reports pre-existing wrapper files and
generated `.next` files; those findings are unrelated to the storage routes.
The Docker build's existing RSS generation cannot fetch a running application
during image construction and emits a warning; the production build succeeds.

## Source removal and rollback

Both source buckets are shared with other applications. This migration does not
make it safe to delete either complete source bucket or the old MinIO service.
Confirm all other consumers and deployments separately before source removal.

To roll back this local cutover, stop the web services, restore the database dump
and the matching backed-up dotenv files, then start the previous application
version. Restore database and configuration together. Keep the destination files
until the rollback decision is settled.
