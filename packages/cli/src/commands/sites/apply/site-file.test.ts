import { resolve } from "node:path";

import * as v from "valibot";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return { ...actual, readFileSync: vi.fn() };
});

import { readFileSync } from "node:fs";

import { ValidationError } from "../../../errors.ts";
import {
  SITE_FILE_SCHEMA_URL,
  DatabaseEnvSchema,
  DatabaseSchema,
  DeployScriptSchema,
  RedirectSchema,
  SecurityRuleSchema,
  SiteFileSchema,
  ScheduledJobSchema,
  WorkerSchema,
  parseSiteFile,
  readSiteFile,
  siteDatabases,
} from "./site-file.ts";
import { MAX_WORKER_NAME_LENGTH } from "./worker-names.ts";

const example = {
  $schema: SITE_FILE_SCHEMA_URL,
  server: "web-1",
  domain: "www.example.com",
  aliases: ["example.com"],
  wwwRedirect: "none",
  type: "php",
  php: "php83",
  webDirectory: "/public",
  repository: {
    provider: "custom",
    url: "https://git.example.com/group/project.git",
    branch: "main",
  },
  database: { name: "example", user: "example" },
  env: { APP_ENV: "production", APP_DEBUG: false, WORKERS: 2 },
  workers: [{ command: "php artisan queue:work database --queue=default", processes: 4 }],
  schedule: [{ command: "php artisan schedule:run", frequency: "minutely" }],
};

function issues(data: unknown): string[] {
  try {
    parseSiteFile(data);
    return [];
  } catch (error) {
    return (error as ValidationError).hints ?? [];
  }
}

