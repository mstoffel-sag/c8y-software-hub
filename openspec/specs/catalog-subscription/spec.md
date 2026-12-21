# catalog-subscription Specification

## Purpose
How a tenant subscribes to the catalogs offered to it, which makes their packages browsable without
importing anything.

## Requirements

### Requirement: Offered catalogs
`GET /catalogs?scope=offered` SHALL list the catalogs offered to the caller's tenant by every owner it
can see, each with `ownerTenant`, `packageCount`, `subscribed` and `subscriptionId`.

#### Scenario: Two owners
- **WHEN** tenant A1 under enterprise A lists offered catalogs in platform mode
- **THEN** each catalog carries `ownerTenant` `management` or `a`

### Requirement: Subscribe
`POST /subscriptions` with `{catalogId, ownerTenant}` SHALL create a `c8y_SoftwareHubSubscription`
object in the caller's tenant with `ownerTenant`, `catalogId`, `catalogName` and `subscribedAt`.
`ownerTenant` MAY be left out when the tenant can see only one owner. Subscribing twice SHALL return
the existing subscription. A subscription SHALL import nothing.

#### Scenario: Catalog not offered
- **WHEN** a tenant subscribes to a catalog that is not offered to it
- **THEN** the hub answers 404

#### Scenario: Owner left out with two owners visible
- **WHEN** tenant A1 sends `{catalogId}` without `ownerTenant` and can see two owners
- **THEN** the hub answers 400 asking for `ownerTenant`

#### Scenario: Subscribe twice
- **WHEN** a tenant subscribes to a catalog it already subscribed to
- **THEN** the hub returns the existing subscription and creates no second one

### Requirement: Unsubscribe
`DELETE /subscriptions/{id}` SHALL delete the subscription object. Packages already imported through
the catalog SHALL stay as they are.

#### Scenario: Unsubscribe with imports
- **WHEN** a tenant unsubscribes from a catalog it imported two packages from
- **THEN** both local packages stay in its repository

### Requirement: Subscriptions only count while offered
A subscription SHALL give access to a catalog's packages only while the catalog is still offered to the
tenant.

#### Scenario: Offer withdrawn
- **WHEN** the owner removes tenant A1 from a catalog's `offeredTo`
- **THEN** that catalog's packages no longer appear in A1's `GET /packages`
