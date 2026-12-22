## ADDED Requirements

### Requirement: Tabs by task
Software hub SHALL show In this tenant to every tenant, Add from hub to tenants that can subscribe to
catalogs, and Publish to catalog owners. A tenant that only owns catalogs SHALL start on Publish, every
other tenant on In this tenant. Links to the earlier tabs SHALL open the tab that replaced them.

#### Scenario: Old bookmark
- **WHEN** a user opens the link to the former Imported tab
- **THEN** In this tenant opens, filtered to packages from the hub

### Requirement: In this tenant
In this tenant SHALL list the tenant's software and firmware in one list, one row per kind and name, with
type, device type, versions and hub status, and filters for text, kind, origin, software type and device
type. Needs attention SHALL show only packages with new versions at the owner or withdrawn by the owner,
with their number. When the hub isn't reachable, the list SHALL still show.

#### Scenario: New version of a pinned package
- **WHEN** the owner adds a version to a package the tenant pinned
- **THEN** Needs attention counts it and Review opens its package page

### Requirement: Remove
Packages SHALL be removed only from In this tenant, one or several at once, or from the package page, after a
confirmation. An item combined with hub versions SHALL keep its own versions unless the user chooses in the
dialog to delete everything.

#### Scenario: Mixed selection
- **WHEN** a user removes a hub package and a combined item without choosing to delete everything
- **THEN** the hub package is deleted and the combined item loses only its hub versions

### Requirement: Add from hub
Add from hub SHALL list packages from subscribed catalogs that the tenant doesn't have, and all of them on
request, and SHALL add the selected ones with all versions, pinned or kept up to date automatically. When
all were added, In this tenant SHALL open showing just those. Packages whose name the tenant already uses
SHALL be skipped and named. Catalog subscriptions SHALL be in a panel that opens by itself when there are no
packages to show.

#### Scenario: First visit
- **WHEN** a tenant without subscriptions opens Add from hub
- **THEN** the catalogs panel is open, and subscribing to a catalog shows its packages

### Requirement: Package page without the owner
The package page SHALL open for a package in this tenant that the hub no longer shows it, say why, list the
added versions, and offer Remove.

#### Scenario: Review a withdrawn package
- **WHEN** a user reviews a package its owner withdrew
- **THEN** the page says so and offers Remove

## REMOVED Requirements

### Requirement: Views by role
**Reason**: Replaced by Tabs by task.
**Migration**: Old links redirect.

### Requirement: Catalogs view
**Reason**: Now a panel of Add from hub.
**Migration**: Manage catalogs.

### Requirement: Imported view
**Reason**: Part of In this tenant.
**Migration**: Filter From hub.

### Requirement: Software and Firmware tabs
**Reason**: Part of In this tenant.
**Migration**: Filter by kind.

### Requirement: Bulk removal from Browse
**Reason**: Removal is on In this tenant.
**Migration**: Select rows there and press Remove selected.
