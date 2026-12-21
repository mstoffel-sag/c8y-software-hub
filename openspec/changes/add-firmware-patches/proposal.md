# Proposal

## Why

Firmware items can carry patch versions (`c8y_Patch`) that depend on a base version. The hub skips them
today, so tenants that import firmware can't get patches through the hub.

## What Changes

- Package detail, import and Browse include firmware patch versions, each tied to its base version.
- Importing a patch requires its base version locally, or imports it with the patch.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `package-import`: firmware patch versions can be imported.

## Impact

- Code: `microservice/src/model.ts` (`isBaseVersion`), `hub.ts` (versions, import), UI package detail.
