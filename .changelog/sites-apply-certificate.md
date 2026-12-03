### Added

- **CLI**: Add `certificate` to the site file of `forge sites apply`: request a Let's Encrypt certificate for each domain of the file that has none, and activate an installed one. A failed request is requested again only with `--force`
