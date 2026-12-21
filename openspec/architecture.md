# Cumulocity software hub: architecture

The software hub lets a Cumulocity tenant pull single packages from shared catalogs into its own
software and firmware repository. A catalog is a named list of packages that its owner keeps in its
normal repository; it stores nothing itself. The management tenant and each enterprise tenant can run
any number of catalogs, and an enterprise can also run the hub on its own, without the management
tenant. A tenant subscribes to the catalogs offered to it and picks packages from them. Imported
packages install through the standard Device Management flows and device profiles. Binaries stay with
the catalog owner; the tenant stores only a link to them.

A tenant admin can:

- Subscribe to catalogs offered by the management tenant or by its own enterprise tenant
- Browse and search the packages of all subscribed catalogs, filtered by catalog, software type and
  device type
- Import one package, with all versions or chosen ones
- Follow a package, so new versions arrive automatically, or pin it to the versions picked
- See which local packages came from the hub, which have updates, and remove them

A management or enterprise admin can also create catalogs, publish packages from the tenant's own
repository into them, and choose which tenants may subscribe.

Requirements per capability are in [specs/](specs/); open work is in [changes/](changes/).

## Concepts

- **Catalog.** A named list of software and firmware packages, owned by the management tenant or an
  enterprise tenant. It stores no packages or binaries itself; it points to packages in the owner's
  normal software and firmware repository. An owner can run several catalogs, such as "Gateway base"
  and "Customer A approved", and one package can be in several.
- **Offered to.** Each catalog says which tenants may subscribe: all tenants below its owner, or a
  listed set of them. A management catalog can be offered to any tenant on the instance, including
  basic tenants directly under the management tenant; an enterprise catalog only to that enterprise's
  subtenants.
- **Curated catalog.** In platform mode, an enterprise can add packages it imported from management
  catalogs to its own catalogs, so its subtenants get a vetted selection. Only packages from management
  catalogs offered to all tenants can be curated; a catalog offered to listed tenants stays restricted
  to those tenants. Built in 0.4.0: [add-catalog-curation](changes/add-catalog-curation/).
- **Catalog subscription.** A tenant subscribes to one or more of the catalogs offered to it. This only
  makes their packages appear in the tenant's Browse view; it imports nothing.
- **Package selection.** A tenant imports packages one by one from its subscribed catalogs into its own
  software and firmware repository. Nothing arrives unless someone in that tenant picks it.
- **Follow or pin.** A followed package gets every new version the owner adds automatically. A pinned
  package keeps exactly the versions chosen, until someone adds more. A background sync adds new versions to followed packages every five minutes:
  [add-follow-sync](changes/add-follow-sync/).
- **Linked binary.** An imported version's URL points to the hub's download endpoint in the local
  tenant, not to a copy. Devices download through their own tenant with their usual credentials.
- **Hub deployment.** The hub runs in one of two modes: platform mode, hosted in the management tenant,
  or enterprise mode, hosted in one enterprise tenant for its own subtenants. Either way it is
  subscribed, as a normal application, to every tenant that owns or uses a catalog. That application
  subscription is plumbing: it neither subscribes to catalogs nor imports packages.

## Deployment modes

One hub microservice connects the catalog owners to the tenants that subscribe, and a UI plugin in each
tenant drives subscriptions and imports. The hub works in two modes, so an enterprise can run it on an
instance where it has no management access, such as a public cloud instance.

| | Platform mode | Enterprise mode |
| --- | --- | --- |
| Hub hosted in | Management tenant | One enterprise tenant |
| Catalog owners | Management tenant and enterprise tenants: tenants directly under management that may create subtenants (`allowCreateTenants`) | That enterprise tenant |
| Tenants that can subscribe | Any tenant on the instance, as offered, including basic tenants directly under the management tenant | That enterprise's subtenants |
| Who deploys it | Platform operator | Enterprise admin deploys it in the enterprise tenant and subscribes the subtenants; no management access needed |
| Tenant hierarchy read with | Management service user (whole tenant list, cached five minutes) | Enterprise service user, which sees only its own subtenants |

The code, API and UI are the same in both modes; the hub runs in platform mode when it is hosted in the
management tenant, and in enterprise mode anywhere else. The diagram shows platform mode. In enterprise
mode, the management tenant drops out and the hub runs in enterprise tenant A.

```mermaid
flowchart TB
  subgraph M["Management tenant"]
    GW["Gateway base<br/>catalog, offered to all tenants"]
    AN["Analytics<br/>catalog, offered to listed tenants"]
  end
  subgraph E["Enterprise tenant A"]
    CA["Customer A<br/>catalog, offered to A's subtenants"]
  end
  HUB["Software hub<br/>hosted in the management tenant,<br/>subscribed to every tenant using it"]
  B["Basic tenant B<br/>directly under management"]
  subgraph A1["Basic tenant A1 (subtenant of enterprise A)"]
    UI["Hub UI plugin<br/>subscribe to catalogs, browse and import"]
    REPO["Local repository<br/>imported packages with links to the hub"]
    DEV["Devices<br/>download through their own tenant"]
  end
  HUB -- read catalogs --> GW
  HUB -- read catalogs --> AN
  HUB -- read catalogs --> CA
  B -- subscribe, import --> HUB
  UI -- subscribe, import --> HUB
  HUB -- write versions --> REPO
  DEV -- download binary --> HUB
```

Enterprise A can also subscribe to and import from management catalogs, and curate them.

