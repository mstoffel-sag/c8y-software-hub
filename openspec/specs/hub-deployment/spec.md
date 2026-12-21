# hub-deployment Specification

## Purpose
How the hub microservice runs across tenants: its two modes, which tenants own catalogs, which
catalogs a tenant can see, and whose credentials each call uses.

## Requirements

### Requirement: Mode from the hosting tenant
The hub SHALL run in platform mode when it is hosted in the `management` tenant and in enterprise mode
in any other tenant. The code, API and UI SHALL be the same in both modes. `GET /health` and
`GET /owner` SHALL report the mode.

#### Scenario: Hosted in management
- **WHEN** the hub's bootstrap tenant is `management`
- **THEN** `GET /health` returns `mode: "platform"`

#### Scenario: Hosted in an enterprise tenant
- **WHEN** the hub's bootstrap tenant is `t12345`
- **THEN** `GET /health` returns `mode: "enterprise"` and `hostingTenant: "t12345"`

### Requirement: Application subscription is plumbing
The hub SHALL be deployed as one multi-tenant microservice served at `/service/software-hub` in every
tenant it is subscribed to. It SHALL obtain a service user per subscribed tenant from
`/application/currentApplication/subscriptions`. The application subscription SHALL NOT subscribe the
tenant to any catalog or import anything.

#### Scenario: Newly subscribed tenant
- **WHEN** the hub is subscribed to a tenant that was not in its cached subscription list
- **THEN** the hub reloads the list before failing a call that needs that tenant's service user

#### Scenario: Tenant without the hub
- **WHEN** a call needs the service user of a tenant the hub is not subscribed to
- **THEN** the hub answers 503

### Requirement: Catalog owners
In enterprise mode, the hosting tenant SHALL be the only catalog owner. In platform mode, the
management tenant and every tenant directly under management with `allowCreateTenants` SHALL own
catalogs. Owner-only calls by any other tenant SHALL be refused with 403.

#### Scenario: Enterprise tenant in platform mode
- **WHEN** a tenant directly under management with `allowCreateTenants: true` calls `GET /owner`
- **THEN** the response has `owner: true`

#### Scenario: Tenant that may not create subtenants
- **WHEN** a tenant directly under management with `allowCreateTenants: false` calls `POST /catalogs`
- **THEN** the hub answers 403

### Requirement: Catalog visibility follows the tenant hierarchy
A tenant SHALL see only the catalogs of owners above it. In enterprise mode, a direct subtenant of the
hosting tenant SHALL see the hosting tenant's catalogs. In platform mode, every tenant except management
SHALL see management's catalogs, and a tenant under an enterprise owner SHALL also see that
enterprise's catalogs, never another enterprise's. Owners the hub is not subscribed to SHALL be left
out. Of an owner's catalogs, a tenant SHALL see only those whose `offeredTo` is `all` or lists it.

#### Scenario: Subtenant of an enterprise in platform mode
- **WHEN** tenant A1 under enterprise A calls `GET /catalogs?scope=offered`
- **THEN** it gets management's and A's catalogs offered to it, and none of enterprise B's

#### Scenario: Basic tenant directly under management
- **WHEN** a basic tenant directly under management lists offered catalogs
- **THEN** it gets only management's catalogs offered to it

#### Scenario: Catalog offered to listed tenants
- **WHEN** a catalog has `offeredTo: ["a2"]` and tenant A1 lists offered catalogs
- **THEN** that catalog is not in the list

### Requirement: Tenant hierarchy source
In platform mode the hub SHALL read the whole tenant list with the management service user and cache it
for five minutes; a tenant listed without a parent SHALL count as directly under management. In
enterprise mode the hub SHALL read each tenant's parent with the hosting tenant's service user and
cache it for five minutes. The manifest SHALL request `ROLE_TENANT_MANAGEMENT_READ` for this.

#### Scenario: Tenant list read once
- **WHEN** several requests arrive within five minutes in platform mode
- **THEN** the hub reads `/tenant/tenants` once

### Requirement: Credentials per call
The hub SHALL define no roles of its own. Calls into the caller's tenant SHALL use the caller's own
credentials, so the standard inventory permissions decide. Reads at a catalog owner SHALL use that
owner's service user, and only after the hub has checked that the catalog is offered to the caller's
tenant. The hub SHALL keep no database; all state SHALL live as fragments on inventory objects.

#### Scenario: Import without inventory admin
- **WHEN** a user without `ROLE_INVENTORY_ADMIN` calls `POST /imports`
- **THEN** the platform refuses the write and the hub passes the error on

#### Scenario: Basic auth without tenant prefix
- **WHEN** the caller sends basic auth without a tenant prefix and the internal URL answers 401
- **THEN** the hub retries the call once against the public domain the request came in on
