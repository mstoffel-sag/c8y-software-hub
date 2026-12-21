# Proposal

## Why

In platform mode an enterprise wants to hand its subtenants a vetted selection of management packages,
not the whole management catalog. Today the hub refuses to publish a package that was imported from the
hub, because the subtenants' download URLs would point at the enterprise's hub endpoint and fail.

## What Changes

- An enterprise can publish packages it imported from management catalogs into its own catalogs
  ("curated catalog").
- Only packages from management catalogs offered to all tenants can be curated; a catalog offered to
  listed tenants stays restricted to those tenants.
- A subtenant that imports a curated package records the enterprise as `ownerTenant`.
- Binary downloads follow `c8y_SoftwareHubSource` back through the enterprise to the original binary in
  management, so the binary is still stored once.
- If the enterprise follows the package, new management versions pass on to its subtenants that follow
  it too (needs [add-follow-sync](../add-follow-sync/)).

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `catalog-management`: imported packages can be published when their source allows it.
- `binary-access`: downloads of curated packages resolve to the original owner.

## Impact

- Code: `microservice/src/hub.ts` (publish check, URL for curated versions), `binaries.ts` (resolution
  through two owners), `model.ts`.
- Only platform mode; enterprise mode has a single owner.
