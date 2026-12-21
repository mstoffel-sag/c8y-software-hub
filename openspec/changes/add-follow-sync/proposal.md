# Proposal

## Why

Imports can already be set to `follow`, and Browse shows Update available, but nothing arrives on its
own: a tenant admin still has to add each new version by hand. Milestone 4 makes follow mean what the
concept promises.

## What Changes

- A background job in the hub watches every catalog owner for new base versions of published packages.
- For each tenant whose local item has `mode: follow` and that is still subscribed to the catalog the
  package is in, it creates the new local versions, with the same URL rules as a manual import, and
  updates `lastSync`.
- The job runs without a user, so it writes with that tenant's service user. It is the only writer that
  does.

## Capabilities

### New Capabilities
<!-- none -->

### Modified Capabilities
- `package-import`: followed packages get new versions without a user action.

## Impact

- Code: `microservice/src` (a scheduler and sync logic), probably `hub.ts` and a new module.
- The manifest's inventory roles already cover the writes.
- UI: Imported shows `lastSync`; no new view.
