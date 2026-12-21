## REMOVED Requirements

### Requirement: No publishing of imported items
**Reason**: Replaced by curation, which resolves downloads through the enterprise.
**Migration**: None; the hub refused these calls, so no data exists.

## ADDED Requirements

### Requirement: Curated packages
In platform mode an enterprise owner SHALL be able to publish an item it imported from a management
catalog, if that catalog is offered to all tenants. An item imported from a catalog offered to listed
tenants, or any imported item in enterprise mode, SHALL be refused with 400.

#### Scenario: Curate a package from an open management catalog
- **WHEN** enterprise A publishes an item it imported from a management catalog offered to all tenants
- **THEN** the item is published in A's catalog

#### Scenario: Curate a package from a restricted management catalog
- **WHEN** enterprise A publishes an item it imported from a management catalog offered to listed tenants
- **THEN** the hub answers 400
