/**
 * Compare a site file with the state of Forge and list the changes that `apply` makes.
 * Pure functions: no API call here.
 */

import type {
  BackgroundProcessAttributes,
  DatabaseAttributes,
  DatabaseUserAttributes,
  DomainAttributes,
  RedirectRuleAttributes,
  SecurityRuleAttributes,
  ScheduledJobAttributes,
  SiteAttributes,
} from "@studiometa/forge-api";
import { WWW_REDIRECT_TYPES } from "@studiometa/forge-api";

import { unifiedDiff } from "../../../utils/drift.ts";
import { parseEnv } from "../../env/env-diff.ts";
import {
  type CertificateChange,
  type DomainCertificates,
  describeCertificateChange,
  planCertificates,
  uniqueDomains,
} from "./certificates.ts";
import { hasVariables, renderCommand } from "./command-template.ts";
import {
  type DeployVariable,
  deployVariableNames,
  withDeployVariables,
  withoutDeployVariables,
} from "./deploy-script.ts";
import {
  type DatabaseDeclaration,
  type RedirectDeclaration,
  type SiteFile,
  siteDatabases,
} from "./site-file.ts";
import { indexedName } from "./worker-names.ts";
import {
  type Ownership,
  type SiteRoots,
  canonicalCommand,
  daemonOwnership,
  isPathInside,
  normalizePath,
  resolvePath,
  scheduledJobOwnership,
} from "./ownership.ts";

export type Site = SiteAttributes & { id: number };
export type Daemon = BackgroundProcessAttributes & { id: number };
export type ScheduledJob = ScheduledJobAttributes & { id: number };
export type Database = DatabaseAttributes & { id: number };
export type DatabaseUser = DatabaseUserAttributes & { id: number };
export type Domain = DomainAttributes & { id: number };
export type RedirectRule = RedirectRuleAttributes & { id: number };
export type SecurityRule = SecurityRuleAttributes & { id: number };

/** Shown in place of a generated password. */
export const GENERATED = "<generated>";

/** What `apply` reads from Forge. A list is undefined when the site file does not manage it. */
export interface RemoteState {
  /** ID of the server of the site file. */
  serverId: string;
  /** All sites of the server. */
  sites: Site[];
  /** The site of the file, or null when it does not exist yet. */
  site: Site | null;
  /**
   * Names of the domains of the site on Forge, the primary domain first, then the aliases.
   * Undefined when the site does not exist, or when the file manages no alias, no `www`
   * redirect and no Nginx file.
   */
  domains?: string[];
  /** The primary domain of the site, read with `domains`; null when Forge lists none. */
  primaryDomain?: Domain | null;
  /**
   * True when the primary domain has its own Nginx file, as on a site created since October 2025;
   * false on an older site, whose domains share the Nginx file of the site. Read with `wildcards`.
   */
  primaryDomainHasNginx?: boolean;
  databases?: Database[];
  databaseUsers?: DatabaseUser[];
  /** Content of the site .env; null when the site does not exist. */
  env?: string | null;
  /** All daemons of the server. */
  daemons?: Daemon[];
  /** IDs of the daemons that Forge associates with the site. */
  siteDaemonIds?: ReadonlySet<number>;
  /** All scheduled jobs of the server, with the jobs of the site. */
  jobs?: ScheduledJob[];
  /** IDs of the scheduled jobs that Forge lists on the site. */
  siteJobIds?: ReadonlySet<number>;
  /** Nginx configuration on Forge and the Nginx file rendered for the site; null when the site does not exist. */
  nginx?: { remote: string; rendered: string } | null;
  /** Deploy script on Forge; null when the site does not exist. */
  deployScript?: string | null;
  /** Redirect rules of the site, in their order; empty when the site does not exist. */
  redirects?: RedirectRule[];
  /** Security rules of the site; empty when the site does not exist. */
  securityRules?: SecurityRule[];
  /**
   * Certificates of each domain of the file that is on Forge, by domain name in lower case, with
   * the ID of the domain. A domain that is not on Forge yet is absent.
   */
  certificates?: DomainCertificates;
}

export interface PlanOptions {
  /**
   * Set the credentials of every declared security rule, even when the rule matches: Forge
   * never returns them, so the plan cannot compare them. Also request again a certificate that
   * failed.
   */
  force?: boolean;
  /**
   * The rendered variables of the deploy script. Without them (`--check`), the plan compares the
   * deploy script without its variables, whose values change with each deployment.
   */
  deployVariables?: DeployVariable[];
}