describe("parseSiteFile", () => {
  it("accepts a full site file", () => {
    expect(parseSiteFile(example)).toMatchObject({ server: "web-1", domain: "www.example.com" });
  });

  it("accepts the minimal site file and a numeric server", () => {
    expect(parseSiteFile({ server: 123, domain: "www.example.com" })).toEqual({
      server: 123,
      domain: "www.example.com",
    });
  });

  it("accepts each www redirect and refuses another value", () => {
    for (const wwwRedirect of ["to-www", "from-www", "none"]) {
      expect(parseSiteFile({ server: 1, domain: "example.com", wwwRedirect }).wwwRedirect).toBe(
        wwwRedirect,
      );
    }
    expect(issues({ server: 1, domain: "example.com", wwwRedirect: "www" })).toEqual([
      expect.stringMatching(/^wwwRedirect: /),
    ]);
  });

  it("accepts wildcards as a boolean only", () => {
    expect(parseSiteFile({ server: 1, domain: "example.com", wildcards: true }).wildcards).toBe(
      true,
    );
    expect(issues({ server: 1, domain: "example.com", wildcards: "yes" })).toEqual([
      expect.stringMatching(/^wildcards: /),
    ]);
  });

  it("accepts an isolated user that Forge accepts, and refuses another name", () => {
    for (const isolatedUser of ["app", "my-app_2", "a".repeat(32)]) {
      expect(parseSiteFile({ server: 1, domain: "example.com", isolatedUser }).isolatedUser).toBe(
        isolatedUser,
      );
    }
    for (const isolatedUser of [
      "",
      "2app",
      "My-app",
      "my.app",
      "app\n",
      "a".repeat(33),
      "forge",
      "root",
      true,
    ]) {
      expect(issues({ server: 1, domain: "example.com", isolatedUser })).toEqual([
        expect.stringMatching(/^isolatedUser: /),
      ]);
    }
  });

  it("defaults the number of processes of a worker to 1", () => {
    const file = parseSiteFile({ ...example, workers: [{ command: "php artisan horizon" }] });
    expect(file.workers).toEqual([{ command: "php artisan horizon", processes: 1 }]);
  });

  it("refuses the loadBalancer key: forge load-balancer apply manages load balancers", () => {
    expect(
      issues({ server: 1, domain: "a.example.com", loadBalancer: { server: "lb-1" } }),
    ).toHaveLength(1);
  });

  it("keeps an empty list of workers, which differs from no list", () => {
    expect(parseSiteFile({ server: 1, domain: "a.example.com", workers: [] }).workers).toEqual([]);
    expect(parseSiteFile({ server: 1, domain: "a.example.com" }).workers).toBeUndefined();
  });

  it("lists every issue with its path", () => {
    expect(
      issues({
        server: "",
        domain: "www.example.com",
        php: "8.3",
        unknown: true,
        env: { "BAD-NAME": "x" },
        workers: [{ command: "x", processes: 0 }],
        schedule: [{ command: "x", frequency: "custom" }],
      }),
    ).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^server: /),
        expect.stringMatching(/^php: php must look like php83/),
        expect.stringMatching(/^unknown: /),
        expect.stringMatching(/^env\.BAD-NAME: invalid \.env variable name/),
        expect.stringMatching(/^workers\.0\.processes: /),
        expect.stringMatching(/^schedule\.0: cron is required/),
      ]),
    );
  });

  it("refuses a cron without the custom frequency", () => {
    expect(
      issues({ ...example, schedule: [{ command: "x", frequency: "hourly", cron: "* * * * *" }] }),
    ).toEqual(["schedule.0: cron is required with the custom frequency, and only with it"]);
  });

  it("accepts .env keys for the database, each one optional", () => {
    const database = {
      name: "example",
      user: "example",
      env: { name: "DB_NAME", password: "DB_PASS" },
    };
    expect(parseSiteFile({ ...example, database }).database).toEqual(database);
  });

  it("refuses invalid or identical .env keys for the database", () => {
    const database = { name: "example", user: "example" };
    expect(issues({ ...example, database: { ...database, env: { name: "DB-NAME" } } })).toEqual([
      "database.env.name: invalid .env variable name",
    ]);
    expect(issues({ ...example, database: { ...database, env: { user: "DB_PASSWORD" } } })).toEqual(
      ["database.env: the .env keys of the database must be different"],
    );
    expect(issues({ ...example, database: { ...database, env: { host: "DB_HOST" } } })).toEqual([
      expect.stringMatching(/^database\.env\.host: /),
    ]);
  });

  it("accepts several databases that name their .env keys", () => {
    const database = [
      {
        name: "app",
        user: "app",
        env: { name: "DB_DATABASE", user: "DB_USERNAME", password: "DB_PASSWORD" },
      },
      {
        name: "logs",
        user: "app",
        env: { name: "LOGS_DATABASE", user: "LOGS_USERNAME", password: "LOGS_PASSWORD" },
      },
    ];
    expect(parseSiteFile({ ...example, database }).database).toEqual(database);
    expect(siteDatabases({ database })).toEqual(database);
    expect(siteDatabases({ database: database[0] })).toEqual([database[0]]);
    expect(siteDatabases({})).toEqual([]);
  });

  it("refuses several databases without .env keys, with the same key or the same database", () => {
    const env = (prefix: string) => ({
      name: `${prefix}_DATABASE`,
      user: `${prefix}_USERNAME`,
      password: `${prefix}_PASSWORD`,
    });
    expect(
      issues({
        ...example,
        database: [
          { name: "app", user: "app" },
          { name: "logs", user: "app", env: { name: "LOGS_DATABASE" } },
        ],
      }),
    ).toEqual([
      "database: database[0].env must set name, user and password when the site file declares several databases",
      "database: database[1].env must set name, user and password when the site file declares several databases",
    ]);
    expect(
      issues({
        ...example,
        database: [
          { name: "app", user: "app", env: env("APP") },
          { name: "logs", user: "app", env: { ...env("LOGS"), password: "APP_PASSWORD" } },
        ],
      }),
    ).toEqual(["database: database[1].env writes the .env key APP_PASSWORD, like database[0]"]);
    expect(
      issues({
        ...example,
        database: [
          { name: "app", user: "app", env: env("APP") },
          { name: "app", user: "other", env: env("OTHER") },
        ],
      }),
    ).toEqual(["database: database[1] declares database app again"]);
    expect(issues({ ...example, database: [] })).toEqual([expect.stringMatching(/^database: /)]);
  });

  it("exits with a validation error on several databases without .env keys", () => {
    expect(() =>
      parseSiteFile(
        {
          server: 1,
          domain: "example.com",
          database: [
            { name: "a", user: "a" },
            { name: "b", user: "b" },
          ],
        },
        "site file x.json",
      ),
    ).toThrow(ValidationError);
  });

  it("names the root when the file is not an object", () => {
    expect(issues("site")).toEqual([expect.stringMatching(/^\(root\): /)]);
  });
});

