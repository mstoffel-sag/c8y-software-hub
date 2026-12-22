## ADDED Requirements

### Requirement: Pin and unpin several packages
In this tenant SHALL let the user pin or unpin the selected packages. Each action SHALL state how many packages
it changes and leave out local packages, withdrawn packages and packages already in that state. Unpin SHALL ask
for confirmation and say that missing versions are added. Packages that could not be changed SHALL stay selected
and be named with the reason.

#### Scenario: Mixed selection
- **WHEN** a user selects two pinned packages, one that is not pinned and one local package
- **THEN** Unpin offers to change two packages and Pin one

### Requirement: Wording for pinning
The UI SHALL call a package that keeps its versions Pinned, one that gets new versions automatically Not pinned,
and a row with both Partly pinned.

#### Scenario: Same words on every page
- **WHEN** a user looks at a package on In this tenant, on its package page and in the repository
- **THEN** all three show the same pin status

### Requirement: Catalogs tab
Tenants that can subscribe to catalogs SHALL have a Catalogs tab listing the catalogs offered to them, with
a switch to subscribe. When Add from hub has no packages, it SHALL link there.

#### Scenario: First visit
- **WHEN** a tenant without subscriptions opens Add from hub
- **THEN** the page has a Manage catalogs button that opens the tab