export interface SiteSettings {
  type?: string;
  www_redirect_type?: string;
  allow_wildcard_subdomains?: boolean;
  php_version?: string;
  web_directory?: string;
  source_control_provider?: string;
  repository?: string;
  branch?: string;
  push_to_deploy?: boolean;
  /** The Linux user of an isolated site; absent for a site of `forge`. */
  isolated_user?: string;
}

export type Change =
  | { action: "create-site"; name: string; settings: SiteSettings }
  | { action: "update-site"; changes: Array<{ field: string; from: string | null; to: string }> }
  | { action: "add-alias"; name: string }
  | {
      action: "update-www-redirect";
      /** ID of the primary domain. */
      id: number;
      domain: string;
      from: string;
      to: NonNullable<SiteFile["wwwRedirect"]>;
    }
  | {
      action: "update-wildcards";
      /** ID of the primary domain. */
      id: number;
      domain: string;
      from: boolean;
      to: boolean;
      /** The `www` redirect that the update keeps: Forge requires it with each domain update. */
      wwwRedirect: NonNullable<SiteFile["wwwRedirect"]>;
    }
  | { action: "create-database"; name: string }
  | {
      action: "create-database-user";
      name: string;
      /** The databases of the site file that the new user gets access to. */
      databases: string[];
    }
  | {
      action: "add-env";
      keys: string[];
      /** Keys that get the database name, user and password of a new database user. */
      generated: string[];
      /** The generated keys that hold a password; their values never show. */
      passwords?: string[];
      /**
       * The site is new: apply writes the whole .env with these keys only, and drops the keys
       * that Forge copies from the `.env.example` of the repository.
       */
      replace?: true;
    }
  | {
      action: "create-worker";
      /** The name of the site file; absent for the default name, `<site>-<index>`. */
      name?: string;
      /**
       * The plan also deletes workers of the site. Forge does not tell their names: when one of
       * them has `name`, the new worker gets `<name>-2`, `<name>-3`…
       */
      nameMayGetIndex?: true;
      command: string;
      directory: string;
      processes: number;
      /** The user of an isolated site; absent for `forge`. */
      user?: string;
      /** The site does not exist yet: the variables of the file are rendered once it exists. */
      rendersLater?: true;
    }
  | {
      action: "delete-worker";
      id: number;
      command: string;
      directory: string | null;
      processes: number;
      /** The user on Forge; absent for `forge`. */
      user?: string;
    }
  | {
      action: "create-job";
      command: string;
      frequency: string;
      cron?: string;
      /** The user of an isolated site; absent for `forge`. */
      user?: string;
      /** The site does not exist yet: the variables of the file are rendered once it exists. */
      rendersLater?: true;
    }
  /** `diff` is null for a site that does not exist yet: the file is rendered once it exists. */
  | { action: "update-nginx"; diff: string | null }
  /** `diff` is null for a site that does not exist yet. */
  | { action: "update-deploy-script"; diff: string | null }
  | ({ action: "create-redirect" } & RedirectDeclaration)
  | { action: "delete-redirect"; id: number; from: string; to: string; type: string }
  /** The `from` of each redirect rule, in the order of the file. */
  | { action: "reorder-redirects"; order: string[] }
  /** Passwords never show: a change of a security rule lists the usernames only. */
  | { action: "create-security-rule"; name: string; path: string | null; usernames: string[] }
  | {
      action: "update-security-rule";
      id: number;
      name: string;
      from: string | null;
      to: string | null;
      usernames: string[];
    }
  | { action: "delete-security-rule"; id: number; name: string; path: string | null }
  | CertificateChange
  | {
      action: "delete-job";
      id: number;
      command: string;
      frequency: string;
      cron: string;
      onSite: boolean;
      /** The user on Forge; absent for `forge`. */
      user?: string;
    };

export interface Plan {
  changes: Change[];
  /** Differences that `apply` does not change, e.g. a different .env value. */
  warnings: string[];
}

/** The path of the site folder, e.g. `/home/forge/example.com`. */
export function siteHome(site: Pick<Site, "user" | "name">): string {
  return `/home/${site.user}/${site.name}`;
}

/** The directory that workers run in by default. */
export function siteWorkDirectory(site: Pick<Site, "user" | "name" | "root_directory">): string {
  return inSiteHome(site, site.root_directory || "/");
}

/**
 * Read a directory of a site, absolute (`/home/forge/example.com/public`) or relative to the
 * site folder (`/public`), as an absolute path inside the site folder. A relative `/` never
 * becomes the root of the server.
 */
function inSiteHome(site: Pick<Site, "user" | "name">, directory: string): string {
  const home = siteHome(site);
  return isPathInside(directory, home)
    ? normalizePath(directory)
    : resolvePath(home, directory.replace(/^\/+/, ""));
}

