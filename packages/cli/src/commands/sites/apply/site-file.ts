/**
 * The site file of `forge sites apply`: a JSON file that declares one Forge site.
 * A key that is absent is not managed; only `server` and `domain` are required.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { WWW_REDIRECT_TYPES } from "@studiometa/forge-api";
import * as v from "valibot";

import { ValidationError } from "../../../errors.ts";
import { assertCommandTemplate } from "./command-template.ts";
import { deployScriptPath } from "./deploy-script.ts";
import { assertNginxTemplate } from "./nginx.ts";
import { templateVariables } from "./template.ts";
import { MAX_WORKER_NAME_LENGTH, nameKey } from "./worker-names.ts";

/** URL of the JSON Schema of the site file, published with the package. */
export const SITE_FILE_SCHEMA_URL =
  "https://unpkg.com/@studiometa/forge-cli/schemas/site.schema.json";

const text = v.pipe(v.string(), v.trim(), v.nonEmpty());

/** A server name (exact match) or ID. */
export const serverRef = v.union([text, v.pipe(v.number(), v.integer(), v.minValue(1))]);

export const SITE_TYPES = [
  "laravel",
  "symfony",
  "statamic",
  "wordpress",
  "phpmyadmin",
  "php",
  "nextjs",
  "nuxtjs",
  "static-html",
  "other",
  "custom",
] as const;

export const SOURCE_CONTROL_PROVIDERS = [
  "github",
  "gitlab",
  "bitbucket",
  "gitlab-custom",
  "custom",
] as const;

export const SCHEDULE_FREQUENCIES = [
  "minutely",
  "hourly",
  "nightly",
  "weekly",
  "monthly",
  "reboot",
  "custom",
] as const;

/** The Forge rule for the name of an isolated user, without the users of every server. */
const isolatedUser = v.pipe(
  v.string(),
  v.regex(
    /^[a-z][-a-z0-9_]*$/,
    "must start with a lowercase letter, then lowercase letters, digits, - or _",
  ),
  v.maxLength(32, "must have at most 32 characters"),
  v.check((name) => name !== "forge" && name !== "root", "must not be forge or root"),
);

export const WorkerSchema = v.strictObject({
  name: v.optional(
    v.pipe(
      v.string(),
      v.trim(),
      v.nonEmpty("must not be empty"),
      v.maxLength(MAX_WORKER_NAME_LENGTH, `must have at most ${MAX_WORKER_NAME_LENGTH} characters`),
    ),
  ),
  command: text,
  processes: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1)), 1),
  directory: v.optional(text),
});

/** Workers: Forge refuses two background processes with the same name on a server. */
export const WorkerListSchema = v.pipe(
  v.array(WorkerSchema),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const seen = new Map<string, number>();
    for (const [index, { name }] of dataset.value.entries()) {
      if (name === undefined) continue;
      const other = seen.get(nameKey(name));
      if (other !== undefined) {
        addIssue({ message: `workers[${index}] has the name ${name}, like workers[${other}]` });
      }
      seen.set(nameKey(name), index);
    }
  }),
);

export const ScheduledJobSchema = v.pipe(
  v.strictObject({
    command: text,
    frequency: v.picklist(SCHEDULE_FREQUENCIES),
    cron: v.optional(text),
  }),
  v.check(
    (job) => (job.frequency === "custom") === (job.cron !== undefined),
    "cron is required with the custom frequency, and only with it",
  ),
);

/** The certificates that apply can create for the domains of a site. */
export const CERTIFICATE_TYPES = ["letsencrypt"] as const;

/** `redirect` answers 302, `permanent` 301. */
export const REDIRECT_TYPES = ["redirect", "permanent"] as const;

export const RedirectSchema = v.strictObject({
  from: text,
  to: text,
  type: v.picklist(REDIRECT_TYPES),
});

/** Redirect rules in their order: Nginx uses the first rule that matches. */
export const RedirectListSchema = v.pipe(
  v.array(RedirectSchema),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const seen = new Map<string, number>();
    for (const [index, rule] of dataset.value.entries()) {
      const other = seen.get(rule.from);
      if (other !== undefined) {
        addIssue({
          message: `redirects[${index}] redirects ${rule.from} again, like redirects[${other}]`,
        });
      }
      seen.set(rule.from, index);
    }
  }),
);

