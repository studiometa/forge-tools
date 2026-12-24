/**
 * The names of the workers that `apply` creates.
 *
 * Forge refuses two background processes with the same name on a server, but its API never
 * returns a name. So `apply` cannot read which names are free: it tries a name, and takes the
 * next one when Forge refuses it. A refused creation changes nothing on the server.
 */

import { isForgeApiError } from "@studiometa/forge-api";

import { ApplyError } from "../../../errors.ts";

/** The longest name that `apply` sends. */
export const MAX_WORKER_NAME_LENGTH = 255;

/** `example.com-1`: a name with an index, which the length limit never cuts off. */
export function indexedName(base: string, index: number): string {
  const suffix = `-${index}`;
  return `${base.slice(0, MAX_WORKER_NAME_LENGTH - suffix.length)}${suffix}`;
}

/** Names are compared without case: whether Forge tells `Queue` from `queue` is not documented. */
export function nameKey(name: string): string {
  return name.trim().toLowerCase();
}

/** The message of Forge when it refuses the name of a background process, or null. */
export function refusedName(error: unknown): string | null {
  if (!isForgeApiError(error)) return null;
  const { status, message } = error;
  const { errors } = (error.body ?? {}) as { errors?: Record<string, string | string[]> };
  if (status === 422 && errors?.name) return [errors.name].flat().join(" ");
  // Without this field, trust only a message about a name in use, such as "The name must be unique.
  // Please choose a different name.", and never an answer about the access or the rate limit.
  if (status < 400 || status >= 500 || [401, 403, 404, 429].includes(status)) return null;
  return /\bname\b.*\b(taken|exists?|in use|unique)\b/i.test(message) ? message : null;
}

export interface WorkerNamesOptions {
  /** The name of the site, the base of the default names. */
  siteName: string;
  /** The names that the site file declares: no other worker takes them. */
  declared: string[];
  /** How many background processes the server can have during the run, at most. */
  daemonCount: number;
}

export interface WorkerNameRequest {
  /** The name in the site file; absent for the default name. */
  name?: string;
  /** `apply` deletes workers of the site after this creation: one of them can have the name. */
  nameMayGetIndex?: true;
}

/**
 * Create workers one after the other, each with a free name: `<site>-1`, `<site>-2`… by default,
 * or the name of the site file. When an old worker can still have this name, `<name>-2`,
 * `<name>-3`… are next: the old worker runs until the new one exists.
 */
export function workerNamer({ siteName, declared, daemonCount }: WorkerNamesOptions) {
  const reserved = new Set(declared.map(nameKey));
  // Each refusal is for the name of another process, so one of these names is free.
  const maxAttempts = daemonCount + 1;
  let nextIndex = 1;

  return async function createWithName(
    request: WorkerNameRequest,
    create: (name: string) => Promise<unknown>,
  ): Promise<string> {
    const { name, nameMayGetIndex } = request;
    let index = name === undefined ? nextIndex : 1;
    let refused = "";
    let refusal = "";

    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      let candidate =
        name !== undefined && index === 1 ? name : indexedName(name ?? siteName, index);
      while (candidate !== name && reserved.has(nameKey(candidate))) {
        candidate = indexedName(name ?? siteName, ++index);
      }
      index++;
      try {
        await create(candidate);
        if (name === undefined) nextIndex = index;
        return candidate;
      } catch (error) {
        const message = refusedName(error);
        if (message === null) throw error;
        refused = candidate;
        refusal = message;
      }
      if (name !== undefined && !nameMayGetIndex) break;
    }

    throw new ApplyError(`Forge refused the name ${refused} for a worker: ${refusal}`, [
      ...(name === undefined
        ? []
        : [
            "Another background process of the server probably has this name, maybe one of another site",
            "Change the name of the worker in the site file, or remove it to use the default name",
          ]),
      "No worker was deleted: the old ones still run",
    ]);
  };
}
