## ADDED Requirements

### Requirement: Followed packages sync
The hub SHALL create every new base version the owner adds to a package in each tenant whose local item
has `mode: follow`, as long as that tenant is still subscribed to a catalog the package is in and the
catalog is still offered to it. The new local versions SHALL follow the same URL rules as a manual
import, the job SHALL write with the tenant's service user, and it SHALL update `lastSync`. Pinned
imports SHALL NOT change.

#### Scenario: New version, followed
- **WHEN** the owner adds version 1.3 to a package that tenant A1 follows
- **THEN** A1's repository gets version 1.3 without a user action

#### Scenario: New version, pinned
- **WHEN** the owner adds version 1.3 to a package that tenant A2 imported as pinned
- **THEN** A2's repository is unchanged and Browse shows Update available

#### Scenario: Unsubscribed
- **WHEN** tenant A1 follows a package but has unsubscribed from its catalog
- **THEN** the new version is not created in A1
