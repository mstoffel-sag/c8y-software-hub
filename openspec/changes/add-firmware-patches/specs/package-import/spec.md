## ADDED Requirements

### Requirement: Firmware patch versions
For firmware packages, package detail, import, follow and the update count SHALL include patch versions
(`c8y_Patch`), each with the base version it depends on. An imported patch SHALL keep its `c8y_Patch`
dependency and get its URL by the same rules as a base version.

#### Scenario: Import a patch
- **WHEN** a tenant imports firmware patch 1.0.1 of base version 1.0, which it has imported
- **THEN** its repository gets the patch under the local firmware item, depending on 1.0

### Requirement: Patches bring their base version
When a chosen patch depends on a base version the tenant doesn't have, the import SHALL add that base
version, and SHALL create base versions before patches.

#### Scenario: Patch without its base
- **WHEN** a tenant imports only patch 1.0.1 and has no local version 1.0
- **THEN** both 1.0 and 1.0.1 are created
