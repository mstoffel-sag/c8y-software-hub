## ADDED Requirements

### Requirement: Software and Firmware tabs
Software hub SHALL have a Software and a Firmware tab, for owners and subscribers, that list the tenant's
own repository items with one row per name and a way to expand a row into one row per item. Software rows
SHALL have one tag per software type and firmware rows one per device type; each tag opens that item in
Device Management's repository. The tabs SHALL offer add, edit, delete and filters for name, description,
device type, origin and, for software, software type. Firmware patches SHALL be counted apart from versions.

#### Scenario: One plugin for three package managers
- **WHEN** the repository has gittyup for apt, apk and rpm
- **THEN** the Software tab shows one gittyup row with the tags apk, apt and rpm and 3 versions

#### Scenario: Delete a whole row
- **WHEN** a user deletes a row with two software types and confirms
- **THEN** both items are deleted

### Requirement: Hub status in the lists
The Software and Firmware tabs SHALL show for items from the hub whether they are followed or pinned, how
many new versions the owner has, and whether the owner withdrew them. A followed item SHALL have Sync now.
An item merged with hub versions SHALL have an action that removes only those. When the hub isn't
reachable, the lists SHALL still show.

#### Scenario: New version of a pinned package
- **WHEN** the owner adds a version to a package the tenant pinned
- **THEN** its row shows "1 new" and links to the package page

### Requirement: Standard repository pages stay
The plugin SHALL NOT replace Management > Software repository, Firmware repository or their item pages.

#### Scenario: Open Software repository
- **WHEN** a user opens Management > Software repository
- **THEN** Device Management's own list shows
