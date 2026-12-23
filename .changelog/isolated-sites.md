### Added

- **CLI**: Add `isolatedUser` to the site file of `forge sites apply`, to create an isolated site with its own Linux user

### Fixed

- **CLI**: Run the workers and scheduled jobs of an isolated site as its user in `forge sites apply`, not as `forge`
- **CLI**: Send the `http-01` verification method and the `ecdsa` key type with the Let's Encrypt requests of `forge sites apply` and `forge load-balancer apply`: Forge refused every request without them
- **API**: Accept the `null` that Forge gives for `active` when it creates a certificate: the request succeeded, but the CLI ended with `Expected boolean but received null`
- **CLI**: Try again for 2 minutes in `forge sites apply` when Forge refuses the `.env` of a site that it has just created
- **CLI**: Say in `forge sites apply` that Forge removed a new site, most probably after a failed clone, instead of `No query results for model`
- **CLI**: Remove the false warnings of `forge sites apply` about the repository (SSH and HTTPS URLs of the same one) and the type of a site (`other` is `Custom` on Forge)