In platform mode, any tenant can subscribe to the management catalogs offered to it, whether it sits
under an enterprise (A1) or directly under the management tenant (B). A tenant under an enterprise
also sees that enterprise's catalogs, never those of another enterprise. Reads of a catalog and its
packages use the owner's service user. Writes in a tenant use the caller's own credentials; only the
follow job, which runs without a user, writes with that tenant's service user.

## Data model

The hub has no database of its own. All of its state lives as fragments on standard inventory objects,
so a tenant's repository stays readable with the usual tools and survives a hub redeploy.

| Object | Tenant | Type or fragment | Content |
| --- | --- | --- | --- |
| Catalog | Owner (management or enterprise) | type `c8y_SoftwareHubCatalog` | `name`, `description`, `offeredTo`: `all` or a list of tenant ids |
| Software or firmware item | Owner | `c8y_SoftwareHubPublished` | `catalogs`: ids of the catalogs it is published in |
| Catalog subscription | Subscriber | type `c8y_SoftwareHubSubscription` | `ownerTenant`, `catalogId`, `catalogName`, `subscribedAt` |
| Software or firmware item | Subscriber | `c8y_SoftwareHubSource` | `ownerTenant`, `catalogId`, `sourceId`, `mode` (`follow` or `pinned`), `importedAt`, `lastSync`, `merged`, `excluded` (source version ids removed on purpose), `deprecated` (source withdrawn) |
| Software or firmware version | Subscriber | `c8y_SoftwareHubSource` | `ownerTenant`, `sourceItemId`, `sourceId`, `sourceVersion`; firmware patches also keep `c8y_Patch.dependency` |
| Software or firmware version | Subscriber | `c8y_Software` / `c8y_Firmware` | `version` as at the owner, `url` set to the hub download endpoint |

A curated package is an item the enterprise imported itself. It carries both
`c8y_SoftwareHubSource` (where it came from) and `c8y_SoftwareHubPublished` (the enterprise catalogs
it is in). A subtenant that imports it records the enterprise as `ownerTenant`.

An item merged into an existing local item carries `merged: true` in its `c8y_SoftwareHubSource`, so
removing the import keeps the item. The local item copies name, description, `softwareType` and the
device type filter from the owner. A package that is in two subscribed catalogs is imported once;
`catalogId` records the one it was imported through. A local version example:

```json
{
  "type": "c8y_SoftwareBinary",
  "c8y_Software": {
    "version": "1.4.2",
    "url": "https://<tenant-domain>/service/software-hub/binaries/88231"
  },
  "c8y_SoftwareHubSource": {
    "ownerTenant": "management",
    "sourceItemId": "88200",
    "sourceId": "88231",
    "sourceVersion": "1.4.2"
  }
}
```

## Milestones

Five milestones, each usable on its own. No dates yet.

| # | Milestone | Status |
| --- | --- | --- |
| 1 | Hub core in enterprise mode: microservice in an enterprise tenant with one catalog, catalog subscription, pinned import and the binary endpoint. Tested end to end with one thin-edge.io device in a test subtenant, from import to a successful install. | Done |
| 2 | UI plugin: Catalogs, Browse, Package detail and Imported views in Device Management, a label on imported items in the repository, and My catalogs for the enterprise owner. | Done, live on sag-dach since 19 December 2026 |
| 3 | Platform mode and multiple catalogs: hub hosted in the management tenant, management and enterprise owners, several catalogs per owner, `offeredTo` checks against the tenant hierarchy, and My catalogs for the management tenant. | Built in 0.3.0 on 21 December 2026; not yet tested on a live management tenant |
| 4 | Follow: background sync of new versions into following tenants. | Built in 0.4.0; not yet verified end to end: [add-follow-sync](changes/add-follow-sync/) |
| 5 | Curation and firmware patches: curated enterprise catalogs, patch versions, and handling of withdrawn packages. | Built in 0.4.0; not yet verified end to end: [add-catalog-curation](changes/add-catalog-curation/), [add-firmware-patches](changes/add-firmware-patches/), [handle-withdrawn-packages](changes/handle-withdrawn-packages/) |

## Open questions

Decisions for milestones 4 and 5 are in each change's `design.md`. Still open:

- **Both modes on one instance.** Both hubs use `/service/software-hub`, so only one can be subscribed
  to a tenant. If management deploys a platform hub later, it takes over the enterprise's tenants and
  catalogs. Migrate the enterprise hub's data in place, or keep the enterprise on its own hub?
- **Name clashes across catalogs.** Decided for the local repository (see
  [package-import](specs/package-import/spec.md)). Still open: the same name in two subscribed catalogs.
- **Unsubscribe.** When a tenant unsubscribes from a catalog, keep its imported packages as pinned, or
  remove them? The hub currently keeps them unchanged.
- **Publishing from pipelines.** Besides the My catalogs view, do release pipelines publish through the
  hub API?
- **Device type filter.** Copy it as is, or let the tenant narrow it on import?
- **One binary per version.** A version has one URL, so a package built per CPU architecture (amd64,
  arm64, armhf) needs one item per architecture or a naming convention, and the device type filter
  can't tell them apart. Which one does the hub support?

Decided and kept for reference:

- **Who may own catalogs in platform mode.** The management tenant, and every tenant directly under it
  that may create subtenants (`allowCreateTenants`). The management admin does not enable owners one by
  one. (0.3.0)
- **Device read access.** Confirmed in milestone 1: a thin-edge.io device downloaded an imported binary
  through the hub with its own credentials.
