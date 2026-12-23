import { describe, expect, it, vi } from "vitest";

import { parseEnv } from "../../env/env-diff.ts";
import { ForgeApiError } from "@studiometa/forge-api";

import { ApplyError, ValidationError } from "../../../errors.ts";
import {
  applySiteFile,
  assertCanCreateSite,
  findSite,
  formatEnvValue,
  generatePassword,
  readRemoteState,
  securityCredentials,
  resolveApplyServer,
  setEnvValues,
} from "./apply.ts";
import type { Change } from "./plan.ts";
import type { SiteFile } from "./site-file.ts";
import {
  ENV_NOT_READY,
  certificate,
  daemon,
  fakeForge,
  job,
  redirect,
  securityRule,
  site,
} from "./test-fixtures.ts";

const A = "/home/forge/a.example.com";
const sibling = site(457, "a.example.com-staging");

describe("resolveApplyServer", () => {
  it("keeps a numeric ID without a call", async () => {
    const { ctx, calls } = fakeForge();
    expect(await resolveApplyServer(123, ctx)).toBe("123");
    expect(calls).toEqual([]);
  });

  it("needs an exact name, even when exact matching is off", async () => {
    const { ctx } = fakeForge();
    expect(await resolveApplyServer("web-1", ctx)).toBe("123");
    await expect(resolveApplyServer("web", ctx)).rejects.toThrow(ValidationError);
  });
});

describe("findSite", () => {
  it("matches the whole domain only", () => {
    const sites = [site(456, "a.example.com"), sibling];
    expect(findSite(sites, "A.example.com")?.id).toBe(456);
    expect(findSite(sites, "a.example")).toBeNull();
  });
});

describe("assertCanCreateSite", () => {
  it("needs a type to create a site", () => {
    expect(() =>
      assertCanCreateSite({ server: 1, domain: "a.example.com" }, { sites: [], site: null }),
    ).toThrow(ValidationError);
    expect(() =>
      assertCanCreateSite(
        { server: 1, domain: "a.example.com", type: "php" },
        { sites: [], site: null },
      ),
    ).not.toThrow();
  });
});

describe("readRemoteState", () => {
  it("reads and renders the Nginx file of an existing site", async () => {
    const { ctx } = fakeForge({ sites: [site(456, "a.example.com")], nginx: "root /old;" });
    const state = await readRemoteState(
      { server: 123, domain: "a.example.com", nginxTemplate: "root {{ PATH }};" },
      "123",
      ctx,
    );

    expect(state.nginx).toEqual({
      remote: "root /old;",
      rendered: "root /home/forge/a.example.com/public;",
    });
  });

  it("reads no Nginx configuration when the site does not exist", async () => {
    const { ctx } = fakeForge();
    const state = await readRemoteState(
      { server: 123, domain: "a.example.com", nginxTemplate: "root {{ PATH }};" },
      "123",
      ctx,
    );

    expect(state.nginx).toBeNull();
  });

  it("reads the domains of the site for the aliases", async () => {
    const { ctx } = fakeForge({
      sites: [site(456, "www.example.com", { aliases: null })],
      domains: { 456: ["example.com"] },
    });
    const state = await readRemoteState(
      { server: 123, domain: "www.example.com", aliases: ["example.com"] },
      "123",
      ctx,
    );

    expect(state.domains).toEqual(["www.example.com", "example.com"]);
  });

  it("reads only what the file manages", async () => {
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")] });
    const state = await readRemoteState({ server: 123, domain: "a.example.com" }, "123", ctx);

    expect(state.site?.id).toBe(456);
    expect(calls).toEqual([["GET", "/orgs/org/servers/123/sites"]]);
  });

  it("reads the site lists of Forge for ownership", async () => {
    const { ctx } = fakeForge({
      sites: [site(456, "a.example.com")],
      daemons: [daemon(1, "php artisan x", A), daemon(2, "php y", null)],
      siteDaemonIds: [2],
      jobs: [job(10, "php artisan schedule:run"), job(11, "composer self-update")],
      siteJobIds: [10],
    });
    const state = await readRemoteState(
      { server: 123, domain: "a.example.com", workers: [], schedule: [] },
      "123",
      ctx,
    );

    expect(state.daemons?.map((d) => d.id)).toEqual([1, 2]);
    expect([...state.siteDaemonIds!]).toEqual([2]);
    expect(state.jobs?.map((j) => j.id)).toEqual([10, 10, 11]);
    expect([...state.siteJobIds!]).toEqual([10]);
  });

  it("reads no site list when the site does not exist", async () => {
    const { ctx, calls } = fakeForge();
    const state = await readRemoteState(
      { server: 123, domain: "a.example.com", env: {}, workers: [], schedule: [] },
      "123",
      ctx,
    );

    expect(state.env).toBeNull();
    expect(state.siteDaemonIds?.size).toBe(0);
    expect(state.siteJobIds?.size).toBe(0);
    expect(calls.map(([, url]) => url)).not.toContain(expect.stringContaining("filter"));
  });
});

describe("generatePassword", () => {
  it("gives 32 letters and digits, different each time", () => {
    const first = generatePassword();
    expect(first).toMatch(/^[A-Za-z0-9]{32}$/);
    expect(generatePassword()).not.toBe(first);
  });
});

describe("formatEnvValue", () => {
  it("quotes only when needed", () => {
    expect(formatEnvValue("production")).toBe("production");
    expect(formatEnvValue("https://example.com/a")).toBe("https://example.com/a");
    expect(formatEnvValue("")).toBe("");
    expect(formatEnvValue("a b $c")).toBe("'a b $c'");
    expect(formatEnvValue(`it's "x"\\`)).toBe(String.raw`"it's \"x\"\\"`);
    expect(formatEnvValue("a\nb")).toBe(String.raw`"a\nb"`);
  });
});

describe("setEnvValues", () => {
  it("replaces existing lines and appends the others", () => {
    const content = "APP_ENV=local\n# comment\nexport DB_PASSWORD=old\nDB_HOST=127.0.0.1";
    expect(
      setEnvValues(
        content,
        new Map([
          ["DB_PASSWORD", "new"],
          ["APP_NAME", "My app"],
        ]),
      ),
    ).toBe("APP_ENV=local\n# comment\nDB_PASSWORD=new\nDB_HOST=127.0.0.1\nAPP_NAME='My app'\n");
    expect(setEnvValues("", new Map([["A", "1"]]))).toBe("A=1\n");
  });
});

