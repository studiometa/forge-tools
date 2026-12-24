# @studiometa/forge-cli

[![npm version](https://img.shields.io/npm/v/@studiometa/forge-cli?style=flat&colorB=3e63dd&colorA=414853)](https://www.npmjs.com/package/@studiometa/forge-cli)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg?style=flat&colorB=3e63dd&colorA=414853)](https://opensource.org/licenses/MIT)

CLI tool for managing Laravel Forge servers, sites, and deployments. Optimized for both AI agents and human users.

## Installation

```bash
npm install -g @studiometa/forge-cli

# Or use directly with npx
npx @studiometa/forge-cli --help
```

## Configuration

Credentials can be provided in three ways (highest priority first):

1. **CLI flags**: `--token <token>`, `--org <slug>`
2. **Environment variables**: `FORGE_API_TOKEN`, `FORGE_ORG`
3. **Config file** (XDG-compliant):

```bash
forge config set apiToken YOUR_FORGE_TOKEN
forge config set organizationSlug your-org-slug
forge config get
forge config delete
```

| Platform | Config path                                             |
| -------- | ------------------------------------------------------- |
| Linux    | `~/.config/forge-tools/config.json`                     |
| macOS    | `~/Library/Application Support/forge-tools/config.json` |
| Windows  | `%APPDATA%/forge-tools/config.json`                     |

## Commands

```
forge <command> [subcommand] [options]
```

| Command             | Alias   | Description                                                          |
| ------------------- | ------- | -------------------------------------------------------------------- |
| `config`            |         | Manage CLI configuration (`set`, `get`, `delete`)                    |
| `servers`           | `s`     | List, get, create, update, reboot servers                            |
| `sites`             |         | List, get sites; apply a site file                                   |
| `load-balancer`     |         | Apply a load balancer file                                           |
| `deployments`       | `d`     | List deployments, trigger deploys, deploy script                     |
| `databases`         | `db`    | List, get databases on a server                                      |
| `database-users`    |         | List, get, create, delete database users on a server                 |
| `daemons`           |         | List, get, restart daemons on a server                               |
| `backups`           |         | List, get, create, update, delete database backups                   |
| `storage-providers` |         | List, get, create, delete backup storage providers                   |
| `commands`          |         | List, get, create commands on a server                               |
| `scheduled-jobs`    |         | List, get, create, delete scheduled jobs on a server                 |
| `monitors`          |         | List, get, create, delete monitors on a server                       |
| `env`               |         | Get, update environment variables for a site                         |
| `nginx`             |         | Get, update Nginx configuration for a site                           |
| `nginx-templates`   |         | List, get, create, update, delete Nginx templates                    |
| `php`               |         | PHP versions, config files, limits and OPcache                       |
| `certificates`      | `certs` | List, get, create, delete, activate, deactivate SSL certificates     |
| `firewall-rules`    | `fw`    | List, get firewall rules on a server                                 |
| `ssh`               |         | Open an SSH session to a server                                      |
| `ssh-keys`          |         | List, get, sync SSH keys on servers                                  |
| `security-rules`    |         | List, get, create, delete security rules for a site                  |
| `redirect-rules`    |         | List, get, create, delete, export, import, reorder redirect rules    |
| `events`            |         | List, get events of the organization or a server, print their output |
| `network`           |         | Get, update the network of a server                                  |
| `deploy-key`        |         | Get, create, delete the deploy key of a site                         |
| `git`               |         | Update the repository and branch of a site                           |
| `recipes`           |         | List, get, run recipes                                               |
| `user`              |         | Get the authenticated user's profile                                 |
| `completion`        |         | Install shell completion (bash, zsh, fish)                           |

Run `forge <command> --help` for detailed usage of each command.

## Quick Start

```bash
# Save your API token
forge config set YOUR_FORGE_TOKEN

# List all servers
forge servers list

# List sites on a server
forge sites list --server 123

# Deploy a site
forge deployments deploy --server 123 --site 456

# Get environment variables
forge env get --server 123 --site 456
```

## Output Formats

All list/get commands support `--format`:

| Format | Flag             | Description                          |
| ------ | ---------------- | ------------------------------------ |
| Human  | `--format human` | Colored, readable output (default)   |
| JSON   | `--format json`  | Structured JSON for programmatic use |
| Table  | `--format table` | ASCII table                          |

```bash
forge servers list --format json
forge sites list --server 123 --format table
```

## Command Reference

### `config` — Manage configuration

```bash
forge config set apiToken <token>              # Save API token
forge config set organizationSlug <slug>       # Save organization slug
forge config get                               # Show current config (masked)
forge config delete                            # Delete all stored config
```

### `servers` (`s`) — Manage servers

```bash
forge servers list                  # List all servers
forge servers get <id>              # Get server details
forge servers public-key <id>       # Print the public key of the forge user, for the git host
forge servers reboot <id>           # Reboot a server
forge servers update <id> [--name <name>] [--ip-address <ip>] [--private-ip <ip>] [--timezone <tz>] [--tag <tag>...]
forge servers create --name <name> --ip-address <ip> [--php-version php84 --database mariadb1011]
                                    # Create a server (Custom VPS by default)
```

### `sites` — Manage sites

```bash
forge sites list --server <id>              # List sites on a server
forge sites get <site_id> --server <id>     # Get site details
forge sites apply --file site.json --check  # Print the plan, change nothing
forge sites apply --file site.json          # Make the site match the file
forge sites apply --file site.json --force  # Also set the security rule passwords, request failed certificates again
```

#### Declare a site in a file with `sites apply`

`sites apply` makes a Forge site match a JSON file kept in the project, for example `config/forge/production/site.json`. Only `server` and `domain` are required. A key that is absent is not managed: `apply` does not read it, compare it or change it.

```json
{
  "$schema": "https://unpkg.com/@studiometa/forge-cli/schemas/site.schema.json",
  "server": "web-1",
  "domain": "example.com",
  "wwwRedirect": "to-www",
  "wildcards": false,
  "type": "php",
  "php": "php83",
  "webDirectory": "/public",
  "repository": {
    "provider": "custom",
    "url": "https://git.example.com/group/project.git",
    "branch": "main"
  },
  "database": { "name": "example", "user": "example" },
  "env": { "APP_ENV": "production" },
  "nginx": "nginx.conf",
  "deployScript": "deploy.sh",
  "redirects": [{ "from": "/old-path", "to": "/new-path", "type": "permanent" }],
  "certificate": "letsencrypt",
  "pushToDeploy": true,
  "workers": [
    { "command": "{{ FORGE_PHP }} artisan queue:work database --queue=default", "processes": 4 }
  ],
  "schedule": [
    {
      "command": "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run",
      "frequency": "minutely"
    }
  ]
}
```

| Key                                         | What `apply` does                                                                                                                                                                                                                                                                                                                   |
| ------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server`, `domain`                          | Find the server and the site by exact name (never a partial match, with or without `--exact`). `server` can also be an ID                                                                                                                                                                                                           |
| `type`, `php`, `webDirectory`, `repository` | Create the site when it is missing (`type` is then required) and wait until Forge installs it. On an existing site, update `php`, `webDirectory` and the branch                                                                                                                                                                     |
| `isolatedUser`                              | Create the site isolated, with this Linux user (lowercase letters, digits, `-` and `_`, at most 32 characters). The workers and scheduled jobs of the site run as this user. On an existing site, the plan warns when the user differs: Forge cannot change it (see below)                                                          |
| `aliases`                                   | Add the missing aliases. Never remove one                                                                                                                                                                                                                                                                                           |
| `wwwRedirect`                               | `to-www`, `from-www` or `none`. Create the site with this redirect. On an existing site, update the redirect of the primary domain when it differs. Aliases always get `none`                                                                                                                                                       |
| `wildcards`                                 | `true` or `false`: "Allow wildcard subdomains" (`*.example.com`). Create the site with this setting. On an existing site, update the primary domain when it differs (see below). Aliases always get `false`                                                                                                                         |
| `database`                                  | Create the database and the user when they are missing. A new user gets a random password, written only into the site `.env` (`DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD`, see below). An array declares several databases (see below)                                                                                              |
| `env`                                       | On a new site, write the whole `.env` (see below). On an existing site, add the missing keys. A key with another value on Forge is reported, never overwritten                                                                                                                                                                      |
| `deployScript`                              | Deploy script file, relative to the site file, or `{ "file", "env" }` to write variables at the top of the script (see below). Written when it differs from Forge. CRLF and the final newline do not count. On a new site, written once Forge installs the site                                                                     |
| `redirects`                                 | Redirect rules in their order (`from`, `to`, `type`: `redirect` for 302 or `permanent` for 301). Delete the rules that the file does not declare, create the missing ones, then put them in the order of the file. A changed rule is deleted, then created again. `[]` deletes all the rules. Two rules never have the same `from`  |
| `securityRules`                             | Security rules (HTTP basic authentication), matched by `name`: create the missing ones, update the `path` when it differs, delete the ones that the file does not declare (`[]` deletes all). Passwords come from environment variables (see below)                                                                                 |
| `certificate`                               | `letsencrypt`: a certificate for each domain of the file (`domain` and `aliases`). Keep an active certificate (the plan warns when it has another type), activate the last installed one, or request one. Forge installs and activates a new certificate later. A failed request is requested again only with `--force` (see below) |
| `pushToDeploy`                              | `true` or `false`: Forge deploys the site when the branch receives a push. Create the site with this setting. On an existing site, update it when it differs                                                                                                                                                                        |
| `deploymentRetention`                       | Number of releases (1 to 100) that Forge keeps. Only for a site with zero-downtime deployments: on another site, the plan warns and `apply` does not change it                                                                                                                                                                      |
| `nginx`                                     | Nginx file, relative to the site file, with Forge template variables. Rendered for the site and written when it differs from Forge (see below)                                                                                                                                                                                      |
| `workers`                                   | Forge background processes of the site. Create the missing ones, delete the ones of the site that the file does not declare. The directory defaults to the site root. `name` is optional (see below). Commands and directories use the variables below                                                                              |
| `schedule`                                  | Forge scheduled jobs of the site (`minutely`, `hourly`, `nightly`, `weekly`, `monthly`, `reboot`, or `custom` with `cron`). Commands use the variables below                                                                                                                                                                        |

Forge keeps "Allow wildcard subdomains" in two places. On a site created since October 2025, each domain has the setting and its own Nginx file: `apply` compares and updates the primary domain. On an older site, the setting belongs to the site (`wildcards` in `forge sites get`) and to its one Nginx file, and its domains always report `false`: `apply` compares with the site, and when it differs, it only warns, because the Forge API cannot change it. `apply` tells the two apart by the Nginx file of the primary domain, which is empty on an older site.

Forge sets its own `$FORGE_*` variables when it deploys, but it cannot know values of the pipeline, such as a release version. `deployScript.env` names variables that `apply` writes as `export NAME='value'` after the `#!` line of the script, before the content of the file. A value can use environment variables of the shell that runs `apply` (`{{ NAME }}`). A missing variable gives an empty value:

```json
{
  "deployScript": {
    "file": "../deploy.sh",
    "env": { "RELEASE_VERSION": "{{ RELEASE_VERSION }}", "COMMIT": "{{ CI_COMMIT_SHA }}" }
  }
}
```

These values change with each pipeline: `--check` removes these `export` lines from the script on Forge and compares only the content of the file, so a merge request pipeline stays in sync. `apply` writes the script when the content or a value differs.

Forge never returns the credentials of a security rule, so `apply` compares the name and the path only. Each `password` uses at least one environment variable of the shell that runs `apply`, e.g. a CI variable, so no password is in the file. A file with a literal password is invalid (exit `3`). `apply` renders the passwords only for the rules that it creates or updates, and exits `3` before any change when one of their variables is missing or empty. `--check` needs no variable. The plan shows the usernames, never a password. After a change of a password or a username, run `apply --force` once: it sets the credentials of every declared rule again. `--check --force` shows these updates and exits `1`.

```json
{
  "securityRules": [
    {
      "name": "staging",
      "credentials": [{ "username": "client", "password": "{{ BASIC_AUTH_PASSWORD }}" }]
    }
  ]
}
```

Let's Encrypt checks that each domain points to the server, so a certificate request fails when the DNS is not ready, and Let's Encrypt limits the failed requests. When the last certificate of a domain failed, `apply` warns and does not request it again. Fix the DNS, then run `apply --force` once.

A site that serves `www.example.com` is named by its apex domain, `"domain": "example.com"`, with `"wwwRedirect": "to-www"`: do not declare `www.example.com` as `domain` with `example.com` as an alias.

For an application that does not read the Laravel names, `database.env` maps the database name, the user and the password to other `.env` keys. Each key is optional and defaults to the Laravel name. Other values, such as the host, go in `env`:

```json
{
  "database": {
    "name": "example",
    "user": "example",
    "env": { "name": "DB_NAME", "user": "DB_USER", "password": "DB_PASSWD" }
  },
  "env": { "DB_SERVER": "127.0.0.1" }
}
```

`database` can also be an array, for a site with several databases. Each entry creates its database and its user when they are missing. Two entries can name the same user: `apply` creates it once, with access to the databases of both entries, and writes its generated password into the `password` key of each entry. With several entries there is no Laravel default: each entry sets `env.name`, `env.user` and `env.password`, two entries never write the same `.env` key and never declare the same database, otherwise the file is invalid (exit `3`) before any API call. Forge links a new site to the first database and its user.

```json
{
  "database": [
    {
      "name": "app",
      "user": "app",
      "env": { "name": "DB_DATABASE", "user": "DB_USERNAME", "password": "DB_PASSWORD" }
    },
    {
      "name": "app_logs",
      "user": "app",
      "env": { "name": "LOGS_DATABASE", "user": "LOGS_USERNAME", "password": "LOGS_PASSWORD" }
    }
  ]
}
```

Like a single database, a user that exists keeps its access and its password: `apply` does not give it access to a new database (the plan warns), because the Forge API cannot list the databases of a user, and an update of its `database_ids` could remove the ones it has.

When `apply` creates the site, the site file owns the whole `.env`: once Forge installs the site, `apply` writes a `.env` with the `env` keys and the generated database keys only. When Forge creates the site from a repository, it copies the `.env.example` of the repository into `.env`: `apply` drops these keys and values. The plan shows it as `+ write .env with these keys only (...)`. On an existing site, `apply` only adds the missing keys and never replaces a value. A site file with neither `env` nor `database` does not touch the `.env`.

`nginx` points to an Nginx file that uses the variables of [Forge Nginx templates](https://forge.laravel.com/docs/servers/nginx-templates). `apply` renders the file locally with the values of the site, so one file works on any server, without a template on the server:

| Variable                                        | Value                                                                                                    |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `{{SITE}}`, `{{SITE_ID}}`, `{{USER}}`           | Site name (`www.example.com`), site ID (`456`), site user (`forge`)                                      |
| `{{DOMAINS}}`                                   | Site name and aliases, separated by spaces                                                               |
| `{{ROOT_PATH}}`, `{{PATH}}`, `{{DIRECTORY}}`    | Site root, web directory (`/home/forge/www.example.com/public`) and its relative path (`/public`)        |
| `{{PROXY_PASS}}`                                | PHP-FPM socket, e.g. `unix:/var/run/php/php8.3-fpm.sock` (`php8.3-fpm-<user>.sock` for an isolated site) |
| `{{PORT}}`, `{{PORT_V6}}`                       | `80` and `[::]:80` (with `default_server` for the site named `default`)                                  |
| `{{SERVER_PUBLIC_IP}}`, `{{SERVER_PRIVATE_IP}}` | IP addresses of the server (empty when there is no private IP)                                           |

Spaces inside the braces are allowed (`{{ SITE_ID }}`). An unknown variable is an error (exit `3`). On a new site, `apply` writes the file after Forge installs the site. On an existing site, the plan shows the diff from Forge to the rendered file (CRLF and the final newline do not count), and `apply` writes it. When `apply` also changes the site or its aliases, it reads the site again and renders the file with the new values. Forge returns the full `server` block on old servers and only its content on recent ones: write the file in the same form as `forge nginx get` prints it.

Forge clones the repository when it creates the site, with the key of the `forge` user of the server. Forge also gives a copy of this key to the user of an isolated site. Add this key to the git host (for example as a deploy key) before `apply` creates the site:

```bash
forge servers public-key web-1 > server.pub   # The key only; --format json gives { "public_key": "..." }
```

By default, all the sites of a server run as the `forge` user, so one application can read the `.env` of another. With `isolatedUser`, Forge creates the site with its own Linux user, in `/home/<user>/<domain>`:

```json
{ "server": "web-1", "domain": "app.example.com", "type": "other", "isolatedUser": "my-app" }
```

- Give each site its own user: two sites with the same user can read the files of each other. The `forge` user can read the files of every isolated user.
- Forge sets the user only when it creates the site. To isolate an existing site, create a new one.
- The workers and scheduled jobs of an isolated site run as its user, also when the file has no `isolatedUser`. `apply` replaces the ones of the site that run as `forge`.
- Forge installs a copy of the SSH key of the server as the key of the isolated user, so an isolated site clones its repository at creation like any other site: the git host must accept the key of the server (`forge servers public-key`, above).

Isolation protects the files of a site, not these two things:

- Every isolated user can run `sudo supervisorctl stop`, `start` and `restart` on all the workers of the server, also on those of the other sites.
- All the isolated users have the same git key: each one can clone every repository that accepts the key of the server.

When the first clone of a new site fails, Forge deletes the site and its isolated user a few seconds later, and `apply` stops with an error. Check that the git host accepts the key of the server, then run `apply` again.

Forge can refuse the `.env` of a new site for about a minute after its installation: `apply` tries again for 2 minutes.

The commands of `workers` and `schedule`, and the `directory` of a worker, can use variables named after the [environment variables of the Forge deploy script](https://forge.laravel.com/docs/sites/deployments#environment-variables). Only the values that stay the same between deployments are available:

| Variable                | Value                                                                                                                        |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `{{FORGE_PHP}}`         | PHP binary of the site, e.g. `php8.3`                                                                                        |
| `{{FORGE_PHP_FPM}}`     | PHP-FPM service of the site, e.g. `php8.3-fpm`                                                                               |
| `{{FORGE_SERVER_ID}}`   | Server ID (`123`)                                                                                                            |
| `{{FORGE_SITE_ID}}`     | Site ID (`456`)                                                                                                              |
| `{{FORGE_SITE_PATH}}`   | Deployment path: the site folder, or its `current` folder with zero-downtime deployments (`/home/forge/example.com/current`) |
| `{{FORGE_SITE_USER}}`   | Site user (`forge`, or the isolated user)                                                                                    |
| `{{FORGE_SITE_BRANCH}}` | Branch of the site repository (an error when the site has none)                                                              |

The syntax and the rules are the same as in the Nginx file: spaces inside the braces are allowed and an unknown variable is an error (exit `3`). Only the variables are rendered: the rest of the command goes to Forge byte for byte, so `$(date)`, `~`, `$HOME`, `$FORGE_PHP`, quotes, `&&` and globs stay for the shell. A relative `artisan` stays relative: a scheduled job does not run in the site folder, so write `{{ FORGE_SITE_PATH }}/artisan`. On a new site, the plan shows the commands with their variables, `(variables rendered once the site exists)`, and `apply` renders them after Forge installs the site.

A worker or a scheduled job matches the file when its command (rendered), directory, processes (or frequency) and user are the same. Commands are compared after normalization: quotes (`'database'` and `database`) and repeated spaces do not count as differences. Forge cannot update a worker: a changed worker is created again, then the old one is deleted.

Forge refuses two background processes with the same name on a server, but its API never returns a name. `apply` names a new worker after the site, with an index: `example.com-1`, `example.com-2`… When Forge refuses a name because another process of the server has it, `apply` tries the next index. A worker can also have its own `name` (at most 255 characters, different for each worker of the file):

```json
{ "workers": [{ "name": "example queue", "command": "{{ FORGE_PHP }} artisan queue:work" }] }
```

- `apply` uses the name only when it creates a worker. It never compares names: a worker with another name on Forge stays as it is, without a restart, and a change of `name` alone does nothing. To rename a worker that exists, use the Forge dashboard.
- When a worker with a `name` changes, its old version still runs, with this name, when `apply` creates the new one. The new one then gets `example queue-2` (or the next free index) and keeps it: the next run shows no difference. The plan tells when this can happen.
- When `apply` deletes no worker of the site and Forge refuses the `name`, another process of the server has it, maybe one of another site: `apply` stops with an error and deletes no worker. `--check` cannot see this, and the changes that `apply` made before the workers stay. Change the name, then run `apply` again.

`workers` and `schedule` delete what the file does not declare, so `apply` deletes only what surely belongs to the site, because a server often hosts several sites:

- A scheduled job belongs to the site when Forge lists it on the site, or when its command uses the site path and no other site path.
- A worker belongs to the site when its directory is the site path or inside it. Without a directory, its command must use the site path and no other site path, and Forge must associate it with the site.
- Paths are compared on whole segments: `/home/forge/example.com` does not own `/home/forge/example.com-staging` or `/home/forge/example.com.old`.
- Workers and scheduled jobs that run as `root` are never deleted, and neither are the ones whose owner is not certain: they are reported as kept.
- Without the `workers` key, no worker is read or deleted. With `"workers": []`, all the workers of the site are deleted. The same applies to `schedule`, `redirects` and `securityRules`.
- The site, its aliases, its database and its `.env` keys are never deleted. Only on a site that `apply` creates, the `.env` that Forge copies from `.env.example` is replaced.

Forge does not report the method of a site: it is only in the Nginx upstream file on the load balancer. `apply` sends it with the nodes, so a change of `method` alone needs `--force`. With `--force`, `apply` replaces the nodes and sets the method even when the nodes match. Forge then rewrites the upstream file and reloads Nginx on the load balancer: use `--force` once after a change of `method`, not in every pipeline. `--check --force` shows this change and exits `1`.

With `--check`, `apply` prints the plan and changes nothing. It exits `0` when Forge matches the file, `1` when it differs, and another code on an error (`3` for an invalid file). Every deletion shows its ID and full command. The plan gives `.env` key names only, never values, and shows a generated password as `<generated>`. With `--format json`, it prints `{ "inSync": false, "changes": [...], "warnings": [...] }`.

Run `--check` in merge request pipelines and `apply` on the main branch:

```bash
forge sites apply --file config/forge/production/site.json --check
forge sites apply --file config/forge/production/site.json
```

An [agent skill](https://agentskills.io) for site files and load balancer files ships with the package, in `skills/forge-site-files/SKILL.md`. Copy it, or link it, into the skills folder of your agent (for example `.claude/skills/forge-site-files/`).

### `load-balancer` — Manage the site of a load balancer

```bash
forge load-balancer apply --file load-balancer.json --check  # Print the plan, change nothing
forge load-balancer apply --file load-balancer.json          # Make the load balancer match the file
forge load-balancer apply --file load-balancer.json --force  # Also send the nodes and the method, request failed certificates again
```

`load-balancer apply` makes the site of a load balancer match a JSON file kept in the project, `config/forge/load-balancer.json`, next to the site files of `sites apply`. A project has one load balancer. Each node is an environment of the project: the site file `<environment>/site.json`, in the folder of the load balancer file, gives the server and the site of the node. The site of the load balancer gets the `domain`, the `aliases`, the `wildcards` and the `wwwRedirect` of these site files.

```json
{
  "$schema": "https://unpkg.com/@studiometa/forge-cli/schemas/load-balancer.schema.json",
  "server": "lb-1",
  "method": "round_robin",
  "certificate": "letsencrypt",
  "nodes": [
    { "environment": "production", "port": 80 },
    { "environment": "production-2", "port": 80, "weight": 2, "backup": true }
  ]
}
```

| Key                                        | What `apply` does                                                                                                                                                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `server`                                   | The load balancer, by exact name or ID                                                                                                                                                                                                            |
| `method`                                   | `round_robin` (default), `least_conn` or `ip_hash`. Forge does not report the method: `apply` sets it with the nodes, and a different method alone is not a change: use `--force`                                                                 |
| `certificate`                              | `letsencrypt`: a certificate for each domain of the site of the load balancer (the `domain` and the `aliases` of the site files), as with `sites apply`. Declare it here, not in the site files of the nodes: the DNS points to the load balancer |
| `nodes[].environment`                      | Required. The folder of the site file of the node. Two nodes cannot use the same environment                                                                                                                                                      |
| `nodes[].port`, `weight`, `backup`, `down` | Port of the site on its server (default `80`), weight (default `1`), backup node and down node (default `false`)                                                                                                                                  |

Before any change, `apply` reads the site file of each node with the same validation as `sites apply`. The site files must declare the same `domain`, `aliases`, `wildcards` and `wwwRedirect` (all set to the same value, or all without it), and each site must exist on its server: run `forge sites apply` (or the provision job of the environment) first. Otherwise `--check` and `apply` exit `3`.

The site of the load balancer is the one named `domain` or one of the `aliases`, without case. When two sites match, `apply` exits `3`. When no site matches, `apply` creates it with the nodes and the method, waits until Forge installs it, then adds the aliases and sets the `www` redirect. On an existing site, `apply` replaces the nodes when they differ (in any order), adds the missing aliases (`POST .../domains`, like `sites apply`) and updates the `www` redirect of the primary domain when the site files set `wwwRedirect` and it differs (`PATCH .../domains/{domain}`). It never deletes the site or an alias. With `certificate`, it requests the certificates of the domains once the aliases exist; `--force` also requests again a certificate that failed. The plan warns when the site file of a node declares `certificate`. The DNS points to the load balancer, so a change of node needs no DNS change.

To move a site to another server, declare the new server in a new environment, run `sites apply` and deploy it, test it, then change the nodes of the load balancer file.

With `--check`, `apply` prints the plan and changes nothing. It exits `0` when Forge matches the file, `1` when it differs, and another code on an error (`3` for an invalid file). With `--format json`, it prints `{ "inSync": false, "changes": [...], "warnings": [...] }`.

### `deployments` (`d`) — Manage deployments

```bash
forge deployments list --server <id> [--site <id>]                        # List deployments (every site of the server without --site)
forge deployments deploy --server <id> --site <id>                        # Trigger a deployment
forge deployments deploy --server <id> --site <id> --script-file deploy.sh  # Upload the script, then deploy
forge deployments logs [id] --server <id> --site <id>                     # Show deployment output (latest if no id)
forge deployments script --server <id> --site <id>                        # Print the deployment script
forge deployments update-script --server <id> --site <id> --file deploy.sh  # Update the script from a file
forge deployments update-script --server <id> --site <id> --file -        # Update the script from stdin
forge deployments update-script --server <id> --site <id> --content "..." # Update the script from a string
forge deployments update-script --server <id> --site <id> --file deploy.sh --check  # Compare only, do not write
```

The `deploy` command waits for deployment to complete, showing live progress. On completion it prints the deployment log and elapsed time.

Keep the deployment script in your repository: `update-script` takes exactly one of `--file` or `--content` and rejects an empty script. With `deploy --script-file`, the script is uploaded first; if the upload fails, the deployment does not start and the command exits non-zero.

#### Detect drift in CI with `--check`

`--check` on `deployments update-script`, `env update`, `nginx update` and `php update-config` compares your local file with the content on Forge and does not write anything. Line endings (CRLF and LF) and a single trailing newline are ignored.

- In sync: prints "in sync" and exits `0`.
- Different: prints a unified line diff (`-` remote, `+` local) and exits `1`.
- With `--format json`: prints `{ "inSync": true }` or `{ "inSync": false, "diff": "..." }`.

Run it in a pipeline to fail the job when someone changed the deployment script in the Forge UI:

```bash
forge deployments update-script --server 123 --site 456 --file deploy.sh --check
```

For `env update --check`, the comparison uses variables, not text: comments, blank lines and order are ignored. The output gives only variable names (added, removed, changed) and never values, in human and json formats (`{ "inSync": false, "diff": { "added": [], "removed": [], "changed": [] } }`), because CI logs are often visible to the whole team.

### `databases` (`db`) — Manage databases

```bash
forge databases list --server <id>              # List databases
forge databases get <db_id> --server <id>       # Get database details
```

### `daemons` — Manage background processes

```bash
forge daemons list --server <id>                    # List daemons
forge daemons get <daemon_id> --server <id>         # Get daemon details
forge daemons restart <daemon_id> --server <id>     # Restart a daemon
```

### `env` — Manage environment variables

```bash
forge env get --server <id> --site <id>                             # Get .env content
forge env update --server <id> --site <id> --file .env              # Update .env from a file
forge env update --server <id> --site <id> --file -                 # Update .env from stdin
forge env update --server <id> --site <id> --content "KEY=value"    # Update .env from a string
forge env update --server <id> --site <id> --file .env --check      # Compare variable names only, do not write
```

`update` takes exactly one of `--file` or `--content` and rejects empty content. Prefer `--file`: a value given with `--content` stays in your shell history.

### `nginx` — Manage Nginx configuration

```bash
forge nginx get --server <id> --site <id>                               # Get Nginx config
forge nginx update --server <id> --site <id> --file nginx.conf          # Update Nginx config from a file
forge nginx update --server <id> --site <id> --file -                   # Update Nginx config from stdin
forge nginx update --server <id> --site <id> --content "server { ... }" # Update Nginx config from a string
forge nginx update --server <id> --site <id> --file nginx.conf --check  # Compare only, do not write
```

`update` takes exactly one of `--file` or `--content` and rejects empty content.

### `php` — Manage PHP

```bash
forge php list --server <id>                                                        # List installed PHP versions
forge php config --server <id> --version 8.3 --type fpm                             # Print the FPM php.ini
forge php config --server <id> --version 8.3 --type pool --user forge               # Print the FPM pool config
forge php update-config --server <id> --version 8.3 --type cli --file php.ini       # Replace the CLI php.ini from a file
forge php update-config --server <id> --version 8.3 --type fpm --file -             # Replace the FPM php.ini from stdin
forge php update-config --server <id> --version 8.3 --type fpm --file php.ini --check  # Compare only, do not write
forge php max-upload-size --server <id>                                             # Print the max upload size (MB)
forge php set-max-upload-size 128 --server <id>                                     # Set the max upload size (MB)
forge php max-execution-time --server <id>                                          # Print the max execution time (seconds)
forge php set-max-execution-time 120 --server <id>                                  # Set the max execution time (seconds)
forge php opcache --server <id>                                                     # Print the OPcache status
forge php enable-opcache --server <id>                                              # Enable OPcache
forge php disable-opcache --server <id>                                             # Disable OPcache
```

`--version` takes a PHP version ID from `forge php list`, or a version such as `8.3`, `php83` or `php8.3`. `--type` is `cli` (CLI php.ini), `fpm` (FPM php.ini) or `pool` (FPM pool); `--user` applies to `pool` only. `update-config` replaces the whole file, takes exactly one of `--file` or `--content`, rejects empty content and supports `--check` (see [Detect drift in CI with `--check`](#detect-drift-in-ci-with---check)).

### `certificates` (`certs`) — Manage SSL certificates

```bash
forge certificates list --server <id> --site <id> [--domain <id>]                 # List certificates
forge certificates get [cert_id] --server <id> --site <id> --domain <id>          # Get a certificate
forge certificates create --server <id> --site <id> --domain <id> --type letsencrypt  # Request a certificate
forge certificates delete <cert_id> --server <id> --site <id> --domain <id>       # Delete a certificate
forge certificates activate <cert_id> --server <id> --site <id> --domain <id>     # Activate a certificate
forge certificates deactivate <cert_id> --server <id> --site <id> --domain <id>   # Deactivate a certificate
```

`create` takes `--type letsencrypt` (default; `--verification-method http-01|dns-01`, `--key-type ecdsa|rsa`), `--type existing` (`--key-file`, `--certificate-file`), `--type csr` (`--csr-domain`, `--sans`, `--country`, `--state`, `--city`, `--organization`, `--department`) or `--type clone` (`--certificate-id`). `--enable` activates an existing or cloned certificate once installed.

Each domain of a site has its certificates, and one of them is active. `list` without `--domain` lists the certificates of every domain of the site. `get` without a certificate ID gets the active certificate of the domain. `--domain` takes the ID of a domain record of the site.

### `firewall-rules` (`fw`) — Manage firewall rules

```bash
forge firewall-rules list --server <id>                 # List firewall rules
forge firewall-rules get <rule_id> --server <id>        # Get rule details
```

### `ssh` — Open an SSH session to a server

```bash
forge ssh <server>                              # Interactive session (forge@<ip>)
forge ssh <server> --user deploy                # Connect as a custom user
forge ssh <server> --private                    # Connect over the private IP
forge ssh <server> --port 2222                  # Override the SSH port
forge ssh <server> uptime                       # Run a remote command, then exit
forge ssh <server> --dry-run                    # Print the ssh command instead
```

Requires your local SSH key to be authorized on the server; this command launches `ssh`, it does not upload keys.

### `ssh-keys` — Manage SSH keys

```bash
forge ssh-keys list --server <id>               # List SSH keys
forge ssh-keys get <key_id> --server <id>       # Get SSH key details
forge ssh-keys sync --file keys --server <id> --dry-run     # Show what sync would change
forge ssh-keys sync --file keys --server 1,2 --server web-3 # Add the missing keys
forge ssh-keys sync --file keys --all-servers --prune       # Also remove keys not in the file
forge ssh-keys sync --file - --server <id> --user deploy    # Read the keys from stdin, for user deploy
```

`sync` makes the SSH keys of a server user (`--user`, default `forge`) match a file in `authorized_keys` format: one `<type> <base64> [comment]` per line, blank lines and `#` comments ignored. A malformed line stops the command with its line number. Each key gets the name `<comment slug>-<first 8 hex chars of the SHA-256 of the key>`. The Forge API does not return public keys, so keys are matched by name, and a changed key gets a new name. The command prints the plan per server (`+` add, `-` remove, `=` unchanged), applies it, then prints the result. It only adds keys, unless you give `--prune`; `--dry-run` changes nothing. Servers run one after the other. When an operation fails, the other operations still run and the command exits non-zero. When an add fails on a server, the removals on that server are skipped, so nobody loses access. `--format json` prints one document, `{ dry_run, servers: [{ id, name, added, removed, unchanged, errors }] }`. With `--dry-run`, `dry_run` is `true` and `added` and `removed` hold the planned changes.

### `scheduled-jobs` — Manage scheduled jobs (cron)

```bash
forge scheduled-jobs list --server <id>                                       # List scheduled jobs
forge scheduled-jobs get <job_id> --server <id>                               # Get scheduled job details
forge scheduled-jobs create --server <id> --command "..." --frequency hourly  # Create a job with a preset frequency
forge scheduled-jobs create --server <id> --command "..." --cron "0 3 * * *"  # Create a job with a cron expression
forge scheduled-jobs delete <job_id> --server <id>                            # Delete a scheduled job
```

`create` takes `--user` (default `forge`), `--frequency` (`minutely`, `hourly`, `nightly`, `weekly`, `monthly`, `reboot` or `custom`, default `custom`) and `--cron`, which Forge uses only when the frequency is `custom`. Add `--site <id>` to create the job on a site.

### `storage-providers` — Manage backup storage providers

```bash
forge storage-providers list                                # List storage providers
forge storage-providers list --provider custom              # Only one provider type
forge storage-providers get <id>                            # Get storage provider details
forge storage-providers delete <id>                         # Delete an unused storage provider

# Create a custom S3-compatible provider; the secret key comes from stdin
printf '%s' "$S3_SECRET_KEY" | forge storage-providers create \
  --name Backups --provider custom \
  --endpoint https://s3.example.com --region eu-west-1 --bucket my-bucket \
  --access-key "$S3_ACCESS_KEY" --secret-key-file - --format json
```

`--provider` is one of `s3`, `spaces`, `hetzner`, `ovh`, `scaleway` or `custom`. The secret key is read only from `--secret-key-file <path>` or `--secret-key-file -` (stdin), so it does not show in the shell history or the process list; one trailing newline is removed. `--assume-role` uses the EC2 instance role instead of keys. Forge never returns the keys. `--format json` prints the created provider with its `id`.

### `backups` — Manage database backups

```bash
forge backups list --server <id>                            # List backup configurations
forge backups get <id> --server <id>                        # Get backup configuration details
forge backups delete <id> --server <id>                     # Delete a backup configuration

# Back up two databases every day at 02:00 into web-1/, keep 7 backups
forge backups create --server web-1 --storage-provider Backups \
  --frequency daily --time 02:00 --retention 7 \
  --directory web-1 --databases app,wordpress
```

`--storage-provider` takes a storage provider ID or exact name and `--databases` takes database IDs or exact names, comma separated or repeated. `--frequency` is `hourly`, `daily`, `weekly` (with `--day 0` to `6`, 0 is Sunday) or `custom` (with `--cron`). `--time` is on the hour or half hour. `--retention` defaults to 5. Other options: `--bucket` (defaults to the provider bucket), `--name`, `--notification-email` and `--include-new-databases`. `forge backups update <id>` takes the same options and requires `--retention`.

### `recipes` — Manage recipes

```bash
forge recipes list                                          # List all recipes
forge recipes get <id>                                      # Get recipe details
forge recipes run <id> --servers 123,456                    # Run recipe on servers
```

### `redirect-rules` — Manage redirect rules

```bash
forge redirect-rules list --server <id> --site <id>                          # List redirect rules
forge redirect-rules create --server <id> --site <id> --from /a --to /b      # Create a redirect rule
forge redirect-rules export --server <id> --site <id> [--output rules.csv]   # Export the rules as CSV
forge redirect-rules import --server <id> --site <id> --file rules.csv [--mode append|replace]
forge redirect-rules reorder --server <id> --site <id> --ids 3,1,2           # Set the order of the rules
```

The CSV has a `from,to,type` header row. `import` adds the rules (`append`, default) or replaces the rules of the site (`replace`). `reorder` takes every rule ID of the site, in order.

### `events` — Read the events of the servers

```bash
forge events list [--server <id>] [--initiated-by <user_id>] [--ran-as <user>]  # Latest events, newest first
forge events get <id> --server <id>                                            # Get an event
forge events output <id> --server <id>                                         # Print the output of an event
```

### `network` — Manage the network of a server

```bash
forge network get --server <id>                       # List the servers in the network
forge network update --server <id> --servers 2,3      # Set the network (IDs or names)
```

The servers in the network of a server can reach it on its private IP address. `update` replaces the network.

### `deploy-key` and `git` — Manage the repository of a site

```bash
forge deploy-key get --server <id> --site <id>         # Print the deploy key of the site
forge deploy-key create --server <id> --site <id>      # Create a deploy key and print it
forge deploy-key delete --server <id> --site <id>      # Delete the deploy key
forge git update --server <id> --site <id> --repository acme/app --branch main [--provider github]
```

### `completion` — Shell completion

```bash
forge completion bash           # Install Bash completion
forge completion zsh            # Install Zsh completion
forge completion fish           # Install Fish completion
forge completion bash --print   # Print script without installing
```

## Audit Logging

All write operations (`deploy`, `create`, `delete`, `reboot`, `restart`, `update`, `run`, `activate`) are automatically logged to `~/.config/forge-tools/audit.log`. Override the path with the `FORGE_AUDIT_LOG` environment variable. Sensitive fields (tokens, passwords, storage provider keys) are redacted.

## Global Options

| Option            | Alias | Description                                      |
| ----------------- | ----- | ------------------------------------------------ |
| `--token <token>` |       | Forge API token (overrides config and env)       |
| `--org <slug>`    |       | Organization slug (overrides config and env)     |
| `--server <id>`   |       | Server ID or name (auto-resolved if non-numeric) |
| `--site <id>`     |       | Site ID or domain (auto-resolved if non-numeric) |
| `--exact`         |       | Match `--server` and `--site` names exactly      |
| `--format <fmt>`  | `-f`  | Output format: `json`, `human`, `table`          |
| `--no-color`      |       | Disable colored output                           |
| `--help`          | `-h`  | Show help                                        |
| `--version`       | `-v`  | Show version                                     |

### Exact name matching

`--server` and `--site` accept a numeric ID or a name. A name resolves to the server or site with that exact name first, then to a single partial match: `--site example.com` resolves to `shop.example.com` when no site is named `example.com`.

In CI and scripts, turn on exact matching with the `--exact` flag or the `FORGE_EXACT_MATCH=1` environment variable. A name must then match exactly (case-insensitive); otherwise the command fails and lists the near matches.

```bash
FORGE_EXACT_MATCH=1 forge deployments deploy --server 123 --site example.com
forge deployments deploy --server 123 --site example.com --exact
```

## AI Agent Integration

The CLI is designed for programmatic use by AI agents:

- Structured JSON output with `--format json`
- Consistent error messages with non-zero exit codes
- Fully non-interactive and scriptable

```bash
# Get all servers as JSON
forge servers list --format json

# Deploy and capture output
forge deployments deploy --server 123 --site 456 --format json
```

## Requirements

- **Node.js 24+**
- **Laravel Forge account** with API token

## Getting Your API Token

1. Log into [Laravel Forge](https://forge.laravel.com)
2. Go to **Account → API Tokens**
3. Create a new token with the scopes you need
4. Copy the token (it's only shown once)

## License

MIT © [Studio Meta](https://www.studiometa.fr)
