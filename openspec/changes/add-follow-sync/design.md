# Design

## Context

Following tenants hold `c8y_SoftwareHubSource.mode: follow` on the local item. New versions appear at
the owner as child additions of the published item. A sync has to check, per following tenant, that the
catalog is still offered and subscribed, then create the missing versions as a manual import does.

## Decisions

- **Polling, not Notifications 2.0.** `sync.ts` runs a pass over every tenant the hub runs in, first a
  minute after startup, then every `HUB_SYNC_INTERVAL_SECONDS` (default 300, at least 60). Passes never
  overlap. Simpler than a Notifications 2.0 subscription per owner, and new versions don't need to
  arrive instantly.
- **Service user per tenant.** The job runs without a user, so it writes with each tenant's service user
  and reads the tenant's domain from `/tenant/currentTenant` for the hub URLs.
- **Versions deleted at the owner stay.** The sync only adds; a local version whose source is gone stays
  until someone removes it.
- **Removed versions stay removed.** `removeVersions` records the source ids in
  `c8y_SoftwareHubSource.excluded`; follow skips them, and `addVersions` takes them out again. Excluded
  versions don't count as updates.
- **Merged items keep their own versions.** A new source version whose number the local item already
  has is skipped.
- **`lastSync` writes are throttled.** The sync writes the item when it added versions or the withdrawn
  flag changed, and otherwise refreshes `lastSync` of a followed import at most once an hour, to keep
  inventory churn low.
- **Manual sync.** `POST /imports/{localId}/sync` runs the same logic for one import with the caller's
  credentials; the Imported view has a Sync now button for followed imports. It always writes `lastSync`,
  and says when nothing was added because the tenant is not subscribed (`notSubscribed`).
