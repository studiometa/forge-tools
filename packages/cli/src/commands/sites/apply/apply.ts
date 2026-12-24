/**
 * Read the state of Forge for a site file, and run a plan against Forge.
 */

import { randomBytes } from "node:crypto";

import {
  createDaemon,
  createDatabase,
  createDatabaseUser,
  createDomain,
  createRedirectRule,
  createScheduledJob,
  createSecurityRule,
  createSite,
  deleteDaemon,
  deleteRedirectRule,
  deleteScheduledJob,
  deleteSecurityRule,
  getDatabase,
  getDeploymentScript,
  getDatabaseUser,
  getEnv,
  getDomainNginxConfig,
  getNginxConfig,
  getServer,
  getSite,
  listDaemons,
  listDatabaseUsers,
  listDatabases,
  listDomains,
  listRedirectRules,
  listScheduledJobs,
  listSecurityRules,
  listServers,
  listSites,
  reorderRedirectRules,
  updateDeploymentScript,
  updateDomain,
  updateEnv,
  updateNginxConfig,
  updateSecurityRule,
  updateSite,
} from "@studiometa/forge-core";
import { type UpdateSiteData, isForgeApiError } from "@studiometa/forge-api";

import type { CliExecutorContext } from "../../../context.ts";
import { ApplyError, ValidationError } from "../../../errors.ts";
import { unifiedDiff } from "../../../utils/drift.ts";
import { matchServerId } from "../../../utils/resolve.ts";
import { applyCertificates, readCertificates } from "./certificates.ts";
import { renderDeployVariables, withDeployVariables } from "./deploy-script.ts";
import { needsServer, renderNginx } from "./nginx.ts";
import {
  type Change,
  type Domain,
  type Plan,
  type PlanOptions,
  type RemoteState,
  type Site,
  DEFAULT_SITE_USER,
  activeRedirects,
  buildPlan,
  databaseEnvKeys,
  fileDomains,
  redirectKey,
} from "./plan.ts";
import { type SiteFile, siteDatabases } from "./site-file.ts";
import { renderTemplate, templateVariables } from "./template.ts";
import { workerNamer } from "./worker-names.ts";

/**
 * Resolve the server of the site file, always with an exact name (never a partial match).
 */
export async function resolveApplyServer(
  server: string | number,
  ctx: CliExecutorContext,
): Promise<string> {
  const value = String(server);
  if (/^\d+$/.test(value)) return value;
  const servers = await listServers({}, ctx);
  return matchServerId(value, servers.data, true);
}

/**
 * The site named `domain` on the server, compared without case. A partial match never counts.
 */
export function findSite(sites: Site[], domain: string): Site | null {
  return sites.find((site) => site.name.toLowerCase() === domain.toLowerCase()) ?? null;
}

/**
 * Read from Forge what the site file manages, and nothing else.
 */
