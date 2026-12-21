# hub-ui Specification

## Purpose
The Device Management plugin `software-hub-ui`: a Software hub entry under Management, next to the
software and firmware repositories, that drives catalogs, subscriptions and imports.

## Requirements

### Requirement: Views by role
The Software hub entry SHALL show My catalogs to catalog owners and Browse, Catalogs and Imported to
subscribers. A tenant that is both, an enterprise in platform mode, SHALL see all of them. A catalog
owner SHALL open on My catalogs, everyone else on Browse. If the hub is unreachable, the tenant SHALL be
treated as a subscriber that owns nothing.

#### Scenario: Management tenant in platform mode
- **WHEN** a management user opens Software hub
- **THEN** only My catalogs is shown

#### Scenario: Enterprise in platform mode
- **WHEN** an enterprise user opens Software hub in platform mode
- **THEN** My catalogs, Browse, Catalogs and Imported are shown, starting on My catalogs

### Requirement: Catalogs view
The Catalogs view SHALL list the catalogs offered to the tenant with owner, description, package count
and a Subscribe switch.

#### Scenario: Subscribe from the list
- **WHEN** a user turns on the Subscribe switch of a catalog
- **THEN** the tenant subscribes and the catalog's packages appear in Browse

### Requirement: Browse and package detail
Browse SHALL show a table of packages from subscribed catalogs with name, catalog, kind, software type,
device type filter, latest version and a status badge (Not imported, Imported, Update available), with
filters for catalog, kind, software type and device type and a search box. Package detail SHALL show
description, device type filter and a version list with checkboxes, a Follow / Pin switch and an Import
button; for an imported package the same view SHALL change the mode or add versions.

#### Scenario: Import from detail
- **WHEN** a user ticks two versions and presses Import
- **THEN** the package is imported with those versions and the badge shows Imported

### Requirement: Imported view
The Imported view SHALL list local packages from the hub with source catalog, mode, last sync and
pending updates, with actions to open the local repository entry, change mode and remove.

#### Scenario: Remove
- **WHEN** a user removes an imported package
- **THEN** it disappears from Imported and from the repository (or, if merged, loses only the hub versions)

### Requirement: My catalogs view
My catalogs SHALL let an owner create, edit and delete catalogs, choose who they are offered to (all,
or selected tenants marked when the hub is not subscribed there), add packages from the tenant's own
software and firmware repositories, and see how many tenants subscribe to each. In platform mode the
management tenant SHALL see "All tenants" and "Selected tenants" instead of "All subtenants" and
"Selected subtenants".

#### Scenario: Offer to a tenant without the hub
- **WHEN** an owner selects tenants to offer a catalog to
- **THEN** tenants the hub is not subscribed to show a "No hub" tag

### Requirement: Imported items in the standard repositories
Imported items SHALL keep showing in the standard software and firmware repositories, labeled as coming
from the hub, so device profiles and the install dialog work without changes.

#### Scenario: Install an imported package
- **WHEN** a user installs an imported package on a device from the standard install dialog
- **THEN** the device gets the hub URL and installs it
