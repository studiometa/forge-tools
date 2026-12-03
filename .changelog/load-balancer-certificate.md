### Added

- **CLI**: Add `certificate` to the load balancer file of `forge load-balancer apply`: a Let's Encrypt certificate for each domain of the site of the load balancer, as with `forge sites apply`. `--force` also requests again a certificate that failed, and the plan warns when the site file of a node declares `certificate`

### Changed

- **CLI**: `forge load-balancer apply` prints warnings, and its JSON output has a `warnings` list
