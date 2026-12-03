### Added

- **CLI**: Add `redirects` to the site file of `forge sites apply`: create the missing redirect rules, delete the ones that the file does not declare, and put them in the order of the file

### Fixed

- **Core**: `listRedirectRules` and `listSecurityRules` read every page, not only the first one