describe("applySiteFile", () => {
  it("changes nothing when the site matches", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com"), sibling],
      daemons: [daemon(1, `php ${A}/artisan queue:work 'database'`, `${A}/`)],
      jobs: [job(10, `php ${A}/artisan schedule:run`)],
      siteJobIds: [10],
    });
    const plan = await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        workers: [{ command: "php {{FORGE_SITE_PATH}}/artisan queue:work database", processes: 1 }],
        schedule: [
          { command: "php {{ FORGE_SITE_PATH }}/artisan schedule:run", frequency: "minutely" },
        ],
      },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("creates first, then deletes only what belongs to the site", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com"), sibling],
      daemons: [
        daemon(1, "php artisan queue:work --queue=old", A),
        daemon(2, "php artisan queue:work", "/home/forge/a.example.com-staging/"),
        daemon(3, "php artisan horizon", A, { user: "root" }),
      ],
      jobs: [
        job(10, `php ${A}/artisan old:run`),
        job(11, `php ${A}/artisan legacy:run`),
        job(12, "/usr/local/bin/composer self-update", { user: "root" }),
        job(13, "php /home/forge/a.example.com-staging/artisan schedule:run"),
      ],
      siteJobIds: [10],
    });
    const changes: Change[] = [];
    await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        workers: [{ command: "php artisan queue:work --queue=new", processes: 2 }],
        schedule: [
          {
            command:
              "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run > ~/cron_$(date -I).log",
            frequency: "minutely",
          },
        ],
      },
      "123",
      ctx,
      { onChange: (change) => changes.push(change) },
    );

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/background-processes",
        {
          site_id: 456,
          name: "php artisan queue:work --queue=new",
          command: "php artisan queue:work --queue=new",
          user: "forge",
          directory: A,
          processes: 2,
        },
      ],
      [
        "POST",
        "/orgs/org/servers/123/sites/456/scheduled-jobs",
        {
          command: `php8.3 ${A}/artisan schedule:run > ~/cron_$(date -I).log`,
          user: "forge",
          frequency: "minutely",
        },
      ],
      ["DELETE", "/orgs/org/servers/123/background-processes/1"],
      ["DELETE", "/orgs/org/servers/123/sites/456/scheduled-jobs/10"],
      ["DELETE", "/orgs/org/servers/123/scheduled-jobs/11"],
    ]);
    expect(changes.map((change) => change.action)).toEqual([
      "create-worker",
      "create-job",
      "delete-worker",
      "delete-job",
      "delete-job",
    ]);
  });

  it("adds no alias that the domains of the site have, although the site has null aliases", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(789, "www.example.com", { aliases: null })],
      domains: { 789: ["example.staging.example.net"] },
    });
    const plan = await applySiteFile(
      { server: 123, domain: "www.example.com", aliases: ["example.staging.example.net"] },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("creates the site with the www redirect of the file", async () => {
    const { ctx, calls } = fakeForge();
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", type: "php", wwwRedirect: "to-www" },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([
      {
        action: "create-site",
        name: "example.com",
        settings: expect.objectContaining({ www_redirect_type: "to-www" }),
      },
    ]);
    const writes = calls.filter(([method]) => method !== "GET");
    expect(writes).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites",
        expect.objectContaining({ name: "example.com", www_redirect_type: "to-www" }),
      ],
    ]);
  });

  it("changes nothing when the primary domain has the www redirect of the file", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "example.com")],
      wwwRedirects: { 456: "to-www" },
    });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wwwRedirect: "to-www" },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls).toContainEqual(["GET", "/orgs/org/servers/123/sites/456/domains"]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("updates the www redirect of the primary domain when it differs", async () => {
    const changes: Change[] = [];
    const { ctx, calls, state } = fakeForge({ sites: [site(456, "example.com")] });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wwwRedirect: "to-www" },
      "123",
      ctx,
      { onChange: (change) => changes.push(change) },
    );

    const update = {
      action: "update-www-redirect",
      id: 456,
      domain: "example.com",
      from: "none",
      to: "to-www",
    };
    expect(plan.changes).toEqual([update]);
    expect(changes).toEqual([update]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      ["PATCH", "/orgs/org/servers/123/sites/456/domains/456", { www_redirect_type: "to-www" }],
    ]);
    expect(state.wwwRedirects[456]).toBe("to-www");
  });

  it("creates the site with the wildcard subdomains of the file", async () => {
    const { ctx, calls } = fakeForge();
    await applySiteFile(
      { server: 123, domain: "example.com", type: "php", wildcards: true },
      "123",
      ctx,
    );

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites",
        expect.objectContaining({ name: "example.com", allow_wildcard_subdomains: true }),
      ],
    ]);
  });

  it("updates the wildcard subdomains of the primary domain when they differ", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "example.com")],
      wwwRedirects: { 456: "to-www" },
    });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wildcards: true },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([
      expect.objectContaining({ action: "update-wildcards", from: false, to: true }),
    ]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "PATCH",
        "/orgs/org/servers/123/sites/456/domains/456",
        { www_redirect_type: "to-www", allow_wildcard_subdomains: true },
      ],
    ]);
    expect(state.wildcards[456]).toBe(true);
    expect(state.wwwRedirects[456]).toBe("to-www");
  });

  it("changes nothing when the primary domain has the wildcard subdomains of the file", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "example.com")],
      wildcards: { 456: true },
    });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wildcards: true },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls).toContainEqual(["GET", "/orgs/org/servers/123/sites/456/domains"]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("changes nothing on an older site whose wildcard subdomains are a setting of the site", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "example.com", { wildcards: true })],
      legacySites: [456],
    });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wildcards: true },
      "123",
      ctx,
    );

    expect(plan).toEqual({ changes: [], warnings: [] });
    expect(calls).toContainEqual(["GET", "/orgs/org/servers/123/sites/456/domains/456/nginx"]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("never updates the domain of an older site, and warns", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "example.com")],
      legacySites: [456],
    });
    const plan = await applySiteFile(
      { server: 123, domain: "example.com", wildcards: true },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(plan.warnings).toEqual([
      expect.stringMatching(/^Wildcard subdomains are off on Forge, a setting of the site/),
    ]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("updates the site, adds aliases and .env keys without overwriting", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      env: "APP_ENV=staging\n",
    });
    await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        php: "php84",
        webDirectory: "/web",
        repository: {
          provider: "custom",
          url: "https://git.example.com/group/a.example.com.git",
          branch: "prod",
        },
        aliases: ["example.com"],
        env: { APP_ENV: "production", APP_DEBUG: false },
      },
      "123",
      ctx,
    );

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "PUT",
        "/orgs/org/servers/123/sites/456",
        { php_version: "php84", directory: "/web", repository_branch: "prod" },
      ],
      [
        "POST",
        "/orgs/org/servers/123/sites/456/domains",
        { name: "example.com", allow_wildcard_subdomains: false, www_redirect_type: "none" },
      ],
      [
        "PUT",
        "/orgs/org/servers/123/sites/456/environment",
        { environment: "APP_ENV=staging\nAPP_DEBUG=false\n" },
      ],
    ]);
    expect(state.env).not.toContain("production");
  });

  it("updates push to deploy and the deployment retention of the site", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com", { zero_downtime_deployments: true })],
    });
    await applySiteFile(
      { server: 123, domain: "a.example.com", pushToDeploy: true, deploymentRetention: 5 },
      "123",
      ctx,
    );

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      ["PUT", "/orgs/org/servers/123/sites/456", { push_to_deploy: true, deployment_retention: 5 }],
    ]);
  });

  it("creates the database and user, and writes the password into the .env only", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      env: "DB_PASSWORD=\n",
    });
    const plan = await applySiteFile(
      { server: 123, domain: "a.example.com", database: { name: "example", user: "example_user" } },
      "123",
      ctx,
      { generatePassword: () => "s3cr3t" },
    );

    expect(calls.filter(([method]) => method === "POST")).toEqual([
      ["POST", "/orgs/org/servers/123/database/schemas", { name: "example" }],
      [
        "POST",
        "/orgs/org/servers/123/database/users",
        { name: "example_user", password: "s3cr3t", database_ids: [70] },
      ],
    ]);
    expect(state.env).toBe("DB_PASSWORD=s3cr3t\nDB_DATABASE=example\nDB_USERNAME=example_user\n");
    expect(JSON.stringify(plan)).not.toContain("s3cr3t");
  });

  it("creates several databases, one user for two of them, and writes each password once per key", async () => {
    const env = (prefix: string) => ({
      name: `${prefix}_DATABASE`,
      user: `${prefix}_USERNAME`,
      password: `${prefix}_PASSWORD`,
    });
    const passwords = ["first", "second"];
    const { ctx, calls, state } = fakeForge({
      sites: [sibling],
      newSiteStatuses: ["installed"],
    });
    await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        type: "php",
        database: [
          { name: "app", user: "app", env: env("APP") },
          { name: "logs", user: "app", env: env("LOGS") },
          { name: "stats", user: "stats", env: env("STATS") },
        ],
      },
      "123",
      ctx,
      { generatePassword: () => passwords.shift()!, sleep: async () => {}, pollIntervalMs: 1 },
    );

    const writes = calls.filter(([method]) => method !== "GET");
    expect(writes.slice(0, 5)).toEqual([
      ["POST", "/orgs/org/servers/123/database/schemas", { name: "app" }],
      ["POST", "/orgs/org/servers/123/database/schemas", { name: "logs" }],
      ["POST", "/orgs/org/servers/123/database/schemas", { name: "stats" }],
      [
        "POST",
        "/orgs/org/servers/123/database/users",
        { name: "app", password: "first", database_ids: [70, 72] },
      ],
      [
        "POST",
        "/orgs/org/servers/123/database/users",
        { name: "stats", password: "second", database_ids: [74] },
      ],
    ]);
    // Forge links the new site to the first database and its user.
    expect(writes[5][2]).toMatchObject({ database_id: 70, database_user_id: 71 });
    expect(parseEnv(state.env)).toEqual(
      new Map([
        ["APP_DATABASE", "app"],
        ["APP_USERNAME", "app"],
        ["APP_PASSWORD", "first"],
        ["LOGS_DATABASE", "logs"],
        ["LOGS_USERNAME", "app"],
        ["LOGS_PASSWORD", "first"],
        ["STATS_DATABASE", "stats"],
        ["STATS_USERNAME", "stats"],
        ["STATS_PASSWORD", "second"],
      ]),
    );
  });

  it("creates a missing site, waits until it is installed, then applies the rest", async () => {
    const sleep = vi.fn(async () => {});
    const { ctx, calls, state } = fakeForge({
      sites: [sibling],
      daemons: [daemon(2, "php artisan queue:work", "/home/forge/a.example.com-staging")],
      newSiteStatuses: ["installing", "installing", "installed"],
    });
    const file: SiteFile = {
      server: 123,
      domain: "a.example.com",
      type: "php",
      php: "php83",
      webDirectory: "/public",
      repository: {
        provider: "custom",
        url: "https://git.example.com/group/a.git",
        branch: "main",
      },
      pushToDeploy: false,
      database: { name: "example", user: "example" },
      env: { APP_ENV: "production" },
      workers: [
        {
          command: "{{ FORGE_PHP }} artisan queue:work --name='site-{{ FORGE_SITE_ID }}'",
          directory: "{{ FORGE_SITE_PATH }}",
          processes: 1,
        },
      ],
    };

    const plan = await applySiteFile(file, "123", ctx, {
      sleep,
      pollIntervalMs: 10,
      generatePassword: () => "pw",
    });

    expect(plan.changes[0]).toMatchObject({ action: "create-site" });
    expect(sleep).toHaveBeenCalledTimes(2);
    const writes = calls.filter(([method]) => method !== "GET");
    expect(writes.map(([method, url]) => `${method} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/database/schemas",
      "POST /orgs/org/servers/123/database/users",
      "POST /orgs/org/servers/123/sites",
      "PUT /orgs/org/servers/123/sites/999/environment",
      "POST /orgs/org/servers/123/background-processes",
    ]);
    expect(writes[2][2]).toEqual({
      type: "php",
      name: "a.example.com",
      domain_mode: "custom",
      www_redirect_type: "none",
      allow_wildcard_subdomains: false,
      php_version: "php83",
      web_directory: "/public",
      source_control_provider: "custom",
      repository: "https://git.example.com/group/a.git",
      branch: "main",
      push_to_deploy: false,
      database_id: 70,
      database_user_id: 71,
    });
    expect(state.env).toBe(
      "APP_ENV=production\nDB_DATABASE=example\nDB_USERNAME=example\nDB_PASSWORD=pw\n",
    ); // The plan of --check keeps the variables; apply renders them once the site exists.
    expect(plan.changes).toContainEqual(
      expect.objectContaining({ action: "create-worker", rendersLater: true }),
    );
    expect(writes[4][2]).toMatchObject({
      command: "php8.3 artisan queue:work --name='site-999'",
      directory: "/home/forge/a.example.com",
    });
  });

  it("replaces the .env that Forge copies from .env.example on a new site", async () => {
    const { ctx, calls, state } = fakeForge();
    // Forge copies .env.example into .env when it creates the site from the repository.
    state.env =
      "DB_HOST=db\nWP_HOME=https://localhost\nAWS_ACCESS_KEY_ID=local\nDB_PASSWORD=local\n";
    const changes: Change[] = [];

    const plan = await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        type: "php",
        database: { name: "example", user: "example" },
        env: { DB_HOST: "127.0.0.1", WP_HOME: "https://a.example.com" },
      },
      "123",
      ctx,
      {
        sleep: async () => {},
        pollIntervalMs: 10,
        generatePassword: () => "pw",
        onChange: (change) => changes.push(change),
      },
    );

    expect(plan.changes).toContainEqual({
      action: "add-env",
      keys: ["DB_HOST", "WP_HOME"],
      generated: ["DB_DATABASE", "DB_USERNAME", "DB_PASSWORD"],
      passwords: ["DB_PASSWORD"],
      replace: true,
    });
    expect(changes).toContainEqual(expect.objectContaining({ action: "add-env", replace: true }));
    expect(state.env).toBe(
      "DB_HOST=127.0.0.1\nWP_HOME=https://a.example.com\nDB_DATABASE=example\nDB_USERNAME=example\nDB_PASSWORD=pw\n",
    );
    expect(calls.filter(([method]) => method === "PUT").map(([, url]) => url)).toEqual([
      "/orgs/org/servers/123/sites/999/environment",
    ]);
  });

  it("never replaces a value of the .env of an existing site", async () => {
    const { ctx, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      env: "DB_HOST=db\nWP_HOME=https://localhost\n",
    });

    const plan = await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        env: { DB_HOST: "127.0.0.1", WP_HOME: "https://localhost", APP_KEY: "key" },
      },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([{ action: "add-env", keys: ["APP_KEY"], generated: [] }]);
    expect(plan.warnings).toEqual([
      ".env key DB_HOST has another value on Forge: apply does not overwrite it.",
    ]);
    expect(state.env).toBe("DB_HOST=db\nWP_HOME=https://localhost\nAPP_KEY=key\n");
  });

  it("waits until the new database and its user are installed before the next creation", async () => {
    const { ctx, calls } = fakeForge({
      newDatabaseStatuses: ["installing", "installed"],
      newUserStatuses: ["installing", "installed"],
    });
    const file: SiteFile = {
      server: 123,
      domain: "a.example.com",
      type: "php",
      database: { name: "example", user: "example" },
    };

    await applySiteFile(file, "123", ctx, {
      sleep: async () => {},
      pollIntervalMs: 10,
      generatePassword: () => "pw",
    });

    const requests = calls
      .filter(([method, url]) => method === "POST" || /\/database\/\w+\/\d+$/.test(url))
      .map(([method, url]) => `${method} ${url}`);
    expect(requests).toEqual([
      "POST /orgs/org/servers/123/database/schemas",
      "GET /orgs/org/servers/123/database/schemas/70",
      "GET /orgs/org/servers/123/database/schemas/70",
      "POST /orgs/org/servers/123/database/users",
      "GET /orgs/org/servers/123/database/users/71",
      "GET /orgs/org/servers/123/database/users/71",
      "POST /orgs/org/servers/123/sites",
    ]);
  });

  it("stops before the user when the new database is not installed in time", async () => {
    const { ctx, calls } = fakeForge({
      newDatabaseStatuses: ["installing", "installing", "installing"],
    });

    await expect(
      applySiteFile(
        { server: 123, domain: "a.example.com", type: "php", database: { name: "example" } },
        "123",
        ctx,
        { sleep: async () => {}, pollIntervalMs: 10, timeoutMs: 20 },
      ),
    ).rejects.toThrow("Database example is installing on Forge, not installed");
    expect(calls.filter(([method]) => method === "POST").map(([, url]) => url)).toEqual([
      "/orgs/org/servers/123/database/schemas",
    ]);
  });

  it("stops before the site when the new database user fails, and says its password is lost", async () => {
    const { ctx, calls } = fakeForge({ newUserStatuses: ["installing", "failed"] });

    const error = await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        type: "php",
        database: { name: "example", user: "example" },
      },
      "123",
      ctx,
      { sleep: async () => {}, pollIntervalMs: 10, generatePassword: () => "pw" },
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApplyError);
    expect((error as ApplyError).message).toBe(
      "Database user example is failed on Forge, not installed",
    );
    expect((error as ApplyError).hints).toEqual([
      "The database user example exists on Forge, but its password was not saved",
      "Delete the database user example on Forge before you run forge sites apply again",
    ]);
    expect(calls.filter(([method]) => method === "POST").map(([, url]) => url)).toEqual([
      "/orgs/org/servers/123/database/schemas",
      "/orgs/org/servers/123/database/users",
    ]);
  });

  it("stops when a new site is not installed in time", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["installing", "installing", "installing"] });

    await expect(
      applySiteFile({ server: 123, domain: "a.example.com", type: "php" }, "123", ctx, {
        sleep: async () => {},
        pollIntervalMs: 10,
        timeoutMs: 20,
      }),
    ).rejects.toThrow(ApplyError);
  });

  it("waits with a real timer by default", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["installing", "installed"] });

    await applySiteFile({ server: 123, domain: "a.example.com", type: "php" }, "123", ctx, {
      pollIntervalMs: 1,
    });
  });

  it("stops when the new site is not listed after its creation", async () => {
    const forge = fakeForge();
    const post = forge.client.post.getMockImplementation()!;
    forge.client.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      const created = await post(url, body);
      forge.state.sites.length = 0;
      forge.state.sites.push(site(999, "other.example.com"));
      return created;
    });

    await expect(
      applySiteFile({ server: 123, domain: "a.example.com", type: "php" }, "123", forge.ctx),
    ).rejects.toThrow("Site a.example.com is not on server 123 after its creation");
  });

  it("refuses to create a site without a type", async () => {
    const { ctx, calls } = fakeForge();

    await expect(
      applySiteFile({ server: 123, domain: "a.example.com" }, "123", ctx),
    ).rejects.toThrow(ValidationError);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });
});

describe("applySiteFile with an Nginx file", () => {
  const template = "include forge-conf/{{ SITE_ID }}/server/*;\nroot {{ PATH }};\n";

  it("renders the file for a new site and writes it once the site exists", async () => {
    const { ctx, calls, state } = fakeForge({ newSiteStatuses: ["installing", "installed"] });
    const changes: Change[] = [];
    const plan = await applySiteFile(
      { server: 123, domain: "a.example.com", type: "php", nginxTemplate: template },
      "123",
      ctx,
      { sleep: async () => {}, pollIntervalMs: 1, onChange: (change) => changes.push(change) },
    );

    expect(plan.changes).toEqual([
      expect.objectContaining({ action: "create-site" }),
      { action: "update-nginx", diff: null },
    ]);
    const writes = calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`);
    expect(writes).toEqual([
      "POST /orgs/org/servers/123/sites",
      "PUT /orgs/org/servers/123/sites/999/nginx",
    ]);
    expect(state.nginx).toBe(
      "include forge-conf/999/server/*;\nroot /home/forge/a.example.com/public;\n",
    );
    expect(changes.at(-1)).toMatchObject({
      action: "update-nginx",
      diff: expect.stringContaining("+root"),
    });
  });

  it("writes the rendered file when Forge differs", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      nginx: "include forge-conf/456/server/*;\nroot /home/forge/a.example.com/web;\n",
    });
    const plan = await applySiteFile(
      { server: 123, domain: "a.example.com", nginxTemplate: template },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([
      {
        action: "update-nginx",
        diff: expect.stringContaining("+root /home/forge/a.example.com/public;"),
      },
    ]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "PUT",
        "/orgs/org/servers/123/sites/456/nginx",
        { config: "include forge-conf/456/server/*;\nroot /home/forge/a.example.com/public;\n" },
      ],
    ]);
    expect(state.nginx).toContain("/public;");
  });

  it("changes nothing when Forge matches the rendered file", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      nginx: "include forge-conf/456/server/*;\nroot /home/forge/a.example.com/public;",
    });
    const plan = await applySiteFile(
      { server: 123, domain: "a.example.com", nginxTemplate: template },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
    expect(calls.map(([, url]) => url)).not.toContain("/orgs/org/servers/123");
  });

  it("reads the server only for the SERVER_ variables", async () => {
    const { ctx, state } = fakeForge({ sites: [site(456, "a.example.com")] });
    await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        nginxTemplate: "allow {{ SERVER_PRIVATE_IP }};\nset_real_ip_from {{ SERVER_PUBLIC_IP }};",
      },
      "123",
      ctx,
    );

    expect(state.nginx).toBe("allow 10.0.0.10;\nset_real_ip_from 203.0.113.10;");
  });

  it("renders again after a change of the site", async () => {
    const forge = fakeForge({
      sites: [site(456, "a.example.com")],
      nginx: "include forge-conf/456/server/*;\nroot /home/forge/a.example.com/public;\n",
    });
    const put = forge.client.put.getMockImplementation()!;
    forge.client.put.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      if (url.endsWith("/sites/456")) {
        forge.state.sites[0] = {
          ...forge.state.sites[0],
          web_directory: "/home/forge/a.example.com/web",
        };
      }
      return put(url, body);
    });

    await applySiteFile(
      { server: 123, domain: "a.example.com", webDirectory: "/web", nginxTemplate: template },
      "123",
      forge.ctx,
    );

    const writes = forge.calls.filter(([method]) => method !== "GET");
    expect(writes.map(([m, url]) => `${m} ${url}`)).toEqual([
      "PUT /orgs/org/servers/123/sites/456",
      "PUT /orgs/org/servers/123/sites/456/nginx",
    ]);
    expect(forge.state.nginx).toContain("root /home/forge/a.example.com/web;");
  });

  it("renders the domains from the domains route, not from the null aliases of the site", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "www.example.com", { aliases: null })],
      domains: { 456: ["example.com"] },
      nginx: "server_name www.example.com example.com;",
    });
    const plan = await applySiteFile(
      {
        server: 123,
        domain: "www.example.com",
        aliases: ["Example.com"],
        nginxTemplate: "server_name {{ DOMAINS }};",
      },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([]);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
    expect(calls.filter(([, url]) => url.endsWith("/domains"))).toEqual([
      ["GET", "/orgs/org/servers/123/sites/456/domains"],
    ]);
    expect(state.nginx).toBe("server_name www.example.com example.com;");
  });

  it("renders again with the domains after a new alias", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "www.example.com")],
      nginx: "server_name www.example.com;",
    });
    const plan = await applySiteFile(
      {
        server: 123,
        domain: "www.example.com",
        aliases: ["example.com"],
        nginxTemplate: "server_name {{ DOMAINS }};",
      },
      "123",
      ctx,
    );

    expect(plan.changes).toEqual([{ action: "add-alias", name: "example.com" }]);
    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites/456/domains",
      "PUT /orgs/org/servers/123/sites/456/nginx",
    ]);
    expect(calls.map(([, url]) => url)).not.toContain("/orgs/org/sites/456");
    expect(state.nginx).toBe("server_name www.example.com example.com;");
  });

  it("does not write the file when it still matches after a new alias", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "www.example.com")],
      nginx: "root /home/forge/www.example.com/public;",
    });
    await applySiteFile(
      {
        server: 123,
        domain: "www.example.com",
        aliases: ["example.com"],
        nginxTemplate: "root {{ PATH }};",
      },
      "123",
      ctx,
    );

    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites/456/domains",
    ]);
  });

  it("does not read the site again when nothing changes", async () => {
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")] });
    await applySiteFile(
      { server: 123, domain: "a.example.com", aliases: ["a.example.com"], nginxTemplate: "" },
      "123",
      ctx,
    );

    expect(calls.map(([, url]) => url)).not.toContain("/orgs/org/sites/456");
  });
});

