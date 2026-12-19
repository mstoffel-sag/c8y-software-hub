# Cumulocity software hub

Lets subtenants subscribe to software and firmware catalogs of their enterprise tenant and import single
packages into their own repository. Binaries stay with the catalog owner; imported versions link to the
hub, which streams the binary to devices.

Design: [Cumulocity software hub: design](https://claude.ai/artifact/XkqMyiwMZtsCmksufgfc2q)

## Status: milestones 1 and 2, enterprise mode

- The microservice runs in an enterprise tenant, which is the only catalog owner.
- Catalogs, catalog subscriptions, pinned and follow imports (also merged into an existing item), binary download.
- UI plugin `software-hub-ui` for Device Management, under Management > Software hub:
  - Catalog owners get **My catalogs**: create, edit and delete catalogs, choose the subtenants they are
    offered to, publish packages, and see which tenants subscribed.
  - Subtenants get **Browse**, **Catalogs** and **Imported**. Imported items are labeled in the software
    and firmware repository.
- No background sync for followed packages yet (milestone 4), no platform mode yet (milestone 3).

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
| GET | `/owner` | Any | Whether this tenant owns catalogs; for the owner, its subtenants with a `hubSubscribed` flag |
| GET | `/catalogs?scope=owned` | Owner | Catalogs this tenant owns, with `packageCount` and `subscribers` (tenant ids) |
| POST | `/catalogs` | Owner | `{name, description, offeredTo: "all" \| [tenantIds]}` |
| PATCH / DELETE | `/catalogs/{id}` | Owner | Change or delete a catalog |
| PUT / DELETE | `/catalogs/{id}/packages/{itemId}` | Owner | Publish or withdraw a software/firmware item |
| GET | `/catalogs?scope=offered` | Subtenant | Catalogs offered to this tenant, with a subscribed flag |
| GET / POST | `/subscriptions` | Subtenant | `{catalogId}` |
| DELETE | `/subscriptions/{id}` | Subtenant | Unsubscribe (imports stay) |
| GET | `/packages?catalog=&kind=&softwareType=&deviceType=&q=` | Subtenant | Packages in subscribed catalogs |
| GET | `/packages/{ownerTenant}/{sourceId}` | Subtenant | Package detail with versions |
| GET / POST | `/imports` | Subtenant | `{sourceId, catalogId?, mode: "pinned" \| "follow", versions: "all" \| [ids]}` |
| GET / PATCH / DELETE | `/imports/{localId}` | Subtenant | `{mode?, addVersions?, removeVersions?}` |
| GET | `/binaries/{sourceVersionId}` | Devices | Streams the binary if this tenant imported the version |

## License

Apache License 2.0, see [LICENSE](LICENSE).
