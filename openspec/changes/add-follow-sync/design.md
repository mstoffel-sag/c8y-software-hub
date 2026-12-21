# Design

## Context

Following tenants hold `c8y_SoftwareHubSource.mode: follow` on the local item. New versions appear at
the owner as child additions of the published item. A sync has to check, per following tenant, that the
catalog is still offered and subscribed, then create the missing versions as `createLocalVersions` does.

## Open Questions

- **Change detection.** Use Notifications 2.0 on owner tenants or poll every few minutes? Polling is
  simpler and enough if new versions don't need to arrive instantly.
- **Removed versions.** When the owner deletes a version, does the sync delete the local one too, or
  leave it?
