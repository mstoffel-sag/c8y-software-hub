# Proposal

## Why

A subscriber sees five tabs: Browse, Catalogs, Imported, Software and Firmware. An imported package shows
up in three of them, and each of those can remove it. The tabs follow how the data is stored, not what a
user wants to do.

## What Changes

- **In this tenant** replaces Imported, Software and Firmware: one list of all software and firmware, with
  a Needs attention filter. Packages are updated and removed here or on the package page.
- **Add from hub** replaces Browse and Catalogs. It hides packages the tenant has, only adds, and shows the
  catalog subscriptions in a panel above the list. After adding, In this tenant opens with the new packages.
- **Publish** is the new name of My catalogs.
- One Remove for every package. Items combined with hub versions keep their own versions unless the user
  ticks a box in the dialog.
- The package page also opens for packages the hub no longer shows the tenant (withdrawn, or in no
  subscribed catalog).
- Links to the old tabs redirect.

## Capabilities

### Modified Capabilities
- `hub-ui`: tabs by task instead of by data type.

## Impact

- UI only; the microservice API does not change.
- Supersedes the Software and Firmware tabs of `add-grouped-software-repository` and the bulk removal in
  Browse of `add-browse-bulk-import`. Archive those two first.