describe("applySiteFile with database .env keys", () => {
  it("writes the generated values into the keys of the file", async () => {
    const { ctx, state } = fakeForge({ sites: [site(456, "a.example.com")] });
    const plan = await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        database: {
          name: "example",
          user: "example_user",
          env: { name: "DB_NAME", user: "DB_USER", password: "DB_PASS" },
        },
      },
      "123",
      ctx,
      { generatePassword: () => "s3cr3t" },
    );

    expect(state.env).toBe("DB_NAME=example\nDB_USER=example_user\nDB_PASS=s3cr3t\n");
    expect(JSON.stringify(plan)).not.toContain("s3cr3t");
  });
});

describe("applySiteFile repository hint", () => {
  it("points to the public key of the server when a site with a repository is not installed", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["installing", "installing"] });
    const file: SiteFile = {
      server: 123,
      domain: "a.example.com",
      type: "php",
      repository: { provider: "custom", url: "git@git.example.com:group/a.git" },
    };

    const error = await applySiteFile(file, "123", ctx, {
      sleep: async () => {},
      pollIntervalMs: 10,
      timeoutMs: 10,
    }).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApplyError);
    expect((error as ApplyError).hints).toContain(
      "Check that the git host accepts the key of the server: forge servers public-key 123",
    );
  });
});

