## ADDED Requirements

### Requirement: Curated binaries resolve to the original
For a version imported from a curated package, the hub SHALL follow `c8y_SoftwareHubSource` back
through the enterprise to the original version in management and stream that binary, so the binary is
stored once.

#### Scenario: Subtenant device downloads a curated package
- **WHEN** a device in tenant A1 downloads a version A1 imported from enterprise A's curated catalog
- **THEN** the hub streams the binary stored in the management tenant
