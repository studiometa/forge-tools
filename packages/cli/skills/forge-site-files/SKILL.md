---
name: forge-site-files
description: Declare Laravel Forge sites in JSON files kept in the project, and apply them with `forge sites apply` and `forge load-balancer apply` from @studiometa/forge-cli. Use to write, review or fix a site.json or a load-balancer.json, to put an existing Forge site under a site file, to add a worker, a scheduled job, a redirect, a security rule, a certificate or a deploy script to a site, or to set up the plan and apply steps of a CI pipeline.
---

# Forge site files

`@studiometa/forge-cli` makes a Forge site match a JSON file kept in the project. `--check` prints the plan and changes nothing. Without it, `apply` makes the changes.

Sources of truth for each key:

- JSON Schemas: `https://unpkg.com/@studiometa/forge-cli/schemas/site.schema.json` and `.../load-balancer.schema.json`. Put the URL in `$schema`: editors then validate the file.
- `README.md` of `@studiometa/forge-cli`, sections "Declare a site in a file with `sites apply`" and "`load-balancer`".
- `npx @studiometa/forge-cli sites apply --help`.

Always run the CLI as `npx @studiometa/forge-cli`: the `forge` binary can be the official Laravel CLI. Check the version with `npx @studiometa/forge-cli --version`: an older version refuses the keys that it does not know (exit `3`).

## Layout

```
config/forge/
├── deploy.sh              # deploy script shared by the environments
├── load-balancer.json     # optional: the site of the load balancer and its nodes
└── <environment>/         # production, staging…
    ├── site.json
    └── nginx.conf
```

Paths in a site file (`nginx`, `deployScript`) are relative to the site file.

## site.json

Only `server` (exact name or ID) and `domain` (exact site name) are required. **A key that is absent is not managed**: `apply` does not read it, compare it or change it. Add a key only when the project must own that setting.

```json
{
  "$schema": "https://unpkg.com/@studiometa/forge-cli/schemas/site.schema.json",
  "server": "web-1",
  "domain": "example.com",
  "wwwRedirect": "to-www",
  "type": "php",
  "php": "php84",
  "webDirectory": "/public",
  "repository": { "provider": "github", "url": "org/example", "branch": "main" },
  "database": { "name": "example", "user": "example" },
  "env": { "APP_ENV": "production" },
  "nginx": "nginx.conf",
  "deployScript": {
    "file": "../deploy.sh",
    "env": { "RELEASE_VERSION": "{{ RELEASE_VERSION }}", "COMMIT": "{{ CI_COMMIT_SHA }}" }
  },
  "pushToDeploy": false,
  "redirects": [{ "from": "/old", "to": "/new", "type": "permanent" }],
  "securityRules": [
    {
      "name": "staging",
      "credentials": [{ "username": "client", "password": "{{ BASIC_AUTH_PASSWORD }}" }]
    }
  ],
  "certificate": "letsencrypt",
  "workers": [{ "command": "{{ FORGE_PHP }} artisan queue:work", "processes": 2 }],
  "schedule": [
    {
      "command": "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run",
      "frequency": "minutely"
    }
  ]
}
```

What to know for each group of keys:

- **Site** (`type`, `php`, `webDirectory`, `repository`, `wwwRedirect`, `wildcards`, `pushToDeploy`, `deploymentRetention`): `apply` creates a missing site (`type` is then required) and waits until Forge installs it. On an existing site, it updates what the API can change and warns about the rest (type, repository URL). `deploymentRetention` works only with zero-downtime deployments. Name a `www` site by its apex domain with `"wwwRedirect": "to-www"`.
- **`isolatedUser`**: the Linux user of an isolated site, e.g. `"isolatedUser": "my-app"`. Use it when several applications share a server and must not read the `.env` of each other: give each site its own user. Forge sets it only when it creates the site; on an existing site a difference is a warning. The workers and scheduled jobs run as this user. Forge gives the isolated user a copy of the SSH key of the server: the git host must accept this key (`forge servers public-key <server>`) before `apply` creates the site, as for any other site. Isolation protects only the files: every isolated user can stop and restart all the workers of the server with `sudo supervisorctl`, and all of them have the same git key.
- **Aliases**: added, never removed.
- **Database and `.env`**: a missing database and user are created; the new password goes only into the site `.env`. On an existing site, `env` adds missing keys and never overwrites a value. On a site that `apply` creates, the file owns the whole `.env`.
- **`nginx`**: a file with Forge template variables (`{{ PATH }}`, `{{ PROXY_PASS }}`, `{{ SITE_ID }}`…), rendered for the site. Write it in the form that `forge nginx get` prints.
- **`deployScript`**: a file, or `{ "file", "env" }`. `env` values become `export NAME='value'` lines after the `#!` line, with `{{ VAR }}` taken from the shell that runs `apply`. Use it for values that Forge cannot know, such as a release version. `--check` ignores these lines, so merge request pipelines stay in sync. Forge sets its own `$FORGE_*` variables at deploy time: do not inject them.
- **Lists that `apply` owns** (`workers`, `schedule`, `redirects`, `securityRules`): `apply` creates the missing items and deletes the ones that the file does not declare. `[]` deletes all of them; an absent key deletes nothing. Workers and scheduled jobs are deleted only when they surely belong to the site (Forge lists them on the site, or they use the site path), never when they run as `root`.
- **`name` of a worker** is optional: by default, `apply` names a new worker `<domain>-<index>`. The name is used only to create the worker. Forge never returns names, so `apply` never compares them: a change of `name` alone does nothing. When the command of a named worker changes, the new worker gets `<name>-2` (or the next free index), because the old one keeps the name until it is deleted. Each name must be free on the whole server: put the project in it, e.g. `example queue`, not `queue`.
- **Commands** of `workers` and `schedule` use `{{ FORGE_PHP }}`, `{{ FORGE_SITE_PATH }}` and the other `{{ FORGE_* }}` variables of the help. A scheduled job does not run in the site folder: write `{{ FORGE_SITE_PATH }}/artisan`, not `artisan`.
- **`redirects`** are ordered: Nginx uses the first rule that matches. Two rules never have the same `from`.
- **`securityRules`** (HTTP basic authentication) are matched by `name`. Each `password` must use an environment variable (`{{ BASIC_AUTH_PASSWORD }}`): a literal password is refused, so no password is in the repository. Forge never returns credentials: after a change of a password or a username, run `apply --force` once.
- **`certificate`**: `letsencrypt` gives each domain of the file a certificate. The DNS must point to the server first. A failed request is not repeated without `--force`, because Let's Encrypt limits failed requests. On the nodes of a load balancer, declare `certificate` in `load-balancer.json`, not in their site files: the domains point to the load balancer.

## load-balancer.json

One per project, next to the environment folders. Each node names an environment: its `site.json` gives the server and the site. The site files of the nodes must declare the same `domain`, `aliases`, `wildcards` and `wwwRedirect`.

```json
{
  "$schema": "https://unpkg.com/@studiometa/forge-cli/schemas/load-balancer.schema.json",
  "server": "lb-1",
  "method": "round_robin",
  "certificate": "letsencrypt",
  "nodes": [{ "environment": "production" }, { "environment": "production-2", "weight": 2 }]
}
```

Run `sites apply` for each node before `load-balancer apply`. Forge does not report the method: a change of `method` alone needs `--force` once. `certificate` works as in `site.json`, for the domain and the aliases of the site of the load balancer.

## Workflow

1. Write or change the file. For an existing site, start with only `server` and `domain`, run `--check`, then add one key at a time and run `--check` again until the plan shows only the changes that you want.
2. Read the plan. Lines with `-` are deletions: check each ID and command. `.env` values and passwords never show.
3. Apply.

```bash
npx @studiometa/forge-cli sites apply --file config/forge/production/site.json --check
npx @studiometa/forge-cli sites apply --file config/forge/production/site.json
npx @studiometa/forge-cli load-balancer apply --file config/forge/load-balancer.json --check
```

Exit codes of `--check`: `0` in sync, `1` differs, `3` invalid file, other codes for errors. `--format json` prints `{ "inSync", "changes", "warnings" }`.

In CI: run `--check` on merge requests and `apply` on the default branch, with `FORGE_API_TOKEN` and, when the file uses them, the password and deploy script variables as masked CI variables. Do not change a site that a file manages from the Forge dashboard: the next `apply` puts the file back.