describe("applySiteFile with an isolated user", () => {
  const file: SiteFile = {
    server: 123,
    domain: "a.example.com",
    type: "other",
    isolatedUser: "my-app",
  };
  const options = { sleep: async () => {}, pollIntervalMs: 10, timeoutMs: 10 };

  it("creates the site, then its worker and its scheduled job, with this user", async () => {
    const { ctx, calls } = fakeForge();
    await applySiteFile(
      {
        ...file,
        workers: [{ command: "node {{ FORGE_SITE_PATH }}/server.js", processes: 1 }],
        schedule: [{ command: "node {{ FORGE_SITE_PATH }}/cron.js", frequency: "hourly" }],
      },
      "123",
      ctx,
      options,
    );

    const home = "/home/my-app/a.example.com";
    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites",
        expect.objectContaining({ is_isolated: true, isolated_user: "my-app" }),
      ],
      [
        "POST",
        "/orgs/org/servers/123/background-processes",
        expect.objectContaining({
          command: `node ${home}/server.js`,
          user: "my-app",
          directory: home,
        }),
      ],
      [
        "POST",
        "/orgs/org/servers/123/sites/999/scheduled-jobs",
        expect.objectContaining({ command: `node ${home}/cron.js`, user: "my-app" }),
      ],
    ]);
  });

  it("does not send the isolation keys without an isolated user", async () => {
    const { ctx, calls } = fakeForge();
    await applySiteFile({ ...file, isolatedUser: undefined }, "123", ctx, options);

    const [[, , body]] = calls.filter(([method]) => method === "POST");
    expect(body).not.toHaveProperty("is_isolated");
    expect(body).not.toHaveProperty("isolated_user");
  });

  it("points to the public key of the server when a site with a repository is not installed", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["installing", "installing"] });
    const error = await applySiteFile(
      { ...file, repository: { provider: "custom", url: "git@git.example.com:group/a.git" } },
      "123",
      ctx,
      options,
    ).catch((caught: unknown) => caught);

    expect((error as ApplyError).hints).toEqual([
      "Run forge sites apply again once the site is installed",
      "Check that the git host accepts the key of the server: forge servers public-key 123",
    ]);
  });
});