describe("readSiteFile", () => {
  beforeEach(() => {
    vi.mocked(readFileSync).mockReset();
  });

  it("reads and validates a file", () => {
    vi.mocked(readFileSync).mockReturnValue(JSON.stringify(example));
    expect(readSiteFile("config/forge/production/site.json").domain).toBe("www.example.com");
    expect(readFileSync).toHaveBeenCalledWith("config/forge/production/site.json", "utf8");
  });

  it("reports a missing file", () => {
    vi.mocked(readFileSync).mockImplementation(() => {
      throw new Error("ENOENT");
    });
    expect(() => readSiteFile("site.json")).toThrow("Cannot read site file site.json: ENOENT");
  });

  it("reports invalid JSON", () => {
    vi.mocked(readFileSync).mockReturnValue("{");
    expect(() => readSiteFile("site.json")).toThrow(/is not valid JSON/);
  });

  it("reads the Nginx file next to the site file", () => {
    vi.mocked(readFileSync).mockImplementation((path) =>
      String(path).endsWith("site.json")
        ? JSON.stringify({ ...example, nginx: "nginx.conf" })
        : "root {{ PATH }};\n",
    );
    const file = readSiteFile("config/forge/production/site.json");
    expect(file.nginx).toBe("nginx.conf");
    expect(file.nginxTemplate).toBe("root {{ PATH }};\n");
    expect(readFileSync).toHaveBeenLastCalledWith(
      resolve("config/forge/production/nginx.conf"),
      "utf8",
    );
  });

  it("reads the deploy script next to the site file", () => {
    vi.mocked(readFileSync).mockImplementation((path) =>
      String(path).endsWith("site.json")
        ? JSON.stringify({ ...example, deployScript: "deploy.sh" })
        : "git pull\n",
    );
    const file = readSiteFile("config/forge/production/site.json");
    expect(file.deployScriptContent).toBe("git pull\n");
    expect(readFileSync).toHaveBeenLastCalledWith(
      resolve("config/forge/production/deploy.sh"),
      "utf8",
    );
  });

  it("reads the file of a deploy script with variables", () => {
    vi.mocked(readFileSync).mockImplementation((path) =>
      String(path).endsWith("site.json")
        ? JSON.stringify({
            ...example,
            deployScript: { file: "../deploy.sh", env: { COMMIT: "{{ CI_COMMIT_SHA }}" } },
          })
        : "git pull\n",
    );
    expect(readSiteFile("config/forge/production/site.json").deployScriptContent).toBe(
      "git pull\n",
    );
    expect(readFileSync).toHaveBeenLastCalledWith(resolve("config/forge/deploy.sh"), "utf8");
  });

  it("refuses a deploy script variable that is not an environment variable", () => {
    const parse = (env: unknown) => () =>
      parseSiteFile({ ...example, deployScript: { file: "deploy.sh", env } });
    expect(parse({ COMMIT: "{{ ci-sha }}" })).toThrow(ValidationError);
    expect(parse({ "not-a-name": "x" })).toThrow(ValidationError);
    expect(parse({ STAGE: "production", COMMIT: "{{ CI_COMMIT_SHA }}" })).not.toThrow();
  });

  it("reports a missing deploy script", () => {
    vi.mocked(readFileSync).mockImplementation((path) => {
      if (String(path).endsWith("site.json"))
        return JSON.stringify({ ...example, deployScript: "deploy.sh" });
      throw new Error("ENOENT");
    });
    expect(() => readSiteFile("site.json")).toThrow(
      `Cannot read deploy script ${resolve("deploy.sh")}: ENOENT`,
    );
  });

  it("reports a missing Nginx file", () => {
    vi.mocked(readFileSync).mockImplementation((path) => {
      if (String(path).endsWith("site.json"))
        return JSON.stringify({ ...example, nginx: "x.conf" });
      throw new Error("ENOENT");
    });
    expect(() => readSiteFile("site.json")).toThrow(
      `Cannot read Nginx file ${resolve("x.conf")}: ENOENT`,
    );
  });

  it("refuses an unknown variable in the Nginx file", () => {
    vi.mocked(readFileSync).mockImplementation((path) =>
      String(path).endsWith("site.json")
        ? JSON.stringify({ ...example, nginx: "/etc/forge/nginx.conf" })
        : "root {{ WEB_ROOT }};",
    );
    expect(() => readSiteFile("site.json")).toThrow(
      "Nginx file /etc/forge/nginx.conf has unknown variables: {{WEB_ROOT}}",
    );
  });

  it("refuses an unknown variable in a command or a worker directory", () => {
    const file = (data: object) => () => parseSiteFile({ ...example, ...data }, "site file x.json");
    expect(
      file({ schedule: [{ command: "{{ FORGE_PHP }} {{ SITE_PATH }}/x", frequency: "hourly" }] }),
    ).toThrow("schedule[0].command of site file x.json has unknown variables: {{SITE_PATH}}");
    expect(file({ workers: [{ command: "x", directory: "{{ PATH }}" }] })).toThrow(
      "workers[0].directory of site file x.json has unknown variables: {{PATH}}",
    );
    expect(file({ workers: [{ command: "{{ FORGE_DEPLOY_COMMIT }}" }] })).toThrow(ValidationError);
    expect(
      file({
        workers: [{ command: "$FORGE_PHP {{ FORGE_PHP }}", directory: "{{ FORGE_SITE_PATH }}" }],
        schedule: [{ command: "echo ${HOME} $(date)", frequency: "hourly" }],
      }),
    ).not.toThrow();
  });

  it("refuses two redirects with the same from", () => {
    expect(() =>
      parseSiteFile({
        ...example,
        redirects: [
          { from: "/a", to: "/b", type: "permanent" },
          { from: "/a", to: "/c", type: "redirect" },
        ],
      }),
    ).toThrow(ValidationError);
    expect(
      parseSiteFile({ ...example, redirects: [{ from: "/a", to: "/b", type: "permanent" }] })
        .redirects,
    ).toEqual([{ from: "/a", to: "/b", type: "permanent" }]);
  });

  it("needs environment variables in the passwords of security rules", () => {
    const rule = (password: string, username = "u") => ({
      name: "staging",
      credentials: [{ username, password }],
    });
    const parse = (securityRules: unknown) => () => parseSiteFile({ ...example, securityRules });

    expect(parse([rule("secret")])).toThrow(ValidationError);
    expect(parse([rule("{{ not-a-name }}")])).toThrow(ValidationError);
    expect(parse([rule("{{ A }}"), rule("{{ B }}")])).toThrow(ValidationError);
    expect(parse([{ name: "x", credentials: [] }])).toThrow(ValidationError);
    expect(
      parse([
        {
          name: "x",
          credentials: [
            { username: "u", password: "{{ A }}" },
            { username: "u", password: "{{ B }}" },
          ],
        },
      ]),
    ).toThrow(ValidationError);
    expect(parse([rule("{{ BASIC_AUTH_PASSWORD }}")])).not.toThrow();
  });

  it("names the file in validation errors", () => {
    vi.mocked(readFileSync).mockReturnValue("{}");
    expect(() => readSiteFile("site.json")).toThrow("Invalid site file site.json");
  });
});

