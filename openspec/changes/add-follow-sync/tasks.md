# Tasks

## 1. Decide

- [x] 1.1 Change detection: polling every 5 minutes (`HUB_SYNC_INTERVAL_SECONDS`)
- [x] 1.2 Local versions the owner deleted stay; removed versions are excluded from follow

## 2. Hub

- [x] 2.1 Job that finds new versions per owner and published package (`sync.ts`, `syncImport`)
- [x] 2.2 Create missing local versions in following, still-subscribed tenants with their service user; update `lastSync`
- [x] 2.3 Manual `POST /imports/{localId}/sync`; Sync now in the Imported view
- [x] 2.4 Unit tests for the pure helpers (hub URLs, patches)
- [x] 2.5 Unit test for the version diff (`missing`, `excludedVersions` in `model.ts`)

## 3. Verify and document

- [ ] 3.1 End to end: owner adds a version, a following tenant gets it, a pinned one doesn't
- [x] 3.2 README status
- [ ] 3.3 Archive the change after 3.1
