### Added

- **CLI**: Add `securityRules` to the site file of `forge sites apply`: create, update the path of, and delete the security rules of a site, with passwords from environment variables (`{{ BASIC_AUTH_PASSWORD }}`)
- **CLI**: Add `--force` to `forge sites apply`: set the credentials of every declared security rule again, because Forge never returns them
