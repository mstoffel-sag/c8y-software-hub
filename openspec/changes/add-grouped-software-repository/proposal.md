# Proposal

## Why

A tenant that imports a thin-edge.io plugin catalog gets most plugins three times, once each for apt,
apk and rpm. Device Management's Software repository lists every item as its own row, so 35 plugins
take about 100 rows and the same name repeats down the list. It also can't show which items have new
versions in the hub.

0.4.2 answered this by swapping the component on Device Management's `software` route at runtime. That
is not a supported extension point, and it changes a standard page for every user of the tenant.

## What Changes

- Software hub gets two tabs, Software and Firmware, that list the tenant's own repository items: one
  row per name, one tag per software type (firmware: per device type), expandable into one row per item.
- Each row shows its hub status: follow or pinned, new versions, withdrawn by owner. Followed items have
  Sync now; items merged with hub versions can have only those removed.
- The lists keep Add software, Add firmware and Add firmware patch (Device Management's own dialogs),
  edit, delete and the filters.
- The package page gets Sync now for followed imports.
- The route swap, the Standard list button and the Grouped view button are removed. Management >
  Software repository and Firmware repository show Device Management's own pages.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `hub-ui`: Software and Firmware tabs with the grouped lists.

## Impact

- UI only: `repository-list.component.ts`, `repository-groups.ts` with unit tests, two routes and tabs.
- Uses `RepositoryService` and the add dialogs the Web SDK exports, and only supported hooks.
- Each list loads all items at once and filters in the browser; that holds for a few thousand items,
  not tens of thousands.