describe("applySiteFile when Forge removes the new site", () => {
  const file: SiteFile = { server: 123, domain: "a.example.com", type: "other" };
  const repository = { provider: "custom", url: "git@git.example.com:group/a.git" } as const;
  const options = { sleep: async () => {}, generatePassword: () => "pw" };

  it("says that the clone failed, and points to the public key of the server", async () => {
    const { ctx, calls } = fakeForge({ newSiteStatuses: ["installing", "removed"] });
    const error = await applySiteFile(
      { ...file, isolatedUser: "my-app", repository, env: { APP_ENV: "production" } },
      "123",
      ctx,
      options,
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApplyError);
    expect(error).toMatchObject({
      message:
        "Forge removed the new site a.example.com during its installation, most probably because the clone of the repository failed",
      hints: [
        "Check that the git host accepts the key of the server: forge servers public-key 123",
        "Then run forge sites apply again",
      ],
      cause: { status: 404, message: "No query results for model [App\\Models\\Site] 999" },
    });
    expect(calls.filter(([method]) => method === "PUT")).toEqual([]);
  });

  it("says that the password of a new database user is lost", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["removed"] });
    const error = await applySiteFile(
      { ...file, repository, database: { name: "example", user: "example" } },
      "123",
      ctx,
      options,
    ).catch((caught: unknown) => caught);

    expect((error as ApplyError).hints).toContain(
      "Delete the database user example on Forge before you run forge sites apply again",
    );
  });

  it("does not speak of a clone without a repository", async () => {
    const { ctx } = fakeForge({ newSiteStatuses: ["removed"] });

    await expect(applySiteFile(file, "123", ctx, options)).rejects.toMatchObject({
      message: "Forge removed the new site a.example.com during its installation",
      hints: ["Then run forge sites apply again"],
    });
  });

  it("keeps any other error of the API", async () => {
    const { ctx, client } = fakeForge();
    const get = client.get.getMockImplementation()!;
    const failure = new ForgeApiError({ status: 500, message: "Server Error", url: "" });
    client.get.mockImplementation(async (url: string) => {
      if (url.endsWith("/sites/999")) throw failure;
      return get(url);
    });

    await expect(applySiteFile(file, "123", ctx, options)).rejects.toBe(failure);
  });
});

