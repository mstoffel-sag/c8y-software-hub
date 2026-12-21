# Design

## Decisions

- **Patches are included.** Firmware package detail, import, follow and the update count include
  `c8y_Patch` versions. Browse's version count and latest version still count base versions only, with
  the patch count shown next to them.
- **A patch brings its base.** Choosing a patch whose base version the tenant doesn't have imports the
  base version with it. Bases are created before patches.
- **Software patches stay out.** Only firmware has patches in Device Management; a software version with
  `c8y_Patch` is ignored as before.
