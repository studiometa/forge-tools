import { describe, expect, it } from "vitest";

import {
  type Change,
  type RemoteState,
  buildPlan,
  describeChange,
  formatPlan,
  normalizePhp,
  siteRoots,
} from "./plan.ts";
import type { SiteFile } from "./site-file.ts";
import { certificate, daemon, domain, job, redirect, securityRule, site } from "./test-fixtures.ts";

const A = "/home/forge/a.example.com";
const STAGING = "/home/forge/a.example.com-staging";

const sites = [
  site(456, "a.example.com"),
  site(457, "a.example.com-staging"),
  site(458, "a.example.com.old"),
  site(459, "b.example.com"),
];

/** A shared server: the site, two siblings with the same prefix, another site, server jobs. */
function sharedServer(overrides: Partial<RemoteState> = {}): RemoteState {
  return {
    serverId: "123",
    sites,
    site: sites[0],
    daemons: [
      daemon(
        1,
        `php8.3 ${A}/artisan queue:work 'database' --sleep=10 --daemon --timeout=120 --queue='default'`,
        `${A}/`,
        { processes: 4 },
      ),
      daemon(2, "php artisan queue:work database --queue=mail", A),
      daemon(3, `php8.3 ${STAGING}/artisan queue:work`, `${STAGING}/`),
      daemon(4, "php artisan queue:work", "/home/forge/a.example.com.old"),
      daemon(5, "php artisan horizon", "/home/forge/b.example.com/"),
      daemon(6, "litestream replicate", null, { user: "root" }),
      daemon(7, `php ${A}/artisan reverb:start`, null),
    ],
    siteDaemonIds: new Set([1, 2]),
    jobs: [
      job(10, `php8.3 ${A}/artisan schedule:run`),
      job(11, `php8.3 ${STAGING}/artisan schedule:run`),
      job(12, "/usr/local/bin/composer self-update", {
        user: "root",
        frequency: "Custom",
        cron: "8 9 * * *",
      }),
      job(13, ". /root/.env.restic; restic backup /home/forge/*", {
        user: "root",
        frequency: "Custom",
        cron: "0 1 * * *",
      }),
      job(10, `php8.3 ${A}/artisan schedule:run`),
    ],
    siteJobIds: new Set([10]),
    ...overrides,
  };
}

const file: SiteFile = {
  server: "web-1",
  domain: "a.example.com",
  workers: [
    {
      command:
        "{{ FORGE_PHP }} {{FORGE_SITE_PATH}}/artisan queue:work database --sleep=10  --daemon --timeout=120 --queue=default",
      processes: 4,
    },
    { command: "php artisan queue:work 'database' --queue=mail", processes: 1 },
  ],
  schedule: [
    {
      command: "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run",
      frequency: "minutely",
    },
  ],
};

function actions(changes: Change[]): string[] {
  return changes.map((change) =>
    "id" in change ? `${change.action} ${change.id}` : change.action,
  );
}

