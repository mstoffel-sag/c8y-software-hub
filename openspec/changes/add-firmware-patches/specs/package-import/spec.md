## ADDED Requirements

### Requirement: Firmware patch versions
For firmware packages, package detail and import SHALL include patch versions (`c8y_Patch`), each shown
with the base version it depends on. An imported patch SHALL keep its `c8y_Patch` dependency and get its
URL by the same rules as a base version.

#### Scenario: Import a patch
- **WHEN** a tenant imports firmware patch 1.0.1 of base version 1.0, which it has imported
- **THEN** its repository gets the patch under the local firmware item, depending on 1.0
