import { colors } from "../../utils/colors.ts";

export function showSitesHelp(subcommand?: string): void {
  if (subcommand === "list" || subcommand === "ls") {
    console.log(`
${colors.bold("forge sites list")} - List sites on a server

${colors.bold("USAGE:")}
  forge sites list --server <server_id> [options]

${colors.bold("OPTIONS:")}
  --server <id>       Server ID (required)
  -f, --format <fmt>  Output format: json, human, table

${colors.bold("EXAMPLES:")}
  forge sites list --server 123
  forge sites list --server 123 --format json
`);
  } else if (subcommand === "get") {
    console.log(`
${colors.bold("forge sites get")} - Get site details

${colors.bold("USAGE:")}
  forge sites get <site_id> --server <server_id> [options]

${colors.bold("ARGUMENTS:")}
  <site_id>           Site ID (required)

${colors.bold("OPTIONS:")}
  --server <id>       Server ID (required)
  -f, --format <fmt>  Output format: json, human, table
`);
  } else if (subcommand === "apply") {
    console.log(`
${colors.bold("forge sites apply")} - Make a site match a site file

${colors.bold("USAGE:")}
  forge sites apply --file <site.json> [--check] [--force] [options]

${colors.bold("OPTIONS:")}
  --file <path>       Site file (required), e.g. config/forge/production/site.json
  --check             Print the plan and change nothing: exit 0 when Forge matches,
                      exit 1 when it differs, another code on error
  --force             Also set the credentials of every declared security rule
                      (Forge never returns them, so apply cannot compare them),
                      and request again a certificate that failed
  -f, --format <fmt>  Output format: json, human

${colors.bold("SITE FILE:")}
  Only "server" (exact name or ID) and "domain" (exact site name) are required.
  A key that is absent is not managed: apply does not read or change it.
    type, php, webDirectory, repository   Create the site, or update php, web directory, branch
    isolatedUser                          Create the site isolated, with this Linux user, which
                                          also runs its workers and scheduled jobs (only at
                                          the creation: Forge cannot change it later)
    aliases                               Add missing aliases, never remove one
    wwwRedirect                           to-www, from-www or none: the www redirect of
                                          the primary domain
    wildcards                             true or false: allow wildcard subdomains on
                                          the primary domain (on a site created before
                                          October 2025: compared with the site, not changed)
    database { name, user, env }          Create when missing; a new user gets a random
                                          password, written into the site .env only.
                                          env maps { name, user, password } to .env keys
                                          (default DB_DATABASE, DB_USERNAME, DB_PASSWORD).
                                          An array declares several databases: each sets
                                          all its env keys, and no key is written twice
    env                                   Add missing keys, never overwrite a value
    nginx                                 Nginx file, relative to the site file, with Forge
                                          template variables such as {{PATH}}, {{SITE_ID}},
                                          {{PROXY_PASS}}: rendered for the site, written
                                          when it differs (an unknown variable exits 3)
    deployScript                          Deploy script file, relative to the site file,
                                          or { file, env }: env values (with {{ VAR }} from
                                          the shell) are written as export lines at the
                                          top; --check ignores these lines
    redirects [{ from, to, type }]        Redirect rules in order (type redirect or
                                          permanent): create missing ones, delete the
                                          others ([] deletes all), then reorder
    securityRules [{ name, path,          HTTP basic authentication, matched by name:
      credentials: [{ username,           create missing ones, update the path, delete
      password }] }]                      the others ([] deletes all). Each password
                                          uses environment variables, e.g.
                                          {{ BASIC_AUTH_PASSWORD }}
    certificate                           letsencrypt: request a certificate for each
                                          domain without one, activate an installed one
    pushToDeploy                          true or false: deploy on a push to the branch
    deploymentRetention                   Releases to keep (1 to 100), zero-downtime sites only
    workers, schedule                     Create missing ones, delete the ones of the site
                                          that the file does not declare ([] deletes all).
                                          Commands (and worker directories) may use
                                          {{FORGE_PHP}}, {{FORGE_PHP_FPM}}, {{FORGE_SERVER_ID}},
                                          {{FORGE_SITE_BRANCH}}, {{FORGE_SITE_ID}},
                                          {{FORGE_SITE_PATH}} and {{FORGE_SITE_USER}};
                                          the rest is sent as written
    workers [{ name }]                    Optional name, used only to create a worker (default
                                          <domain>-<index>). Forge never returns names: a change
                                          of the name alone does nothing. A changed worker gets
                                          <name>-<index> while the old one has the name

  A worker or scheduled job is deleted only when it surely belongs to the site:
  Forge lists it on the site, or its directory (or, without a directory, its command)
  uses the site path, compared on whole path segments. Jobs of root are never deleted.
  The plan never prints .env values.

${colors.bold("EXAMPLES:")}
  forge sites apply --file config/forge/production/site.json --check
  forge sites apply --file config/forge/production/site.json
`);
  } else {
    console.log(`
${colors.bold("forge sites")} - Manage sites

${colors.bold("USAGE:")}
  forge sites <subcommand> [options]

${colors.bold("SUBCOMMANDS:")}
  list, ls            List sites on a server
  get <id>            Get site details
  apply               Make a site match a site file (--file, --check)

${colors.bold("OPTIONS:")}
  --server <id>       Server ID (required for most commands)
  -f, --format <fmt>  Output format: json, human, table
  -h, --help          Show help for a subcommand

${colors.bold("EXAMPLES:")}
  forge sites list --server 123
  forge sites get 456 --server 123
  forge sites apply --file config/forge/production/site.json --check

Run ${colors.cyan("forge sites <subcommand> --help")} for subcommand details.
`);
  }
}
