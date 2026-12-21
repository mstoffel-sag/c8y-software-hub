## ADDED Requirements

### Requirement: One Browse row per package name
Browse SHALL show packages of the same owner, kind and name in one row, with one tag per software type
that links to that package, and SHALL let the user expand the row into one sub-row per software type.
Filters SHALL apply to single packages, so a software type filter leaves only that type in each row.

#### Scenario: One plugin for three package managers
- **WHEN** a catalog has tedge-command-plugin for apt, apk and rpm
- **THEN** Browse shows one row for it with the tags apk, apt and rpm

#### Scenario: Software type filter
- **WHEN** a user filters Browse on apk
- **THEN** each row shows only its apk package

### Requirement: Row status
A row's status SHALL be Update available when any of its packages has one, Imported when all are
imported, Partly imported when some are, and Not imported otherwise.

#### Scenario: Partly imported
- **WHEN** a tenant imported the apt package of a plugin but not the apk and rpm ones
- **THEN** the plugin's row shows Partly imported

### Requirement: Bulk import from Browse
Browse SHALL let a user select packages by row, by sub-row or all shown at once, and import the selected
packages that are not imported with Import selected, each with all its versions and the chosen mode, Pin
or Follow. Selected packages that are already imported SHALL be left out of the import. A package whose name already exists in the tenant's
repository SHALL be skipped and reported, not merged. Browse SHALL then report how many packages it
imported and name those it skipped or could not import.

#### Scenario: Import a whole catalog
- **WHEN** a user filters on a catalog, selects all and presses Import selected
- **THEN** every package of the catalog that was not imported is imported with all its versions

#### Scenario: Mixed selection
- **WHEN** a user selects two imported packages and one that is not imported
- **THEN** Import selected counts 1 and Remove selected counts 2

#### Scenario: Name clash
- **WHEN** a selected package has the same name and type as an item the tenant made itself
- **THEN** that package is skipped and named in a warning, and the others are imported

### Requirement: Bulk removal from Browse
Browse SHALL remove the imports of the selected packages that have a local item with Remove selected,
after a confirmation, as Remove on the Imported tab does: hub items are deleted with their versions, and
merged items keep their own versions. Browse SHALL then report how many it removed and name those it
could not remove.

#### Scenario: Remove a catalog's imports
- **WHEN** a user filters on a catalog, selects all, presses Remove selected and confirms
- **THEN** every imported package of the catalog is removed from the tenant's repository