/**
 * A password of a security rule: a template whose variables are environment variables of the
 * shell that runs apply, e.g. `{{ BASIC_AUTH_PASSWORD }}`, so the password stays out of the file.
 */
const passwordTemplate = v.pipe(
  text,
  v.check(
    (password) => templateVariables(password).length > 0,
    "password must use an environment variable, e.g. {{ BASIC_AUTH_PASSWORD }}",
  ),
  v.check(
    (password) =>
      templateVariables(password).every((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)),
    "password has a variable that is not an environment variable name",
  ),
);

export const SecurityRuleSchema = v.strictObject({
  name: text,
  path: v.optional(text),
  credentials: v.pipe(
    v.array(
      v.strictObject({
        username: v.pipe(text, v.maxLength(50)),
        password: passwordTemplate,
      }),
    ),
    v.minLength(1),
    v.check(
      (credentials) =>
        new Set(credentials.map((item) => item.username)).size === credentials.length,
      "two credentials have the same username",
    ),
  ),
});

/** Security rules (HTTP basic authentication), each with its own name. */
export const SecurityRuleListSchema = v.pipe(
  v.array(SecurityRuleSchema),
  v.check(
    (rules) => new Set(rules.map((rule) => rule.name)).size === rules.length,
    "two security rules have the same name",
  ),
);

const envName = v.pipe(
  v.string(),
  v.regex(/^[A-Za-z_][A-Za-z0-9_]*$/, "invalid .env variable name"),
);

/**
 * The deploy script: a file, or a file and the variables that apply writes at its top. A value
 * uses environment variables of the shell, e.g. `{{ CI_COMMIT_SHA }}`.
 */
export const DeployScriptSchema = v.union([
  text,
  v.strictObject({
    file: text,
    env: v.optional(
      v.record(
        envName,
        v.pipe(
          v.string(),
          v.check(
            (value) =>
              templateVariables(value).every((name) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(name)),
            "a deploy script variable uses a variable that is not an environment variable name",
          ),
        ),
      ),
    ),
  }),
]);

/** The .env keys that a new database user gets. Default: the Laravel names. */
export const DatabaseEnvSchema = v.pipe(
  v.strictObject({
    name: v.optional(envName),
    user: v.optional(envName),
    password: v.optional(envName),
  }),
  v.check(
    (env) =>
      new Set([env.name ?? "DB_DATABASE", env.user ?? "DB_USERNAME", env.password ?? "DB_PASSWORD"])
        .size === 3,
    "the .env keys of the database must be different",
  ),
);

/** A database and its user, created when missing. */
export const DatabaseSchema = v.strictObject({
  name: text,
  user: text,
  env: v.optional(DatabaseEnvSchema),
});

/**
 * Several databases: each one names its .env keys, and two databases never write the same key
 * or declare the same database.
 */
export const DatabaseListSchema = v.pipe(
  v.array(DatabaseSchema),
  v.minLength(1),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed || dataset.value.length < 2) return;
    const names = new Map<string, number>();
    const keys = new Map<string, number>();
    for (const [index, database] of dataset.value.entries()) {
      if (!database.env?.name || !database.env.user || !database.env.password) {
        addIssue({
          message: `database[${index}].env must set name, user and password when the site file declares several databases`,
        });
        continue;
      }
      const other = names.get(database.name);
      if (other !== undefined) {
        addIssue({ message: `database[${index}] declares database ${database.name} again` });
      }
      names.set(database.name, index);
      for (const key of [database.env.name, database.env.user, database.env.password]) {
        const owner = keys.get(key);
        if (owner !== undefined && owner !== index) {
          addIssue({
            message: `database[${index}].env writes the .env key ${key}, like database[${owner}]`,
          });
        }
        keys.set(key, index);
      }
    }
  }),
);