export async function readRemoteState(
  file: SiteFile,
  serverId: string,
  ctx: CliExecutorContext,
): Promise<RemoteState> {
  const sites = (await listSites({ server_id: serverId }, ctx)).data;
  const site = findSite(sites, file.domain);
  const siteId = site ? String(site.id) : undefined;
  const state: RemoteState = { serverId, sites, site };

  if (file.database) {
    state.databases = (await listDatabases({ server_id: serverId }, ctx)).data;
    state.databaseUsers = (await listDatabaseUsers({ server_id: serverId }, ctx)).data;
  }

  if (file.env || file.database) {
    state.env = siteId ? (await getEnv({ server_id: serverId, site_id: siteId }, ctx)).data : null;
  }

  if (file.workers) {
    state.daemons = (await listDaemons({ server_id: serverId }, ctx)).data;
    state.siteDaemonIds = new Set(
      siteId
        ? (await listDaemons({ server_id: serverId, site_id: siteId }, ctx)).data.map((d) => d.id)
        : [],
    );
  }

  if (
    site &&
    (file.aliases ||
      file.wwwRedirect ||
      file.wildcards !== undefined ||
      file.certificate ||
      file.nginxTemplate !== undefined)
  ) {
    const domains = await readDomains(serverId, site, ctx);
    state.domains = domains.map((domain) => domain.name);
    state.primaryDomain = domains.find((domain) => domain.type === "primary") ?? null;
    if (file.certificate) {
      state.certificates = await readCertificates(fileDomains(file), serverId, site, domains, ctx);
    }
    if (file.wildcards !== undefined && state.primaryDomain) {
      const content = (
        await getDomainNginxConfig(
          {
            server_id: serverId,
            site_id: String(site.id),
            domain_id: String(state.primaryDomain.id),
          },
          ctx,
        )
      ).data;
      state.primaryDomainHasNginx = content.trim() !== "";
    }
  }

  if (file.nginxTemplate !== undefined) {
    state.nginx =
      site && state.domains
        ? await readNginx(file.nginxTemplate, serverId, site, state.domains, ctx)
        : null;
  }

  if (file.deployScriptContent !== undefined) {
    state.deployScript = siteId
      ? (await getDeploymentScript({ server_id: serverId, site_id: siteId }, ctx)).data
      : null;
  }

  if (file.redirects) {
    state.redirects = siteId
      ? (await listRedirectRules({ server_id: serverId, site_id: siteId }, ctx)).data
      : [];
  }

  if (file.securityRules) {
    state.securityRules = siteId
      ? (await listSecurityRules({ server_id: serverId, site_id: siteId }, ctx)).data
      : [];
  }

  if (file.schedule) {
    const siteJobs = siteId
      ? (await listScheduledJobs({ server_id: serverId, site_id: siteId }, ctx)).data
      : [];
    const serverJobs = (await listScheduledJobs({ server_id: serverId }, ctx)).data;
    state.jobs = [...siteJobs, ...serverJobs];
    state.siteJobIds = new Set(siteJobs.map((job) => job.id));
  }

  return state;
}

/**
 * The domains of a site on Forge, the primary domain first, then the aliases.
 * The `aliases` of a site are always null in the Forge API: the domains route lists them.
 */
export async function readDomains(
  serverId: string,
  site: Site,
  ctx: CliExecutorContext,
): Promise<Domain[]> {
  const domains = (await listDomains({ server_id: serverId, site_id: String(site.id) }, ctx)).data;
  return [
    ...domains.filter((domain) => domain.type === "primary"),
    ...domains.filter((domain) => domain.type !== "primary"),
  ];
}

/**
 * Read the Nginx configuration of a site on Forge and render the Nginx file for the site.
 */
export async function readNginx(
  template: string,
  serverId: string,
  site: Site,
  domains: string[],
  ctx: CliExecutorContext,
): Promise<{ remote: string; rendered: string }> {
  const remote = (await getNginxConfig({ server_id: serverId, site_id: String(site.id) }, ctx))
    .data;
  const server = needsServer(template)
    ? (await getServer({ server_id: serverId }, ctx)).data
    : null;
  return { remote, rendered: renderNginx(template, site, domains, server) };
}

/**
 * Exit with a validation error when the site does not exist and the site file cannot create it.
 */
export function assertCanCreateSite(file: SiteFile, state: RemoteState): void {
  if (!state.site && !file.type) {
    throw new ValidationError(
      `Site ${file.domain} does not exist and the site file has no type to create it`,
      "type",
      ['Add "type" to the site file, e.g. "type": "php"', "Check the domain and the server"],
    );
  }
}

/** A random password for a database user: 32 characters, letters and digits only. */
export function generatePassword(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  // 248 is the largest multiple of 62 below 256: drop higher bytes to keep the draw uniform.
  let password = "";
  while (password.length < 32) {
    for (const byte of randomBytes(64)) {
      if (byte < 248 && password.length < 32) password += alphabet[byte % 62];
    }
  }
  return password;
}

/** Write a value for a .env file, quoted when it needs quotes. */
export function formatEnvValue(value: string): string {
  if (/^[\w.,:/@+-]*$/.test(value)) return value;
  if (!value.includes("'") && !value.includes("\n")) return `'${value}'`;
  return `"${value.replaceAll("\\", "\\\\").replaceAll('"', '\\"').replaceAll("\n", "\\n")}"`;
}

/**
 * Set .env variables: replace the line of a variable that exists, append the others.
 */
export function setEnvValues(content: string, values: Map<string, string>): string {
  const lines = content === "" ? [] : content.replace(/\n$/, "").split("\n");
  const pending = new Map(values);
  const result = lines.map((line) => {
    const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_.]*)\s*=/.exec(line);
    const name = match?.[1];
    if (name && pending.has(name)) {
      const value = pending.get(name)!;
      pending.delete(name);
      return `${name}=${formatEnvValue(value)}`;
    }
    return line;
  });
  for (const [name, value] of pending) {
    result.push(`${name}=${formatEnvValue(value)}`);
  }
  return `${result.join("\n")}\n`;
}

