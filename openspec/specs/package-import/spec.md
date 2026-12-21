# package-import Specification

## Purpose
How a tenant browses the packages of its subscribed catalogs and imports single packages, with all or
chosen versions, into its own software and firmware repository.

## Requirements

### Requirement: Browse packages
`GET /packages` SHALL list the packages published in the caller's subscribed catalogs, across all
owners, each with `ownerTenant`, `sourceId`, kind, name, software type, device type, its subscribed
catalogs, `versionCount`, `latestVersion` (natural order) and a local `status` of `not_imported`,
`imported` or `update_available`. It SHALL filter by `catalog`, `kind`, `softwareType`, `deviceType`
and a text query `q` on name and description. Only base versions count.

#### Scenario: Update available
- **WHEN** a tenant imported versions 1.0 and 1.1 and the owner has added 1.2
- **THEN** the package's status is `update_available`

#### Scenario: Text filter
- **WHEN** a tenant calls `GET /packages?q=modbus`
- **THEN** only packages with "modbus" in name or description, any case, are listed

### Requirement: Package detail
`GET /packages/{ownerTenant}/{sourceId}` SHALL return the package with its versions, each with its
source id, version, whether it is imported, and how devices get the binary: `hub`, `external` or
`provided`. A package that is not in a subscribed catalog of that owner SHALL answer 404.

#### Scenario: Package of an unseen owner
- **WHEN** tenant A1 asks for a package of enterprise B
- **THEN** the hub answers 404

### Requirement: Import a package
`POST /imports` with `{ownerTenant, sourceId, catalogId?, mode, versions}` SHALL create a local item
with name, description, `softwareType` and device type filter copied from the owner, and one local
version per chosen version (`versions`: `"all"` or a list of source version ids). Item and versions
SHALL carry `c8y_SoftwareHubSource` as described in architecture.md. `mode` SHALL be `pinned` (the
default) or `follow`. `ownerTenant` MAY be left out when only one owner is visible. A package SHALL be
imported at most once per tenant.

#### Scenario: Import chosen versions
- **WHEN** a tenant imports a package with `versions: ["88231"]`
- **THEN** its repository gets the item and that one version, with a URL that points to the hub

#### Scenario: Import twice
- **WHEN** a tenant imports a package it has already imported
- **THEN** the hub answers 409 and points to `PATCH /imports/{localId}`

#### Scenario: Unknown version
- **WHEN** `versions` lists an id that is not a base version of the package
- **THEN** the hub answers 400

### Requirement: Name clash with a local item
When the tenant already has an item of the same type and name that did not come from the hub, an
import SHALL be refused with 409 unless the caller sends `merge: true`. A merge SHALL link the existing
item to the source (`merged: true`) and add the hub versions next to its own; a version number the item
already has SHALL be skipped and reported in `skippedVersions`.

#### Scenario: Merge
- **WHEN** a tenant imports "edge-agent" with `merge: true` and has a local "edge-agent" with version 1.0
- **THEN** the hub links the local item, adds the other versions and reports 1.0 as skipped

### Requirement: Change and remove an import
`PATCH /imports/{localId}` SHALL switch `mode`, add versions (`addVersions`) and remove versions
(`removeVersions`), and update `lastSync`. `DELETE /imports/{localId}` SHALL delete the hub versions;
it SHALL delete the item unless it was merged, in which case it SHALL only remove the link and keep the
item with its own versions.

#### Scenario: Remove a merged import
- **WHEN** a tenant removes a merged import
- **THEN** the hub versions are deleted and the item stays without `c8y_SoftwareHubSource`

### Requirement: Imported list
`GET /imports` SHALL list the caller's local packages from the hub with source catalog, mode,
import and sync times, local versions, and the number of source versions not yet imported. A package
deleted at its owner SHALL still be listed, without an update count.

#### Scenario: Source deleted
- **WHEN** the owner deletes a package a tenant imported
- **THEN** `GET /imports` still lists it, with no `updatesAvailable`