describe("buildPlan", () => {
  it("finds no change when the file matches Forge, whatever the spelling", () => {
    const plan = buildPlan(file, sharedServer());

    expect(plan.changes).toEqual([]);
    expect(plan.warnings).toEqual([
      `Kept daemon 7 (php ${A}/artisan reverb:start): not declared, but its owner is not certain.`,
    ]);
  });

  it("compares nothing that the file does not declare", () => {
    const plan = buildPlan({ server: "web-1", domain: "a.example.com" }, sharedServer());

    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("deletes nothing when workers and schedule are absent", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", php: "php83" },
      sharedServer(),
    );

    expect(plan.changes).toEqual([]);
  });

  it("deletes only the workers and jobs of the site with []", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", workers: [], schedule: [] },
      sharedServer(),
    );

    expect(actions(plan.changes)).toEqual(["delete-worker 1", "delete-worker 2", "delete-job 10"]);
    expect(plan.changes[0]).toEqual({
      action: "delete-worker",
      id: 1,
      command: `php8.3 ${A}/artisan queue:work 'database' --sleep=10 --daemon --timeout=120 --queue='default'`,
      directory: `${A}/`,
      processes: 4,
    });
    expect(plan.changes[2]).toMatchObject({ action: "delete-job", id: 10, onSite: true });
  });

  it("never touches siblings with a shared prefix, other sites or root jobs", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", workers: [], schedule: [] },
      sharedServer(),
    );
    const ids = plan.changes.flatMap((change) => ("id" in change ? [change.id] : []));

    for (const id of [3, 4, 5, 6, 7, 11, 12, 13]) {
      expect(ids).not.toContain(id);
    }
  });

  it("owns a job of the server by its site path, but never a job of root", () => {
    const state = sharedServer({
      siteJobIds: new Set(),
      jobs: [
        job(20, `php ${A}/artisan schedule:run`),
        job(21, `php ${A}/artisan backup:run`, { user: "root" }),
        job(22, `cp ${A}/x /home/forge/b.example.com/x`),
      ],
    });
    const plan = buildPlan({ server: "web-1", domain: "a.example.com", schedule: [] }, state);

    expect(actions(plan.changes)).toEqual(["delete-job 20"]);
    expect(plan.changes[0]).toMatchObject({ onSite: false });
    expect(plan.warnings).toEqual([
      `Kept scheduled job 21 (php ${A}/artisan backup:run): not declared, but it runs as root.`,
      `Kept scheduled job 22 (cp ${A}/x /home/forge/b.example.com/x): not declared, but its owner is not certain.`,
    ]);
  });

  it("never deletes a daemon of root in the site", () => {
    const state = sharedServer({
      daemons: [daemon(30, "php artisan x", A, { user: "root" })],
    });
    const plan = buildPlan({ server: "web-1", domain: "a.example.com", workers: [] }, state);

    expect(plan.changes).toEqual([]);
    expect(plan.warnings).toEqual([
      "Kept daemon 30 (php artisan x): not declared, but it runs as root.",
    ]);
  });

  it("matches a daemon without directory to a worker in the site root", () => {
    const state = sharedServer({ daemons: [daemon(7, `php ${A}/artisan reverb:start`, null)] });

    expect(
      buildPlan(
        {
          server: "web-1",
          domain: "a.example.com",
          workers: [{ command: "php {{ FORGE_SITE_PATH }}/artisan reverb:start", processes: 1 }],
        },
        state,
      ),
    ).toEqual({ changes: [], warnings: [] });
    expect(
      buildPlan(
        {
          server: "web-1",
          domain: "a.example.com",
          workers: [{ command: `php ${A}/artisan reverb:start`, processes: 1, directory: A }],
        },
        sharedServer({
          daemons: [daemon(7, `php ${A}/artisan reverb:start`, null)],
          siteDaemonIds: new Set([7]),
        }),
      ).changes,
    ).toEqual([]);
  });

  it("never matches a relative artisan of a daemon without directory", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        workers: [{ command: "php artisan horizon", processes: 1 }],
      },
      sharedServer({ daemons: [daemon(8, "php artisan horizon", null)] }),
    );

    expect(actions(plan.changes)).toEqual(["create-worker"]);
  });

  it("matches an ambiguous daemon but never deletes it", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", workers: [] },
      sharedServer({
        daemons: [daemon(7, `php ${A}/artisan reverb:start`, null)],
        siteDaemonIds: new Set(),
      }),
    );

    expect(plan.changes).toEqual([]);
    expect(plan.warnings).toHaveLength(1);
  });

  it("owns a daemon without directory when Forge associates it with the site", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", workers: [] },
      sharedServer({
        daemons: [daemon(7, `php ${A}/artisan reverb:start`, null)],
        siteDaemonIds: new Set([7]),
      }),
    );

    expect(actions(plan.changes)).toEqual(["delete-worker 7"]);
  });

  it("replaces a changed worker: creates the new one and deletes the old one", () => {
    const plan = buildPlan(
      {
        ...file,
        workers: [
          { command: "php8.3 artisan queue:work database --queue=default", processes: 4 },
          { command: "php artisan queue:work database --queue=mail", processes: 2 },
        ],
        schedule: undefined,
      },
      sharedServer(),
    );

    expect(actions(plan.changes)).toEqual([
      "create-worker",
      "create-worker",
      "delete-worker 1",
      "delete-worker 2",
    ]);
    expect(plan.changes[1]).toEqual({
      action: "create-worker",
      command: "php artisan queue:work database --queue=mail",
      directory: A,
      processes: 2,
    });
  });

  it("resolves a worker directory relative to the site root", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        workers: [{ command: "php artisan horizon", processes: 1, directory: "current/" }],
      },
      sharedServer({ daemons: [daemon(40, "php artisan horizon", `${A}/current/`)] }),
    );

    expect(plan.changes).toEqual([]);
  });

  it("renders the variables of a scheduled job and keeps the rest byte for byte", () => {
    const raw = `${A}/vendor/bin/drush sql:dump --result-file=~/backup/hourly_$(date -Iseconds).sql --gzip && rm -f "${A}/cache_"*`;
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        schedule: [
          { command: raw, frequency: "hourly" },
          {
            command:
              "{{FORGE_PHP}}  {{ FORGE_SITE_PATH }}/artisan inspire --name='a b' $FORGE_PHP ~ \"$HOME\"",
            frequency: "hourly",
          },
          {
            command:
              "{{ FORGE_SITE_PATH }} {{ FORGE_SITE_ID }} {{ FORGE_SERVER_ID }} {{ FORGE_SITE_USER }} {{ FORGE_SITE_BRANCH }} {{ FORGE_PHP_FPM }}",
            frequency: "custom",
            cron: "0 3 * * *",
          },
        ],
      },
      sharedServer({ jobs: [], siteJobIds: new Set() }),
    );

    expect(plan.changes).toEqual([
      { action: "create-job", command: raw, frequency: "hourly" },
      {
        action: "create-job",
        command: `php8.3  ${A}/artisan inspire --name='a b' $FORGE_PHP ~ "$HOME"`,
        frequency: "hourly",
      },
      {
        action: "create-job",
        command: `${A} 456 123 forge main php8.3-fpm`,
        frequency: "custom",
        cron: "0 3 * * *",
      },
    ]);
    expect(describeChange(plan.changes[0])).toBe(`+ create scheduled job: ${raw} (hourly)`);
  });

  it("keeps a relative artisan as written", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        schedule: [{ command: "php artisan inspire", frequency: "hourly" }],
      },
      sharedServer({ jobs: [job(60, `php ${A}/artisan inspire`, { frequency: "Hourly" })] }),
    );

    expect(plan.changes).toEqual([
      { action: "create-job", command: "php artisan inspire", frequency: "hourly" },
      expect.objectContaining({ action: "delete-job", id: 60 }),
    ]);
  });

  it("matches a scheduled job by its rendered command, whatever the quotes and spaces", () => {
    const state = sharedServer({
      jobs: [job(60, `php8.3 ${A}/artisan inspire --name='a b'`, { frequency: "Hourly" })],
      siteJobIds: new Set([60]),
    });
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        schedule: [
          {
            command: '{{ FORGE_PHP }}  {{FORGE_SITE_PATH}}/artisan inspire --name="a b"',
            frequency: "hourly",
          },
        ],
      },
      state,
    );

    expect(plan.changes).toEqual([]);
  });

  it("renders the command and the directory of a worker", () => {
    const zdt = site(460, "z.example.com", {
      root_directory: "/home/forge/z.example.com/current",
      zero_downtime_deployments: true,
    });
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "z.example.com",
        workers: [
          {
            command: "{{ FORGE_PHP }} artisan horizon --name='$(hostname)'",
            directory: "{{ FORGE_SITE_PATH }}",
            processes: 1,
          },
          {
            command: "litestream replicate",
            directory: "{{ FORGE_SITE_PATH }}/../db",
            processes: 1,
          },
        ],
      },
      { serverId: "123", sites: [...sites, zdt], site: zdt, daemons: [], siteDaemonIds: new Set() },
    );

    expect(plan.changes).toEqual([
      {
        action: "create-worker",
        command: "php8.3 artisan horizon --name='$(hostname)'",
        directory: "/home/forge/z.example.com/current",
        processes: 1,
      },
      {
        action: "create-worker",
        command: "litestream replicate",
        directory: "/home/forge/z.example.com/db",
        processes: 1,
      },
    ]);
  });

  it("refuses FORGE_SITE_BRANCH on a site without a branch", () => {
    const state = sharedServer({
      site: site(456, "a.example.com", { repository: null }),
      jobs: [],
      siteJobIds: new Set(),
    });
    expect(() =>
      buildPlan(
        {
          server: "web-1",
          domain: "a.example.com",
          schedule: [{ command: "echo {{ FORGE_SITE_BRANCH }}", frequency: "hourly" }],
        },
        state,
      ),
    ).toThrow("Site a.example.com has no branch for {{FORGE_SITE_BRANCH}}");
  });

  it("compares the cron of custom jobs only", () => {
    const state = sharedServer({
      jobs: [job(50, `php ${A}/artisan backup:run`, { frequency: "Custom", cron: "0 4 * * *" })],
      siteJobIds: new Set([50]),
    });
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        schedule: [{ command: "php artisan backup:run", frequency: "custom", cron: "0 3 * * *" }],
      },
      state,
    );

    expect(actions(plan.changes)).toEqual(["create-job", "delete-job 50"]);
  });

  it("updates the PHP version, the web directory and the branch", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        php: "php84",
        webDirectory: "/web",
        repository: {
          provider: "custom",
          url: "https://git.example.com/group/a.example.com",
          branch: "prod",
        },
      },
      sharedServer(),
    );

    expect(plan.changes).toEqual([
      {
        action: "update-site",
        changes: [
          { field: "php_version", from: "PHP 8.3", to: "php84" },
          { field: "web_directory", from: `${A}/public`, to: "/web" },
          { field: "branch", from: "main", to: "prod" },
        ],
      },
    ]);
    expect(plan.warnings).toEqual([]);
  });

  it("finds no site change when the values match", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "A.EXAMPLE.COM",
        php: "php83",
        webDirectory: "/public/",
        repository: {
          provider: "custom",
          url: "https://git.example.com/group/a.example.com.git",
          branch: "main",
        },
      },
      sharedServer(),
    );

    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("updates push to deploy and the deployment retention", () => {
    const zdt = site(460, "z.example.com", {
      zero_downtime_deployments: true,
      quick_deploy: null,
      deployment_retention: 4,
    });
    const state: RemoteState = { serverId: "123", sites: [...sites, zdt], site: zdt };
    const plan = buildPlan(
      { server: "web-1", domain: "z.example.com", pushToDeploy: true, deploymentRetention: 5 },
      state,
    );

    expect(plan).toEqual({
      changes: [
        {
          action: "update-site",
          changes: [
            { field: "push_to_deploy", from: "false", to: "true" },
            { field: "deployment_retention", from: "4", to: "5" },
          ],
        },
      ],
      warnings: [],
    });
    expect(
      buildPlan(
        { server: "web-1", domain: "z.example.com", pushToDeploy: false, deploymentRetention: 4 },
        state,
      ),
    ).toEqual({ changes: [], warnings: [] });
  });

  it("shows a deployment retention that Forge does not report as (none)", () => {
    const zdt = site(460, "z.example.com", { zero_downtime_deployments: true });
    const plan = buildPlan(
      { server: "web-1", domain: "z.example.com", deploymentRetention: 5 },
      { serverId: "123", sites: [...sites, zdt], site: zdt },
    );

    expect(plan.changes).toEqual([
      {
        action: "update-site",
        changes: [{ field: "deployment_retention", from: null, to: "5" }],
      },
    ]);
    expect(describeChange(plan.changes[0])).toBe("~ update site: deployment_retention (none) → 5");
  });

  it("keeps the deployment retention of a site without zero-downtime deployments, and warns", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", pushToDeploy: false, deploymentRetention: 5 },
      sharedServer(),
    );

    expect(plan).toEqual({
      changes: [],
      warnings: [
        "deploymentRetention applies only to a site with zero-downtime deployments: apply does not change it.",
      ],
    });
  });

  it.each([
    "git@git.example.com:acme/app.git",
    "gitlab@git.example.com:acme/app.git",
    "git.example.com:acme/app",
    "ssh://git@git.example.com:2222/acme/app.git",
    "https://git.example.com/acme/app",
    "https://user:token@Git.Example.com/acme/app.git/",
    "acme/app",
  ])("finds the repository of Forge in %s", (url) => {
    const remote = { provider: "Custom Git", branch: "main", status: "installed" };
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", repository: { provider: "custom", url } },
      sharedServer({
        site: site(456, "a.example.com", {
          repository: { ...remote, url: "https://git.example.com/acme/app.git" },
        }),
      }),
    );
    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it.each([
    "git@git.example.com:acme/other.git",
    "git@git.example.org:acme/app.git",
    "git@git.example.com:group/acme/app.git",
    "acme/other",
  ])("warns when the repository of Forge is not %s", (url) => {
    const remote = { provider: "Custom Git", branch: "main", status: "installed" };
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", repository: { provider: "custom", url } },
      sharedServer({
        site: site(456, "a.example.com", {
          repository: { ...remote, url: "https://git.example.com/acme/app.git" },
        }),
      }),
    );
    expect(plan.warnings).toEqual([
      "Repository differs on Forge (https://git.example.com/acme/app.git): apply does not change the repository of a site.",
    ]);
  });

  it.each([
    ["laravel", "Laravel"],
    ["symfony", "Symfony"],
    ["statamic", "Statamic"],
    ["wordpress", "WordPress"],
    ["phpmyadmin", "phpMyAdmin"],
    ["php", "PHP"],
    ["nextjs", "Next.js"],
    ["nuxtjs", "Nuxt.js"],
    ["static-html", "Static HTML"],
    ["other", "Custom"],
    ["custom", "Custom"],
  ] as const)("reads the type %s from the label %s of Forge", (type, label) => {
    const plan = (app_type: string) =>
      buildPlan(
        { server: "web-1", domain: "a.example.com", type },
        sharedServer({ site: site(456, "a.example.com", { app_type }) }),
      );
    expect(plan(label).warnings).toEqual([]);
    expect(plan("Craft").warnings).toEqual([
      "Site type differs on Forge (Craft): apply does not change the type of a site.",
    ]);
  });

  it("warns about a different repository or type, which apply does not change", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        type: "laravel",
        repository: { provider: "custom", url: "https://git.example.com/group/other.git" },
      },
      sharedServer({ site: site(456, "a.example.com", { repository: null }) }),
    );
    expect(plan.warnings).toEqual([
      "Site type differs on Forge (Custom): apply does not change the type of a site.",
    ]);

    const other = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        repository: { provider: "custom", url: "https://git.example.com/group/other.git" },
      },
      sharedServer(),
    );
    expect(other.warnings).toEqual([
      "Repository differs on Forge (https://git.example.com/group/a.example.com.git): apply does not change the repository of a site.",
    ]);
  });

  it("adds missing aliases and never removes one", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        aliases: ["example.com", "A.example.com", "www.example.com", "example.com"],
      },
      sharedServer({
        site: site(456, "a.example.com"),
        domains: ["a.example.com", "WWW.example.com", "old.example.com"],
      }),
    );

    expect(plan.changes).toEqual([{ action: "add-alias", name: "example.com" }]);
  });

  it("reads the aliases from the domains of the site, not from its null aliases", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "www.example.com", aliases: ["example.staging.example.net"] },
      sharedServer({
        site: site(456, "www.example.com", { aliases: null }),
        domains: ["www.example.com", "Example.staging.example.net"],
      }),
    );

    expect(plan.changes).toEqual([]);
  });

  it("adds missing .env keys and reports different values by name only", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        env: { APP_ENV: "production", APP_DEBUG: false, CACHE_STORE: "redis", QUEUE: "database" },
      },
      sharedServer({ env: 'APP_ENV=staging\nAPP_DEBUG=false\nQUEUE="database"\n' }),
    );

    expect(plan.changes).toEqual([{ action: "add-env", keys: ["CACHE_STORE"], generated: [] }]);
    expect(plan.warnings).toEqual([
      ".env key APP_ENV has another value on Forge: apply does not overwrite it.",
    ]);
    expect(formatPlan(plan)).not.toContain("staging");
    expect(formatPlan(plan)).not.toContain("production");
  });

  it("creates a missing database and user, with generated .env values", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        database: { name: "example", user: "example" },
        env: { DB_PASSWORD: "ignored", APP_ENV: "production" },
      },
      sharedServer({ databases: [], databaseUsers: [], env: "APP_ENV=production\n" }),
    );

    expect(plan.changes).toEqual([
      { action: "create-database", name: "example" },
      { action: "create-database-user", name: "example", databases: ["example"] },
      {
        action: "add-env",
        keys: [],
        generated: ["DB_DATABASE", "DB_USERNAME", "DB_PASSWORD"],
        passwords: ["DB_PASSWORD"],
      },
    ]);
    expect(formatPlan(plan)).toContain("DB_PASSWORD=<generated>");
  });

  it("does not touch an existing database user", () => {
    const user = { id: 2, name: "example", status: "installed", created_at: "", updated_at: "" };
    const db = { id: 1, name: "example", status: "installed", created_at: "", updated_at: "" };

    expect(
      buildPlan(
        {
          server: "web-1",
          domain: "a.example.com",
          database: { name: "example", user: "example" },
        },
        sharedServer({ databases: [db], databaseUsers: [user], env: "" }),
      ),
    ).toEqual({ changes: [], warnings: [] });

    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com", database: { name: "other", user: "example" } },
      sharedServer({ databases: [db], databaseUsers: [user], env: "" }),
    );
    expect(plan.changes).toEqual([{ action: "create-database", name: "other" }]);
    expect(plan.warnings).toEqual([
      "Database user example exists: apply does not give it access to the new database other.",
    ]);
  });

  it("plans a new site with everything to create and nothing to delete", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "new.example.com",
        type: "php",
        php: "php83",
        aliases: ["example.org"],
        repository: {
          provider: "custom",
          url: "https://git.example.com/group/new.git",
          branch: "main",
        },
        pushToDeploy: true,
        env: { APP_ENV: "production" },
        workers: [
          { command: "php artisan queue:work", processes: 1 },
          { command: "php artisan horizon", directory: "{{ FORGE_SITE_PATH }}", processes: 1 },
        ],
        schedule: [
          {
            command: "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run",
            frequency: "minutely",
          },
          { command: "date", frequency: "hourly" },
        ],
      },
      {
        serverId: "123",
        sites,
        site: null,
        env: null,
        daemons: [daemon(1, "php artisan queue:work", A)],
        jobs: [],
      },
    );

    expect(plan.changes).toEqual([
      {
        action: "create-site",
        name: "new.example.com",
        settings: {
          type: "php",
          php_version: "php83",
          web_directory: undefined,
          source_control_provider: "custom",
          repository: "https://git.example.com/group/new.git",
          branch: "main",
          push_to_deploy: true,
        },
      },
      { action: "add-alias", name: "example.org" },
      { action: "add-env", keys: ["APP_ENV"], generated: [], replace: true },
      {
        action: "create-worker",
        command: "php artisan queue:work",
        directory: "/home/forge/new.example.com",
        processes: 1,
      },
      {
        action: "create-worker",
        command: "php artisan horizon",
        directory: "{{ FORGE_SITE_PATH }}",
        processes: 1,
        rendersLater: true,
      },
      {
        action: "create-job",
        command: "{{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run",
        frequency: "minutely",
        rendersLater: true,
      },
      { action: "create-job", command: "date", frequency: "hourly" },
    ]);
    expect(describeChange(plan.changes[5])).toBe(
      "+ create scheduled job: {{ FORGE_PHP }} {{ FORGE_SITE_PATH }}/artisan schedule:run (minutely, variables rendered once the site exists)",
    );
  });

  it("uses the root directory of a zero-downtime site", () => {
    const zdt = site(460, "z.example.com", {
      root_directory: "/home/forge/z.example.com/current",
      web_directory: "/home/forge/z.example.com/current/public",
    });
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "z.example.com",
        webDirectory: "/public",
        workers: [{ command: "php artisan queue:work", processes: 1 }],
      },
      {
        serverId: "123",
        sites: [...sites, zdt],
        site: zdt,
        daemons: [daemon(60, "php artisan queue:work", "/home/forge/z.example.com/current/")],
        siteDaemonIds: new Set(),
      },
    );

    expect(plan).toEqual({ changes: [], warnings: [] });
  });
});

