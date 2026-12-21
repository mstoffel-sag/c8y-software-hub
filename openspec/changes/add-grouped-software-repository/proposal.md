# Proposal

## Why

A tenant that imports a thin-edge.io plugin catalog gets most plugins three times, once each for apt,
apk and rpm. Device Management's Software repository lists every item as its own row, so 35 plugins
take about 100 rows and the same name repeats down the list. Device Management offers no extension
point for that list's rows.

## What Changes

- Management > Software repository shows a grouped list from the hub plugin: one row per name, with
  one tag per software type, expandable into one row per item.
- The plugin swaps the component on Device Management's `software` route before each navigation,
  because Device Management keeps the first route registered for a path. Detail pages stay
  Device Management's. If the route is not found, the standard list shows.
- A Standard list button switches back, and a Grouped view button on the standard list returns. The
  choice is kept per browser.
- The grouped list keeps Add software (Device Management's own dialog), edit, delete and filters for
  name, description, software type and device type, and adds an origin filter and the hub marker.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `hub-ui`: the plugin takes over Management > Software repository with a grouped list.

## Impact

- UI only: `software-list.component.ts`, `software-list-takeover.ts`, `software-list-prefs.ts`,
  `repository-groups.ts` with unit tests, and a pass-through route in `index.ts`.
- Relies on Device Management internals: the `software` route path and `RepositoryService`,
  `AddSoftwareModalComponent` from the Web SDK. A Device Management update can bring the standard
  list back, but cannot break the page.
- The list loads all software items at once and filters in the browser; that holds for a few thousand
  items, not tens of thousands.
- Firmware repository is unchanged.
