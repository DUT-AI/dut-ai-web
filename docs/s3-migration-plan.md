# Web storage migration

- [x] Inventory the current `dut-ai-manager-dev` source and web database references.
- [x] Route new image uploads to `web-clb-dev/ssd/` and documents to `web-clb-dev/hdd/`.
- [x] Serve private objects through stable application URLs with the existing visibility rules.
- [x] Copy source objects with a resumable script, preserving metadata and verifying SHA-256.
- [x] Back up configuration/database, update web URL references, and switch local configuration.
- [x] Verify upload, download, image rendering, deletion and database links with Docker.

The source bucket is shared with other applications. Preserve it and report remaining
external consumers before anyone considers deleting it. Never store credentials in Git.
