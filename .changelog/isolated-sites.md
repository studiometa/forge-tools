### Added

- **CLI**: Add `isolatedUser` to the site file of `forge sites apply`, to create an isolated site with its own Linux user

### Fixed

- **CLI**: Run the workers and scheduled jobs of an isolated site as its user in `forge sites apply`, not as `forge`
