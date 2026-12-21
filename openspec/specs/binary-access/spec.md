# binary-access Specification

## Purpose
How devices get the binary of an imported version: through the hub in their own tenant, without
credentials for the owner tenant and without a copy of the binary.

## Requirements

### Requirement: Local version URL
An imported version's URL SHALL depend on where the owner stores the binary. A binary uploaded to the
owner tenant (`/inventory/binaries/{id}`) SHALL get
`https://<subscriber-domain>/service/software-hub/binaries/{sourceVersionId}`. An external URL (S3,
Artifactory, web server) SHALL be copied as is. An empty URL ("provided", the device resolves it) SHALL
stay empty.

#### Scenario: Uploaded binary
- **WHEN** a tenant imports a version whose URL is `https://owner/inventory/binaries/9`
- **THEN** the local URL is `https://<tenant-domain>/service/software-hub/binaries/<sourceVersionId>`

#### Scenario: External binary
- **WHEN** the source URL is `https://repo.example.com/a.deb`
- **THEN** the local URL is the same

### Requirement: Access check with the device's credentials
`GET /binaries/{sourceVersionId}` SHALL read the local version imported from that source version with
the caller's own credentials, so a device can only get binaries its tenant imported and can read.
Because a tenant admin can edit the local version, the hub SHALL also check that the owner it names is
an owner the caller's tenant can see, and that the source version belongs to a package the owner
publishes in a catalog offered to the caller's tenant. Otherwise it SHALL answer 404.

#### Scenario: Not imported
- **WHEN** a device asks for a version its tenant has not imported
- **THEN** the hub answers 404

#### Scenario: Forged owner
- **WHEN** a local version in tenant A1 names enterprise B as `ownerTenant`
- **THEN** the hub answers 404 and reads nothing at B

#### Scenario: Package withdrawn
- **WHEN** the owner withdraws the package from every catalog offered to the tenant
- **THEN** downloads of its versions answer 404

### Requirement: Streaming from the owner
For a binary uploaded to the owner, the hub SHALL fetch it with the owner's service user and stream it
to the device without buffering, passing on content type, length and disposition. For an external URL
it SHALL redirect with 302. For a version without a binary it SHALL answer 404.

#### Scenario: Large firmware image
- **WHEN** a device downloads a 2 GB firmware image
- **THEN** the hub streams it without holding it in memory

#### Scenario: Agent authentication
- **WHEN** a thin-edge.io device calls the URL in its install operation
- **THEN** it authenticates like any call to its own tenant's domain, with no change to the agent
