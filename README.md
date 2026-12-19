# Cumulocity software hub

Lets subtenants subscribe to software and firmware catalogs of their enterprise tenant and import single
packages into their own repository. Binaries stay with the catalog owner; imported versions link to the
hub, which streams the binary to devices.

Design: [Cumulocity software hub: design](https://claude.ai/artifact/XkqMyiwMZtsCmksufgfc2q)

## Status: milestone 1, enterprise mode

- The microservice runs in an enterprise tenant, which is the only catalog owner.
- Catalogs, catalog subscriptions, pinned and follow imports, binary download.
- No background sync for followed packages yet (milestone 4), no UI plugin yet (milestone 2).

## Build

```bash
cd microservice
npm install
npm test
npm run package   # builds build/software-hub.zip (linux/amd64 image + cumulocity.json)
```

## API

Served at `/service/software-hub` in every subscribed tenant. Calls use the caller's own credentials, so
the standard inventory permissions apply.

| Method | Path | Who | Purpose |
| --- | --- | --- | --- |
| GET | `/catalogs?scope=owned` | Owner | Catalogs this tenant owns |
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
