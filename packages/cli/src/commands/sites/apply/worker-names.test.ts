import { ForgeApiError } from "@studiometa/forge-api";
import { describe, expect, it, vi } from "vitest";

import type { SiteFile } from "./site-file.ts";

import { applySiteFile, readRemoteState } from "./apply.ts";
import { type Change, buildPlan, describeChange } from "./plan.ts";
import { parseSiteFile } from "./site-file.ts";
import { daemon, fakeForge, site } from "./test-fixtures.ts";
import { indexedName, refusedName, workerNamer } from "./worker-names.ts";

const A = "/home/forge/a.example.com";
const URL = "/orgs/org/servers/123/background-processes";

function siteFile(...workers: Array<{ command: string; name?: string }>): SiteFile {
  return parseSiteFile({ server: 123, domain: "a.example.com", workers });
}

function forge(initial: Parameters<typeof fakeForge>[0] = {}) {
  return fakeForge({ sites: [site(456, "a.example.com"), site(457, "b.example.com")], ...initial });
}

type Forge = ReturnType<typeof fakeForge>;

/** Names on Forge, by command. */
function names({ state }: Forge): Record<string, string> {
  return Object.fromEntries(
    state.daemons.map((item) => [item.command, state.daemonNames[item.id] ?? "(unknown)"]),
  );
}

function writes({ calls }: Forge): string[] {
  return calls.filter(([method]) => method !== "GET").map(([method, url]) => `${method} ${url}`);
}

async function check(file: SiteFile, { ctx }: Forge): Promise<Change[]> {
  return buildPlan(file, await readRemoteState(file, "123", ctx)).changes;
}

function refusal(body: unknown, message = "Refused", status = 422): ForgeApiError {
  return new ForgeApiError({ status, message, url: URL, body });
}

describe("default worker names", () => {
  it("replaces a worker whose long command changes only after 255 characters", async () => {
    const long = `php artisan queue:work --queue=${"a".repeat(300)}`;
    const old = `${long} --tries=1`;
    const api = forge({ daemons: [daemon(1, old, A)], daemonNames: { 1: old.slice(0, 255) } });
    const file = siteFile({ command: `${long} --tries=2` });

    await applySiteFile(file, "123", api.ctx);

    expect(writes(api)).toEqual([`POST ${URL}`, `DELETE ${URL}/1`]);
    expect(names(api)).toEqual({ [`${long} --tries=2`]: "a.example.com-1" });
    expect(await check(file, api)).toEqual([]);
  });

  it("does not touch the workers that have a name from their command", async () => {
    const api = forge({
      daemons: [daemon(1, "php artisan horizon", A)],
      daemonNames: { 1: "php artisan horizon" },
    });
    const file = siteFile({ command: "php artisan horizon" });

    expect(await check(file, api)).toEqual([]);
    await applySiteFile(file, "123", api.ctx);
    expect(writes(api)).toEqual([]);
  });

  it("takes the next free index: the old worker runs until the new one exists", async () => {
    const api = forge();
    const run = (command: string) => applySiteFile(siteFile({ command }), "123", api.ctx);

    await run("node one.js");
    expect(names(api)).toEqual({ "node one.js": "a.example.com-1" });
    await run("node two.js");
    expect(names(api)).toEqual({ "node two.js": "a.example.com-2" });
    expect(writes(api).slice(-3)).toEqual([`POST ${URL}`, `POST ${URL}`, `DELETE ${URL}/90`]);
    await run("node three.js");
    expect(names(api)).toEqual({ "node three.js": "a.example.com-1" });
  });

  it("skips the names of the daemons of other sites, and of the same run", async () => {
    const api = forge({
      daemons: [daemon(1, "node b.js", "/home/forge/b.example.com"), daemon(2, "x", null)],
      daemonNames: { 1: "a.example.com-1", 2: "a.example.com-3" },
    });
    await applySiteFile(
      siteFile(
        { command: "node one.js" },
        { command: "node two.js", name: "a.example.com-4" },
        { command: "node three.js" },
      ),
      "123",
      api.ctx,
    );
    expect(names(api)).toEqual({
      "node b.js": "a.example.com-1",
      x: "a.example.com-3",
      "node one.js": "a.example.com-2",
      "node two.js": "a.example.com-4",
      "node three.js": "a.example.com-5",
    });
  });

  it("names the workers of a new site", async () => {
    const api = fakeForge();
    await applySiteFile(
      { ...siteFile({ command: "node one.js" }, { command: "node two.js" }), type: "other" },
      "123",
      api.ctx,
      { sleep: async () => {} },
    );
    expect(names(api)).toEqual({
      "node one.js": "a.example.com-1",
      "node two.js": "a.example.com-2",
    });
  });

  it("converges after a deletion that failed", async () => {
    const api = forge({ daemons: [daemon(1, "node old.js", A)], daemonDeletionFailures: [1] });
    const file = siteFile({ command: "node new.js", name: "queue" });

    await expect(applySiteFile(file, "123", api.ctx)).rejects.toThrow("Server Error");
    expect((await check(file, api)).map((change) => change.action)).toEqual(["delete-worker"]);

    api.state.daemonDeletionFailures = [];
    await applySiteFile(file, "123", api.ctx);
    expect(names(api)).toEqual({ "node new.js": "queue" });
    expect(await check(file, api)).toEqual([]);
  });
});