describe("applySiteFile when Forge refuses the .env", () => {
  const file: SiteFile = {
    server: 123,
    domain: "a.example.com",
    type: "other",
    repository: { provider: "custom", url: "git@git.example.com:group/a.git" },
    env: { APP_ENV: "production" },
    workers: [{ command: "node server.js", processes: 1 }],
  };
  const envUpdates = (calls: unknown[][]) =>
    calls.filter(([method, url]) => method === "PUT" && String(url).endsWith("/environment"));

  it("tries again on a new site, then applies the rest", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const changes: Change[] = [];
    const { ctx, calls, state } = fakeForge({ envRefusals: 6 });
    await applySiteFile(file, "123", ctx, { sleep, onChange: (change) => changes.push(change) });

    expect(state.env).toBe("APP_ENV=production\n");
    expect(sleep.mock.calls).toEqual(Array.from({ length: 6 }, () => [10_000]));
    expect(changes.map((change) => change.action)).toEqual([
      "create-site",
      "add-env",
      "create-worker",
    ]);
    expect(calls.at(-1)?.[1]).toBe("/orgs/org/servers/123/background-processes");
  });

  it("stops after 2 minutes, and says that the password of a new database user is lost", async () => {
    const sleep = vi.fn(async (_ms: number) => {});
    const { ctx, calls } = fakeForge({ envRefusals: 100 });
    const error = await applySiteFile(
      { ...file, database: { name: "example", user: "example" } },
      "123",
      ctx,
      { sleep, generatePassword: () => "pw" },
    ).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(ApplyError);
    expect(error).toMatchObject({
      message: "Forge still refuses the .env of the new site a.example.com after 120 seconds",
      hints: [
        "The database user example exists on Forge, but its password was not saved",
        "Delete the database user example on Forge before you run forge sites apply again",
        expect.stringContaining("Run forge sites apply again"),
      ],
      cause: { message: ENV_NOT_READY },
    });
    expect(sleep.mock.calls.reduce((total, [ms]) => total + ms, 0)).toBe(120_000);
    expect(envUpdates(calls)).toHaveLength(13);
  });

  it("does not try again on another answer", async () => {
    const sleep = vi.fn(async () => {});
    const { ctx, client } = fakeForge();
    const failure = new ForgeApiError({
      status: 422,
      message: "The environment field is required.",
      url: "",
    });
    client.put.mockRejectedValue(failure);

    await expect(applySiteFile(file, "123", ctx, { sleep })).rejects.toBe(failure);
    expect(client.put).toHaveBeenCalledTimes(1);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("does not try again on a site that existed before", async () => {
    const sleep = vi.fn(async () => {});
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")], envRefusals: 1 });

    await expect(applySiteFile(file, "123", ctx, { sleep })).rejects.toThrow(ENV_NOT_READY);
    expect(envUpdates(calls)).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
  });
});

describe("fakeForge", () => {
  it("refuses a Let's Encrypt certificate without its settings, as Forge does", async () => {
    const { client } = fakeForge();
    const url = "/orgs/org/servers/123/sites/456/domains/456/certificates";

    await expect(client.post(url, { type: "letsencrypt" })).rejects.toThrow(
      "The letsencrypt.verification method field is required. (and 1 more error)",
    );
    await expect(
      client.post(url, {
        type: "letsencrypt",
        letsencrypt: { verification_method: "http-01" },
      }),
    ).rejects.toThrow("The letsencrypt.key type field is required.");
  });

  it("rejects a route it does not know", async () => {
    const { client } = fakeForge();
    await expect(client.get("/orgs/org/unknown")).rejects.toThrow("Unexpected GET");
    await expect(client.post("/orgs/org/unknown", {})).rejects.toThrow("Unexpected POST");
  });
});

describe("applySiteFile with a deploy script", () => {
  const scriptFile: SiteFile = {
    server: 123,
    domain: "a.example.com",
    deployScript: "deploy.sh",
    deployScriptContent: "git pull\n",
  };

  it("writes the script when Forge differs", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      deployScript: "git fetch",
    });
    await applySiteFile(scriptFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      ["PUT", "/orgs/org/servers/123/sites/456/deployments/script", { content: "git pull\n" }],
    ]);
    expect(state.deployScript).toBe("git pull\n");
  });

  it("changes nothing when Forge matches", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      deployScript: "git pull",
    });
    await applySiteFile(scriptFile, "123", ctx);
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("writes the variables of the environment at the top of the script", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      deployScript: "export RELEASE_VERSION='2026.12.1'\ngit pull",
    });
    const withVariables: SiteFile = {
      ...scriptFile,
      deployScript: { file: "deploy.sh", env: { RELEASE_VERSION: "{{ RELEASE_VERSION }}" } },
    };

    await applySiteFile(withVariables, "123", ctx, { env: { RELEASE_VERSION: "2026.12.1" } });
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);

    await applySiteFile(withVariables, "123", ctx, { env: { RELEASE_VERSION: "2026.12.2" } });
    expect(state.deployScript).toBe("export RELEASE_VERSION='2026.12.2'\ngit pull\n");
  });

  it("reads the process environment by default", async () => {
    vi.stubEnv("FORGE_TEST_COMMIT", "abc");
    const { ctx, state } = fakeForge({ sites: [site(456, "a.example.com")] });
    await applySiteFile(
      {
        ...scriptFile,
        deployScript: { file: "deploy.sh", env: { COMMIT: "{{ FORGE_TEST_COMMIT }}" } },
      },
      "123",
      ctx,
    );
    vi.unstubAllEnvs();
    expect(state.deployScript).toBe("export COMMIT='abc'\ngit pull\n");
  });

  it("writes the script of a new site once Forge installs it", async () => {
    const { ctx, calls } = fakeForge({ deployScript: "composer install" });
    const plan = await applySiteFile({ ...scriptFile, type: "php" }, "123", ctx);

    expect(plan.changes).toContainEqual({ action: "update-deploy-script", diff: null });
    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites",
      "PUT /orgs/org/servers/123/sites/999/deployments/script",
    ]);
  });
});

