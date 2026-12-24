/**
 * Fixtures of Forge resources for the tests of `forge sites apply`.
 */

import { ForgeApiError } from "@studiometa/forge-api";
import { vi } from "vitest";

import type { CliExecutorContext } from "../../../context.ts";
import type { LoadBalancingNode } from "../../load-balancer/apply/plan.ts";
import type { Certificate } from "./certificates.ts";
import type { Daemon, Domain, RedirectRule, ScheduledJob, SecurityRule, Site } from "./plan.ts";

export function site(id: number, name: string, overrides: Partial<Site> = {}): Site {
  return {
    id,
    name,
    // The Forge API returns null, even for a site with aliases: see `FakeForge.domains`.
    aliases: null,
    root_directory: `/home/forge/${name}`,
    web_directory: `/home/forge/${name}/public`,
    wildcards: false,
    status: "installed",
    repository: {
      provider: "Custom Git",
      url: `https://git.example.com/group/${name}.git`,
      branch: "main",
      status: "installed",
    },
    quick_deploy: false,
    deployment_status: null,
    deployment_url: "https://forge.laravel.com/deploy",
    deployment_script: null,
    php_version: "PHP 8.3",
    app_type: "Custom",
    url: `https://${name}`,
    https: true,
    isolated: false,
    user: "forge",
    database: null,
    shared_paths: null,
    uses_envoyer: false,
    zero_downtime_deployments: false,
    maintenance_mode: null,
    healthcheck_url: null,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

export function daemon(
  id: number,
  command: string,
  directory: string | null,
  overrides: Partial<Daemon> = {},
): Daemon {
  return {
    id,
    command,
    directory,
    user: "forge",
    processes: 1,
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function job(
  id: number,
  command: string,
  overrides: Partial<ScheduledJob> = {},
): ScheduledJob {
  return {
    id,
    name: null,
    command,
    user: "forge",
    frequency: "Minutely",
    cron: "* * * * *",
    next_run_time: "2024-01-01T00:00:00Z",
    status: "installed",
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

export function redirect(
  id: number,
  from: string,
  to: string,
  overrides: Partial<RedirectRule> = {},
): RedirectRule {
  return {
    id,
    from,
    to,
    type: "permanent",
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function securityRule(
  id: number,
  name: string,
  path: string | null = null,
  overrides: Partial<SecurityRule> = {},
): SecurityRule {
  return {
    id,
    name,
    path,
    status: "installed",
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

export function certificate(id: number, overrides: Partial<Certificate> = {}): Certificate {
  return {
    id,
    type: "letsencrypt",
    verification_method: "http-01",
    key_type: "ecdsa",
    preferred_chain: null,
    request_status: "created",
    status: "installed",
    active: true,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...overrides,
  };
}

type Call = [method: string, url: string, body?: unknown];

function resource(type: string, item: { id: number }) {
  const { id, ...attributes } = item;
  return { id: String(id), type, attributes };
}

function list(type: string, items: Array<{ id: number }>) {
  return {
    data: items.map((item) => resource(type, item)),
    links: {},
    meta: { per_page: 30, next_cursor: null, prev_cursor: null },
  };
}

function doc(type: string, item: { id: number }) {
  return { data: resource(type, item) };
}

function server(id: number, name: string) {
  return {
    id,
    credential_id: null,
    name,
    type: "app",
    ubuntu_version: "24.04",
    ssh_port: 22,
    provider: "custom",
    identifier: null,
    size: "",
    region: "",
    php_version: null,
    php_cli_version: null,
    opcache_status: null,
    database_type: null,
    db_status: null,
    redis_status: null,
    ip_address: null,
    private_ip_address: null,
    revoked: false,
    created_at: "",
    updated_at: "",
    connection_status: null,
    timezone: "UTC",
    local_public_key: null,
    is_ready: true,
  };
}

/** Attributes of server 123, for the `SERVER_*` Nginx variables. */
export function webServer() {
  return { ...server(123, "web-1"), ip_address: "203.0.113.10", private_ip_address: "10.0.0.10" };
}

/** A domain of a site, as the domains route of Forge returns it. */
export function domain(
  id: number,
  name: string,
  type: "primary" | "alias",
  overrides: Partial<Domain> = {},
): Domain {
  return {
    id,
    name,
    type,
    status: "enabled",
    www_redirect_type: "none",
    allow_wildcard_subdomains: false,
    created_at: null,
    updated_at: null,
    ...overrides,
  };
}

/** Route on any organization: the CLI test context uses its own. */
function route(url: string): string {
  return decodeURIComponent(url).replace(/^\/orgs\/[^/]+/, "/orgs/org");
}

/** The answer of Forge to an update of the .env just after the creation of a site. */
export const ENV_NOT_READY =
  "The .env file could not be updated. If the site was recently created, please wait at least 60 seconds and try again.";

/** Throw what the API client throws for an error answer of Forge. */
function refuse(
  status: number,
  url: string,
  message: string,
  errors?: Record<string, string[]>,
): never {
  throw new ForgeApiError({ status, message, url, body: { message, ...(errors && { errors }) } });
}

/** A node of a site on the load balancer, with the default weight. */
export function node(
  serverId: number,
  overrides: Partial<LoadBalancingNode> = {},
): LoadBalancingNode {
  return {
    id: serverId,
    server_id: serverId,
    port: 80,
    weight: 1,
    backup: false,
    down: false,
    ...overrides,
  };
}

export interface FakeForge {
  sites: Site[];
  /** Sites of the load balancer, server 300. */
  balancerSites: Site[];
  /** Nodes of each site of the load balancer, by site ID. */
  nodes: Record<number, LoadBalancingNode[]>;
  /** Aliases of each site of the load balancer, by site ID. */
  balancerDomains: Record<number, string[]>;
  /** The `www` redirect of the primary domain of each site of the load balancer. Default: none. */
  balancerWwwRedirects: Record<number, string>;
  /** Sites of server 124. */
  otherSites: Site[];
  /** Aliases of each site of server 123, by site ID. The name of the site is its primary domain. */
  domains: Record<number, string[]>;
  /** The `www` redirect of the primary domain of each site of server 123, by site ID. Default: none. */
  wwwRedirects: Record<number, string>;
  /** Wildcard subdomains of the primary domain of each site of server 123, by site ID. Default: false. */
  wildcards: Record<number, boolean>;
  /** Sites created before October 2025: their domains have no Nginx file of their own. */
  legacySites: number[];
  daemons: Daemon[];
  siteDaemonIds: number[];
  /** Names of the daemons, by ID: Forge refuses a second one, but never returns them. */
  daemonNames: Record<number, string>;
  /** IDs of the daemons that Forge fails to delete. */
  daemonDeletionFailures: number[];
  jobs: ScheduledJob[];
  siteJobIds: number[];
  databases: Array<{ id: number; name: string }>;
  users: Array<{ id: number; name: string }>;
  env: string;
  /** Nginx configuration of every site. */
  nginx: string;
  /** Deploy script of every site. */
  deployScript: string;
  /** Redirect rules of every site, in their order. New rules get 500, 501, … */
  redirects: RedirectRule[];
  /** Security rules of every site. New rules get 600, 601, … */
  securityRules: SecurityRule[];
  /** Certificates of each domain, by domain ID. New certificates get 700, 701, … */
  certificates: Record<number, Certificate[]>;
  /**
   * Statuses a new site goes through, one per read. With `removed`, Forge has deleted the site,
   * as it does after a first clone that fails.
   */
  newSiteStatuses: string[];
  /** How many updates of the .env Forge refuses, as it does just after the creation of a site. */
  envRefusals: number;
  /** Statuses a new database goes through, one per read. */
  newDatabaseStatuses: string[];
  /** Statuses a new database user goes through, one per read. */
  newUserStatuses: string[];
}

/**
 * A fake Forge API client, enough for `apply`. It records every call.
 */
export function fakeForge(initial: Partial<FakeForge> = {}) {
  const state: FakeForge = {
    sites: [],
    balancerSites: [],
    nodes: {},
    balancerDomains: {},
    balancerWwwRedirects: {},
    otherSites: [],
    domains: {},
    wwwRedirects: {},
    wildcards: {},
    legacySites: [],
    daemons: [],
    siteDaemonIds: [],
    daemonNames: {},
    daemonDeletionFailures: [],
    jobs: [],
    siteJobIds: [],
    databases: [],
    users: [],
    env: "",
    nginx: "",
    deployScript: "",
    redirects: [],
    securityRules: [],
    certificates: {},
    newSiteStatuses: ["installed"],
    envRefusals: 0,
    newDatabaseStatuses: ["installed"],
    newUserStatuses: ["installed"],
    ...initial,
  };
  const calls: Call[] = [];
  let createdDaemons = 0;
  let createdDatabases = 0;
  let createdUsers = 0;
  let createdRedirects = 0;
  let createdSecurityRules = 0;
  let createdCertificates = 0;
  const stamp = { status: "installed", created_at: "", updated_at: "" };

  const client = {
    get: vi.fn(async (url: string) => {
      calls.push(["GET", url]);
      const [path, query = ""] = route(url).split("?");
      let match: RegExpExecArray | null;
      if (path === "/orgs/org/servers") {
        // Server attributes keep their id.
        const servers = [
          server(123, "web-1"),
          server(124, "web-10"),
          { ...server(300, "lb-1"), type: "loadbalancer" },
        ];
        return {
          ...list("servers", []),
          data: servers.map((item) => ({ id: String(item.id), type: "servers", attributes: item })),
        };
      }
      if (path === "/orgs/org/servers/123") {
        const attributes = webServer();
        return { data: { id: "123", type: "servers", attributes } };
      }
      if (path === "/orgs/org/servers/123/sites") return list("sites", state.sites);
      if (path === "/orgs/org/servers/300/sites") return list("sites", state.balancerSites);
      if (path === "/orgs/org/servers/124/sites") return list("sites", state.otherSites);
      if ((match = /^\/orgs\/org\/servers\/300\/sites\/(\d+)\/domains$/.exec(path))) {
        const id = Number(match[1]);
        const found = state.balancerSites.find((s) => s.id === id)!;
        return list("domainRecords", [
          domain(id, found.name, "primary", {
            www_redirect_type: state.balancerWwwRedirects[id] ?? "none",
          }),
          ...(state.balancerDomains[id] ?? []).map((name, index) =>
            domain(id * 100 + index, name, "alias"),
          ),
        ]);
      }
      if ((match = /^\/orgs\/org\/servers\/300\/sites\/(\d+)\/load-balancing-nodes$/.exec(path))) {
        return list("loadBalancingNodes", state.nodes[Number(match[1])] ?? []);
      }
      if (
        (match =
          /^\/orgs\/org\/servers\/(?:123|300)\/sites\/\d+\/domains\/(\d+)\/certificates$/.exec(
            path,
          ))
      ) {
        const items = state.certificates[Number(match[1])] ?? [];
        return { data: list("certificates", items).data };
      }
      if ((match = /^\/orgs\/org\/servers\/123\/sites\/(\d+)\/domains\/\d+\/nginx$/.exec(path))) {
        const legacy = state.legacySites.includes(Number(match[1]));
        const content = legacy ? "" : "server_name example.com;";
        return doc("nginxConfigs", { id: Number(match[1]), content } as never);
      }
      if ((match = /^\/orgs\/org\/servers\/123\/sites\/(\d+)\/domains$/.exec(path))) {
        const id = Number(match[1]);
        const found = state.sites.find((s) => s.id === id)!;
        return list("domainRecords", [
          domain(id, found.name, "primary", {
            www_redirect_type: state.wwwRedirects[id] ?? "none",
            allow_wildcard_subdomains: state.wildcards[id] ?? false,
          }),
          ...(state.domains[id] ?? []).map((name, index) =>
            domain(id * 100 + index, name, "alias"),
          ),
        ]);
      }
      if ((match = /^\/orgs\/org\/servers\/123\/sites\/(\d+)\/nginx$/.exec(path))) {
        return doc("nginxConfigs", { id: Number(match[1]), content: state.nginx } as never);
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/deployments\/script$/.test(path)) {
        const script = { id: 1, content: state.deployScript, auto_source: false };
        return doc("deploymentScripts", script as never);
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/redirect-rules$/.test(path)) {
        return list("redirect-rules", state.redirects);
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/security-rules$/.test(path)) {
        return list("securityRules", state.securityRules);
      }
      if ((match = /^\/orgs\/org\/sites\/(\d+)$/.exec(path))) {
        const found = [...state.sites, ...state.balancerSites].find(
          (s) => s.id === Number(match![1]),
        )!;
        const status = state.newSiteStatuses.shift() ?? "installed";
        if (status === "removed") {
          state.sites = state.sites.filter((s) => s !== found);
          refuse(404, url, `No query results for model [App\\Models\\Site] ${match[1]}`);
        }
        found.status = status;
        return doc("sites", found);
      }
      if ((match = /^\/orgs\/org\/servers\/123\/database\/schemas\/(\d+)$/.exec(path))) {
        const found = state.databases.find((d) => d.id === Number(match![1]))!;
        const database = {
          ...stamp,
          ...found,
          status: state.newDatabaseStatuses.shift() ?? "installed",
        };
        return doc("databases", database);
      }
      if ((match = /^\/orgs\/org\/servers\/123\/database\/users\/(\d+)$/.exec(path))) {
        const found = state.users.find((u) => u.id === Number(match![1]))!;
        const user = { ...stamp, ...found, status: state.newUserStatuses.shift() ?? "installed" };
        return doc("users", user);
      }
      if (path === "/orgs/org/servers/123/database/schemas") {
        return list(
          "databases",
          state.databases.map((d) => ({ ...stamp, ...d })),
        );
      }
      if (path === "/orgs/org/servers/123/database/users") {
        return list(
          "users",
          state.users.map((u) => ({ ...stamp, ...u })),
        );
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/environment$/.test(path)) {
        return doc("environment", { id: 1, content: state.env } as never);
      }
      if (path === "/orgs/org/servers/123/background-processes") {
        const items = query.includes("filter[site_id]")
          ? state.daemons.filter((d) => state.siteDaemonIds.includes(d.id))
          : state.daemons;
        return list("backgroundProcesses", items);
      }
      if (path === "/orgs/org/servers/123/scheduled-jobs") return list("jobs", state.jobs);
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/scheduled-jobs$/.test(path)) {
        return list(
          "jobs",
          state.jobs.filter((j) => state.siteJobIds.includes(j.id)),
        );
      }
      throw new Error(`Unexpected GET ${url}`);
    }),
    post: vi.fn(async (raw: string, body: Record<string, unknown>) => {
      calls.push(["POST", raw, body]);
      const url = route(raw);
      if (url === "/orgs/org/servers/123/sites") {
        const name = String(body.name);
        const user = body.is_isolated ? String(body.isolated_user) : "forge";
        const created = site(999, name, {
          status: "installing",
          isolated: Boolean(body.is_isolated),
          user,
          root_directory: `/home/${user}/${name}`,
          web_directory: `/home/${user}/${name}/public`,
        });
        state.sites.push(created);
        state.wwwRedirects[created.id] = String(body.www_redirect_type);
        state.wildcards[created.id] = Boolean(body.allow_wildcard_subdomains);
        return doc("sites", created);
      }
      if (url === "/orgs/org/servers/123/database/schemas") {
        // New databases get 70, 72, …; new users 71, 73, …
        const created = { id: 70 + 2 * createdDatabases++, name: String(body.name) };
        state.databases.push(created);
        return doc("databases", { ...stamp, ...created });
      }
      if (url === "/orgs/org/servers/123/database/users") {
        const created = { id: 71 + 2 * createdUsers++, name: String(body.name) };
        state.users.push(created);
        return doc("users", { ...stamp, ...created });
      }
      if (url === "/orgs/org/servers/300/sites/balancer") {
        const created = site(900, String(body.domain), { status: "installing" });
        state.balancerSites.push(created);
        const nodes = body.balancing as LoadBalancingNode[];
        state.nodes[900] = nodes.map((item) => node(item.server_id, item));
        return doc("sites", created);
      }
      const balancerDomains = /^\/orgs\/org\/servers\/300\/sites\/(\d+)\/domains$/.exec(url);
      if (balancerDomains) {
        const id = Number(balancerDomains[1]);
        state.balancerDomains[id] = [...(state.balancerDomains[id] ?? []), String(body.name)];
        return doc("domainRecords", domain(80, String(body.name), "alias"));
      }
      const domains = /^\/orgs\/org\/servers\/123\/sites\/(\d+)\/domains$/.exec(url);
      if (domains) {
        const id = Number(domains[1]);
        state.domains[id] = [...(state.domains[id] ?? []), String(body.name)];
        const created = { ...domain(80, String(body.name), "alias"), status: "pending" };
        return doc("domainRecords", created);
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/redirect-rules$/.test(url)) {
        const created = redirect(500 + createdRedirects++, String(body.from), String(body.to), {
          type: String(body.type),
        });
        state.redirects.push(created);
        return null;
      }
      if (/^\/orgs\/org\/servers\/123\/sites\/\d+\/security-rules$/.test(url)) {
        const created = securityRule(
          600 + createdSecurityRules++,
          String(body.name),
          (body.path as string | undefined) ?? null,
        );
        state.securityRules.push(created);
        return doc("securityRules", created);
      }
      const certificates =
        /^\/orgs\/org\/servers\/(?:123|300)\/sites\/\d+\/domains\/(\d+)\/certificates$/.exec(url);
      if (certificates) {
        // The spec says that these settings are optional, but Forge requires them.
        const settings = (body.letsencrypt ?? {}) as Record<string, unknown>;
        const missing = ["verification_method", "key_type"].filter((key) => !settings[key]);
        if (body.type === "letsencrypt" && missing.length > 0) {
          const [first, ...others] = missing.map(
            (key) => `The letsencrypt.${key.replace("_", " ")} field is required.`,
          );
          refuse(
            422,
            url,
            others.length > 0 ? `${first} (and ${others.length} more error)` : first,
          );
        }
        const created = certificate(700 + createdCertificates++, {
          type: String(body.type),
          request_status: "verifying",
          status: "installing",
          active: false,
        });
        const domainId = Number(certificates[1]);
        state.certificates[domainId] = [...(state.certificates[domainId] ?? []), created];
        return doc("certificates", created);
      }
      const action =
        /^\/orgs\/org\/servers\/(?:123|300)\/sites\/\d+\/domains\/(\d+)\/certificates\/(\d+)\/actions$/.exec(
          url,
        );
      if (action) {
        const found = state.certificates[Number(action[1])].find(
          (c) => c.id === Number(action[2]),
        )!;
        found.active = body.action === "enable";
        return null;
      }
      if (url === "/orgs/org/servers/123/background-processes") {
        const name = String(body.name);
        if (Object.values(state.daemonNames).includes(name)) {
          const message = "The name must be unique. Please choose a different name.";
          refuse(422, url, message, { name: [message] });
        }
        const created = daemon(
          90 + createdDaemons++,
          String(body.command),
          String(body.directory),
          { user: String(body.user), processes: Number(body.processes) },
        );
        state.daemons = [...state.daemons, created];
        state.siteDaemonIds = [...state.siteDaemonIds, created.id];
        state.daemonNames[created.id] = name;
        return doc("backgroundProcesses", created);
      }
      if (url.endsWith("/scheduled-jobs")) {
        return doc("jobs", job(91, String(body.command)));
      }
      throw new Error(`Unexpected POST ${url}`);
    }),
    put: vi.fn(async (raw: string, body: Record<string, unknown>) => {
      calls.push(["PUT", raw, body]);
      const url = route(raw);
      if (url.endsWith("/environment")) {
        if (state.envRefusals > 0) {
          state.envRefusals--;
          refuse(422, url, ENV_NOT_READY);
        }
        state.env = String(body.environment);
        return null;
      }
      const updatedRule = /\/security-rules\/(\d+)$/.exec(url);
      if (updatedRule) {
        const found = state.securityRules.find((rule) => rule.id === Number(updatedRule[1]))!;
        found.path = (body.path as string | null) ?? null;
        return doc("securityRules", found);
      }
      if (url.endsWith("/redirect-rules/reorder")) {
        const ids = body.redirects as number[];
        state.redirects = ids.map((id) => state.redirects.find((rule) => rule.id === id)!);
        return null;
      }
      if (url.endsWith("/deployments/script")) {
        state.deployScript = String(body.content);
        return null;
      }
      if (url.endsWith("/nginx")) {
        state.nginx = String(body.config);
        return null;
      }
      const balancing = /^\/orgs\/org\/servers\/300\/sites\/(\d+)\/load-balancing-nodes$/.exec(url);
      if (balancing) {
        const nodes = body.balancing as Array<{ server_id: number; port: number; weight: number }>;
        state.nodes[Number(balancing[1])] = nodes.map((item) => node(item.server_id, item));
        return null;
      }
      return doc("sites", { ...state.sites[0] });
    }),
    delete: vi.fn(async (url: string) => {
      calls.push(["DELETE", url]);
      const removedDaemon = /\/background-processes\/(\d+)$/.exec(route(url));
      if (removedDaemon) {
        const id = Number(removedDaemon[1]);
        if (state.daemonDeletionFailures.includes(id)) refuse(500, url, "Server Error");
        state.daemons = state.daemons.filter((item) => item.id !== id);
        delete state.daemonNames[id];
      }
      const removed = /\/redirect-rules\/(\d+)$/.exec(route(url));
      if (removed)
        state.redirects = state.redirects.filter((rule) => rule.id !== Number(removed[1]));
      const removedRule = /\/security-rules\/(\d+)$/.exec(route(url));
      if (removedRule) {
        state.securityRules = state.securityRules.filter(
          (rule) => rule.id !== Number(removedRule[1]),
        );
      }
    }),
    patch: vi.fn(async (raw: string, body: Record<string, unknown>) => {
      calls.push(["PATCH", raw, body]);
      const url = route(raw);
      const balancerPrimary = /^\/orgs\/org\/servers\/300\/sites\/(\d+)\/domains\/\1$/.exec(url);
      if (balancerPrimary) {
        const id = Number(balancerPrimary[1]);
        state.balancerWwwRedirects[id] = String(body.www_redirect_type);
        return doc("domainRecords", domain(id, "lb", "primary"));
      }
      const primary = /^\/orgs\/org\/servers\/123\/sites\/(\d+)\/domains\/(\d+)$/.exec(url);
      if (primary && primary[1] === primary[2]) {
        const id = Number(primary[1]);
        const found = state.sites.find((s) => s.id === id)!;
        state.wwwRedirects[id] = String(body.www_redirect_type);
        if (typeof body.allow_wildcard_subdomains === "boolean") {
          state.wildcards[id] = body.allow_wildcard_subdomains;
        }
        return doc(
          "domainRecords",
          domain(id, found.name, "primary", {
            www_redirect_type: state.wwwRedirects[id],
            allow_wildcard_subdomains: state.wildcards[id] ?? false,
          }),
        );
      }
      throw new Error(`Unexpected PATCH ${url}`);
    }),
  };

  const ctx = {
    client,
    organizationSlug: "org",
    exactMatch: false,
  } as unknown as CliExecutorContext;
  return { ctx, calls, state, client };
}