/** The paths that belong to each site, for ownership. */
export function siteRoots(sites: Site[]): SiteRoots[] {
  return sites.map((site) => ({
    id: site.id,
    roots: [...new Set([siteHome(site), siteWorkDirectory(site)].map(normalizePath))],
  }));
}

/** `PHP 8.3`, `php83` and `php8.3` all give `php83`. */
export function normalizePhp(version: string | null | undefined): string | null {
  return version ? version.toLowerCase().replaceAll(/[^a-z0-9]/g, "") : null;
}

/** Forge displays frequencies in title case, e.g. `Minutely`. */
function normalizeFrequency(frequency: string): string {
  return frequency.trim().toLowerCase();
}

/** The user of every site that is not isolated. */
export const DEFAULT_SITE_USER = "forge";

/** The user that runs the workers and the scheduled jobs of a site, before or after it exists. */
function siteUser(file: SiteFile, site: Site | null): string {
  return site?.user ?? file.isolatedUser ?? DEFAULT_SITE_USER;
}

/** The `user` of a change: only a user other than `forge` shows in the plan. */
function changeUser(user: string): { user?: string } {
  return user === DEFAULT_SITE_USER ? {} : { user };
}

/** The path a declared site uses before it exists, from its user and its domain. */
function plannedWorkDirectory(file: SiteFile): string {
  return siteHome({ user: siteUser(file, null), name: file.domain });
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** The `app_type` that Forge returns for each type of the site file (`AppType` in the spec). */
const SITE_TYPE_LABELS: Record<NonNullable<SiteFile["type"]>, string> = {
  laravel: "Laravel",
  symfony: "Symfony",
  statamic: "Statamic",
  wordpress: "WordPress",
  phpmyadmin: "phpMyAdmin",
  php: "PHP",
  nextjs: "Next.js",
  nuxtjs: "Nuxt.js",
  "static-html": "Static HTML",
  other: "Custom",
  custom: "Custom",
};

/**
 * The host and the path of a repository, from an HTTPS or SSH URL, the short SSH form
 * (`git@host:path`) or `owner/name`, which has no host.
 */
function parseRepository(url: string): { host?: string; path: string } {
  const match =
    /^[a-z][a-z0-9+.-]*:\/\/(?:[^/@]*@)?([^/:]+)(?::\d+)?\/(.+)$/i.exec(url) ??
    /^(?:[^/@:]+@)?([^/:]+):(.+)$/.exec(url);
  const path = (match?.[2] ?? url).replaceAll(/^\/+|\/+$/g, "").replace(/\.git$/, "");
  return { host: match?.[1], path };
}

/**
 * Forge returns the HTTPS URL of a repository that the file clones over SSH: compare the host and
 * the path, not the protocol, the SSH user or the port.
 */
function sameRepository(a: string, b: string): boolean {
  const [first, second] = [parseRepository(a), parseRepository(b)];
  if (first.path !== second.path) return false;
  return !first.host || !second.host || sameName(first.host, second.host);
}

/**
 * Pair declared items with existing ones that have the same key, each existing item once.
 * Returns the declared items without a match and the existing items without a match.
 */
function matchByKey<D, E>(
  declared: D[],
  existing: E[],
  declaredKey: (item: D) => string,
  existingKey: (item: E) => string,
): { missing: D[]; unmatched: E[] } {
  const pool = existing.map((item) => ({ item, key: existingKey(item), used: false }));
  const missing: D[] = [];
  for (const item of declared) {
    const key = declaredKey(item);
    const match = pool.find((entry) => !entry.used && entry.key === key);
    if (match) match.used = true;
    else missing.push(item);
  }
  return { missing, unmatched: pool.filter((entry) => !entry.used).map((entry) => entry.item) };
}

function planSite(file: SiteFile, site: Site | null, changes: Change[], warnings: string[]): void {
  if (!site) {
    changes.push({
      action: "create-site",
      name: file.domain,
      settings: {
        type: file.type,
        www_redirect_type: file.wwwRedirect,
        allow_wildcard_subdomains: file.wildcards,
        php_version: file.php,
        web_directory: file.webDirectory,
        source_control_provider: file.repository?.provider,
        repository: file.repository?.url,
        branch: file.repository?.branch,
        push_to_deploy: file.pushToDeploy,
        isolated_user: file.isolatedUser,
      },
    });
    return;
  }

  const updates: Array<{ field: string; from: string | null; to: string }> = [];
  if (file.php && normalizePhp(site.php_version) !== normalizePhp(file.php)) {
    updates.push({ field: "php_version", from: site.php_version, to: file.php });
  }
  if (file.webDirectory) {
    const root = siteWorkDirectory(site);
    const expected = resolvePath(root, file.webDirectory.replace(/^\/+/, ""));
    // Forge gives an absolute path; a relative one is read against the site root.
    const remote = isPathInside(site.web_directory, root)
      ? normalizePath(site.web_directory)
      : resolvePath(root, site.web_directory.replace(/^\/+/, ""));
    if (remote !== expected) {
      updates.push({ field: "web_directory", from: site.web_directory, to: file.webDirectory });
    }
  }
  if (file.repository?.branch && site.repository?.branch !== file.repository.branch) {
    updates.push({
      field: "branch",
      from: site.repository?.branch ?? null,
      to: file.repository.branch,
    });
  }
  if (file.pushToDeploy !== undefined && Boolean(site.quick_deploy) !== file.pushToDeploy) {
    updates.push({
      field: "push_to_deploy",
      from: String(Boolean(site.quick_deploy)),
      to: String(file.pushToDeploy),
    });
  }
  if (file.deploymentRetention !== undefined) {
    // Forge keeps releases only with zero-downtime deployments: it ignores the value otherwise.
    if (!site.zero_downtime_deployments) {
      warnings.push(
        "deploymentRetention applies only to a site with zero-downtime deployments: apply does not change it.",
      );
    } else if (site.deployment_retention !== file.deploymentRetention) {
      updates.push({
        field: "deployment_retention",
        from: site.deployment_retention == null ? null : String(site.deployment_retention),
        to: String(file.deploymentRetention),
      });
    }
  }
  if (updates.length > 0) {
    changes.push({ action: "update-site", changes: updates });
  }

  const url = site.repository?.url;
  if (file.repository && url && !sameRepository(url, file.repository.url)) {
    warnings.push(
      `Repository differs on Forge (${url}): apply does not change the repository of a site.`,
    );
  }
  if (file.type && site.app_type && !sameName(site.app_type, SITE_TYPE_LABELS[file.type])) {
    warnings.push(
      `Site type differs on Forge (${site.app_type}): apply does not change the type of a site.`,
    );
  }
  if (file.isolatedUser && !site.isolated) {
    warnings.push(
      `Site is not isolated on Forge (user ${site.user}): apply does not change the user of a site.`,
    );
  } else if (file.isolatedUser && site.user !== file.isolatedUser) {
    warnings.push(
      `Isolated user differs on Forge (${site.user}): apply does not change the user of a site.`,
    );
  }
}

function planAliases(file: SiteFile, state: RemoteState, changes: Change[]): void {
  const existing = state.domains ?? [];
  for (const alias of new Set(file.aliases ?? [])) {
    if (!existing.some((name) => sameName(name, alias))) {
      changes.push({ action: "add-alias", name: alias });
    }
  }
}

function planWwwRedirect(file: SiteFile, state: RemoteState, changes: Change[]): void {
  const primary = state.primaryDomain;
  if (!file.wwwRedirect || !primary || primary.www_redirect_type === file.wwwRedirect) return;
  changes.push({
    action: "update-www-redirect",
    id: primary.id,
    domain: primary.name,
    from: primary.www_redirect_type,
    to: file.wwwRedirect,
  });
}

/**
 * Plan "Allow wildcard subdomains". Forge keeps it in two places:
 * - a site created since October 2025: on each domain (`allow_wildcard_subdomains`), which has its
 *   own Nginx file; the `wildcards` of the site stays false, and an update of the domain changes it
 * - an older site: on the site (`wildcards`), for its one Nginx file; its domains report false
 *   and have no Nginx file, and the API cannot change the setting
 */
function planWildcards(
  file: SiteFile,
  state: RemoteState,
  changes: Change[],
  warnings: string[],
): void {
  const primary = state.primaryDomain;
  if (file.wildcards === undefined || !state.site || !primary) return;

  if (state.site.wildcards === true || state.primaryDomainHasNginx === false) {
    const current = state.site.wildcards === true;
    if (current !== file.wildcards) {
      warnings.push(
        `Wildcard subdomains are ${current ? "on" : "off"} on Forge, a setting of the site (created before October 2025): apply cannot change it. Change it in Forge.`,
      );
    }
    return;
  }

  if (primary.allow_wildcard_subdomains === file.wildcards) return;
  changes.push({
    action: "update-wildcards",
    id: primary.id,
    domain: primary.name,
    from: primary.allow_wildcard_subdomains,
    to: file.wildcards,
    // The update keeps the redirect of the domain (Forge lists only these three values).
    wwwRedirect:
      file.wwwRedirect ??
      WWW_REDIRECT_TYPES.find((type) => type === primary.www_redirect_type) ??
      "none",
  });
}

/** The .env keys of a new database user, from `database.env` or the Laravel names. */
export function databaseEnvKeys(database: DatabaseDeclaration): {
  name: string;
  user: string;
  password: string;
} {
  return {
    name: database.env?.name ?? "DB_DATABASE",
    user: database.env?.user ?? "DB_USERNAME",
    password: database.env?.password ?? "DB_PASSWORD",
  };
}

/**
 * Plan the databases and their users: one database per entry, one user per user name, with
 * access to the databases of its entries. Returns the .env keys that get generated values, and
 * those that hold a password.
 */
function planDatabases(
  file: SiteFile,
  state: RemoteState,
  changes: Change[],
  warnings: string[],
): { generated: string[]; passwords: string[] } {
  const databases = siteDatabases(file);
  const existingDatabases = new Set((state.databases ?? []).map((db) => db.name));
  const existingUsers = new Set((state.databaseUsers ?? []).map((user) => user.name));
  const generated: string[] = [];
  const passwords: string[] = [];

  for (const { name } of databases) {
    if (!existingDatabases.has(name)) changes.push({ action: "create-database", name });
  }

  for (const user of new Set(databases.map((database) => database.user))) {
    const entries = databases.filter((database) => database.user === user);
    if (!existingUsers.has(user)) {
      changes.push({
        action: "create-database-user",
        name: user,
        databases: entries.map((database) => database.name),
      });
      for (const entry of entries) {
        const keys = databaseEnvKeys(entry);
        generated.push(keys.name, keys.user, keys.password);
        passwords.push(keys.password);
      }
      continue;
    }
    for (const { name } of entries) {
      if (!existingDatabases.has(name)) {
        warnings.push(
          `Database user ${user} exists: apply does not give it access to the new database ${name}.`,
        );
      }
    }
  }
  return { generated, passwords };
}

function planEnv(
  file: SiteFile,
  state: RemoteState,
  { generated, passwords }: { generated: string[]; passwords: string[] },
  changes: Change[],
  warnings: string[],
): void {
  const remote = parseEnv(state.env ?? "");
  const keys: string[] = [];
  for (const [key, value] of Object.entries(file.env ?? {})) {
    if (generated.includes(key)) continue;
    if (!remote.has(key)) keys.push(key);
    else if (remote.get(key) !== String(value)) {
      warnings.push(`.env key ${key} has another value on Forge: apply does not overwrite it.`);
    }
  }
  if (keys.length > 0 || generated.length > 0) {
    changes.push({
      action: "add-env",
      keys,
      generated,
      ...(passwords.length > 0 ? { passwords } : {}),
      ...(state.site ? {} : { replace: true }),
    });
  }
}

function planNginx(file: SiteFile, state: RemoteState, changes: Change[]): void {
  if (file.nginxTemplate === undefined) return;
  if (!state.nginx) {
    changes.push({ action: "update-nginx", diff: null });
    return;
  }
  const diff = unifiedDiff(state.nginx.remote, state.nginx.rendered);
  if (diff) changes.push({ action: "update-nginx", diff });
}

function planDeployScript(
  file: SiteFile,
  state: RemoteState,
  options: PlanOptions,
  changes: Change[],
): void {
  if (file.deployScriptContent === undefined) return;
  if (state.deployScript === null || state.deployScript === undefined) {
    changes.push({ action: "update-deploy-script", diff: null });
    return;
  }
  const diff = options.deployVariables
    ? unifiedDiff(
        state.deployScript,
        withDeployVariables(file.deployScriptContent, options.deployVariables),
      )
    : unifiedDiff(
        withoutDeployVariables(state.deployScript, deployVariableNames(file)),
        file.deployScriptContent,
      );
  if (diff) changes.push({ action: "update-deploy-script", diff });
}

/** A redirect rule with the same key does the same thing. */
export function redirectKey(rule: { from: string; to: string; type: string }): string {
  return [rule.from, rule.to, rule.type].join("\n");
}

/** The redirect rules that Forge keeps: a rule that it is removing does not count. */
export function activeRedirects(rules: RedirectRule[]): RedirectRule[] {
  return rules.filter((rule) => rule.status !== "removing");
}

/**
 * Plan the redirect rules: delete the ones that the file does not declare, create the missing
 * ones, and reorder when the rules that stay and the new ones (added at the end) are not in the
 * order of the file. A changed rule is deleted, then created again.
 */
function planRedirects(file: SiteFile, state: RemoteState, changes: Change[]): void {
  if (!file.redirects) return;
  const existing = activeRedirects(state.redirects ?? []);
  const { missing, unmatched } = matchByKey(file.redirects, existing, redirectKey, redirectKey);

  for (const rule of unmatched) {
    changes.push({
      action: "delete-redirect",
      id: rule.id,
      from: rule.from,
      to: rule.to,
      type: rule.type,
    });
  }
  for (const rule of missing) {
    changes.push({ action: "create-redirect", from: rule.from, to: rule.to, type: rule.type });
  }

  const deleted = new Set(unmatched);
  const after = [
    ...existing.filter((rule) => !deleted.has(rule)).map(redirectKey),
    ...missing.map(redirectKey),
  ];
  const declared = file.redirects.map(redirectKey);
  if (after.some((key, index) => key !== declared[index])) {
    changes.push({ action: "reorder-redirects", order: file.redirects.map((rule) => rule.from) });
  }
}

/** The path of a security rule: none and `/` both protect the whole site. */
function securityPath(path: string | null | undefined): string | null {
  return path && path !== "/" ? path : null;
}

/**
 * Plan the security rules, matched by name: create the missing ones, update the path, delete
 * the ones that the file does not declare. Forge never returns the credentials: `force` sets
 * them again on every declared rule.
 */
function planSecurityRules(
  file: SiteFile,
  state: RemoteState,
  options: PlanOptions,
  changes: Change[],
): void {
  if (!file.securityRules) return;
  const existing = (state.securityRules ?? []).filter((rule) => rule.status !== "removing");

  for (const rule of file.securityRules) {
    const usernames = rule.credentials.map((credential) => credential.username);
    const path = securityPath(rule.path);
    const match = existing.find((item) => item.name === rule.name);
    if (!match) {
      changes.push({ action: "create-security-rule", name: rule.name, path, usernames });
    } else if (options.force || securityPath(match.path) !== path) {
      changes.push({
        action: "update-security-rule",
        id: match.id,
        name: rule.name,
        from: match.path,
        to: path,
        usernames,
      });
    }
  }

  const declared = new Set(file.securityRules.map((rule) => rule.name));
  for (const rule of existing) {
    if (!declared.has(rule.name)) {
      changes.push({
        action: "delete-security-rule",
        id: rule.id,
        name: rule.name,
        path: rule.path,
      });
    }
  }
}

/** The domains of the file: the site name, then the aliases, each once. */
export function fileDomains(file: Pick<SiteFile, "domain" | "aliases">): string[] {
  return uniqueDomains([file.domain, ...(file.aliases ?? [])]);
}

function describeOwnership(ownership: Ownership): string {
  return ownership === "ambiguous" ? "its owner is not certain" : "it runs as root";
}

function planWorkers(
  file: SiteFile,
  state: RemoteState,
  changes: Change[],
  warnings: string[],
): void {
  if (!file.workers) return;
  const site = state.site;
  const workDirectory = site ? siteWorkDirectory(site) : plannedWorkDirectory(file);
  const user = siteUser(file, site);

  const declared = file.workers.map((worker) => {
    const rendersLater =
      !site && [worker.command, worker.directory ?? ""].some((text) => hasVariables(text));
    const render = (text: string) => (site ? renderCommand(text, site, state.serverId) : text);
    const command = render(worker.command);
    const written = worker.directory === undefined ? undefined : render(worker.directory);
    let directory = workDirectory;
    if (written !== undefined) {
      directory = rendersLater ? written : resolvePath(workDirectory, written);
    }
    return {
      name: worker.name,
      command,
      directory,
      processes: worker.processes,
      rendersLater,
      key: [canonicalCommand(command), directory, worker.processes, user].join("\n"),
    };
  });

  // A site that does not exist yet owns no daemon.
  const roots = siteRoots(state.sites);
  const candidates = site
    ? (state.daemons ?? []).flatMap((daemon) => {
        const ownership = daemonOwnership(
          daemon,
          site.id,
          roots,
          state.siteDaemonIds?.has(daemon.id) ?? false,
        );
        return ownership === "other" ? [] : [{ daemon, ownership }];
      })
    : [];

  const { missing, unmatched } = matchByKey(
    declared,
    candidates,
    (worker) => worker.key,
    ({ daemon }) => {
      // A daemon without a directory compares as one in the site root.
      const directory = daemon.directory?.trim() ? normalizePath(daemon.directory) : null;
      return [
        canonicalCommand(daemon.command),
        directory ?? workDirectory,
        daemon.processes,
        daemon.user,
      ].join("\n");
    },
  );

  // Never delete a daemon of root, or one whose owner is not certain.
  const isDeleted = ({ daemon, ownership }: (typeof unmatched)[number]) =>
    ownership === "site" && daemon.user !== "root";
  const deletesWorkers = unmatched.some(isDeleted);

  // The name is not part of the comparison: the Forge API does not return it.
  for (const worker of missing) {
    changes.push({
      action: "create-worker",
      ...(worker.name === undefined ? {} : { name: worker.name }),
      ...(worker.name !== undefined && deletesWorkers ? { nameMayGetIndex: true as const } : {}),
      command: worker.command,
      directory: worker.directory,
      processes: worker.processes,
      ...changeUser(user),
      ...(worker.rendersLater ? { rendersLater: true as const } : {}),
    });
  }

  for (const candidate of unmatched) {
    const { daemon, ownership } = candidate;
    if (isDeleted(candidate)) {
      changes.push({
        action: "delete-worker",
        id: daemon.id,
        command: daemon.command,
        directory: daemon.directory,
        processes: daemon.processes,
        ...changeUser(daemon.user),
      });
    } else {
      warnings.push(
        `Kept daemon ${daemon.id} (${daemon.command}): not declared, but ${describeOwnership(ownership)}.`,
      );
    }
  }
}

function planSchedule(
  file: SiteFile,
  state: RemoteState,
  changes: Change[],
  warnings: string[],
): void {
  if (!file.schedule) return;
  const site = state.site;
  const user = siteUser(file, site);

  const declared = file.schedule.map((job) => {
    // Forge runs the command in a shell: create it as the file writes it, with only the
    // variables rendered, and compare its canonical form.
    const command = site ? renderCommand(job.command, site, state.serverId) : job.command;
    const frequency = normalizeFrequency(job.frequency);
    return {
      command,
      frequency,
      cron: job.cron,
      rendersLater: !site && hasVariables(job.command),
      key: [
        canonicalCommand(command),
        user,
        frequency,
        frequency === "custom" ? job.cron : "",
      ].join("\n"),
    };
  });

  const roots = siteRoots(state.sites);
  const seen = new Set<number>();
  const candidates = site
    ? (state.jobs ?? []).flatMap((job) => {
        if (seen.has(job.id)) return [];
        seen.add(job.id);
        const onSite = state.siteJobIds?.has(job.id) ?? false;
        const ownership = scheduledJobOwnership(job, site.id, roots, onSite);
        return ownership === "other" ? [] : [{ job, ownership, onSite }];
      })
    : [];

  const { missing, unmatched } = matchByKey(
    declared,
    candidates,
    (job) => job.key,
    ({ job }) => {
      const frequency = normalizeFrequency(job.frequency);
      return [
        canonicalCommand(job.command),
        job.user,
        frequency,
        frequency === "custom" ? job.cron : "",
      ].join("\n");
    },
  );

  for (const job of missing) {
    changes.push({
      action: "create-job",
      command: job.command,
      frequency: job.frequency,
      ...(job.frequency === "custom" ? { cron: job.cron } : {}),
      ...changeUser(user),
      ...(job.rendersLater ? { rendersLater: true as const } : {}),
    });
  }

  for (const { job, ownership, onSite } of unmatched) {
    if (ownership === "site" && job.user !== "root") {
      changes.push({
        action: "delete-job",
        id: job.id,
        command: job.command,
        frequency: job.frequency,
        cron: job.cron,
        onSite,
        ...changeUser(job.user),
      });
    } else {
      warnings.push(
        `Kept scheduled job ${job.id} (${job.command}): not declared, but ${describeOwnership(ownership)}.`,
      );
    }
  }
}

/**
 * Compare the site file with the state of Forge. Keys that the file does not have are not
 * compared. The plan creates and updates what differs, and deletes only what the file does not
 * declare and surely belongs to the site: workers, scheduled jobs, redirect rules and security
 * rules.
 */
export function buildPlan(file: SiteFile, state: RemoteState, options: PlanOptions = {}): Plan {
  const changes: Change[] = [];
  const warnings: string[] = [];

  planSite(file, state.site, changes, warnings);
  planAliases(file, state, changes);
  planWwwRedirect(file, state, changes);
  planWildcards(file, state, changes, warnings);
  const databaseEnv = planDatabases(file, state, changes, warnings);
  if (file.env || databaseEnv.generated.length > 0) {
    planEnv(file, state, databaseEnv, changes, warnings);
  }
  planNginx(file, state, changes);
  planDeployScript(file, state, options, changes);
  planRedirects(file, state, changes);
  planSecurityRules(file, state, options, changes);
  if (file.certificate) {
    const certificates = planCertificates(
      fileDomains(file),
      file.certificate,
      state.certificates,
      Boolean(options.force),
    );
    changes.push(...certificates.changes);
    warnings.push(...certificates.warnings);
  }
  planWorkers(file, state, changes, warnings);
  planSchedule(file, state, changes, warnings);

  return { changes, warnings };
}

function describeUser(user: string | undefined): string {
  return user ? `, user: ${user}` : "";
}

const RENDERS_LATER = ", variables rendered once the site exists";

function quoted(value: string | null | undefined): string {
  return value ?? "(none)";
}

/**
 * One line per change, for human output. Values of .env keys never show.
 */
export function describeChange(change: Change): string {
  switch (change.action) {
    case "create-site": {
      const settings = Object.entries(change.settings)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${key}: ${value}`);
      return `+ create site ${change.name}${settings.length ? ` (${settings.join(", ")})` : ""}`;
    }
    case "update-site":
      return `~ update site: ${change.changes
        .map((c) => `${c.field} ${quoted(c.from)} → ${c.to}`)
        .join(", ")}`;
    case "add-alias":
      return `+ add alias ${change.name}`;
    case "update-wildcards":
      return `~ update wildcard subdomains of ${change.domain}: ${change.from} → ${change.to}`;
    case "update-www-redirect":
      return `~ update www redirect of ${change.domain}: ${change.from} → ${change.to}`;
    case "create-database":
      return `+ create database ${change.name}`;
    case "create-database-user":
      return `+ create database user ${change.name} for ${change.databases.join(", ")} (password: ${GENERATED})`;
    case "add-env": {
      const keys = [
        ...change.keys,
        ...change.generated.map((key) =>
          change.passwords?.includes(key) ? `${key}=${GENERATED}` : key,
        ),
      ].join(", ");
      return change.replace
        ? `+ write .env with these keys only (replaces the .env that Forge creates from .env.example): ${keys}`
        : `+ add .env keys: ${keys}`;
    }
    case "update-nginx":
      return change.diff === null
        ? "~ write Nginx configuration (rendered once the site exists)"
        : `~ update Nginx configuration:\n${change.diff}`;
    case "update-deploy-script":
      return change.diff === null
        ? "~ write deploy script (once the site exists)"
        : `~ update deploy script:\n${change.diff}`;
    case "create-redirect":
      return `+ create redirect ${change.from} → ${change.to} (${change.type})`;
    case "delete-redirect":
      return `- delete redirect ${change.id}: ${change.from} → ${change.to} (${change.type})`;
    case "reorder-redirects":
      return `~ reorder redirects: ${change.order.join(", ")}`;
    case "create-security-rule":
      return `+ create security rule ${change.name} (path: ${quoted(change.path)}, users: ${change.usernames.join(", ")})`;
    case "update-security-rule":
      return `~ update security rule ${change.id} ${change.name}: path ${quoted(change.from)} → ${quoted(change.to)}, users: ${change.usernames.join(", ")} (passwords from the environment)`;
    case "delete-security-rule":
      return `- delete security rule ${change.id}: ${change.name} (path: ${quoted(change.path)})`;
    case "create-certificate":
    case "activate-certificate":
      return describeCertificateChange(change);
    case "create-worker":
      return `+ create worker: ${change.command} (${describeWorkerName(change)}directory: ${change.directory}, processes: ${change.processes}${describeUser(change.user)}${change.rendersLater ? RENDERS_LATER : ""})`;
    case "delete-worker":
      return `- delete worker ${change.id}: ${change.command} (directory: ${quoted(change.directory)}, processes: ${change.processes}${describeUser(change.user)})`;
    case "create-job":
      return `+ create scheduled job: ${change.command} (${change.frequency}${change.cron ? ` ${change.cron}` : ""}${describeUser(change.user)}${change.rendersLater ? RENDERS_LATER : ""})`;
    case "delete-job":
      return `- delete scheduled job ${change.id}: ${change.command} (${change.frequency.toLowerCase()} ${change.cron}${describeUser(change.user)})`;
  }
}

/** The declared name of a new worker; nothing for the default name. */
function describeWorkerName(change: { name?: string; nameMayGetIndex?: true }): string {
  if (change.name === undefined) return "";
  const other = change.nameMayGetIndex
    ? ` (${indexedName(change.name, 2)} or the next free index if an old worker has this name)`
    : "";
  return `name: ${change.name}${other}, `;
}

/**
 * The plan as text: one line per change, then the warnings.
 */
export function formatPlan(plan: Plan): string {
  return [
    ...plan.changes.map(describeChange),
    ...plan.warnings.map((warning) => `! ${warning}`),
  ].join("\n");
}