export const SiteFileSchema = v.strictObject({
  $schema: v.optional(v.string()),
  server: serverRef,
  domain: text,
  aliases: v.optional(v.array(text)),
  wwwRedirect: v.optional(v.picklist(WWW_REDIRECT_TYPES)),
  wildcards: v.optional(v.boolean()),
  type: v.optional(v.picklist(SITE_TYPES)),
  isolatedUser: v.optional(isolatedUser),
  php: v.optional(v.pipe(v.string(), v.regex(/^php\d+$/, "php must look like php83"))),
  webDirectory: v.optional(text),
  repository: v.optional(
    v.strictObject({
      provider: v.picklist(SOURCE_CONTROL_PROVIDERS),
      url: text,
      branch: v.optional(text),
    }),
  ),
  // One database, or several: the issues name the keys of the shape that the file uses.
  database: v.optional(
    v.lazy((input) => (Array.isArray(input) ? DatabaseListSchema : DatabaseSchema)),
  ),
  env: v.optional(v.record(envName, v.union([v.string(), v.number(), v.boolean()]))),
  nginx: v.optional(text),
  deployScript: v.optional(DeployScriptSchema),
  redirects: v.optional(RedirectListSchema),
  securityRules: v.optional(SecurityRuleListSchema),
  certificate: v.optional(v.picklist(CERTIFICATE_TYPES)),
  pushToDeploy: v.optional(v.boolean()),
  deploymentRetention: v.optional(v.pipe(v.number(), v.integer(), v.minValue(1), v.maxValue(100))),
  workers: v.optional(WorkerListSchema),
  schedule: v.optional(v.array(ScheduledJobSchema)),
});

export type SiteFileData = v.InferOutput<typeof SiteFileSchema>;

/** A site file with the content of its Nginx file and of its deploy script, when it declares them. */
export type SiteFile = SiteFileData & { nginxTemplate?: string; deployScriptContent?: string };
export type WorkerDeclaration = v.InferOutput<typeof WorkerSchema>;
export type ScheduledJobDeclaration = v.InferOutput<typeof ScheduledJobSchema>;
export type DatabaseDeclaration = v.InferOutput<typeof DatabaseSchema>;
export type RedirectDeclaration = v.InferOutput<typeof RedirectSchema>;
export type SecurityRuleDeclaration = v.InferOutput<typeof SecurityRuleSchema>;

/** The databases of a site file, one or several, in the order of the file. */
export function siteDatabases(file: Pick<SiteFileData, "database">): DatabaseDeclaration[] {
  if (!file.database) return [];
  return Array.isArray(file.database) ? file.database : [file.database];
}

/**
 * Validate parsed JSON as a site file. Throws a ValidationError that lists every issue.
 */
export function parseSiteFile(data: unknown, source = "site file"): SiteFileData {
  const result = v.safeParse(SiteFileSchema, data);
  if (!result.success) {
    const issues = result.issues.map((issue) => {
      const path = v.getDotPath(issue);
      return `${path ?? "(root)"}: ${issue.message}`;
    });
    throw new ValidationError(`Invalid ${source}`, "file", issues);
  }
  const file = result.output;
  for (const [index, worker] of (file.workers ?? []).entries()) {
    assertCommandTemplate(worker.command, `workers[${index}].command of ${source}`, "workers");
    if (worker.directory) {
      assertCommandTemplate(
        worker.directory,
        `workers[${index}].directory of ${source}`,
        "workers",
      );
    }
  }
  for (const [index, job] of (file.schedule ?? []).entries()) {
    assertCommandTemplate(job.command, `schedule[${index}].command of ${source}`, "schedule");
  }
  return file;
}

/**
 * Read and validate a site file from disk, with its Nginx file and its deploy script: a relative
 * path is read against the folder of the site file.
 */
export function readSiteFile(path: string): SiteFile {
  let content: string;
  try {
    content = readFileSync(path, "utf8");
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ValidationError(`Cannot read site file ${path}: ${reason}`, "file");
  }

  let data: unknown;
  try {
    data = JSON.parse(content);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new ValidationError(`Site file ${path} is not valid JSON: ${reason}`, "file");
  }

  const file: SiteFile = parseSiteFile(data, `site file ${path}`);
  if (file.nginx) {
    const nginxPath = resolve(dirname(path), file.nginx);
    try {
      file.nginxTemplate = readFileSync(nginxPath, "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ValidationError(`Cannot read Nginx file ${nginxPath}: ${reason}`, "nginx");
    }
    assertNginxTemplate(file.nginxTemplate, nginxPath);
  }
  const deployScript = deployScriptPath(file);
  if (deployScript) {
    const scriptPath = resolve(dirname(path), deployScript);
    try {
      file.deployScriptContent = readFileSync(scriptPath, "utf8");
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      throw new ValidationError(
        `Cannot read deploy script ${scriptPath}: ${reason}`,
        "deployScript",
      );
    }
  }
  return file;
}
