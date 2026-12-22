## ADDED Requirements

### Requirement: Followed packages sync
The hub SHALL create every new version the owner adds to a package in each tenant whose local item has
`mode: follow`, as long as that tenant is still subscribed to a catalog the package is in and the
catalog is still offered to it. The new local versions SHALL follow the same URL rules as a manual
import, and the job SHALL write with the tenant's service user. Pinned imports SHALL NOT change.

#### Scenario: New version, followed
- **WHEN** the owner adds version 1.3 to a package that tenant A1 follows
- **THEN** A1's repository gets version 1.3 within one sync interval, without a user action

#### Scenario: New version, pinned
- **WHEN** the owner adds version 1.3 to a package that tenant A2 imported as pinned
- **THEN** A2's repository is unchanged and Browse shows Update available

#### Scenario: Unsubscribed
- **WHEN** tenant A1 follows a package but has unsubscribed from its catalog
- **THEN** the new version is not created in A1

### Requirement: Sync interval
The hub SHALL run the sync over every tenant it is subscribed to, first one minute after startup and
then every `HUB_SYNC_INTERVAL_SECONDS` (default 300, at least 60). A pass SHALL NOT start while the
previous one runs.

#### Scenario: Slow pass
- **WHEN** a pass is still running at the next interval
- **THEN** the next pass is skipped

### Requirement: Removed versions stay removed
Removing a version from an import SHALL record its source id in `c8y_SoftwareHubSource.excluded`. The
sync SHALL NOT recreate excluded versions, they SHALL NOT count as available updates, and adding the
version again SHALL take it out of the list.

#### Scenario: Remove from a followed import
- **WHEN** a tenant removes version 1.2 from a followed import
- **THEN** later syncs don't recreate 1.2 and the package shows no update for it

### Requirement: Manual sync
`POST /imports/{localId}/sync` SHALL sync one import at once with the caller's credentials and return
the import with the versions it added.

#### Scenario: Sync now with nothing new
- **WHEN** a user presses Sync now and the owner has no new version
- **THEN** the item's `lastSync` is the time of that sync and the user sees that it is up to date

#### Scenario: Sync now without a subscription
- **WHEN** a user presses Sync now on a followed import after unsubscribing from every catalog it is in
- **THEN** nothing is added, the answer has `notSubscribed: true`, and the user is told to subscribe instead of "up to date"

#### Scenario: Sync now
- **WHEN** a user presses Sync now on a followed import with one new version at the owner
- **THEN** the version is created and the response lists it in `added`
