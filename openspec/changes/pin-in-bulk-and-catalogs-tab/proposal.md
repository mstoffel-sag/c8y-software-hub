# Proposal

## Why

Changing whether packages are pinned meant opening each package page. The UI also had several words for it:
Pinned, Follow, and Keep up to date automatically. Catalog subscriptions were in a panel that was easy to miss.

## What Changes

- **Pin** and **Unpin** for the selected packages on In this tenant.
- One wording everywhere: a package is Pinned or Not pinned; a row with both is Partly pinned.
- The Add to this tenant dialog asks whether to pin the packages, on by default. The default behavior stays the same.
- **Catalogs** is its own tab instead of a panel of Add from hub.

## Capabilities

### Modified Capabilities
- `hub-ui`: bulk pin and unpin, uniform wording, Catalogs tab.

## Impact

- UI only; the API keeps `mode: "pinned" | "follow"`.
- Builds on `simplify-hub-tabs`. Archive that one first.
