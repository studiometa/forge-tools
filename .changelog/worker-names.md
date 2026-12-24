### Added

- **CLI**: Add an optional `name` to the `workers` of the site file of `forge sites apply`, used when `apply` creates the worker

### Fixed

- **CLI**: Name the new workers of `forge sites apply` after the site with an index (`example.com-1`), not after their command: Forge refused a changed worker when the first 255 characters of its command were the same. The workers that exist keep their name and are not restarted
