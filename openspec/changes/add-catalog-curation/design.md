# Design

## Context

A curated item is an item the enterprise imported itself. It carries both `c8y_SoftwareHubSource`
(where it came from) and `c8y_SoftwareHubPublished` (the enterprise catalogs it is in). Its versions'
URLs point at the enterprise's own hub endpoint, which a subtenant's devices can't call with their
credentials.

## Decisions

- **Hub URLs are their own binary kind.** `classifyUrl` recognizes
  `https://<domain>/service/software-hub/binaries/{id}` as `hub`. A subtenant's import of such a version
  gets its own hub URL, keyed by the enterprise's version id, like an uploaded binary.
- **Downloads check both hops.** The subtenant's local version → the enterprise's version (published in
  an enterprise catalog offered to the subtenant), then the enterprise's version → management's version
  (published in a management catalog offered to all tenants). Chains longer than two hops are refused.
- **Publish rule.** Only an enterprise owner in platform mode may publish an imported item, only if it
  came from management, and only while management publishes the source in a catalog offered to all
  tenants. Merged items may be curated too; their own versions are plain enterprise binaries.
- **Withdrawn status of a curated import looks one hop up.** A subtenant's import is marked withdrawn
  when the enterprise stops publishing it. If management withdraws the source, the enterprise's own
  import shows withdrawn and the subtenant's downloads fail at the second hop, but the subtenant's
  import is not marked.
