# Design

## Context

A curated item is an item the enterprise imported itself. It carries both `c8y_SoftwareHubSource`
(where it came from) and `c8y_SoftwareHubPublished` (the enterprise catalogs it is in). Its versions'
URLs point at the enterprise's own hub endpoint, which a subtenant's devices can't call with their
credentials. A subtenant's import of a curated version has to store the subtenant's hub URL, and the
hub has to resolve the version through the enterprise's local version to management's source version.

## Open Questions

- Does the access check at download time check both hops (the enterprise still publishes it, and
  management still offers it to the enterprise), or only the first?
- What happens to curated packages when management withdraws the source? Depends on
  [handle-withdrawn-packages](../handle-withdrawn-packages/).
