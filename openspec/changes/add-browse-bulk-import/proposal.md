# Proposal

## Why

A catalog of thin-edge.io plugins holds about 35 plugins, most of them three times: once each for
apt, apk and rpm. Browse lists each one as its own row, and a subscriber has to open every package and
import it on its own, close to 100 round trips to take the whole catalog.

## What Changes

- Browse shows one row per owner, kind and name, with one tag per software type. A row with more than
  one software type can be expanded into one sub-row per type.
- The status of a row sums up its types; a new Partly imported state covers rows where only some types
  are imported.
- Rows and sub-rows get checkboxes, and the header selects every shown package. Import selected acts on
  the selected packages that are not imported, Remove selected on those that are.
- Import selected imports every selected package with all its versions, pinned or followed, a few at a
  time, and reports what it imported, skipped and could not import.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `hub-ui`: Browse groups packages by name and imports several packages at once.

## Impact

- UI only: `browse.component.ts`, a new `browse-groups.ts` with its unit tests, and the status badge.
- No API change: the bulk import is a series of `POST /imports` calls with `versions: "all"`.
- A package whose name already exists locally is skipped, not merged; merging stays a decision taken
  on the package detail page.