describe("applySiteFile with redirects", () => {
  const redirectFile: SiteFile = {
    server: 123,
    domain: "a.example.com",
    redirects: [
      { from: "/a", to: "/new-a", type: "permanent" },
      { from: "/b", to: "/new-b", type: "redirect" },
    ],
  };

  it("deletes, creates, then puts the rules in the order of the file", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      redirects: [redirect(2, "/b", "/new-b", { type: "redirect" }), redirect(3, "/c", "/x")],
    });
    const changes: Change[] = [];
    await applySiteFile(redirectFile, "123", ctx, { onChange: (change) => changes.push(change) });

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      ["DELETE", "/orgs/org/servers/123/sites/456/redirect-rules/3"],
      [
        "POST",
        "/orgs/org/servers/123/sites/456/redirect-rules",
        { from: "/a", to: "/new-a", type: "permanent" },
      ],
      ["PUT", "/orgs/org/servers/123/sites/456/redirect-rules/reorder", { redirects: [500, 2] }],
    ]);
    expect(state.redirects.map((rule) => rule.from)).toEqual(["/a", "/b"]);
    expect(changes.map((change) => change.action)).toEqual([
      "delete-redirect",
      "create-redirect",
      "reorder-redirects",
    ]);
  });

  it("does not reorder when Forge adds the new rules in the order of the file", async () => {
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")] });
    await applySiteFile(redirectFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites/456/redirect-rules",
      "POST /orgs/org/servers/123/sites/456/redirect-rules",
    ]);
  });

  it("keeps the rules that Forge has not removed yet at the end of the order", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      redirects: [
        redirect(2, "/b", "/new-b", { type: "redirect" }),
        redirect(1, "/a", "/new-a"),
        redirect(9, "/z", "/x", { status: "removing" }),
      ],
    });
    await applySiteFile(redirectFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      ["PUT", "/orgs/org/servers/123/sites/456/redirect-rules/reorder", { redirects: [1, 2] }],
    ]);
  });

  it("changes nothing and reads the rules once when they match", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      redirects: [redirect(1, "/a", "/new-a"), redirect(2, "/b", "/new-b", { type: "redirect" })],
    });
    await applySiteFile(redirectFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
    expect(calls.filter(([, url]) => url.includes("redirect-rules"))).toHaveLength(1);
  });

  it("stops when a new rule is not on Forge after its creation", async () => {
    const { ctx, client } = fakeForge({ sites: [site(456, "a.example.com")] });
    client.post.mockResolvedValue(null);

    await expect(applySiteFile(redirectFile, "123", ctx)).rejects.toThrow(
      "Redirect /a → /new-a is not on Forge after its creation",
    );
  });
});

