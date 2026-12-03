### Added

- **CLI**: Add `deployScript` to the site file of `forge sites apply`: a deploy script file, relative to the site file, written when it differs from Forge. The object form `{ "file", "env" }` writes variables of the pipeline (e.g. `{{ CI_COMMIT_SHA }}`) as `export` lines at the top of the script; `--check` ignores them
