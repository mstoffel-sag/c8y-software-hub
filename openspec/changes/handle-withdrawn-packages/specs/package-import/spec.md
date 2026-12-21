## ADDED Requirements

### Requirement: Withdrawn sources are marked
When the source of an imported package is no longer published in a catalog offered to the tenant, or
is deleted at the owner, `GET /imports` SHALL return `deprecated: true` and the Imported view SHALL tag
the package "Withdrawn by owner". The local item SHALL stay.

#### Scenario: Package withdrawn
- **WHEN** the owner withdraws a package from every catalog offered to tenant A1
- **THEN** A1's Imported view tags the package as withdrawn and the item stays in A1's repository

### Requirement: Withdrawn flag on the local item
The sync SHALL set `c8y_SoftwareHubSource.deprecated` on the local item when its source is withdrawn and
remove it when the source is offered again, writing only when the state changes.

#### Scenario: Offered again
- **WHEN** the owner publishes a withdrawn package again
- **THEN** the next sync removes `deprecated` from A1's local item