describe("applySiteFile with security rules", () => {
  const securityFile: SiteFile = {
    server: 123,
    domain: "a.example.com",
    securityRules: [
      {
        name: "staging",
        credentials: [{ username: "client", password: "{{ CLIENT_PASSWORD }}" }],
      },
      { name: "admin", path: "/admin", credentials: [{ username: "a", password: "x-{{ A }}" }] },
    ],
  };
  const env = { CLIENT_PASSWORD: "secret", A: "b" };

  it("creates and updates with the passwords of the environment, then deletes", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      securityRules: [securityRule(2, "admin"), securityRule(3, "old")],
    });
    await applySiteFile(securityFile, "123", ctx, { env });

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites/456/security-rules",
        { name: "staging", credentials: [{ username: "client", password: "secret" }] },
      ],
      [
        "PUT",
        "/orgs/org/servers/123/sites/456/security-rules/2",
        { name: "admin", path: "/admin", credentials: [{ username: "a", password: "x-b" }] },
      ],
      ["DELETE", "/orgs/org/servers/123/sites/456/security-rules/3"],
    ]);
    expect(state.securityRules.map((rule) => [rule.name, rule.path])).toEqual([
      ["admin", "/admin"],
      ["staging", null],
    ]);
  });

  it("sets the credentials of matching rules again with force", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      securityRules: [securityRule(1, "staging"), securityRule(2, "admin", "/admin")],
    });
    await applySiteFile(securityFile, "123", ctx, { env });
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);

    await applySiteFile(securityFile, "123", ctx, { env, force: true });
    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "PUT /orgs/org/servers/123/sites/456/security-rules/1",
      "PUT /orgs/org/servers/123/sites/456/security-rules/2",
    ]);
  });

  it("stops before any change when a password variable is missing or empty", async () => {
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")], env: "" });
    await expect(
      applySiteFile({ ...securityFile, env: { APP_ENV: "production" } }, "123", ctx, {
        env: { CLIENT_PASSWORD: "" },
      }),
    ).rejects.toThrow(
      "Missing environment variables for the passwords of the security rules: CLIENT_PASSWORD, A",
    );
    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
  });

  it("creates the rules of a new site once Forge installs it", async () => {
    const { ctx, calls } = fakeForge();
    await applySiteFile({ ...securityFile, type: "php" }, "123", ctx, { env });

    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites",
      "POST /orgs/org/servers/123/sites/999/security-rules",
      "POST /orgs/org/servers/123/sites/999/security-rules",
    ]);
  });

  it("reads the process environment by default", async () => {
    vi.stubEnv("FORGE_TEST_PASSWORD", "from-process");
    const { ctx, calls } = fakeForge({ sites: [site(456, "a.example.com")] });
    await applySiteFile(
      {
        server: 123,
        domain: "a.example.com",
        securityRules: [
          { name: "x", credentials: [{ username: "u", password: "{{FORGE_TEST_PASSWORD}}" }] },
        ],
      },
      "123",
      ctx,
    );
    vi.unstubAllEnvs();
    expect(calls.at(-1)?.[2]).toEqual({
      name: "x",
      credentials: [{ username: "u", password: "from-process" }],
    });
  });

  it("renders only the rules that the plan creates or updates", () => {
    const credentials = securityCredentials(securityFile, { changes: [], warnings: [] }, {});
    expect(credentials.size).toBe(0);
  });
});

describe("applySiteFile with a certificate", () => {
  const certificateFile: SiteFile = {
    server: 123,
    domain: "a.example.com",
    aliases: ["b.example.com"],
    certificate: "letsencrypt",
  };

  it("requests a certificate for a new alias, and activates an installed one", async () => {
    const { ctx, calls, state } = fakeForge({
      sites: [site(456, "a.example.com")],
      certificates: { 456: [certificate(1, { active: false })] },
    });
    await applySiteFile(certificateFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites/456/domains",
        { name: "b.example.com", allow_wildcard_subdomains: false, www_redirect_type: "none" },
      ],
      [
        "POST",
        "/orgs/org/servers/123/sites/456/domains/456/certificates/1/actions",
        { action: "enable" },
      ],
      [
        "POST",
        "/orgs/org/servers/123/sites/456/domains/45600/certificates",
        {
          type: "letsencrypt",
          letsencrypt: { verification_method: "http-01", key_type: "ecdsa" },
        },
      ],
    ]);
    expect(state.certificates[45600]).toEqual([
      expect.objectContaining({ id: 700, status: "installing" }),
    ]);
  });

  it("reads the certificates of the domains of the file only, and changes nothing when they are active", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      domains: { 456: ["b.example.com", "c.example.com"] },
      certificates: { 456: [certificate(1)], 45600: [certificate(2)] },
    });
    await applySiteFile(certificateFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([]);
    expect(calls.filter(([, url]) => url.endsWith("/certificates")).map(([, url]) => url)).toEqual([
      "/orgs/org/servers/123/sites/456/domains/456/certificates",
      "/orgs/org/servers/123/sites/456/domains/45600/certificates",
    ]);
  });

  it("activates installed certificates without reading the domains again", async () => {
    const { ctx, calls } = fakeForge({
      sites: [site(456, "a.example.com")],
      domains: { 456: ["b.example.com"] },
      certificates: { 456: [certificate(1, { active: false })], 45600: [certificate(2)] },
    });
    await applySiteFile(certificateFile, "123", ctx);

    expect(calls.filter(([method]) => method !== "GET")).toEqual([
      [
        "POST",
        "/orgs/org/servers/123/sites/456/domains/456/certificates/1/actions",
        { action: "enable" },
      ],
    ]);
    expect(calls.filter(([, url]) => url.endsWith("/domains"))).toHaveLength(1);
  });

  it("requests the certificates of a new site once Forge installs it", async () => {
    const { ctx, calls } = fakeForge();
    const plan = await applySiteFile({ ...certificateFile, type: "php" }, "123", ctx);

    expect(plan.changes).toContainEqual({
      action: "create-certificate",
      domain: "b.example.com",
      type: "letsencrypt",
    });
    expect(calls.filter(([method]) => method !== "GET").map(([m, url]) => `${m} ${url}`)).toEqual([
      "POST /orgs/org/servers/123/sites",
      "POST /orgs/org/servers/123/sites/999/domains",
      "POST /orgs/org/servers/123/sites/999/domains/999/certificates",
      "POST /orgs/org/servers/123/sites/999/domains/99900/certificates",
    ]);
  });

  it("stops when a domain of a new certificate is not on the site", async () => {
    const { ctx, client, state } = fakeForge({ sites: [site(456, "a.example.com")] });
    const post = client.post.getMockImplementation()!;
    // Forge accepts the alias but does not list it yet.
    client.post.mockImplementation(async (url: string, body: Record<string, unknown>) => {
      const created = await post(url, body);
      state.domains = {};
      return created;
    });

    await expect(applySiteFile(certificateFile, "123", ctx)).rejects.toThrow(
      "Domain b.example.com is not on the site a.example.com",
    );
  });
});