describe("buildPlan with an isolated site", () => {
  const HOME = "/home/my-app/i.example.com";
  const isolated = site(470, "i.example.com", {
    isolated: true,
    user: "my-app",
    root_directory: HOME,
    web_directory: `${HOME}/public`,
  });
  const file: SiteFile = {
    server: "web-1",
    domain: "i.example.com",
    isolatedUser: "my-app",
    workers: [{ command: "node server.js", processes: 1 }],
    schedule: [{ command: "node {{ FORGE_SITE_PATH }}/cron.js", frequency: "hourly" }],
  };

  function state(overrides: Partial<RemoteState> = {}): RemoteState {
    return {
      serverId: "123",
      sites: [...sites, isolated],
      site: isolated,
      daemons: [],
      jobs: [],
      ...overrides,
    };
  }

  it("creates the site, its workers and its jobs with the isolated user", () => {
    const plan = buildPlan({ ...file, type: "other" }, state({ sites, site: null }));

    expect(plan.changes.map(describeChange)).toEqual([
      "+ create site i.example.com (type: other, isolated_user: my-app)",
      `+ create worker: node server.js (directory: ${HOME}, processes: 1, user: my-app)`,
      "+ create scheduled job: node {{ FORGE_SITE_PATH }}/cron.js (hourly, user: my-app, variables rendered once the site exists)",
    ]);
  });

  it("finds no change when the workers and the jobs run as the isolated user", () => {
    const plan = buildPlan(
      file,
      state({
        daemons: [daemon(1, "node server.js", HOME, { user: "my-app" })],
        jobs: [job(2, `node ${HOME}/cron.js`, { user: "my-app", frequency: "Hourly" })],
      }),
    );

    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("replaces the workers and the jobs of the site that run as forge", () => {
    const remote = state({
      daemons: [daemon(1, "node server.js", HOME)],
      jobs: [job(2, `node ${HOME}/cron.js`, { frequency: "Hourly" })],
    });
    const expected = [
      `+ create worker: node server.js (directory: ${HOME}, processes: 1, user: my-app)`,
      `- delete worker 1: node server.js (directory: ${HOME}, processes: 1)`,
      `+ create scheduled job: node ${HOME}/cron.js (hourly, user: my-app)`,
      `- delete scheduled job 2: node ${HOME}/cron.js (hourly * * * * *)`,
    ];

    expect(buildPlan(file, remote).changes.map(describeChange)).toEqual(expected);
    // The user of the site on Forge counts, also when the file does not declare it.
    expect(
      buildPlan({ ...file, isolatedUser: undefined }, remote).changes.map(describeChange),
    ).toEqual(expected);
  });

  it("deletes the workers and the jobs of the isolated user that the file does not declare", () => {
    const plan = buildPlan(
      { ...file, workers: [], schedule: [] },
      state({
        daemons: [
          daemon(1, "node old.js", HOME, { user: "my-app" }),
          daemon(3, "node other.js", "/home/other/o.example.com", { user: "other" }),
        ],
        jobs: [job(2, `node ${HOME}/old.js`, { user: "my-app" })],
      }),
    );

    expect(plan.changes.map(describeChange)).toEqual([
      `- delete worker 1: node old.js (directory: ${HOME}, processes: 1, user: my-app)`,
      `- delete scheduled job 2: node ${HOME}/old.js (minutely * * * * *, user: my-app)`,
    ]);
  });

  it("warns when the site has another user, which apply does not change", () => {
    const { workers: _workers, schedule: _schedule, ...siteOnly } = file;

    expect(buildPlan({ ...siteOnly, isolatedUser: "other" }, state())).toEqual({
      changes: [],
      warnings: [
        "Isolated user differs on Forge (my-app): apply does not change the user of a site.",
      ],
    });
    expect(buildPlan({ ...siteOnly, domain: "a.example.com" }, sharedServer())).toEqual({
      changes: [],
      warnings: [
        "Site is not isolated on Forge (user forge): apply does not change the user of a site.",
      ],
    });
    expect(buildPlan({ ...siteOnly, isolatedUser: undefined }, state()).warnings).toEqual([]);
  });
});

describe("relative directories from Forge", () => {
  it("reads a relative web directory against the site root", () => {
    const relative = site(456, "a.example.com", { root_directory: "/", web_directory: "/public" });
    const state = { serverId: "123", sites: [relative], site: relative };

    expect(
      buildPlan({ server: "web-1", domain: "a.example.com", webDirectory: "/public" }, state),
    ).toEqual({ changes: [], warnings: [] });
    expect(
      buildPlan({ server: "web-1", domain: "a.example.com", webDirectory: "/web" }, state).changes,
    ).toEqual([
      { action: "update-site", changes: [{ field: "web_directory", from: "/public", to: "/web" }] },
    ]);
  });

  it("never turns a relative root directory into the root of the server", () => {
    expect(siteRoots([site(1, "a.example.com", { root_directory: "/" })])).toEqual([
      { id: 1, roots: ["/home/forge/a.example.com"] },
    ]);
    expect(siteRoots([site(2, "b.example.com", { root_directory: "/current" })])).toEqual([
      { id: 2, roots: ["/home/forge/b.example.com", "/home/forge/b.example.com/current"] },
    ]);
  });
});

describe("siteRoots", () => {
  it("gives the site folder and the root directory", () => {
    expect(
      siteRoots([
        site(1, "z.example.com", { root_directory: "/home/forge/z.example.com/current" }),
      ]),
    ).toEqual([
      { id: 1, roots: ["/home/forge/z.example.com", "/home/forge/z.example.com/current"] },
    ]);
    expect(siteRoots([site(2, "y.example.com", { root_directory: null, user: "y" })])).toEqual([
      { id: 2, roots: ["/home/y/y.example.com"] },
    ]);
  });
});

describe("normalizePhp", () => {
  it("compares Forge and file spellings", () => {
    expect(normalizePhp("PHP 8.3")).toBe("php83");
    expect(normalizePhp("php83")).toBe("php83");
    expect(normalizePhp(null)).toBeNull();
  });
});

describe("describeChange", () => {
  it("prints every change on one line, with full command and id for deletions", () => {
    const lines = [
      describeChange({ action: "create-site", name: "a.example.com", settings: {} }),
      describeChange({
        action: "create-site",
        name: "a.example.com",
        settings: { type: "php", php_version: "php83", branch: undefined },
      }),
      describeChange({
        action: "update-site",
        changes: [{ field: "branch", from: null, to: "main" }],
      }),
      describeChange({ action: "add-alias", name: "example.com" }),
      describeChange({ action: "create-database", name: "example" }),
      describeChange({ action: "create-database-user", name: "example", databases: ["example"] }),
      describeChange({
        action: "add-env",
        keys: ["APP_ENV"],
        generated: ["DB_USERNAME", "DB_PASSWORD"],
        passwords: ["DB_PASSWORD"],
      }),
      describeChange({
        action: "add-env",
        keys: ["APP_ENV"],
        generated: ["DB_PASSWORD"],
        passwords: ["DB_PASSWORD"],
        replace: true,
      }),
      describeChange({
        action: "create-worker",
        command: "php artisan queue:work",
        directory: A,
        processes: 2,
      }),
      describeChange({
        action: "delete-worker",
        id: 1,
        command: "php artisan queue:work",
        directory: null,
        processes: 1,
      }),
      describeChange({
        action: "create-job",
        command: "php x",
        frequency: "custom",
        cron: "0 3 * * *",
      }),
      describeChange({
        action: "delete-job",
        id: 10,
        command: `php ${A}/artisan schedule:run`,
        frequency: "Minutely",
        cron: "* * * * *",
        onSite: true,
      }),
    ];

    expect(lines).toEqual([
      "+ create site a.example.com",
      "+ create site a.example.com (type: php, php_version: php83)",
      "~ update site: branch (none) → main",
      "+ add alias example.com",
      "+ create database example",
      "+ create database user example for example (password: <generated>)",
      "+ add .env keys: APP_ENV, DB_USERNAME, DB_PASSWORD=<generated>",
      "+ write .env with these keys only (replaces the .env that Forge creates from .env.example): APP_ENV, DB_PASSWORD=<generated>",
      `+ create worker: php artisan queue:work (directory: ${A}, processes: 2)`,
      "- delete worker 1: php artisan queue:work (directory: (none), processes: 1)",
      "+ create scheduled job: php x (custom 0 3 * * *)",
      `- delete scheduled job 10: php ${A}/artisan schedule:run (minutely * * * * *)`,
    ]);
  });
});

describe("buildPlan with database .env keys", () => {
  it("writes the generated values into the keys of the file", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        database: {
          name: "example",
          user: "example",
          env: { name: "DB_NAME", user: "DB_USER", password: "DB_PASS" },
        },
        env: { DB_PASS: "ignored" },
      },
      sharedServer({ databases: [], databaseUsers: [], env: "" }),
    );

    expect(plan.changes.at(-1)).toEqual({
      action: "add-env",
      keys: [],
      generated: ["DB_NAME", "DB_USER", "DB_PASS"],
      passwords: ["DB_PASS"],
    });
    expect(formatPlan(plan)).toContain("+ add .env keys: DB_NAME, DB_USER, DB_PASS=<generated>");
  });

  it("keeps the Laravel names for the keys that the file does not map", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        database: { name: "example", user: "example", env: { password: "DB_PASS" } },
      },
      sharedServer({ databases: [], databaseUsers: [], env: "" }),
    );

    expect(plan.changes.at(-1)).toMatchObject({
      generated: ["DB_DATABASE", "DB_USERNAME", "DB_PASS"],
      passwords: ["DB_PASS"],
    });
  });
});

