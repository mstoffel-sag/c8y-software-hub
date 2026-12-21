# Tasks

## 1. UI

- [x] 1.1 Group packages by owner, kind and name (`browse-groups.ts`), with group status
- [x] 1.2 Browse: one row per group, software type tags, expandable sub-rows
- [x] 1.3 Partly imported in the status badge
- [x] 1.4 Checkboxes per row, sub-row and header; Pin / Follow; Import selected with limited concurrency
- [x] 1.5 Unit tests for grouping, group status, import catalog and the concurrency helper, bulk action rules
- [x] 1.6 Imported packages are selectable too; Remove selected removes their imports

## 2. Verify and release

- [ ] 2.1 In a subscriber tenant: import the ThinEdge catalog in one go
- [ ] 2.2 Bump the version in microservice/cumulocity.json, microservice/package.json and ui/package.json
- [ ] 2.3 Deploy the UI and bump the plugin version pinned in the Device Management app
- [ ] 2.4 Archive the change after 2.1