export interface ApplyOptions {
  /** Wait between two reads of a new site; injectable for tests. */
  sleep?: (ms: number) => Promise<void>;
  /** Time between two reads of a new site, in ms. */
  pollIntervalMs?: number;
  /** Time to wait for a new site, database or database user to be installed, in ms. */
  timeoutMs?: number;
  /** Called before each change. */
  onChange?: (change: Change) => void;
  /** Generate a password; injectable for tests. */
  generatePassword?: () => string;
  /** Set the credentials of every declared security rule, even when the rule matches. */
  force?: boolean;
  /**
   * Environment variables for the passwords of security rules and the variables of the deploy
   * script; default `process.env`.
   */
  env?: Readonly<Record<string, string | undefined>>;
}

type Credentials = Array<{ username: string; password: string }>;

/**
 * Render the passwords of the security rules that the plan creates or updates, with the
 * environment variables of the shell. Throws before any change when a variable is missing or empty.
 */
export function securityCredentials(
  file: SiteFile,
  plan: Plan,
  env: Readonly<Record<string, string | undefined>>,
): Map<string, Credentials> {
  const names = new Set(
    plan.changes.flatMap((change) =>
      change.action === "create-security-rule" || change.action === "update-security-rule"
        ? [change.name]
        : [],
    ),
  );
  const rules = (file.securityRules ?? []).filter((rule) => names.has(rule.name));
  const missing = new Set(
    rules.flatMap((rule) =>
      rule.credentials.flatMap((credential) =>
        templateVariables(credential.password).filter((name) => !env[name]),
      ),
    ),
  );
  if (missing.size > 0) {
    throw new ValidationError(
      `Missing environment variables for the passwords of the security rules: ${[...missing].join(", ")}`,
      "securityRules",
      ["Set them in the shell or the CI variables that run forge sites apply"],
    );
  }
  const values = env as Readonly<Record<string, string>>;
  return new Map(
    rules.map((rule) => [
      rule.name,
      rule.credentials.map((credential) => ({
        username: credential.username,
        password: renderTemplate(credential.password, values),
      })),
    ]),
  );
}

/**
 * Create and update the security rules of the plan, then delete the undeclared ones: a renamed
 * rule protects the site again before the old one goes away.
 */