describe("buildPlan with an Nginx file", () => {
  const file: SiteFile = { server: "web-1", domain: "a.example.com", nginxTemplate: "x" };

  it("writes the file once a new site exists", () => {
    const plan = buildPlan(
      { ...file, type: "php" },
      { serverId: "123", sites: [], site: null, nginx: null },
    );
    expect(plan.changes).toEqual([
      expect.objectContaining({ action: "create-site" }),
      { action: "update-nginx", diff: null },
    ]);
    expect(formatPlan(plan)).toContain(
      "~ write Nginx configuration (rendered once the site exists)",
    );
  });

  it("changes nothing when the rendered file matches, after normalization", () => {
    const plan = buildPlan(
      file,
      sharedServer({ nginx: { remote: "root /a;\r\n", rendered: "root /a;" } }),
    );
    expect(plan.changes).toEqual([]);
  });

  it("shows the diff from Forge to the rendered file", () => {
    const plan = buildPlan(
      file,
      sharedServer({ nginx: { remote: "root /a;\nindex x;\n", rendered: "root /b;\nindex x;\n" } }),
    );
    expect(plan.changes).toEqual([
      {
        action: "update-nginx",
        diff: "--- remote\n+++ local\n@@ -1,2 +1,2 @@\n-root /a;\n+root /b;\n index x;",
      },
    ]);
    expect(formatPlan(plan)).toBe(
      "~ update Nginx configuration:\n--- remote\n+++ local\n@@ -1,2 +1,2 @@\n-root /a;\n+root /b;\n index x;",
    );
  });

  it("does not read Nginx when the file has no Nginx file", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "a.example.com" },
      sharedServer({ nginx: { remote: "a", rendered: "b" } }),
    );
    expect(plan.changes).toEqual([]);
  });
});

