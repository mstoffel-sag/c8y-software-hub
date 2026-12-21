# Design

## Context

`binary-access` denies downloads once the package is no longer published in a catalog offered to the
tenant.

## Decisions

- **Keep and mark.** Local items whose source is withdrawn or deleted stay in the tenant's repository.
  The hub marks them: `deprecated: true` in `GET /imports`, a "Withdrawn by owner" tag in the Imported
  view, and `c8y_SoftwareHubSource.deprecated` on the local item (written by the sync), which the
  repository marker shows in red.
- **No grace period.** Downloads stop at once, as `binary-access` already requires. A grace period would
  need the hub to remember what was once offered, and a tenant admin can forge local fragments.
- **Withdrawn means not offered, not unsubscribed.** A tenant that only unsubscribed from a catalog
  still offered to it keeps working imports.