async function applySecurityRules(
  plan: Plan,
  credentials: Map<string, Credentials>,
  params: { server_id: string; site_id: string },
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<void> {
  for (const change of plan.changes) {
    if (change.action === "create-security-rule") {
      options.onChange?.(change);
      await createSecurityRule(
        {
          ...params,
          name: change.name,
          ...(change.path ? { path: change.path } : {}),
          credentials: credentials.get(change.name)!,
        },
        ctx,
      );
    } else if (change.action === "update-security-rule") {
      options.onChange?.(change);
      await updateSecurityRule(
        {
          ...params,
          id: String(change.id),
          name: change.name,
          path: change.to,
          credentials: credentials.get(change.name)!,
        },
        ctx,
      );
    }
  }
  for (const change of plan.changes) {
    if (change.action !== "delete-security-rule") continue;
    options.onChange?.(change);
    await deleteSecurityRule({ ...params, id: String(change.id) }, ctx);
  }
}

/**
 * Forge clones the repository with the key of the server, also on an isolated site: its user gets
 * a copy of this key. The git host must accept it.
 */
function repositoryHint(serverId: string): string {
  return `Check that the git host accepts the key of the server: forge servers public-key ${serverId}`;
}

/** What to do with a database user whose generated password never got into a .env. */
function lostPasswordHints(user: string): string[] {
  return [
    `The database user ${user} exists on Forge, but its password was not saved`,
    `Delete the database user ${user} on Forge before you run forge sites apply again`,
  ];
}

/** The hints for each database user that this run created before it stopped. */
function createdUserHints(plan: Plan): string[] {
  return plan.changes.flatMap((change) =>
    change.action === "create-database-user" ? lostPasswordHints(change.name) : [],
  );
}

const defaultSleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/**
 * Read a new resource until Forge has installed it. Throw the error of `fail` when its status is
 * `failed` or when it is not installed in time.
 */
export async function waitForInstalled<T extends { status: string }>(
  read: () => Promise<T>,
  fail: (resource: T) => ApplyError,
  options: Pick<ApplyOptions, "sleep" | "pollIntervalMs" | "timeoutMs">,
): Promise<void> {
  const sleep = options.sleep ?? defaultSleep;
  const interval = options.pollIntervalMs ?? 5000;
  const timeout = options.timeoutMs ?? 600_000;
  for (let waited = 0; ; waited += interval) {
    const resource = await read();
    if (resource.status === "installed") return;
    if (resource.status === "failed" || waited >= timeout) throw fail(resource);
    await sleep(interval);
  }
}

/**
 * Wait until Forge installs a new site. Forge deletes the site and its isolated user a few
 * seconds after a first clone that fails: the site is then not found.
 */
async function waitForSite(
  file: SiteFile,
  plan: Plan,
  serverId: string,
  siteId: string,
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<void> {
  await waitForInstalled(
    async () => {
      try {
        return (await getSite({ server_id: serverId, site_id: siteId }, ctx)).data;
      } catch (error) {
        if (!isForgeApiError(error) || error.status !== 404) throw error;
        throw new ApplyError(
          `Forge removed the new site ${file.domain} during its installation${file.repository ? ", most probably because the clone of the repository failed" : ""}`,
          [
            ...(file.repository ? [repositoryHint(serverId)] : []),
            ...createdUserHints(plan),
            "Then run forge sites apply again",
          ],
          error,
        );
      }
    },
    (site) =>
      new ApplyError(`Site ${site.name} is still ${site.status} on Forge`, [
        "Run forge sites apply again once the site is installed",
        ...(file.repository ? [repositoryHint(serverId)] : []),
        ...createdUserHints(plan),
      ]),
    options,
  );
}

/** The answer of Forge to an update of the .env just after the creation of a site. */
const ENV_NOT_READY =
  "The .env file could not be updated. If the site was recently created, please wait at least 60 seconds and try again.";
const ENV_RETRY_INTERVAL_MS = 10_000;
const ENV_RETRY_TIMEOUT_MS = 120_000;

/**
 * Write the .env of a site created in this run. Forge refuses it for about a minute after it
 * installed the site: try again on this answer only.
 */
async function writeNewSiteEnv(
  params: { server_id: string; site_id: string },
  content: string,
  site: Site,
  plan: Plan,
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<void> {
  const sleep = options.sleep ?? defaultSleep;
  for (let waited = 0; ; waited += ENV_RETRY_INTERVAL_MS) {
    try {
      await updateEnv({ ...params, content }, ctx);
      return;
    } catch (error) {
      if (!isForgeApiError(error) || error.message !== ENV_NOT_READY) throw error;
      if (waited >= ENV_RETRY_TIMEOUT_MS) {
        throw new ApplyError(
          `Forge still refuses the .env of the new site ${site.name} after ${ENV_RETRY_TIMEOUT_MS / 1000} seconds`,
          [
            ...createdUserHints(plan),
            "Run forge sites apply again: it adds the missing .env keys and applies the rest of the site file, but does not overwrite a value that Forge copied from .env.example",
          ],
          error,
        );
      }
    }
    await sleep(ENV_RETRY_INTERVAL_MS);
  }
}

interface DatabaseIds {
  database_id?: number;
  database_user_id?: number;
}

/**
 * Create the database and its user. Returns their IDs and the .env values to write.
 */
async function applyDatabase(
  file: SiteFile,
  plan: Plan,
  state: RemoteState,
  serverId: string,
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<{ ids: DatabaseIds; env: Map<string, string> }> {
  const env = new Map<string, string>();
  const ids: DatabaseIds = {};
  const databases = siteDatabases(file);
  if (databases.length === 0) return { ids, env };

  const databaseIds = new Map((state.databases ?? []).map((db) => [db.name, db.id]));
  const userIds = new Map<string, number>();
  for (const change of plan.changes) {
    if (change.action === "create-database") {
      options.onChange?.(change);
      const id = (await createDatabase({ server_id: serverId, name: change.name }, ctx)).data.id;
      // Forge refuses a user for a database that it is still installing.
      await waitForInstalled(
        async () => (await getDatabase({ server_id: serverId, id: String(id) }, ctx)).data,
        (database) =>
          new ApplyError(`Database ${change.name} is ${database.status} on Forge, not installed`, [
            "Run forge sites apply again once the database is installed",
          ]),
        options,
      );
      databaseIds.set(change.name, id);
    } else if (change.action === "create-database-user") {
      options.onChange?.(change);
      const password = (options.generatePassword ?? generatePassword)();
      const databaseIdsOfUser = change.databases.flatMap((name) => {
        const id = databaseIds.get(name);
        return id === undefined ? [] : [id];
      });
      const user = await createDatabaseUser(
        {
          server_id: serverId,
          name: change.name,
          password,
          ...(databaseIdsOfUser.length > 0 ? { database_ids: databaseIdsOfUser } : {}),
        },
        ctx,
      );
      // Forge refuses a site with a user that it is still installing. The password is only in
      // memory until apply writes the .env of the site: a user that is not installed is lost.
      await waitForInstalled(
        async () =>
          (await getDatabaseUser({ server_id: serverId, id: String(user.data.id) }, ctx)).data,
        (created) =>
          new ApplyError(
            `Database user ${change.name} is ${created.status} on Forge, not installed`,
            lostPasswordHints(change.name),
          ),
        options,
      );
      userIds.set(change.name, user.data.id);
      // One password per user, in the .env keys of each database of the user.
      for (const database of databases.filter((entry) => entry.user === change.name)) {
        const keys = databaseEnvKeys(database);
        env.set(keys.name, database.name);
        env.set(keys.user, change.name);
        env.set(keys.password, password);
      }
    }
  }
  // Forge links a new site to one database and one user: the first ones of the file.
  const [first] = databases;
  const databaseId = databaseIds.get(first.name);
  if (databaseId !== undefined) ids.database_id = databaseId;
  const userId = userIds.get(first.user);
  if (userId !== undefined) ids.database_user_id = userId;
  return { ids, env };
}

/**
 * Write the rendered Nginx file when it differs from Forge. After a change of the site or its
 * aliases, read the site and its domains again: the web directory and the domains are template
 * variables.
 */
async function applyNginx(
  template: string,
  plan: Plan,
  serverId: string,
  site: Site,
  domains: string[],
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<void> {
  const siteChanged = plan.changes.some((change) => change.action === "update-site");
  const aliasAdded = plan.changes.some((change) => change.action === "add-alias");
  const planned = plan.changes.some((change) => change.action === "update-nginx");
  if (!planned && !siteChanged && !aliasAdded) return;

  const params = { server_id: serverId, site_id: String(site.id) };
  const current = siteChanged ? (await getSite(params, ctx)).data : site;
  const currentDomains = aliasAdded
    ? (await readDomains(serverId, site, ctx)).map((domain) => domain.name)
    : domains;
  const { remote, rendered } = await readNginx(template, serverId, current, currentDomains, ctx);
  const diff = unifiedDiff(remote, rendered);
  if (!diff) return;
  options.onChange?.({ action: "update-nginx", diff });
  await updateNginxConfig({ ...params, content: rendered }, ctx);
}

/**
 * Delete, then create the redirect rules of the plan, and put the rules of Forge in the order of
 * the file. The order is read again after the changes: Forge gives the place of a new rule.
 */
async function applyRedirects(
  redirects: NonNullable<SiteFile["redirects"]>,
  plan: Plan,
  params: { server_id: string; site_id: string },
  ctx: CliExecutorContext,
  options: ApplyOptions,
): Promise<void> {
  const changes = plan.changes.filter(
    (change) =>
      change.action === "delete-redirect" ||
      change.action === "create-redirect" ||
      change.action === "reorder-redirects",
  );
  if (changes.length === 0) return;

  // Delete first: Forge could refuse a second rule with the same `from`.
  for (const change of changes) {
    if (change.action !== "delete-redirect") continue;
    options.onChange?.(change);
    await deleteRedirectRule({ ...params, id: String(change.id) }, ctx);
  }
  for (const change of changes) {
    if (change.action !== "create-redirect") continue;
    options.onChange?.(change);
    await createRedirectRule(
      { ...params, from: change.from, to: change.to, type: change.type },
      ctx,
    );
  }

  const current = activeRedirects((await listRedirectRules(params, ctx)).data);
  const ids: number[] = [];
  for (const rule of redirects) {
    const found = current.find(
      (item) => !ids.includes(item.id) && redirectKey(item) === redirectKey(rule),
    );
    if (!found) {
      throw new ApplyError(
        `Redirect ${rule.from} → ${rule.to} is not on Forge after its creation`,
        ["Run forge sites apply again"],
      );
    }
    ids.push(found.id);
  }
  const order = [...ids, ...current.map((rule) => rule.id).filter((id) => !ids.includes(id))];
  if (order.every((id, index) => id === current[index].id)) return;
  options.onChange?.({ action: "reorder-redirects", order: redirects.map((rule) => rule.from) });
  await reorderRedirectRules({ ...params, redirects: order }, ctx);
}

/**
 * Run the changes of a plan for a site that exists. `firstPlan` is the plan from before the
 * creation of the site, only when this run created it.
 */
async function applyChanges(
  file: SiteFile,
  plan: Plan,
  state: RemoteState,
  serverId: string,
  site: Site,
  generatedEnv: Map<string, string>,
  planOptions: Required<Pick<PlanOptions, "deployVariables">>,
  credentials: Map<string, Credentials>,
  ctx: CliExecutorContext,
  options: ApplyOptions,
  firstPlan?: Plan,
): Promise<void> {
  const params = { server_id: serverId, site_id: String(site.id) };
  const { env: databaseEnv } = await applyDatabase(file, plan, state, serverId, ctx, options);
  const env = new Map([...generatedEnv, ...databaseEnv]);
  const creations: Change[] = [];
  const deletions: Change[] = [];

  for (const change of plan.changes) {
    switch (change.action) {
      case "update-site": {
        options.onChange?.(change);
        const update: UpdateSiteData = {};
        for (const { field, to } of change.changes) {
          if (field === "php_version") update.php_version = to;
          if (field === "web_directory") update.directory = to;
          if (field === "branch") update.repository_branch = to;
          if (field === "push_to_deploy") update.push_to_deploy = to === "true";
          if (field === "deployment_retention") update.deployment_retention = Number(to);
        }
        await updateSite({ ...params, ...update }, ctx);
        break;
      }
      case "add-alias":
        options.onChange?.(change);
        await createDomain(
          {
            ...params,
            name: change.name,
            allow_wildcard_subdomains: false,
            www_redirect_type: "none",
          },
          ctx,
        );
        break;
      case "update-www-redirect":
        options.onChange?.(change);
        await updateDomain(
          { ...params, domain_id: String(change.id), www_redirect_type: change.to },
          ctx,
        );
        break;
      case "update-wildcards":
        options.onChange?.(change);
        await updateDomain(
          {
            ...params,
            domain_id: String(change.id),
            www_redirect_type: change.wwwRedirect,
            allow_wildcard_subdomains: change.to,
          },
          ctx,
        );
        break;
      case "update-deploy-script":
        options.onChange?.(change);
        await updateDeploymentScript(
          {
            ...params,
            content: withDeployVariables(file.deployScriptContent!, planOptions.deployVariables),
          },
          ctx,
        );
        break;
      case "add-env":
        for (const key of change.keys) env.set(key, String(file.env?.[key]));
        break;
      case "create-worker":
      case "create-job":
        creations.push(change);
        break;
      case "delete-worker":
      case "delete-job":
        deletions.push(change);
        break;
      default:
        break;
    }
  }

  const newSiteEnv = firstPlan?.changes.find(
    (change) => change.action === "add-env" && change.replace,
  );
  if (firstPlan && newSiteEnv) {
    // A site created in this run: the site file owns the whole .env, and the keys that Forge
    // copied from .env.example go away. The generated database keys win over the file.
    options.onChange?.(newSiteEnv);
    const fileEnv = Object.entries(file.env ?? {}).map(([key, value]): [string, string] => [
      key,
      String(value),
    ]);
    const content = setEnvValues("", new Map([...fileEnv, ...env]));
    await writeNewSiteEnv(params, content, site, firstPlan, ctx, options);
  } else if (env.size > 0) {
    const addEnv = plan.changes.find((change) => change.action === "add-env");
    if (addEnv) options.onChange?.(addEnv);
    const content = (await getEnv(params, ctx)).data;
    await updateEnv({ ...params, content: setEnvValues(content, env) }, ctx);
  }

  if (file.nginxTemplate !== undefined) {
    await applyNginx(file.nginxTemplate, plan, serverId, site, state.domains ?? [], ctx, options);
  }

  if (file.redirects) {
    await applyRedirects(file.redirects, plan, params, ctx, options);
  }

  await applySecurityRules(plan, credentials, params, ctx, options);

  await applyCertificates(plan.changes, serverId, site, ctx, options.onChange);

  const createWithName = workerNamer({
    siteName: site.name,
    declared: (file.workers ?? []).flatMap((worker) => worker.name ?? []),
    daemonCount: (state.daemons?.length ?? 0) + creations.length,
  });

  // Create first, then delete: a changed worker runs again before the old one stops.
  for (const change of creations) {
    options.onChange?.(change);
    if (change.action === "create-worker") {
      await createWithName(change, (name) =>
        createDaemon(
          {
            server_id: serverId,
            site_id: site.id,
            name,
            command: change.command,
            user: change.user ?? DEFAULT_SITE_USER,
            directory: change.directory,
            processes: change.processes,
          },
          ctx,
        ),
      );
    } else if (change.action === "create-job") {
      await createScheduledJob(
        {
          ...params,
          command: change.command,
          user: change.user ?? DEFAULT_SITE_USER,
          frequency: change.frequency,
          ...(change.cron ? { cron: change.cron } : {}),
        },
        ctx,
      );
    }
  }

  for (const change of deletions) {
    options.onChange?.(change);
    if (change.action === "delete-worker") {
      await deleteDaemon({ server_id: serverId, id: String(change.id) }, ctx);
    } else if (change.action === "delete-job") {
      await deleteScheduledJob(
        {
          server_id: serverId,
          id: String(change.id),
          ...(change.onSite ? { site_id: params.site_id } : {}),
        },
        ctx,
      );
    }
  }
}

/**
 * Apply a site file: create the site when it does not exist and wait until Forge installs it,
 * then read the state again and run the other changes. Returns the plan that ran first.
 */
export async function applySiteFile(
  file: SiteFile,
  serverId: string,
  ctx: CliExecutorContext,
  options: ApplyOptions = {},
): Promise<Plan> {
  let state = await readRemoteState(file, serverId, ctx);
  const env = options.env ?? process.env;
  const planOptions = {
    force: options.force,
    deployVariables: renderDeployVariables(file, env),
  };
  const firstPlan = buildPlan(file, state, planOptions);
  let plan = firstPlan;
  // Before any change: a missing password variable stops apply.
  securityCredentials(file, firstPlan, env);
  let generatedEnv = new Map<string, string>();

  const createSiteChange = plan.changes.find((change) => change.action === "create-site");
  if (createSiteChange && createSiteChange.action === "create-site") {
    assertCanCreateSite(file, state);
    const database = await applyDatabase(file, plan, state, serverId, ctx, options);
    generatedEnv = database.env;
    options.onChange?.(createSiteChange);
    const { settings } = createSiteChange;
    const created = await createSite(
      {
        server_id: serverId,
        type: file.type!,
        name: file.domain,
        domain_mode: "custom",
        www_redirect_type: settings.www_redirect_type ?? "none",
        allow_wildcard_subdomains: settings.allow_wildcard_subdomains ?? false,
        ...(settings.php_version ? { php_version: settings.php_version } : {}),
        ...(settings.web_directory ? { web_directory: settings.web_directory } : {}),
        ...(settings.source_control_provider
          ? { source_control_provider: settings.source_control_provider }
          : {}),
        ...(settings.repository ? { repository: settings.repository } : {}),
        ...(settings.branch ? { branch: settings.branch } : {}),
        ...(settings.push_to_deploy !== undefined
          ? { push_to_deploy: settings.push_to_deploy }
          : {}),
        ...(settings.isolated_user
          ? { is_isolated: true, isolated_user: settings.isolated_user }
          : {}),
        ...database.ids,
      },
      ctx,
    );
    await waitForSite(file, firstPlan, serverId, String(created.data.id), ctx, options);
    state = await readRemoteState(file, serverId, ctx);
    plan = buildPlan(file, state, planOptions);
  }

  const site = state.site;
  if (!site) {
    throw new ApplyError(`Site ${file.domain} is not on server ${serverId} after its creation`);
  }
  const credentials = securityCredentials(file, plan, env);
  await applyChanges(
    file,
    plan,
    state,
    serverId,
    site,
    generatedEnv,
    planOptions,
    credentials,
    ctx,
    options,
    createSiteChange ? firstPlan : undefined,
  );
  return firstPlan;
}