describe("buildPlan with several databases", () => {
  const stamped = (id: number, name: string) => ({
    id,
    name,
    status: "installed",
    created_at: "",
    updated_at: "",
  });
  const env = (prefix: string) => ({
    name: `${prefix}_DATABASE`,
    user: `${prefix}_USERNAME`,
    password: `${prefix}_PASSWORD`,
  });

  it("creates each database and each user once, with access to all its databases", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        database: [
          { name: "app", user: "app", env: env("APP") },
          { name: "logs", user: "app", env: env("LOGS") },
          { name: "stats", user: "stats", env: env("STATS") },
        ],
      },
      sharedServer({ databases: [], databaseUsers: [], env: "" }),
    );

    expect(plan.changes).toEqual([
      { action: "create-database", name: "app" },
      { action: "create-database", name: "logs" },
      { action: "create-database", name: "stats" },
      { action: "create-database-user", name: "app", databases: ["app", "logs"] },
      { action: "create-database-user", name: "stats", databases: ["stats"] },
      {
        action: "add-env",
        keys: [],
        generated: [
          "APP_DATABASE",
          "APP_USERNAME",
          "APP_PASSWORD",
          "LOGS_DATABASE",
          "LOGS_USERNAME",
          "LOGS_PASSWORD",
          "STATS_DATABASE",
          "STATS_USERNAME",
          "STATS_PASSWORD",
        ],
        passwords: ["APP_PASSWORD", "LOGS_PASSWORD", "STATS_PASSWORD"],
      },
    ]);
    expect(describeChange(plan.changes[3])).toBe(
      "+ create database user app for app, logs (password: <generated>)",
    );
    expect(describeChange(plan.changes[5])).toBe(
      "+ add .env keys: APP_DATABASE, APP_USERNAME, APP_PASSWORD=<generated>, LOGS_DATABASE, LOGS_USERNAME, LOGS_PASSWORD=<generated>, STATS_DATABASE, STATS_USERNAME, STATS_PASSWORD=<generated>",
    );
  });

  it("never grants an existing user a new database, and never deletes", () => {
    const plan = buildPlan(
      {
        server: "web-1",
        domain: "a.example.com",
        database: [
          { name: "app", user: "app", env: env("APP") },
          { name: "logs", user: "app", env: env("LOGS") },
        ],
      },
      sharedServer({
        databases: [stamped(70, "app"), stamped(72, "old")],
        databaseUsers: [stamped(71, "app"), stamped(73, "old")],
        env: "",
      }),
    );

    expect(plan.changes).toEqual([{ action: "create-database", name: "logs" }]);
    expect(plan.warnings).toEqual([
      "Database user app exists: apply does not give it access to the new database logs.",
    ]);
  });
});

