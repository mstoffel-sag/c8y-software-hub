# Design

## Context

Today `binary-access` denies downloads once the package is no longer published in a catalog offered to
the tenant. `GET /imports` lists a package deleted at the owner without an update count.

## Open Questions

- When a package leaves a catalog or is deleted at the owner, keep the local items and mark them
  deprecated, or remove them from all tenants?
- Keep serving binaries already imported for a grace period, or stop at once as now?
