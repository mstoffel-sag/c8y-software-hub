# catalog-management Specification

## Purpose
How a catalog owner creates catalogs, decides who may subscribe, and publishes packages from its own
software and firmware repository into them.

## Requirements

### Requirement: Owner information
`GET /owner` SHALL return the mode, the caller's tenant, whether it owns catalogs (`owner`) and whether
it can see any owner's catalogs (`subscriber`). For an owner it SHALL also return the tenants it can
offer catalogs to, each with `hubSubscribed`. In enterprise mode these SHALL be the owner's direct
subtenants. In platform mode management SHALL get every other tenant and an enterprise its subtenants.

#### Scenario: Enterprise owner in platform mode
- **WHEN** enterprise A calls `GET /owner` in platform mode
- **THEN** it gets `owner: true`, `subscriber: true` and its subtenants

#### Scenario: Subtenant without the hub
- **WHEN** an owner lists offerable tenants and the hub is not subscribed to tenant A2
- **THEN** A2 is listed with `hubSubscribed: false`

### Requirement: Create, change and delete catalogs
An owner SHALL be able to create a catalog with `{name, description, offeredTo}`, where `offeredTo` is
`"all"` (the default) or a list of tenant ids, and change name, description and `offeredTo`. A catalog
SHALL be stored in the owner's inventory as type `c8y_SoftwareHubCatalog`. Deleting a catalog SHALL
remove it from every package published in it.

#### Scenario: Missing name
- **WHEN** an owner sends `POST /catalogs` without a name
- **THEN** the hub answers 400

#### Scenario: Invalid offeredTo
- **WHEN** `offeredTo` is neither `"all"` nor a list of tenant ids
- **THEN** the hub answers 400

#### Scenario: Delete a catalog with packages
- **WHEN** an owner deletes a catalog that two packages are published in
- **THEN** both packages no longer list that catalog in `c8y_SoftwareHubPublished`

### Requirement: Owned catalogs list
`GET /catalogs?scope=owned` SHALL list the owner's catalogs with `packageCount` and `subscribers`: the
tenants, among those that can see the owner's catalogs, that hold a subscription to the catalog.

#### Scenario: Subscriber count
- **WHEN** tenants A1 and A2 subscribed to catalog 42 of enterprise A
- **THEN** A's owned list shows catalog 42 with `subscribers: ["a1", "a2"]`

### Requirement: Publish and withdraw packages
An owner SHALL publish a software or firmware item from its own repository into one of its catalogs
with `PUT /catalogs/{id}/packages/{itemId}` and withdraw it with `DELETE`. The item SHALL record the
catalog ids in `c8y_SoftwareHubPublished`; one item MAY be in several catalogs. Items that are not
software or firmware SHALL be refused.

#### Scenario: Publish into a second catalog
- **WHEN** an item in catalog 42 is published into catalog 43
- **THEN** its `c8y_SoftwareHubPublished.catalogs` is `["42", "43"]`

### Requirement: No publishing of imported items
An item that was itself imported from the hub SHALL NOT be published in a catalog, because its
subscribers' download URLs would not resolve.

#### Scenario: Publish an imported item
- **WHEN** an owner publishes an item that carries `c8y_SoftwareHubSource`
- **THEN** the hub answers 400