describe("buildPlan with a www redirect", () => {
  const file: SiteFile = { server: "web-1", domain: "example.com", wwwRedirect: "to-www" };
  const primary = (wwwRedirect: string) =>
    domain(456, "example.com", "primary", { www_redirect_type: wwwRedirect });

  it("creates the site with the www redirect", () => {
    const plan = buildPlan({ ...file, type: "php" }, { serverId: "123", sites: [], site: null });
    expect(plan.changes).toEqual([
      {
        action: "create-site",
        name: "example.com",
        settings: expect.objectContaining({ type: "php", www_redirect_type: "to-www" }),
      },
    ]);
    expect(formatPlan(plan)).toBe(
      "+ create site example.com (type: php, www_redirect_type: to-www)",
    );
  });

  it("changes nothing when the primary domain has the www redirect", () => {
    const plan = buildPlan(file, sharedServer({ primaryDomain: primary("to-www") }));
    expect(plan.changes).toEqual([]);
  });

  it("updates the www redirect of the primary domain when it differs", () => {
    const plan = buildPlan(file, sharedServer({ primaryDomain: primary("none") }));
    expect(plan.changes).toEqual([
      { action: "update-www-redirect", id: 456, domain: "example.com", from: "none", to: "to-www" },
    ]);
    expect(formatPlan(plan)).toBe("~ update www redirect of example.com: none → to-www");
  });

  it("does not manage the www redirect when the file has no wwwRedirect", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "example.com" },
      sharedServer({ primaryDomain: primary("from-www") }),
    );
    expect(plan.changes).toEqual([]);
  });
});

