## ADDED Requirements

### Requirement: Withdrawn sources are marked
When the source of an imported package is no longer published in a catalog offered to the tenant, or
is deleted at the owner, `GET /imports` and the Imported view SHALL mark the package as deprecated.

#### Scenario: Package withdrawn
- **WHEN** the owner withdraws a package from every catalog offered to tenant A1
- **THEN** A1's Imported view shows the package as deprecated