describe("declared worker names", () => {
  it("creates a worker with its name, without drift afterwards", async () => {
    const api = forge();
    const file = siteFile({ command: "node one.js", name: "queue" });
    const plan = await applySiteFile(file, "123", api.ctx);

    expect(plan.changes).toEqual([
      {
        action: "create-worker",
        name: "queue",
        command: "node one.js",
        directory: A,
        processes: 1,
      },
    ]);
    expect(describeChange(plan.changes[0])).toBe(
      `+ create worker: node one.js (name: queue, directory: ${A}, processes: 1)`,
    );
    expect(names(api)).toEqual({ "node one.js": "queue" });
    expect(await check(file, api)).toEqual([]);
  });

  it("does not replace a worker when only its name changes: Forge does not return it", async () => {
    const api = forge({ daemons: [daemon(1, "node one.js", A)], daemonNames: { 1: "old" } });
    expect(await check(siteFile({ command: "node one.js", name: "new" }), api)).toEqual([]);
  });

  it("gives the name an index while the old worker has it, and says it in the plan", async () => {
    const api = forge({ daemons: [daemon(1, "node one.js", A)], daemonNames: { 1: "queue" } });
    const file = siteFile({ command: "node two.js", name: "queue" });
    const plan = await applySiteFile(file, "123", api.ctx);

    expect(plan.changes[0]).toMatchObject({ name: "queue", nameMayGetIndex: true });
    expect(describeChange(plan.changes[0])).toBe(
      `+ create worker: node two.js (name: queue (queue-2 or the next free index if an old worker has this name), directory: ${A}, processes: 1)`,
    );
    expect(writes(api)).toEqual([`POST ${URL}`, `POST ${URL}`, `DELETE ${URL}/1`]);
    expect(names(api)).toEqual({ "node two.js": "queue-2" });
    expect(await check(file, api)).toEqual([]);

    await applySiteFile(siteFile({ command: "node three.js", name: "queue" }), "123", api.ctx);
    expect(names(api)).toEqual({ "node three.js": "queue" });
  });

  it("stops with a clear error when a daemon of another site has the name", async () => {
    const api = forge({
      daemons: [daemon(1, "node b.js", "/home/forge/b.example.com")],
      daemonNames: { 1: "queue" },
    });
    const error = await applySiteFile(
      siteFile({ command: "node one.js", name: "queue" }),
      "123",
      api.ctx,
    ).catch((reason: unknown) => reason);

    expect(error).toMatchObject({
      message:
        "Forge refused the name queue for a worker: The name must be unique. Please choose a different name.",
      hints: expect.arrayContaining([expect.stringContaining("Change the name of the worker")]),
    });
    expect(writes(api)).toEqual([`POST ${URL}`]);
  });

  it("refuses an invalid or repeated name in the site file", () => {
    const issues = (...workers: unknown[]) => {
      try {
        parseSiteFile({ server: 1, domain: "a.example.com", workers });
      } catch (error) {
        return (error as { hints: string[] }).hints;
      }
      return [];
    };
    expect(issues({ command: "x", name: " " })).toEqual(["workers.0.name: must not be empty"]);
    expect(issues({ command: "x", name: "a".repeat(256) })).toEqual([
      "workers.0.name: must have at most 255 characters",
    ]);
    expect(issues({ command: "x", name: "a".repeat(255) })).toEqual([]);
    expect(
      issues({ command: "x", name: "Queue" }, { command: "z" }, { command: "y", name: "queue " }),
    ).toEqual(["workers: workers[2] has the name queue, like workers[0]"]);
  });
});

describe("workerNamer", () => {
  it("keeps the index of a name that is too long", () => {
    expect(indexedName("a".repeat(300), 12)).toBe(`${"a".repeat(252)}-12`);
  });

  it("stops when Forge refuses more names than the server has daemons", async () => {
    const create = vi.fn().mockRejectedValue(refusal({ errors: { name: ["Invalid name."] } }));
    const createWithName = workerNamer({ siteName: "example.com", declared: [], daemonCount: 2 });
    await expect(createWithName({}, create)).rejects.toThrow(
      "Forge refused the name example.com-3 for a worker: Invalid name.",
    );
    expect(create).toHaveBeenCalledTimes(3);
  });

  it("does not try another name after an error about something else", async () => {
    const error = refusal({ errors: { command: ["The command is required."] } });
    const create = vi.fn().mockRejectedValue(error);
    const createWithName = workerNamer({ siteName: "example.com", declared: [], daemonCount: 2 });
    await expect(createWithName({}, create)).rejects.toBe(error);
    expect(create).toHaveBeenCalledTimes(1);
  });

  it("recognizes a refused name", () => {
    const taken = "The name must be unique. Please choose a different name.";
    expect(refusedName(refusal({ errors: { name: [taken] } }))).toBe(taken);
    expect(refusedName(refusal({ message: taken }, taken))).toBe(taken);
    expect(refusedName(refusal({ message: taken }, taken, 400))).toBe(taken);
    expect(refusedName(refusal({ message: taken }, taken, 409))).toBe(taken);
    for (const status of [401, 403, 404, 429, 500]) {
      expect(refusedName(refusal({ message: taken }, taken, status))).toBeNull();
    }
    expect(refusedName(refusal({ errors: { name: ["Invalid."] } }, "Refused", 409))).toBeNull();
    expect(refusedName(refusal(null))).toBeNull();
    expect(refusedName(refusal({ errors: { name: [taken] } }, taken, 500))).toBeNull();
    expect(refusedName(new Error(taken))).toBeNull();
  });
});