describe("buildPlan with wildcard subdomains", () => {
  const file: SiteFile = { server: "web-1", domain: "example.com", wildcards: true };
  const primary = (wildcards: boolean, wwwRedirect = "to-www") =>
    domain(456, "example.com", "primary", {
      allow_wildcard_subdomains: wildcards,
      www_redirect_type: wwwRedirect,
    });

  it("creates the site with wildcard subdomains", () => {
    const plan = buildPlan({ ...file, type: "php" }, { serverId: "123", sites: [], site: null });
    expect(plan.changes).toEqual([
      {
        action: "create-site",
        name: "example.com",
        settings: expect.objectContaining({ type: "php", allow_wildcard_subdomains: true }),
      },
    ]);
    expect(formatPlan(plan)).toBe(
      "+ create site example.com (type: php, allow_wildcard_subdomains: true)",
    );
  });

  it("changes nothing when the primary domain has the same setting", () => {
    const plan = buildPlan(file, sharedServer({ primaryDomain: primary(true) }));
    expect(plan.changes).toEqual([]);
  });

  it("updates the primary domain when it differs, and keeps its www redirect", () => {
    const plan = buildPlan(file, sharedServer({ primaryDomain: primary(false) }));
    expect(plan.changes).toEqual([
      {
        action: "update-wildcards",
        id: 456,
        domain: "example.com",
        from: false,
        to: true,
        wwwRedirect: "to-www",
      },
    ]);
    expect(formatPlan(plan)).toBe("~ update wildcard subdomains of example.com: false → true");
  });

  it("turns wildcard subdomains off, with the www redirect of the file", () => {
    const plan = buildPlan(
      { ...file, wildcards: false, wwwRedirect: "from-www" },
      sharedServer({ primaryDomain: primary(true, "none") }),
    );
    expect(plan.changes).toEqual([
      expect.objectContaining({ action: "update-www-redirect", to: "from-www" }),
      expect.objectContaining({ action: "update-wildcards", to: false, wwwRedirect: "from-www" }),
    ]);
  });

  it("is in sync when an older site has wildcard subdomains on the site, not on the domain", () => {
    // Forge shows the checkbox on, GET site gives wildcards: true, the domain record gives false.
    const plan = buildPlan(
      file,
      sharedServer({
        site: site(456, "example.com", { wildcards: true }),
        primaryDomain: primary(false),
        primaryDomainHasNginx: false,
      }),
    );
    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("never updates the domain of an older site, and says that apply cannot change it", () => {
    const on = buildPlan(
      { ...file, wildcards: false },
      sharedServer({
        site: site(456, "example.com", { wildcards: true }),
        primaryDomain: primary(false),
        primaryDomainHasNginx: false,
      }),
    );
    const off = buildPlan(
      file,
      sharedServer({
        site: site(456, "example.com", { wildcards: false }),
        primaryDomain: primary(false),
        primaryDomainHasNginx: false,
      }),
    );

    expect(on.changes).toEqual([]);
    expect(on.warnings).toEqual([
      "Wildcard subdomains are on on Forge, a setting of the site (created before October 2025): apply cannot change it. Change it in Forge.",
    ]);
    expect(off.changes).toEqual([]);
    expect(off.warnings).toEqual([
      "Wildcard subdomains are off on Forge, a setting of the site (created before October 2025): apply cannot change it. Change it in Forge.",
    ]);
  });

  it("reads the domain of a site created since October 2025", () => {
    const state = (wildcards: boolean) =>
      sharedServer({ primaryDomain: primary(wildcards), primaryDomainHasNginx: true });
    expect(buildPlan(file, state(true)).changes).toEqual([]);
    expect(buildPlan(file, state(false)).changes).toEqual([
      expect.objectContaining({ action: "update-wildcards", from: false, to: true }),
    ]);
  });

  it("does not manage wildcard subdomains when the file has no wildcards", () => {
    const plan = buildPlan(
      { server: "web-1", domain: "example.com" },
      sharedServer({ primaryDomain: primary(true) }),
    );
    expect(plan.changes).toEqual([]);
  });
});

describe("buildPlan with a deploy script", () => {
  const scriptFile: SiteFile = {
    server: "web-1",
    domain: "a.example.com",
    deployScript: "deploy.sh",
    deployScriptContent: "cd $FORGE_SITE_PATH\ngit pull\n",
  };

  it("writes the script once a new site exists", () => {
    const plan = buildPlan(scriptFile, { serverId: "123", sites, site: null, deployScript: null });
    expect(plan.changes.at(-1)).toEqual({ action: "update-deploy-script", diff: null });
    expect(describeChange(plan.changes.at(-1)!)).toBe(
      "~ write deploy script (once the site exists)",
    );
  });

  it("changes nothing when the script matches, after normalization", () => {
    const plan = buildPlan(
      scriptFile,
      sharedServer({ deployScript: "cd $FORGE_SITE_PATH\r\ngit pull" }),
    );
    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("shows the diff from Forge to the file", () => {
    const plan = buildPlan(scriptFile, sharedServer({ deployScript: "cd $FORGE_SITE_PATH\n" }));
    expect(plan.changes).toEqual([
      { action: "update-deploy-script", diff: expect.stringContaining("+git pull") },
    ]);
    expect(describeChange(plan.changes[0])).toMatch(/^~ update deploy script:\n/);
  });

  it("ignores the variables of the deploy script with --check, and compares them in apply", () => {
    const withVariables: SiteFile = {
      ...scriptFile,
      deployScript: { file: "deploy.sh", env: { COMMIT: "{{ CI_COMMIT_SHA }}" } },
    };
    const state = sharedServer({
      deployScript: "export COMMIT='old'\ncd $FORGE_SITE_PATH\ngit pull\n",
    });

    expect(buildPlan(withVariables, state)).toEqual({ changes: [], warnings: [] });
    expect(buildPlan(withVariables, state, { deployVariables: [["COMMIT", "old"]] })).toEqual({
      changes: [],
      warnings: [],
    });
    expect(
      buildPlan(withVariables, state, { deployVariables: [["COMMIT", "new"]] }).changes,
    ).toEqual([
      {
        action: "update-deploy-script",
        diff: expect.stringContaining("+export COMMIT='new'"),
      },
    ]);
  });

  it("does not compare the script when the file has none", () => {
    const plan = buildPlan({ server: "web-1", domain: "a.example.com" }, sharedServer());
    expect(plan.changes).toEqual([]);
  });
});

describe("buildPlan with redirects", () => {
  const redirects: SiteFile["redirects"] = [
    { from: "/a", to: "/new-a", type: "permanent" },
    { from: "/b", to: "/new-b", type: "redirect" },
  ];
  const redirectFile: SiteFile = { server: "web-1", domain: "a.example.com", redirects };

  it("changes nothing when the rules match, in order", () => {
    const plan = buildPlan(
      redirectFile,
      sharedServer({
        redirects: [
          redirect(1, "/a", "/new-a"),
          redirect(2, "/b", "/new-b", { type: "redirect" }),
          redirect(3, "/old", "/x", { status: "removing" }),
        ],
      }),
    );
    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("creates the missing rules in order on a new site, without reorder", () => {
    const plan = buildPlan(
      { ...redirectFile, type: "php" },
      { serverId: "123", sites, site: null, redirects: [] },
    );
    expect(plan.changes.slice(1)).toEqual([
      { action: "create-redirect", from: "/a", to: "/new-a", type: "permanent" },
      { action: "create-redirect", from: "/b", to: "/new-b", type: "redirect" },
    ]);
  });

  it("deletes a changed rule and the undeclared ones, then creates the new rule", () => {
    const plan = buildPlan(
      redirectFile,
      sharedServer({
        redirects: [
          redirect(1, "/a", "/new-a"),
          redirect(2, "/b", "/old-b", { type: "redirect" }),
          redirect(3, "/c", "/new-c"),
        ],
      }),
    );
    expect(plan.changes).toEqual([
      { action: "delete-redirect", id: 2, from: "/b", to: "/old-b", type: "redirect" },
      { action: "delete-redirect", id: 3, from: "/c", to: "/new-c", type: "permanent" },
      { action: "create-redirect", from: "/b", to: "/new-b", type: "redirect" },
    ]);
    expect(plan.changes.map(describeChange)).toEqual([
      "- delete redirect 2: /b → /old-b (redirect)",
      "- delete redirect 3: /c → /new-c (permanent)",
      "+ create redirect /b → /new-b (redirect)",
    ]);
  });

  it("reorders rules that are in another order", () => {
    const plan = buildPlan(
      redirectFile,
      sharedServer({
        redirects: [redirect(2, "/b", "/new-b", { type: "redirect" }), redirect(1, "/a", "/new-a")],
      }),
    );
    expect(plan.changes).toEqual([{ action: "reorder-redirects", order: ["/a", "/b"] }]);
    expect(describeChange(plan.changes[0])).toBe("~ reorder redirects: /a, /b");
  });

  it("reorders when a new rule goes before a rule that stays", () => {
    const plan = buildPlan(
      redirectFile,
      sharedServer({ redirects: [redirect(2, "/b", "/new-b", { type: "redirect" })] }),
    );
    expect(plan.changes).toEqual([
      { action: "create-redirect", from: "/a", to: "/new-a", type: "permanent" },
      { action: "reorder-redirects", order: ["/a", "/b"] },
    ]);
  });

  it("deletes all the rules with []", () => {
    const plan = buildPlan(
      { ...redirectFile, redirects: [] },
      sharedServer({ redirects: [redirect(1, "/a", "/new-a")] }),
    );
    expect(plan.changes).toEqual([
      { action: "delete-redirect", id: 1, from: "/a", to: "/new-a", type: "permanent" },
    ]);
  });
});

describe("buildPlan with security rules", () => {
  const securityFile: SiteFile = {
    server: "web-1",
    domain: "a.example.com",
    securityRules: [
      {
        name: "staging",
        credentials: [
          { username: "client", password: "{{ CLIENT_PASSWORD }}" },
          { username: "team", password: "{{ TEAM_PASSWORD }}" },
        ],
      },
      { name: "admin", path: "/admin", credentials: [{ username: "a", password: "{{ A }}" }] },
    ],
  };

  it("changes nothing when the names and paths match, whatever the credentials", () => {
    const plan = buildPlan(
      securityFile,
      sharedServer({
        securityRules: [securityRule(1, "staging", "/"), securityRule(2, "admin", "/admin")],
      }),
    );
    expect(plan).toEqual({ changes: [], warnings: [] });
  });

  it("creates, updates the path and deletes, and never shows a password", () => {
    const plan = buildPlan(
      securityFile,
      sharedServer({
        securityRules: [
          securityRule(2, "admin", "/backend"),
          securityRule(3, "old"),
          securityRule(4, "gone", null, { status: "removing" }),
        ],
      }),
    );
    expect(plan.changes).toEqual([
      {
        action: "create-security-rule",
        name: "staging",
        path: null,
        usernames: ["client", "team"],
      },
      {
        action: "update-security-rule",
        id: 2,
        name: "admin",
        from: "/backend",
        to: "/admin",
        usernames: ["a"],
      },
      { action: "delete-security-rule", id: 3, name: "old", path: null },
    ]);
    expect(plan.changes.map(describeChange)).toEqual([
      "+ create security rule staging (path: (none), users: client, team)",
      "~ update security rule 2 admin: path /backend → /admin, users: a (passwords from the environment)",
      "- delete security rule 3: old (path: (none))",
    ]);
    expect(JSON.stringify(plan)).not.toContain("PASSWORD");
  });

  it("updates every declared rule with force, to set the credentials again", () => {
    const plan = buildPlan(
      securityFile,
      sharedServer({
        securityRules: [securityRule(1, "staging"), securityRule(2, "admin", "/admin")],
      }),
      { force: true },
    );
    expect(plan.changes.map((change) => change.action)).toEqual([
      "update-security-rule",
      "update-security-rule",
    ]);
  });

  it("deletes all the rules with []", () => {
    const plan = buildPlan(
      { ...securityFile, securityRules: [] },
      sharedServer({ securityRules: [securityRule(1, "staging")] }),
    );
    expect(plan.changes).toEqual([
      { action: "delete-security-rule", id: 1, name: "staging", path: null },
    ]);
  });
});

describe("buildPlan with a certificate", () => {
  const certificateFile: SiteFile = {
    server: "web-1",
    domain: "a.example.com",
    aliases: ["b.example.com", "A.example.com"],
    certificate: "letsencrypt",
  };
  /** The site and its alias are on Forge: only the certificates differ. */
  const onForge = (certificates: RemoteState["certificates"]) =>
    sharedServer({ domains: ["a.example.com", "b.example.com"], certificates });

  it("requests a certificate for each domain that is not on Forge yet", () => {
    const plan = buildPlan(certificateFile, onForge({}));
    expect(plan.changes).toEqual([
      { action: "create-certificate", domain: "a.example.com", type: "letsencrypt" },
      { action: "create-certificate", domain: "b.example.com", type: "letsencrypt" },
    ]);
    expect(describeChange(plan.changes[0])).toBe(
      "+ request letsencrypt certificate for a.example.com",
    );
  });

  it("keeps an active certificate, and warns when it has another type", () => {
    const plan = buildPlan(
      certificateFile,
      onForge({
        "a.example.com": { domainId: 456, certificates: [certificate(1)] },
        "b.example.com": {
          domainId: 45600,
          certificates: [certificate(2, { type: "existing" })],
        },
      }),
    );
    expect(plan).toEqual({
      changes: [],
      warnings: ["Domain b.example.com has an active existing certificate: apply keeps it."],
    });
  });

  it("activates the last installed certificate and waits for one in progress", () => {
    const plan = buildPlan(
      certificateFile,
      onForge({
        "a.example.com": {
          domainId: 456,
          certificates: [
            certificate(3, { active: false }),
            certificate(1, { active: false }),
            certificate(4, { active: false, status: "removing" }),
          ],
        },
        "b.example.com": {
          domainId: 45600,
          certificates: [certificate(5, { active: false, status: "installing" })],
        },
      }),
    );
    expect(plan).toEqual({
      changes: [{ action: "activate-certificate", domain: "a.example.com", domainId: 456, id: 3 }],
      warnings: ["The certificate of b.example.com is installing on Forge."],
    });
    expect(describeChange(plan.changes[0])).toBe("~ activate certificate 3 of a.example.com");
  });

  it("requests a failed certificate again only with force", () => {
    const state = onForge({
      "a.example.com": {
        domainId: 456,
        certificates: [certificate(1, { active: false, status: "failed" })],
      },
      "b.example.com": { domainId: 45600, certificates: [certificate(2)] },
    });

    expect(buildPlan(certificateFile, state)).toEqual({
      changes: [],
      warnings: [
        "The certificate of a.example.com failed on Forge: check that the DNS of a.example.com points to the server, then run apply with --force to request it again.",
      ],
    });
    expect(buildPlan(certificateFile, state, { force: true }).changes).toEqual([
      { action: "create-certificate", domain: "a.example.com", type: "letsencrypt" },
    ]);
  });

  it("requests a certificate when the domain has only certificates of another type", () => {
    const plan = buildPlan(
      { ...certificateFile, aliases: [] },
      onForge({
        "a.example.com": {
          domainId: 456,
          certificates: [certificate(1, { type: "csr", active: false })],
        },
      }),
    );
    expect(plan.changes).toEqual([
      { action: "create-certificate", domain: "a.example.com", type: "letsencrypt" },
    ]);
  });
});
