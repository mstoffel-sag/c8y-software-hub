## ADDED Requirements

### Requirement: Grouped software repository
Management > Software repository SHALL show the tenant's software items with one row per name, one tag
per software type that opens that item's detail page, and a way to expand the row into one row per
item. It SHALL keep Add software, edit, delete and filters for name, description, software type and
device type, mark items from the hub, and filter local items from hub items.

#### Scenario: One plugin for three package managers
- **WHEN** the repository has gittyup for apt, apk and rpm
- **THEN** Software repository shows one gittyup row with the tags apk, apt and rpm and 3 versions

#### Scenario: Delete a whole row
- **WHEN** a user deletes a row with two software types and confirms
- **THEN** both items are deleted

### Requirement: Takeover fails safe
The plugin SHALL show the grouped list in place of Device Management's list only while Device
Management still registers its list under the `software` route; otherwise the standard list SHALL show.
Detail pages SHALL stay Device Management's.

#### Scenario: Device Management changes its route
- **WHEN** a Device Management update no longer registers `software` as a plain component route
- **THEN** Software repository shows the standard list and nothing breaks

### Requirement: Switch between grouped and standard list
The grouped list SHALL offer a Standard list button and the standard list a Grouped view button. The
choice SHALL be kept per browser and switching SHALL keep the address.

#### Scenario: Back to the standard list
- **WHEN** a user presses Standard list and later opens Software repository again
- **THEN** the standard list shows, with a Grouped view button
