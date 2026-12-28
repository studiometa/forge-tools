# Changelog

All notable changes to this project will be documented in this file. Each pull request adds a fragment in `.changelog/`; the Release workflow folds them in here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.8.7 - 2026-12-28

### Dependencies

- Update JS-DevTools/npm-publish action to v4.1.6 ([#190])

[#190]: https://github.com/studiometa/forge-tools/pull/190

## 0.8.6 - 2026-12-26

### Security

- **MCP**: Answer `400` to a request with a malformed URL such as `/%C0`: one request without authentication stopped the HTTP server. Update `h3` from 2.0.1-rc.20 to 2.1.2 ([#194])

[#194]: https://github.com/studiometa/forge-tools/pull/194

## 0.8.5 - 2026-12-24

### Added

- **CLI**: Add an optional `name` to the `workers` of the site file of `forge sites apply`, used when `apply` creates the worker ([#193])

### Fixed

- **CLI**: Name the new workers of `forge sites apply` after the site with an index (`example.com-1`), not after their command: Forge refused a changed worker when the first 255 characters of its command were the same. The workers that exist keep their name and are not restarted ([#193])

[#193]: https://github.com/studiometa/forge-tools/pull/193

## 0.8.4 - 2026-12-23

### Added

- **CLI**: Add `isolatedUser` to the site file of `forge sites apply`, to create an isolated site with its own Linux user ([#192])

### Fixed

- **CLI**: Run the workers and scheduled jobs of an isolated site as its user in `forge sites apply`, not as `forge` ([#192])
- **CLI**: Send the `http-01` verification method and the `ecdsa` key type with the Let's Encrypt requests of `forge sites apply` and `forge load-balancer apply`: Forge refused every request without them ([#192])
- **API**: Accept the `null` that Forge gives for `active` when it creates a certificate: the request succeeded, but the CLI ended with `Expected boolean but received null` ([#192])
- **CLI**: Try again for 2 minutes in `forge sites apply` when Forge refuses the `.env` of a site that it has just created ([#192])
- **CLI**: Say in `forge sites apply` that Forge removed a new site, most probably after a failed clone, instead of `No query results for model` ([#192])
- **CLI**: Remove the false warnings of `forge sites apply` about the repository (SSH and HTTPS URLs of the same one) and the type of a site (`other` is `Custom` on Forge) ([#192])

[#192]: https://github.com/studiometa/forge-tools/pull/192

## 0.8.3 - 2026-12-21

### Dependencies

- Update dependency vite to v8.1.7 [SECURITY] ([#191])

[#191]: https://github.com/studiometa/forge-tools/pull/191

## 0.8.2 - 2026-12-03

### Added

- **CLI**: Add `deployScript` to the site file of `forge sites apply`: a deploy script file, relative to the site file, written when it differs from Forge. The object form `{ "file", "env" }` writes variables of the pipeline (e.g. `{{ CI_COMMIT_SHA }}`) as `export` lines at the top of the script; `--check` ignores them ([#183])
- **CLI**: Add `pushToDeploy` and `deploymentRetention` to the site file of `forge sites apply`: create the site with push to deploy, and update both settings when they differ (the retention only on a site with zero-downtime deployments) ([#182])
- **CLI**: Add `certificate` to the site file of `forge sites apply`: request a Let's Encrypt certificate for each domain of the file that has none, and activate an installed one. A failed request is requested again only with `--force` ([#186])
- **CLI**: Add `redirects` to the site file of `forge sites apply`: create the missing redirect rules, delete the ones that the file does not declare, and put them in the order of the file ([#184])
- **CLI**: Add `securityRules` to the site file of `forge sites apply`: create, update the path of, and delete the security rules of a site, with passwords from environment variables (`{{ BASIC_AUTH_PASSWORD }}`) ([#185])
- **CLI**: Add `--force` to `forge sites apply`: set the credentials of every declared security rule again, because Forge never returns them ([#185])
- **CLI**: Ship the agent skill `skills/forge-site-files/SKILL.md` in the package: how to write and apply site files and load balancer files ([#188])
- **CLI**: Add `certificate` to the load balancer file of `forge load-balancer apply`: a Let's Encrypt certificate for each domain of the site of the load balancer, as with `forge sites apply`. `--force` also requests again a certificate that failed, and the plan warns when the site file of a node declares `certificate` ([#189])

### Changed

- **CLI**: `forge load-balancer apply` prints warnings, and its JSON output has a `warnings` list ([#189])

### Fixed

- **Core**: `listRedirectRules` and `listSecurityRules` read every page, not only the first one ([#184])

[#182]: https://github.com/studiometa/forge-tools/pull/182
[#183]: https://github.com/studiometa/forge-tools/pull/183
[#184]: https://github.com/studiometa/forge-tools/pull/184
[#185]: https://github.com/studiometa/forge-tools/pull/185
[#186]: https://github.com/studiometa/forge-tools/pull/186
[#188]: https://github.com/studiometa/forge-tools/pull/188
[#189]: https://github.com/studiometa/forge-tools/pull/189

## 0.8.1 - 2026-11-23

### Dependencies

- Update weareikko/code-review action to v0.11.3 ([#181])

[#181]: https://github.com/studiometa/forge-tools/pull/181

## 0.8.0 - 2026-11-18

### Added

- **API**: Add `UpdateServerDataSchema`, the new optional fields of the spec (`slug` of a server, `deployment_retention` of a site, `active` of a certificate, `exit_code` and `error_output` of a command, `database_ids` and `include_new_databases` of a backup configuration) and the new request fields (`enable` of a certificate, `source_control_provider_id` of a site, `backup_configuration_ids` of a database) ([#178])
- **Core**: Add `listCertificates` (the certificates of a domain, or of every domain of a site) and `updateServer` ([#178])
- **SDK**: Add `certificates.list()`, `certificates.active()`, `servers.update()` and `server(id).update()` ([#178])
- **MCP**: Add the `list` action to `certificates` and the `update` action to `servers` ([#178])
- **CLI**: Add `forge certificates list` and `forge servers update <server> [--name] [--ip-address] [--private-ip] [--timezone] [--tag]` ([#178])
- **CLI**: Add `forge load-balancer apply --file <load-balancer.json> [--check] [--force]`: create the site of a load balancer, set its nodes from the environments of the project, add its aliases and set its `www` redirect, from `config/forge/load-balancer.json` (JSON Schema `schemas/load-balancer.schema.json`). `--force` sends the nodes and the method even when the nodes match, to change only the method ([#177])
- **SDK**: Add `forge.server(id).sites.createLoadBalancer()` to create a site on a load balancer (`POST /servers/{server}/sites/balancer`) ([#177])
- **Core**: Add `createLoadBalancerSite` to create a site on a load balancer (`POST /servers/{server}/sites/balancer`) ([#177])
- **API**: Add the Valibot schemas and types of every other resource and request of the Forge OpenAPI spec (events, logs, outputs, deploy keys and hooks, webhooks, domain DNS records, heartbeats, Composer and npm credentials, integrations, server keys, recipe runs, Forge recipes, team members and invitations, roles, permissions, providers, server credentials, VPCs), and a test that compares each schema with the spec ([#179])
- **API**: Send a `FormData` body as a multipart form ([#179])
- **SDK**: Cover every operation of the Forge API, with a test that fails when a spec operation has no SDK method: organizations, organization sites and events, archived servers, server events, deployments, network, key and logs, PHP installs and default versions, database synchronization and root password, database user updates, backup instances and restores, daemon updates and actions, service stop and PHP reload, domains, site git, healthcheck, logs, deploy key, load balancing nodes, Composer and npm credentials, heartbeats, integrations, deployment webhooks, deployment state, deploy hook and push to deploy, redirect rules export, import and reorder, security rule and storage provider updates, recipe updates and runs, Forge recipes, teams, members and invitations, roles, permissions, providers and server credentials ([#179])
- **SDK**: Add filters, sort, page size and includes to each `list()` and `all()`, typed from the spec ([#179])
- **Core**: Add `listEvents`, `getEvent`, `getEventOutput`, `getServerNetwork`, `updateServerNetwork`, `getSiteDeployKey`, `createSiteDeployKey`, `deleteSiteDeployKey`, `updateSiteGit`, `exportRedirectRules`, `importRedirectRules`, `reorderRedirectRules` and `deactivateCertificate`; `listDeployments` lists the deployments of a server without `site_id` ([#179])
- **MCP**: Add the `events`, `network`, `deploy-key` and `git` resources, the `deactivate` action to `certificates`, and the `export`, `import` and `reorder` actions to `redirect-rules`; `deployments` `list` works without `site_id` ([#179])
- **CLI**: Add `forge events`, `forge network`, `forge deploy-key` and `forge git update`, `forge redirect-rules export|import|reorder`, and `forge certificates create|delete|deactivate`; `forge deployments list` works without `--site` ([#179])

### Changed

- **Core**: Breaking: certificate executors use the routes of a domain with several certificates (`/domains/{domain}/certificates`): `getCertificate` gets the active certificate without `id`, and `deleteCertificate` and `activateCertificate` take the certificate `id` ([#178])
- **SDK**: Breaking: `certificates.get(domainId, certificateId)`, `certificates.delete(domainId, certificateId)` and `certificates.activate(domainId, certificateId)` take the certificate ID; `certificates.active(domainId)` gets the active certificate ([#178])
- **MCP**: Breaking: `certificates` `get` without `id` gets the active certificate of `domain_id`; `delete` and `activate` require `domain_id` and the certificate `id` ([#178])
- **CLI**: Breaking: `forge certificates get [id]` and `forge certificates activate <id>` take the certificate ID as argument and require `--domain` ([#178])
- **API**: Breaking: `CreateServerData` sends `credential_id`, `custom.ssh_port` and `custom.nat_ssh_port` as numbers and `custom.behind_nat` as a boolean, `CreateSiteData` requires `name` and sends `database_user_id` as a number, `CreateScheduledJobData.grace_period` and `CreateRecipeData.team_id` are numbers, as the Forge OpenAPI spec says ([#178])
- Update `docs/forge-openapi-v2.json` from the Forge API (279 operations) ([#178])
- **SDK**: Breaking: `sites.update()` takes `UpdateSiteData` instead of `Partial<CreateSiteData>`, `RunRecipeOptions` is `RunRecipeData` (with `email`), and each `*ListOptions` is a `ListOptions` type ([#179])
- **API**: Breaking: `CreateFirewallRuleData.type` is `"allow" | "deny"` ([#179])
- **MCP**: Breaking: `monitors` `create` requires `notify` and accepts only the spec types and operators; `scheduled-jobs` `create` accepts only the spec frequencies ([#179])
- **CLI**: Breaking: `forge monitors create` requires `--notify`, accepts only the spec types and operators, and sends `--minutes` only when given ([#179])

### Removed

- **CLI**: Breaking: remove `loadBalancer` from the site file of `forge sites apply`; a site file with this key is now invalid. Use `forge load-balancer apply` and a load balancer file instead ([#177])

### Fixed

- **Core**: Fix the certificate routes, which Forge moved from `/domains/{domain}/certificate` to `/domains/{domain}/certificates/{certificate}` ([#178])
- **SDK**: Fix the certificate routes, which Forge moved from `/domains/{domain}/certificate` to `/domains/{domain}/certificates/{certificate}` ([#178])
- **Core**: Fix the activation of a certificate, which sent the action `activate` instead of `enable` ([#178])
- **SDK**: Fix the activation of a certificate, which sent the action `activate` instead of `enable` ([#178])
- **API**: Accept a `null` `deployment_url` and `php_version` of a site, `status` of a deployment status, `content` of a deployment script, PHP limits and `finished_at` of a backup (now a timestamp) ([#178])
- **CLI**: Send the credential ID and SSH port of `forge servers create` as numbers ([#178])
- **MCP**: Refuse a `domain_id` that is not an ID ([#178])
- **SDK**: Fix `deployments.output()`, which called `/deployments/{id}/output` instead of `/deployments/{id}/log` ([#179])
- **SDK**: Fix `env.get()` and `nginx.get()`, which returned the JSON:API document instead of the content ([#179])
- **SDK**: Send no body to start a deployment, as the spec says ([#179])
- **SDK**: Return an empty string instead of `"null"` for a PHP limit that is not set ([#179])
- **Core**: Read the site again after `updateSite`, as Forge answers the update with 202 and no body ([#179])
- **Core**: Accept a null Nginx configuration of a site or a domain ([#179])
- **Core**: Send no body when triggering a deployment ([#179])
- **MCP**: Send the required `type` (default `allow`) and a string `port` when creating a firewall rule ([#179])
- **MCP**: Send the required `user` and `frequency` when creating a scheduled job, and `name`, `user` and `processes` when creating a daemon ([#179])
- **MCP**: Accept numbers for the threshold and minutes of a monitor ([#179])

[#177]: https://github.com/studiometa/forge-tools/pull/177
[#178]: https://github.com/studiometa/forge-tools/pull/178
[#179]: https://github.com/studiometa/forge-tools/pull/179

## 0.7.1 - 2026-11-17

### Added

- **Core**: Add `getDomainNginxConfig()`, which reads the Nginx configuration of a domain with `GET /servers/{server}/sites/{site}/domains/{domain}/nginx` ([#176])

### Fixed

- **CLI**: Fix `wildcards` in `forge sites apply` on a site created before October 2025: Forge keeps "Allow wildcard subdomains" on the site there, and its domains report `false`. `apply` now compares with the site, and warns instead of updating the domain when it differs, because the Forge API cannot change the setting of the site ([#176])

[#176]: https://github.com/studiometa/forge-tools/pull/176

## 0.7.0 - 2026-11-17

### Added

- **CLI**: Allow several databases in the site file of `forge sites apply`: `database` can be an array. Each entry creates its database and its user when they are missing, a user named by several entries gets access to all their databases, and each entry sets its own `.env` keys ([#174])

### Changed

- **CLI**: Breaking: in the JSON output of `forge sites apply`, `create-database-user` has `databases` (a list) instead of `database`, and `add-env` has `passwords` (a list) instead of `password` ([#174])

[#174]: https://github.com/studiometa/forge-tools/pull/174

## 0.6.1 - 2026-11-17

### Added

- **CLI**: Add the `wildcards` key to the site file of `forge sites apply`: it sets "Allow wildcard subdomains" on a new site and updates the primary domain of an existing site when it differs ([#173])

[#173]: https://github.com/studiometa/forge-tools/pull/173

## 0.6.0 - 2026-11-17

### Added

- **CLI**: Add template variables to the commands of `workers` and `schedule`, and to the `directory` of a worker, in the site file of `forge sites apply`: `{{FORGE_PHP}}`, `{{FORGE_PHP_FPM}}`, `{{FORGE_SERVER_ID}}`, `{{FORGE_SITE_BRANCH}}`, `{{FORGE_SITE_ID}}`, `{{FORGE_SITE_PATH}}` and `{{FORGE_SITE_USER}}`, with the values of the Forge deploy script. The syntax and the rules are those of the Nginx file: an unknown variable exits `3` ([#172])

### Changed

- **CLI**: Breaking: `forge sites apply` no longer replaces a relative `artisan` with the absolute path of the site, in commands and in their comparison: write `{{ FORGE_SITE_PATH }}/artisan` in a site file that used `php artisan` in a scheduled job ([#172])

### Fixed

- **CLI**: Fix `forge sites apply`, which created a scheduled job with the canonical form of its command: each word was quoted again, so `$(...)`, `~`, globs and `&&` did not work. The job is now created, and shown in the plan, with the command of the site file, with only its variables rendered ([#172])

[#172]: https://github.com/studiometa/forge-tools/pull/172

## 0.5.13 - 2026-11-17

### Dependencies

- Update dependency vite to v8.1.6 [SECURITY] ([#163])

[#163]: https://github.com/studiometa/forge-tools/pull/163

## 0.5.12 - 2026-11-16

### Dependencies

- Update dependency vitest to v4.1.11 [SECURITY] ([#162])

[#162]: https://github.com/studiometa/forge-tools/pull/162

## 0.5.11 - 2026-11-12

### Added

- **CLI**: Add the `wwwRedirect` key to the site file of `forge sites apply`: it sets the `www` redirect of a new site and updates the redirect of the primary domain of an existing site ([#160])
- **Core**: Add `updateDomain()`, which updates a domain of a site with `PATCH /servers/{server}/sites/{site}/domains/{domain}` ([#160])
- **API**: Add `UpdateDomainData` and `WWW_REDIRECT_TYPES` ([#160])

[#160]: https://github.com/studiometa/forge-tools/pull/160

## 0.5.10 - 2026-11-12

### Fixed

- **CLI**: Fix `forge sites apply`, which added an alias again at each run: read the domains of the site from the domains route of Forge, because the API always returns `aliases: null` on a site. `{{ DOMAINS }}` in the Nginx file gets these domains too ([#159])
- **Core**: Add `listDomains()` to list the domains of a site ([#159])

[#159]: https://github.com/studiometa/forge-tools/pull/159

## 0.5.9 - 2026-11-12

### Added

- **SDK**: Add `forge.teams.list()`, `forge.teams.all()` and `forge.team(id).servers` to list the teams and to add or remove the servers shared with a team ([#158])

[#158]: https://github.com/studiometa/forge-tools/pull/158

## 0.5.8 - 2026-11-11

### Removed

- **SDK**: `servers.update()`, because the Forge API v2 has no route to update a server ([#157])

### Fixed

- **SDK**: `firewallRules.create()`, `redirectRules.create()`, `commands.create()` and `sites.update()` no longer fail on the empty `202` response of Forge, and return nothing ([#157])
- **SDK**: `servers.reboot()`, `server().reboot()`, `daemons.restart()` and `site().deploy()` call the Forge routes of the API v2 ([#157])

[#157]: https://github.com/studiometa/forge-tools/pull/157

## 0.5.7 - 2026-11-11

### Fixed

- **CLI**: Fix `forge sites apply` on a new site: write the whole `.env` with the `env` keys and the generated database keys only, instead of keeping the keys that Forge copies from `.env.example`. The plan shows `+ write .env with these keys only`. On an existing site, `apply` still adds the missing keys only ([#156])

[#156]: https://github.com/studiometa/forge-tools/pull/156

## 0.5.6 - 2026-11-11

### Fixed

- **CLI**: Fix `forge sites apply` on a new database: wait until Forge has installed the new database before it creates the user, and the new user before it creates the site. When the user is not installed in time, the error says that its password was not saved and that the user must be deleted on Forge ([#155])

[#155]: https://github.com/studiometa/forge-tools/pull/155

## 0.5.5 - 2026-11-11

### Fixed

- **CLI**: Fix `forge sites apply` on a new site: send the `domain_mode`, `www_redirect_type` and `allow_wildcard_subdomains` fields that the Forge API now requires ([#154])
- **API**: Type `allow_wildcard_subdomains` of `CreateSiteData` as a boolean ([#154])

[#154]: https://github.com/studiometa/forge-tools/pull/154

## 0.5.4 - 2026-11-10

### Added

- **CLI**: Add `loadBalancer` to `forge sites apply`, to send the traffic of a load balancer site to the server of the site file ([#152])
- **Core**: Add `listLoadBalancingNodes` and `updateLoadBalancingNodes` ([#152])
- **API**: Add the load balancing node schemas and types ([#152])

[#152]: https://github.com/studiometa/forge-tools/pull/152

## 0.5.3 - 2026-11-05

### Added

- **CLI**: Add `nginx` to the site file of `forge sites apply`: an Nginx file with Forge template variables, rendered for the site, compared with Forge and written when it differs ([#151])
- **CLI**: Add `database.env` to the site file of `forge sites apply` to write the database name, user and password into other `.env` keys ([#151])
- **CLI**: Add `forge servers public-key <server>` to print the public key of the `forge` user, the key that the git host must accept ([#151])

[#151]: https://github.com/studiometa/forge-tools/pull/151

## 0.5.2 - 2026-11-05

### Added

- **CLI**: Add the `--exact` flag and the `FORGE_EXACT_MATCH` environment variable to resolve `--server` and `--site` names by exact match only ([#148])
- **CLI**: Add `forge sites apply --file site.json [--check]` to declare a Forge site in a JSON file (site, aliases, database, `.env` keys, workers and scheduled jobs) and print or apply the changes, with a JSON Schema published in the package ([#149])
- **Core**: Add the `createDomain` executor to add a domain to a site ([#149])
- **Core**: Add the `site_id` option to `listDaemons`, to list the daemons that Forge associates with a site ([#149])
- **API**: Add `DomainAttributes`, `CreateDomainData` and the `site_id` field of `CreateDaemonData` ([#149])

### Fixed

- **SDK**: Fix `recipes.run()` failing with a 404: it now calls `POST /orgs/{org}/recipes/{id}/runs` instead of `/run` ([#147])
- **Core**: List every page of sites, databases, database users, daemons and scheduled jobs, not only the first 30 items ([#149])

[#147]: https://github.com/studiometa/forge-tools/pull/147
[#148]: https://github.com/studiometa/forge-tools/pull/148
[#149]: https://github.com/studiometa/forge-tools/pull/149

## 0.5.1 - 2026-11-05

### Fixed

- **SDK**: Fix `sshKeys.create()` and `backups.create()` failing on the empty `202 Accepted` response of Forge: both now return nothing, as the core executors do ([#146])

[#146]: https://github.com/studiometa/forge-tools/pull/146

## 0.5.0 - 2026-11-03

### Added

- **API/Core/SDK/MCP**: Add an organization-scoped `storage-providers` resource to list, get, create and delete the storage providers of database backups (`s3`, `spaces`, `hetzner`, `ovh`, `scaleway` or `custom` S3-compatible) ([#144])
- **CLI**: Add `forge storage-providers` (`list`, `get`, `create`, `delete`); `create` reads the secret key from `--secret-key-file <path|->` only, so it does not show in the shell history ([#144])
- **CLI**: Add `--retention`, `--time`, `--day`, `--cron`, `--bucket`, `--directory`, `--name`, `--notification-email` and `--include-new-databases` to `forge backups create` ([#144])
- **API/MCP**: Accept `include_new_databases` when creating a backup configuration ([#144])
- **CLI**: Add the `servers create` command, which creates a Custom VPS app server on Ubuntu 26.04 with PHP 8.4 by default ([#143])

### Changed

- **CLI**: Breaking: rename the `--provider` option of `forge backups create` and `forge backups update` to `--storage-provider`, which takes a storage provider ID or exact name ([#144])
- **CLI**: Require `--databases` on `forge backups create` and `forge backups update`, and accept database IDs or exact names, comma separated or repeated ([#144])
- **CLI**: Default `forge backups create` to a retention of 5 backups only when `--retention` is not given, and check `--frequency` and `--retention` before calling Forge ([#144])
- **Core**: Redact `access_key` and `secret_key` in the audit log ([#144])

### Fixed

- **CLI**: Document the `--user`, `--frequency`, `--cron` and `--site` options in `forge scheduled-jobs create --help` and the README, and add `--cron` to the bash, zsh and fish completions ([#142])
- **CLI**: Send every ID of a comma-separated `--databases` list in `forge backups create` and `forge backups update`, instead of `NaN` ([#144])
- **MCP**: Validate `backups` create with the fields the Forge API takes (`storage_provider_id`, `frequency`, `retention`, `database_ids`) instead of `provider`, `credentials` and `databases`, and document them in the help and schema ([#144])
- **API**: Accept a null `revoked`, `connection_status` and `is_ready` in the server attributes, as the Forge API returns them for a server that is not provisioned ([#143])

[#142]: https://github.com/studiometa/forge-tools/pull/142
[#143]: https://github.com/studiometa/forge-tools/pull/143
[#144]: https://github.com/studiometa/forge-tools/pull/144

## 0.4.8 - 2026-10-26

### Fixed

- **Core/SDK/MCP/CLI**: Send the site Nginx configuration as `config` in the update request body, as the Forge API requires, so `forge nginx update` and the MCP `nginx` update no longer fail with "The config field is required" ([#140])
- **Core/SDK/MCP/CLI**: Send the site environment as `environment` in the update request body, as the Forge API requires ([#140])
- **API/Core/MCP/CLI**: Accept the boolean `auto_source` that the Forge API returns for a deployment script, so `forge deployments script`, `forge deployments update-script --check` and the MCP `deployments` get no longer fail with "Invalid type: Expected string but received false" ([#140])
- **CLI**: Print the content of `forge nginx get`, `forge env get` and `forge php config` as it is, with no second trailing newline, so the output round-trips with `--file` and `--check` without drift ([#140])

[#140]: https://github.com/studiometa/forge-tools/pull/140

## 0.4.7 - 2026-10-12

### Added

- **CLI**: Add `forge deployments script` and `forge deployments update-script` (`--file <path|->` or `--content`) to read and write a site's deployment script, and `--script-file <path>` on `forge deployments deploy` to upload the script before deploying [[#127]]
- **CLI**: Add `--file <path|->` to `forge env update` and `forge nginx update` as an alternative to `--content`, with the same rules as `update-script` (exactly one source, no empty content) [[#128]]
- **CLI**: Add `--check` to `forge deployments update-script`, `forge env update` and `forge nginx update` to compare the local content with Forge without writing: exit 0 when in sync, exit 1 with a line diff (env: variable names only, never values) [[#128]]
- **Core/SDK/MCP/CLI**: Add a server-scoped `php` resource to list installed PHP versions, read and replace the cli, fpm and pool configuration files, get and set the max upload size and max execution time, and get, enable or disable OPcache; Core, MCP and CLI resolve versions from an ID or a version such as `8.3` or `php83`, the SDK takes the version ID [[#131]]
- **CLI**: Add `forge php` commands (`list`, `config`, `update-config`, `max-upload-size`, `set-max-upload-size`, `max-execution-time`, `set-max-execution-time`, `opcache`, `enable-opcache`, `disable-opcache`); `update-config` takes `--file <path|->` or `--content` and supports `--check` [[#131]]
- **CLI**: Add `forge ssh-keys sync --file <path|->` to make the SSH keys of a server user match an `authorized_keys` file on `--server` targets or `--all-servers`, with `--user`, `--prune` and `--dry-run` [[#130]]

### Changed

- **Tooling**: Replace the `## Unreleased` section with `.changelog/` fragments checked on pull requests by `weareikko/changelog`, and release from a `Release` workflow that bumps the version, folds the fragments into `CHANGELOG.md`, tags and publishes [[#129]]
- **CLI**: Accept a lone dash (`-`) as an option value for all commands, so `--file -` reads stdin; before, `-` parsed as a boolean flag [[#127]]
- **CLI**: Print the CLI version only for `forge --version` or `forge -v` with no command; after a command, `--version` is the command option, so a missing value fails validation instead of printing the version [[#131]]
- **CLI**: Collect a repeated `--server` option into an array (`--server 1 --server 2`); other options keep the last value [[#130]]

### Fixed

- **Core**: Read every page in `listServers` and `listSshKeys`, so lists with more than 30 items are complete, and add a `user` filter to `listSshKeys` [[#130]]

[#127]: https://github.com/studiometa/forge-tools/pull/127
[#128]: https://github.com/studiometa/forge-tools/pull/128
[#129]: https://github.com/studiometa/forge-tools/pull/129
[#130]: https://github.com/studiometa/forge-tools/pull/130
[#131]: https://github.com/studiometa/forge-tools/pull/131

## 0.4.6 - 2026.07.21

### Added

- **CLI**: Add `forge deployments logs [id]` and `forge daemons logs <id>` commands to view deployment and daemon log output [[#124], [2f703f6]]
- **Core/SDK/MCP/CLI**: Add a server-scoped `services` resource to list and restart services (nginx, php, mysql, postgres, redis, supervisor); restart maps to the API `reboot` action and php requires a version [[#125]]

[#124]: https://github.com/studiometa/forge-tools/pull/124
[#125]: https://github.com/studiometa/forge-tools/pull/125
[2f703f6]: https://github.com/studiometa/forge-tools/commit/2f703f6

## 0.4.5 - 2026.07.20

### Added

- **CLI**: Add `forge ssh <server>` command to open an interactive SSH session, with `--user` (default: forge), `--private`, `--port`, remote command, and `--dry-run` [[#121], [8f142cb]]

### Fixed

- **CLI**: Remove a stray debug export (`x`) that leaked into the package's public exports [[#122], [1556be2]]
- **Tooling**: Exclude `package-lock.json` from the lint-staged formatting step so lockfile-only commits no longer fail the pre-commit hook [[f6b4cdd]]

### Security

- **Deps**: Update vulnerable transitive dependencies (`hono`, `fast-uri`, `vite`, and others) to clear the `npm audit` scan [[#122], [a730983]]

[#121]: https://github.com/studiometa/forge-tools/pull/121
[#122]: https://github.com/studiometa/forge-tools/pull/122
[8f142cb]: https://github.com/studiometa/forge-tools/commit/8f142cb
[a730983]: https://github.com/studiometa/forge-tools/commit/a730983
[1556be2]: https://github.com/studiometa/forge-tools/commit/1556be2
[f6b4cdd]: https://github.com/studiometa/forge-tools/commit/f6b4cdd

## 0.4.4 - 2026.07.01

### Fixed

- **CLI**: Fix `deployments deploy` to exit non-zero and record audit status "error" when a deployment fails [[#119]]
- **Core**: Externalize `pino` so the audit log writes to file instead of printing to the console [[#119]]

### Security

- **CI**: Pin GitHub Actions to commit SHAs and set a 7-day Renovate `minimumReleaseAge` to clear the Semgrep scan [[#120]]

[#119]: https://github.com/studiometa/forge-tools/pull/119
[#120]: https://github.com/studiometa/forge-tools/pull/120

## 0.4.3 - 2026.04.09

### Added

- **MCP**: Add `organizationSlug` support to HTTP/OAuth transport [[#115], [6646b6e]]

### Fixed

- **MCP**: Fix HTTP transport organization slug fallback [[f0d5255]]
- **MCP**: Fix HTTP lint error in organization slug resolution [[87d9203]]

[#115]: https://github.com/studiometa/forge-tools/pull/115
[6646b6e]: https://github.com/studiometa/forge-tools/commit/6646b6e
[f0d5255]: https://github.com/studiometa/forge-tools/commit/f0d5255
[87d9203]: https://github.com/studiometa/forge-tools/commit/87d9203

## 0.4.2 - 2026.04.01

### Fixed

- **CLI**: Fix site name resolution in `sites get` and `sites update` commands [[ecb99c0]]

[ecb99c0]: https://github.com/studiometa/forge-tools/commit/ecb99c0

## 0.4.1 - 2026.04.01

### Fixed

- **API**: Fix `SiteRepositorySchema` to allow null `provider`, `url`, `branch`, and `status` fields [[c4c4f63]]

[c4c4f63]: https://github.com/studiometa/forge-tools/commit/c4c4f63

## 0.4.0 - 2026.04.01

### Breaking

- **All**: Migrate from Forge v1 API (`/api/v1`) to v2 API (`/api`) — all endpoints now use org-scoped URLs, JSON:API response format, and cursor-based pagination [[#85]]
- **All**: Remove all v1 type definitions (`ForgeServer`, `ForgeSite`, etc.) and response wrappers (`ServersResponse`, etc.) — replaced by `ServerAttributes`, `SiteAttributes`, and generic `JsonApiDocument<T>` / `JsonApiListDocument<T>` types [[#85], [0665a7e]]
- **All**: Certificates are now per-domain — `list` removed, all operations require `domain_id` instead of certificate `id`. URL: `/sites/{site}/domains/{domain}/certificate` [[#85], [bf661cf]]
- **API**: Change `HttpClient` default base URL from `https://forge.laravel.com/api/v1` to `https://forge.laravel.com/api` [[#85], [697bae9]]
- **API**: Add `organizationSlug` to `ForgeConfig` — required for all API calls via `FORGE_ORG` env var or config file [[#85], [015e537]]
- **SDK**: `Forge` constructor now takes `(token, organizationSlug, options?)` instead of `(token, options?)` [[#85], [7881230]]
- **SDK**: Switch from page-number to cursor-based pagination — `list({ page })` becomes `list({ cursor })` [[#85], [7881230]]
- **Core**: `ExecutorContext` now requires `organizationSlug` field [[#85], [697bae9]]
- **Core**: Remove `url-builder.ts` (`orgPrefix`, `serverPath`, `sitePath`) — replaced by `ROUTES` registry [[#101], [4c666ce]]
- **Core**: Remove duplicate `getDeploymentOutput` executor (use `getDeploymentLog` instead) [[#101], [ff5615b]]

### Added

- **API**: Add JSON:API generic types (`JsonApiResource`, `JsonApiDocument`, `JsonApiListDocument`, pagination types) [[#85], [37f4f10]]
- **API**: Add v2 resource attribute types for all 25 resources (`ServerAttributes`, `SiteAttributes`, `DeploymentAttributes`, etc.) [[#85], [b34ea27]]
- **API**: Add `unwrapDocument()`, `unwrapListDocument()` helpers to flatten JSON:API responses [[#85], [b0f0e5b]]
- **API**: Add `getOrganizationSlug()` / `setOrganizationSlug()` config helpers [[#85], [015e537]]
- **API**: Add Valibot schemas for all 26 resource attribute types and 16 create data types [[#101], [cba90d6]]
- **API**: Add JSON:API document schema factories (`jsonApiDocumentSchema`, `jsonApiListDocumentSchema`) [[#101], [cba90d6]]
- **API**: Add `HttpClient.patch()` method [[#101], [cba90d6]]
- **API**: Add `SiteRepository`, `EnvironmentAttributes` types [[#85], [a9ce75e]]
- **API**: Add `auto_source` field to `DeploymentScriptAttributes` [[#85], [a9ce75e]]
- **API**: Add missing fields to `CreateServerData` type [[#108], [441d6ae]]
- **API**: Add missing fields to `CreateSiteData` type [[#107], [35e0e85]]
- **Core**: Add typed route registry (`ROUTES`) with `buildUrl()` and `request()` helpers [[#101], [cba90d6]]
- **Core**: Add schema-inferred `request()` overload — return type derived from Valibot schema [[#101], [97dbb91]]
- **Core**: Add `mockDocument()` / `mockListDocument()` test helpers [[#85], [5772bc4]]
- **Core**: Add `update` executor for sites [[#104], [a68eab8]]
- **Core**: Add `update` executor for daemons [[#105], [8e32116]]
- **Core**: Add `update` executor for database-users [[#106], [0ef3535]]
- **Core**: Add `update` executor for recipes [[#103], [0eb2a5c]]
- **Core**: Add `update` executor for backups [[#111], [d4aa7dd]]
- **Core**: Add `update` executor for security-rules [[#112], [3f387a8]]
- **Core**: Add support for site-scoped scheduled jobs [[#110], [e161879]]
- **CLI**: Add `forge config set organizationSlug <slug>` command [[#85], [6ca58b2]]
- **CLI**: Add `--org` flag for per-command organization override [[#85], [6ca58b2]]
- **MCP**: `forge_configure` tool now accepts `organizationSlug` parameter [[#85], [6ca58b2]]
- **MCP**: `forge_get_config` tool now shows `organizationSlug` [[#85], [6ca58b2]]

### Changed

- **All**: All API URLs now prefixed with `/orgs/{slug}` [[#85], [d755287]]
- **All**: v2 URL mapping: `/daemons` → `/background-processes`, `/databases` → `/database/schemas`, `/database-users` → `/database/users`, `/keys` → `/ssh-keys`, `/jobs` → `/scheduled-jobs`, `/backup-configs` → `/database/backups`, `/deployment-history` → `/deployments`, `/env` → `/environment` [[#85], [d755287]]
- **All**: Reduce type casts from 73 to 49 and eliminate 1 of 3 `any` usages across the codebase [[#101], [94809b9]]
- **All**: Enable strict oxlint with type-aware linting (suspicious + perf categories, 12 type-checked rules) [[#101], [2804c34]]
- **API**: Handle 202 responses with empty body (async create operations) [[#85], [4e32330]]
- **API**: Align all v2 attribute types with OpenAPI spec [[#85], [a9ce75e]]
- **Core**: `getSite` uses org-scoped path (`/orgs/{slug}/sites/{id}`) since v2 does not support GET on server-scoped site path [[#85], [28264ae]]
- **Core**: Deployments sorted by `-created_at` (v2 API defaults to oldest first) [[#85], [71b395d]]
- **Core**: 5 create executors (firewall-rules, backups, commands, redirect-rules, ssh-keys) now return void since v2 returns 202 with no body [[#85], [4e32330]]
- **Core**: Migrate all 82 executor files from manual URL construction to route registry [[#101], [4c666ce]]
- **MCP**: Replace `requiredFields` with Valibot `inputSchemas` in handler factory — validation errors now include field-level messages [[#101], [4c666ce]]
- **MCP**: Rewrite batch handler with typed `BatchOperation` interface and upfront validation [[#101], [94809b9]]
- **MCP**: Replace `any[]` return type with `Tool[]` in `getAvailableTools()` [[#101], [94809b9]]
- **MCP**: Validate `organizationSlug` early before routing to handlers [[#85], [a9ce75e]]

### Fixed

- **API**: Fix `SiteAttributesSchema` to allow null `aliases` field [[#113], [9f81d2e]]
- **Core**: Fix `getNginxConfig` to unwrap JSON:API response (was returning raw wrapper) [[#85], [fe42d56]]
- **Core**: Fix daemon restart URL — was `/restart`, now `/actions` with `{ action: "restart" }` body [[#101], [cba90d6]]
- **Core**: Fix deployment get-log — now uses correct `/deployments/:id/log` endpoint [[#101], [cba90d6]]
- **Core**: Fix deployment race condition and add log streaming [[#114], [d5e8f8f]]
- **Core**: Deduplicate deployment list fetch in `deploySiteAndWait` [[#85], [fe42d56]]
- **CLI**: Fix `deploymentsDeploy` using `formatter.success()` for failed deployments [[#85], [a9ce75e]]
- **MCP**: Fix HTTP transport reading wrong field name for `organizationSlug` [[#85], [fe42d56]]
- **MCP**: Fix unwaited `closeAll()` promises in session cleanup [[#101], [2804c34]]
- **MCP**: Fix repository display in site formatter — use `.url` property instead of stringifying object [[#101], [2804c34]]
- **All**: Fix lint warnings and deprecations [[#102], [3a07f2d]]

[#85]: https://github.com/studiometa/forge-tools/pull/85
[#101]: https://github.com/studiometa/forge-tools/pull/101
[#102]: https://github.com/studiometa/forge-tools/pull/102
[#103]: https://github.com/studiometa/forge-tools/pull/103
[#104]: https://github.com/studiometa/forge-tools/pull/104
[#105]: https://github.com/studiometa/forge-tools/pull/105
[#106]: https://github.com/studiometa/forge-tools/pull/106
[#107]: https://github.com/studiometa/forge-tools/pull/107
[#108]: https://github.com/studiometa/forge-tools/pull/108
[#110]: https://github.com/studiometa/forge-tools/pull/110
[#111]: https://github.com/studiometa/forge-tools/pull/111
[#112]: https://github.com/studiometa/forge-tools/pull/112
[#113]: https://github.com/studiometa/forge-tools/pull/113
[#114]: https://github.com/studiometa/forge-tools/pull/114
[37f4f10]: https://github.com/studiometa/forge-tools/commit/37f4f10
[b34ea27]: https://github.com/studiometa/forge-tools/commit/b34ea27
[b0f0e5b]: https://github.com/studiometa/forge-tools/commit/b0f0e5b
[015e537]: https://github.com/studiometa/forge-tools/commit/015e537
[697bae9]: https://github.com/studiometa/forge-tools/commit/697bae9
[d755287]: https://github.com/studiometa/forge-tools/commit/d755287
[7881230]: https://github.com/studiometa/forge-tools/commit/7881230
[5772bc4]: https://github.com/studiometa/forge-tools/commit/5772bc4
[6ca58b2]: https://github.com/studiometa/forge-tools/commit/6ca58b2
[0665a7e]: https://github.com/studiometa/forge-tools/commit/0665a7e
[28264ae]: https://github.com/studiometa/forge-tools/commit/28264ae
[4e32330]: https://github.com/studiometa/forge-tools/commit/4e32330
[71b395d]: https://github.com/studiometa/forge-tools/commit/71b395d
[bf661cf]: https://github.com/studiometa/forge-tools/commit/bf661cf
[a9ce75e]: https://github.com/studiometa/forge-tools/commit/a9ce75e
[fe42d56]: https://github.com/studiometa/forge-tools/commit/fe42d56
[cba90d6]: https://github.com/studiometa/forge-tools/commit/cba90d6
[4c666ce]: https://github.com/studiometa/forge-tools/commit/4c666ce
[97dbb91]: https://github.com/studiometa/forge-tools/commit/97dbb91
[ff5615b]: https://github.com/studiometa/forge-tools/commit/ff5615b
[94809b9]: https://github.com/studiometa/forge-tools/commit/94809b9
[2804c34]: https://github.com/studiometa/forge-tools/commit/2804c34
[3a07f2d]: https://github.com/studiometa/forge-tools/commit/3a07f2d
[0eb2a5c]: https://github.com/studiometa/forge-tools/commit/0eb2a5c
[8e32116]: https://github.com/studiometa/forge-tools/commit/8e32116
[0ef3535]: https://github.com/studiometa/forge-tools/commit/0ef3535
[35e0e85]: https://github.com/studiometa/forge-tools/commit/35e0e85
[441d6ae]: https://github.com/studiometa/forge-tools/commit/441d6ae
[e161879]: https://github.com/studiometa/forge-tools/commit/e161879
[d4aa7dd]: https://github.com/studiometa/forge-tools/commit/d4aa7dd
[3f387a8]: https://github.com/studiometa/forge-tools/commit/3f387a8
[9f81d2e]: https://github.com/studiometa/forge-tools/commit/9f81d2e
[d5e8f8f]: https://github.com/studiometa/forge-tools/commit/d5e8f8f
[a68eab8]: https://github.com/studiometa/forge-tools/commit/a68eab8

## 0.3.0 - 2026.02.27

### Breaking

- **CLI**: Rename binary from `forge-cli` to `forge` — all help text, usage strings, shell completions, and error messages updated [[#83], [afd4eb2]]

[#83]: https://github.com/studiometa/forge-tools/pull/83
[afd4eb2]: https://github.com/studiometa/forge-tools/commit/afd4eb2

## 0.2.5 - 2026.02.27

### Fixed

- **All packages**: Fix stale dependency resolution when installed via `npx` — inter-package `"*"` deps are now synced to exact versions before publish [[f16092c]]

[f16092c]: https://github.com/studiometa/forge-tools/commit/f16092c

## 0.2.4 - 2026.02.27

### Added

- **MCP**: Add `context` action for servers and sites — fetch resource with all related sub-resources in a single call [[#71], [c58145e]]
- **MCP**: Add `resolve` action for servers and sites — name-based lookup with partial case-insensitive matching [[#72], [56ae8a9]]
- **MCP**: Add `batch` resource with `run` action — execute up to 10 read operations in parallel with isolated error handling [[#73], [01cbf8a]]
- **MCP**: Add auto-resolve middleware — non-numeric `server_id`/`site_id` values are transparently resolved to IDs by name [[#81], [d245035]]
- **SDK**: Add `resolve()` method to `ServersCollection` and `SitesCollection` for name-based resource lookup [[#78], [9714cf5]]
- **Core**: Extract `matchByName()` utility for shared exact/partial name matching logic [[#80], [4391239]]

[#71]: https://github.com/studiometa/forge-tools/pull/71
[c58145e]: https://github.com/studiometa/forge-tools/commit/c58145e
[#72]: https://github.com/studiometa/forge-tools/pull/72
[56ae8a9]: https://github.com/studiometa/forge-tools/commit/56ae8a9
[#73]: https://github.com/studiometa/forge-tools/pull/73
[01cbf8a]: https://github.com/studiometa/forge-tools/commit/01cbf8a
[#78]: https://github.com/studiometa/forge-tools/pull/78
[9714cf5]: https://github.com/studiometa/forge-tools/commit/9714cf5
[#80]: https://github.com/studiometa/forge-tools/pull/80
[4391239]: https://github.com/studiometa/forge-tools/commit/4391239
[#81]: https://github.com/studiometa/forge-tools/pull/81
[d245035]: https://github.com/studiometa/forge-tools/commit/d245035

## 0.2.3 - 2026.02.27

### Added

- **MCP**: Add OAuth 2.1 with PKCE support for Claude Desktop compatibility — stateless design using AES-256-GCM encrypted tokens, no server-side storage required [[#67], [4200898]]
- **MCP**: Add `/.well-known/oauth-authorization-server` (RFC 8414), `/.well-known/oauth-protected-resource` (RFC 9728), `/register` (RFC 7591), `/authorize`, `/token` endpoints [[#67], [4200898]]
- **MCP**: Add `WWW-Authenticate` header on 401 responses pointing to protected resource metadata [[#67], [4200898]]
- **MCP**: Add `OAUTH_SECRET` env var for AES-256-GCM encryption key [[#67], [4200898]]
- **MCP**: Support base64-encoded OAuth access tokens in `parseAuthHeader` (backwards compatible with raw tokens) [[#67], [4200898]]

[#67]: https://github.com/studiometa/forge-tools/pull/67
[4200898]: https://github.com/studiometa/forge-tools/commit/4200898

## 0.2.2 - 2026.02.27

### Fixed

- **MCP**: Make dist entry points executable so npx can invoke them directly [[#65], [c4391f5]]

[#65]: https://github.com/studiometa/forge-tools/pull/65
[c4391f5]: https://github.com/studiometa/forge-tools/commit/c4391f5

## 0.2.1 - 2026.02.27

### Fixed

- **MCP**: Fix server not starting when invoked as `node dist/index.js` instead of via `.bin/forge-mcp` symlink [[#64], [2593508]]

[#64]: https://github.com/studiometa/forge-tools/pull/64
[2593508]: https://github.com/studiometa/forge-tools/commit/2593508

## 0.2.0 - 2026.02.27

### Added

- **MCP**: Split `forge` tool into `forge` (read-only) and `forge_write` (write) with MCP annotations for auto-approval [[#55], [51f3aed]]
- **MCP**: Add `--read-only` flag to MCP server — disables `forge_write` tool entirely [[#58], [9a3732c]]
- **MCP**: Add top-level `title`, `outputSchema`, and `structuredContent` to all tools per MCP SDK best practices [[#62], [8e29993]]
- **MCP**: Use SDK `Tool` type instead of local interface for type safety [[#62], [8e29993]]
- **Core**: Add pino audit logging for write operations (MCP + CLI), configurable via `FORGE_AUDIT_LOG` env var [[#56], [a11ba9b]]
- **Core**: Add `deploySiteAndWait` executor — polls deployment status and returns log on completion [[#59], [94f069f]]
- **Core**: Add `getDeploymentLog` executor for fetching latest deployment log [[#59], [94f069f]]
- **CLI**: Add `completion` command with bash, zsh, and fish shell completion scripts [[#60], [5ab4fe0]]

### Changed

- **MCP**: `deploy` action now blocks until deployment completes and returns the deployment log [[#59], [94f069f]]
- **CLI**: `deployments deploy` now shows live progress and prints deployment log on completion [[#59], [94f069f]]

### Breaking

- **MCP**: The single `forge` tool is now split into `forge` (read) and `forge_write` (write). Clients calling `forge` with write actions (`create`, `delete`, `deploy`, etc.) must switch to `forge_write`. [[#55], [51f3aed]]

[#55]: https://github.com/studiometa/forge-tools/pull/55
[#56]: https://github.com/studiometa/forge-tools/pull/56
[#58]: https://github.com/studiometa/forge-tools/pull/58
[#59]: https://github.com/studiometa/forge-tools/pull/59
[#60]: https://github.com/studiometa/forge-tools/pull/60
[#62]: https://github.com/studiometa/forge-tools/pull/62
[51f3aed]: https://github.com/studiometa/forge-tools/commit/51f3aed
[9a3732c]: https://github.com/studiometa/forge-tools/commit/9a3732c
[a11ba9b]: https://github.com/studiometa/forge-tools/commit/a11ba9b
[5ab4fe0]: https://github.com/studiometa/forge-tools/commit/5ab4fe0
[94f069f]: https://github.com/studiometa/forge-tools/commit/94f069f
[8e29993]: https://github.com/studiometa/forge-tools/commit/8e29993

## v0.1.0 - 2026.02.26

### Added

- **API** (`@studiometa/forge-api`):
  - HttpClient with auth headers, rate limiting (60 req/min sliding window), exponential backoff on 429
  - ForgeApiError with status, statusText, url, body
  - RateLimiter (sliding window implementation)
  - ConfigStore (XDG-compliant JSON storage)
  - Token management: getToken, setToken, deleteToken (env var > config file)
  - TypeScript types for all Forge resources: servers, sites, deployments, certificates, databases, daemons, backups, commands, scheduled jobs, firewall rules, SSH keys, security rules, redirect rules, monitors, nginx templates, recipes
  - Response wrapper types for all resources

- **SDK** (`@studiometa/forge-sdk`):
  - Fluent chainable API: `forge.server(id).site(id).deploy()`
  - ServersCollection/ServerResource with nested site/database/daemon access
  - SitesCollection/SiteResource with env, nginx, deployments, certificates
  - DeploymentsCollection (list, output, script, updateScript)
  - CertificatesCollection (list, get, create, delete, letsEncrypt, activate)
  - DatabasesCollection (list, get, create, delete)
  - DaemonsCollection (list, get, create, delete, restart)
  - Dependency injection via fetch option for testing
  - Add `createMockFetch()` test utility for SDK unit tests [[#24], [0af82b6]]
  - Add `BaseCollection` abstract class; extend all SDK resource classes with it [[#25], [1f3c637]]
  - Add `AsyncPaginatedIterator` and `all()` async iterator methods to collections [[#26], [1fc9788]]
  - Add missing resource collections: backups, commands, scheduled-jobs, monitors, firewall-rules, ssh-keys, security-rules, redirect-rules, nginx-templates, recipes [[#41], [308d9f7]]

- **Core** (`@studiometa/forge-core`):
  - ExecutorContext with DI for testability
  - createTestExecutorContext() with proxy client
  - RESOURCES and ACTIONS constants (single source of truth)
  - 59 executor functions across 15 resource groups:
    - Servers: list, get, create, delete, reboot
    - Sites: list, get, create, delete
    - Deployments: list, deploy, getOutput, getScript, updateScript
    - Certificates: list, get, create, delete, activate
    - Databases: list, get, create, delete
    - Daemons: list, get, create, delete, restart
    - Firewall Rules: list, get, create, delete
    - SSH Keys: list, get, create, delete
    - Security Rules: list, get, create, delete
    - Redirect Rules: list, get, create, delete
    - Monitors: list, get, create, delete
    - Nginx Templates: list, get, create, update, delete
    - Recipes: list, get, create, delete, run
  - Add typed options interfaces per executor (`types.ts` per resource folder) [[#31], [453c9fd]]
  - Move text formatting out of executors into the MCP layer [[#30], [ef97aa6]]
  - Add database-users executors (list, get, create, delete, update-password) [[#40], [191271f]]

- **MCP** (`@studiometa/forge-mcp`):
  - Stdio transport with MCP SDK integration
  - Single unified `forge` tool with resource/action routing
  - Stdio-only tools: forge_configure, forge_get_config
  - Handlers for all 15 resources + env + nginx config
  - createResourceHandler() factory for DRY handler creation
  - Help system: per-resource docs with actions, fields, examples
  - Schema system: compact machine-readable specs for LLM consumption
  - Hints system: contextual suggestions after get actions
  - Instructions loaded from SKILL.md for MCP client initialization
  - Pi skill (SKILL.md) with full resource reference and workflow examples
  - Add `UserInputError` class and `ErrorMessages` constants [[#27], [c45f7a4]]
  - Add HTTP transport (h3) alongside existing stdio transport [[#29], [9858b48]]
  - Replace custom HTTP transport with official MCP Streamable HTTP transport (protocol 2025-03-26) [[#47], [ee55bfe]]
  - Add `SessionManager` with TTL-based cleanup for multi-tenant session management [[#47], [ee55bfe]]
  - Wire contextual hints end-to-end in `HandlerContext` and `createResourceHandler` [[#32], [7499b1a]]
  - Add database-users MCP handler [[#40], [191271f]]

- **MCP** (fixes):
  - Fix compact output defaulting logic to use per-action default [[#28], [52bece0]]

- **CLI** (`@studiometa/forge-cli`):
  - Add `forge-cli` package — full command-line interface for managing Laravel Forge resources [[#33], [47826e1]]
  - Add `forge-cli` to root README and create `packages/cli/README.md` [[#39], [a4a43f5]]
  - Add CLI commands for backups, commands, scheduled-jobs, user, monitors, nginx-templates, security-rules, redirect-rules [[#42], [9865cd7]]
  - Add database-users CLI commands [[#40], [191271f]]
  - Add smart `--server` and `--site` resolution by name or partial match [[#48], [131275c]]
  - Add `OutputFormatter` with `outputList()`, `outputOne()`, `isJson()` for human/table/json output [[#50], [04468e9]]

- **Infrastructure**:
  - Monorepo with npm workspaces (api → sdk → core → mcp)
  - Vite build with node18 target
  - Vitest with coverage thresholds
  - TypeScript strict mode
  - oxlint + oxfmt (Rust-based linting/formatting)
  - husky + lint-staged pre-commit hooks
  - Renovate bot configuration
  - CI workflow: lint, build, typecheck, test+coverage, semgrep
  - Publish workflow: npm publish with provenance on tag push
  - Documentation: README.md, CONTRIBUTING.md, CLAUDE.md, package READMEs

[#24]: https://github.com/studiometa/forge-tools/pull/24
[#25]: https://github.com/studiometa/forge-tools/pull/25
[#26]: https://github.com/studiometa/forge-tools/pull/26
[#27]: https://github.com/studiometa/forge-tools/pull/27
[#28]: https://github.com/studiometa/forge-tools/pull/28
[#29]: https://github.com/studiometa/forge-tools/pull/29
[#30]: https://github.com/studiometa/forge-tools/pull/30
[#31]: https://github.com/studiometa/forge-tools/pull/31
[#32]: https://github.com/studiometa/forge-tools/pull/32
[#33]: https://github.com/studiometa/forge-tools/pull/33
[#39]: https://github.com/studiometa/forge-tools/pull/39
[#40]: https://github.com/studiometa/forge-tools/pull/40
[#41]: https://github.com/studiometa/forge-tools/pull/41
[#42]: https://github.com/studiometa/forge-tools/pull/42
[#47]: https://github.com/studiometa/forge-tools/pull/47
[0af82b6]: https://github.com/studiometa/forge-tools/commit/0af82b6
[1f3c637]: https://github.com/studiometa/forge-tools/commit/1f3c637
[1fc9788]: https://github.com/studiometa/forge-tools/commit/1fc9788
[308d9f7]: https://github.com/studiometa/forge-tools/commit/308d9f7
[453c9fd]: https://github.com/studiometa/forge-tools/commit/453c9fd
[ef97aa6]: https://github.com/studiometa/forge-tools/commit/ef97aa6
[191271f]: https://github.com/studiometa/forge-tools/commit/191271f
[c45f7a4]: https://github.com/studiometa/forge-tools/commit/c45f7a4
[9858b48]: https://github.com/studiometa/forge-tools/commit/9858b48
[7499b1a]: https://github.com/studiometa/forge-tools/commit/7499b1a
[52bece0]: https://github.com/studiometa/forge-tools/commit/52bece0
[47826e1]: https://github.com/studiometa/forge-tools/commit/47826e1
[a4a43f5]: https://github.com/studiometa/forge-tools/commit/a4a43f5
[9865cd7]: https://github.com/studiometa/forge-tools/commit/9865cd7
[ee55bfe]: https://github.com/studiometa/forge-tools/commit/ee55bfe
[#48]: https://github.com/studiometa/forge-tools/pull/48
[#50]: https://github.com/studiometa/forge-tools/pull/50
[131275c]: https://github.com/studiometa/forge-tools/commit/131275c
[04468e9]: https://github.com/studiometa/forge-tools/commit/04468e9
