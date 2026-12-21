# Proposal

## Why

Packages leave catalogs, and owners delete them. Since 0.3.0 a device downloads through the hub only
while the owner publishes the package in a catalog offered to its tenant, so withdrawing a package stops
its downloads at once, while the local item stays in the tenant's repository looking usable. Tenants
need to see that, and the hub needs a defined outcome.

## What Changes

- A local package whose source is withdrawn or deleted is marked deprecated in the API and UI.
- What happens to downloads and to the local items is decided (see design).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `package-import`: withdrawn sources are marked.

## Impact

- Code: `microservice/src/hub.ts` (status), possibly `binaries.ts` (access rule), UI Imported and Browse.
