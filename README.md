# Cumulocity software hub

Lets subtenants subscribe to software and firmware catalogs of their enterprise tenant and import single
packages into their own repository. Binaries stay with the catalog owner; imported versions link to the
hub, which streams the binary to devices.

Design and requirements live in [openspec/](openspec/) ([OpenSpec](https://github.com/Fission-AI/OpenSpec)):
[architecture.md](openspec/architecture.md) for the overview, data model, milestones and open questions,
`openspec/specs/` for requirements per capability, and `openspec/changes/` for open milestones.
Run `openspec list` and `openspec validate --all` to check them.

## Status: milestones 1 to 5 built

The hub picks its mode from the tenant it is deployed in:

- **Enterprise mode**, deployed in an enterprise tenant: that tenant is the only catalog owner and offers catalogs
  to its subtenants. No management access needed.
- **Platform mode**, deployed in `management`: management and every enterprise tenant (a tenant directly under
  management with `allowCreateTenants`) own catalogs. A tenant sees management's catalogs offered to it and, if
  it sits under an enterprise, that enterprise's catalogs, never another enterprise's. An enterprise both owns
  catalogs and subscribes to management's. Platform mode is built but not yet tested on a live instance.

In both modes:

- Catalogs, catalog subscriptions, pinned and unpinned imports (also merged into an existing item), binary download.
- UI plugin `software-hub-ui` for Device Management, under Management > Software hub:
  - Every tenant gets **In this tenant**: its software and firmware, local and from the hub, in one list with one
    row per name and one tag per software type. "Needs attention" shows packages with new versions or withdrawn by
    their owner. Packages are updated, pinned or unpinned, synced
    and removed here, one or several at once. Device Management's own pages stay as they are.
  - Subscribers get **Add from hub**: packages this tenant doesn't have yet, to add in bulk, pinned or not. **Catalogs**
    has the catalog subscriptions.
  - Catalog owners get **Publish**: create, edit and delete catalogs, choose the subtenants they are
    offered to, publish packages, and see which tenants subscribed.
  - Imported items are labeled in the software and firmware repository.
- A pinned package keeps its versions (`mode: "pinned"` in the API). One that isn't pinned (`"follow"`) gets new versions from a background sync every `HUB_SYNC_INTERVAL_SECONDS` (default 300);
  In this tenant and the package page have Sync now. Versions removed from an import stay removed.
- Curation (platform mode): an enterprise can publish packages it imported from a management catalog offered to
  all tenants; its subtenants' devices download through two hops to the binary in management.
- Firmware patches are offered and imported with their base version.
- Packages the owner withdraws stay in subscribers' repositories, marked "Withdrawn by owner"; devices can no
  longer download them through the hub.
- Milestones 4 and 5 are not yet verified end to end; their OpenSpec changes stay open until they are.

## Build

```bash
cd microservice
npm install
npm test
npm run package   # builds build/software-hub.zip (linux/amd64 image + cumulocity.json)

cd ../ui
npm install
npx ng build      # builds dist/ui.zip, the plugin
```

The plugin pins Angular to the version Device Management 1025.26.0 ships (22.3.3, also in `overrides`), so
the shared Angular modules match. Change both together when moving to a newer Web SDK.

## Release

`.github/workflows/release.yml` builds and tests both parts on every push to `master` and on pull requests.
Pushing a tag `vX.Y.Z` also creates a GitHub release with `software-hub-X.Y.Z.zip` (microservice) and
`software-hub-ui-X.Y.Z.zip` (plugin). The tag must match the version in `microservice/cumulocity.json`,
`microservice/package.json` and `ui/package.json`, so bump all three first:

```bash
git tag v0.2.1
git push origin v0.2.1
```

The workflow does not deploy to a tenant. Upload the zips with `c8y microservices create` and
`c8y ui plugins versions create`.

## API

Served at `/service/software-hub` in every subscribed tenant. Calls use the caller's own credentials, so
the standard inventory permissions apply.

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/owner` | Any | `mode`, whether this tenant owns catalogs (`owner`) and sees any (`subscriber`); for an owner, the tenants it can offer to, with a `hubSubscribed` flag |
| GET | `/catalogs?scope=owned` | Owner | Catalogs this tenant owns, with `packageCount` and `subscribers` (tenant ids) |
| POST | `/catalogs` | Owner | `{name, description, offeredTo: "all" \| [tenantIds]}` |
| PATCH / DELETE | `/catalogs/{id}` | Owner | Change or delete a catalog |
| PUT / DELETE | `/catalogs/{id}/packages/{itemId}` | Owner | Publish or withdraw a software/firmware item |
| GET | `/catalogs?scope=offered` | Subtenant | Catalogs offered to this tenant, with a subscribed flag |
| GET / POST | `/subscriptions` | Subtenant | `{catalogId, ownerTenant}`; `ownerTenant` may be left out when only one owner is visible |
| DELETE | `/subscriptions/{id}` | Subtenant | Unsubscribe (imports stay) |
| GET | `/packages?catalog=&kind=&softwareType=&deviceType=&q=` | Subtenant | Packages in subscribed catalogs |
| GET | `/packages/{ownerTenant}/{sourceId}` | Subtenant | Package detail with versions |
| GET / POST | `/imports` | Subtenant | `{sourceId, catalogId?, mode: "pinned" \| "follow", versions: "all" \| [ids]}` |
| GET / PATCH / DELETE | `/imports/{localId}` | Subtenant | `{mode?, addVersions?, removeVersions?}`; GET returns `deprecated` when the owner withdrew the package |
| POST | `/imports/{localId}/sync` | Subtenant | Sync one import now; returns the import, the versions `added`, and `notSubscribed` when follow can't add any |
| GET | `/binaries/{sourceVersionId}` | Devices | Streams the binary if this tenant imported the version and the owner still publishes it in a catalog offered to this tenant |

### Why the hub requests `ROLE_TENANT_MANAGEMENT_READ`

The application subscription decides which tenants can use the hub, but not which owner a tenant belongs to:
the subscription list doesn't say who subscribed a tenant. To check that a caller sits under a catalog's owner,
and to resolve `offeredTo: "all"`, the hub reads the tenant's `parent` from the tenant API. It also lists the
owner's subtenants, with domain and company, for the picker in My catalogs.

The role is read-only, and tenant reads are limited to a tenant's own subtree:

| Service user in | What the role lets it read |
| --- | --- |
| Management (platform mode) | All tenants, which management can read anyway |
| Enterprise tenant | Its own subtenants, which its admin can already see |
| Basic tenant | Nothing, as it has no subtenants |

`requiredRoles` gives the role to the hub's service user in every subscribed tenant, but only the hosting
tenant's service user calls the tenant API (`/tenant/tenants` and `/tenant/tenants/{id}`).

## License

Apache License 2.0, see [LICENSE](LICENSE).