const actualFs = await vi.importActual<typeof import("node:fs")>("node:fs");

describe("site.schema.json", () => {
  const schema = JSON.parse(
    actualFs.readFileSync(
      resolve(import.meta.dirname, "../../../../schemas/site.schema.json"),
      "utf8",
    ),
  );

  function keys(
    object:
      | v.ObjectSchema<v.ObjectEntries, undefined>
      | v.StrictObjectSchema<v.ObjectEntries, undefined>,
  ) {
    return Object.keys(object.entries).toSorted();
  }

  it("is published at the URL of $schema", () => {
    expect(schema.$id).toBe(SITE_FILE_SCHEMA_URL);
  });

  it("has the keys of the valibot schema", () => {
    expect(Object.keys(schema.properties).toSorted()).toEqual(keys(SiteFileSchema));
    expect(Object.keys(schema.properties.workers.items.properties).toSorted()).toEqual(
      keys(WorkerSchema),
    );
    expect(Object.keys(schema.properties.schedule.items.properties).toSorted()).toEqual(
      keys(ScheduledJobSchema.pipe[0]),
    );
    expect(Object.keys(schema.properties.repository.properties).toSorted()).toEqual(
      keys(SiteFileSchema.entries.repository.wrapped),
    );
    expect(Object.keys(schema.$defs.database.properties).toSorted()).toEqual(keys(DatabaseSchema));
    expect(Object.keys(schema.properties.deployScript.oneOf[1].properties).toSorted()).toEqual(
      keys(DeployScriptSchema.options[1]),
    );
    expect(Object.keys(schema.properties.redirects.items.properties).toSorted()).toEqual(
      keys(RedirectSchema),
    );
    expect(Object.keys(schema.properties.securityRules.items.properties).toSorted()).toEqual(
      keys(SecurityRuleSchema),
    );
    expect(Object.keys(schema.$defs.database.properties.env.properties).toSorted()).toEqual(
      keys(DatabaseEnvSchema.pipe[0]),
    );
  });

  it("requires every .env key of each database when there are several", () => {
    const list = schema.properties.database.oneOf[1];
    expect(list.if).toEqual({ minItems: 2 });
    expect(list.then.items.required).toEqual(["env"]);
    expect(list.then.items.properties.env.required.toSorted()).toEqual(
      keys(DatabaseEnvSchema.pipe[0]),
    );
  });

  it("has the same rules for the isolated user as the valibot schema", () => {
    const [, regex, maxLength] = SiteFileSchema.entries.isolatedUser.wrapped.pipe;
    expect(schema.properties.isolatedUser).toMatchObject({
      pattern: regex.requirement.source,
      maxLength: maxLength.requirement,
      not: { enum: ["forge", "root"] },
    });
  });

  it("has the same limit for the name of a worker as the valibot schema", () => {
    expect(schema.properties.workers.items.properties.name).toMatchObject({
      minLength: 1,
      maxLength: MAX_WORKER_NAME_LENGTH,
    });
  });

  it("has the same enums as the valibot schema", () => {
    expect(schema.properties.type.enum).toEqual(SiteFileSchema.entries.type.wrapped.options);
    expect(schema.properties.wwwRedirect.enum).toEqual(
      SiteFileSchema.entries.wwwRedirect.wrapped.options,
    );
    expect(schema.properties.repository.properties.provider.enum).toEqual(
      SiteFileSchema.entries.repository.wrapped.entries.provider.options,
    );
    expect(schema.properties.certificate.enum).toEqual(
      SiteFileSchema.entries.certificate.wrapped.options,
    );
    expect(schema.properties.redirects.items.properties.type.enum).toEqual(
      RedirectSchema.entries.type.options,
    );
    expect(schema.properties.schedule.items.properties.frequency.enum).toEqual(
      ScheduledJobSchema.pipe[0].entries.frequency.options,
    );
  });
});

describe("skills/forge-site-files/SKILL.md", () => {
  const skill = actualFs.readFileSync(
    resolve(import.meta.dirname, "../../../../skills/forge-site-files/SKILL.md"),
    "utf8",
  );

  it("names every key of the site file", () => {
    const missing = Object.keys(SiteFileSchema.entries).filter(
      (key) => key !== "$schema" && !skill.includes(`\`${key}\``) && !skill.includes(`"${key}"`),
    );
    expect(missing).toEqual([]);
  });
});
