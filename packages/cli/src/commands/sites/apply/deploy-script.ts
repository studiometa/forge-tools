/**
 * The deploy script of a site file, and the variables that `apply` writes at its top: values of
 * one deployment, such as a release version or a commit, that Forge cannot know.
 */

import { ValidationError } from "../../../errors.ts";
import type { SiteFileData } from "./site-file.ts";
import { renderTemplate, templateVariables } from "./template.ts";

/** A variable of the deploy script: its name and its value. */
export type DeployVariable = [name: string, value: string];

/** The path of the deploy script file, as the site file writes it. */
export function deployScriptPath(file: Pick<SiteFileData, "deployScript">): string | undefined {
  return typeof file.deployScript === "string" ? file.deployScript : file.deployScript?.file;
}

/** The names of the variables that `apply` writes at the top of the deploy script. */
export function deployVariableNames(file: Pick<SiteFileData, "deployScript">): string[] {
  return typeof file.deployScript === "object" ? Object.keys(file.deployScript.env ?? {}) : [];
}

/**
 * Render the variables of the deploy script with the environment variables of the shell.
 * A missing variable gives an empty value. A value on several lines is refused.
 */
export function renderDeployVariables(
  file: Pick<SiteFileData, "deployScript">,
  env: Readonly<Record<string, string | undefined>>,
): DeployVariable[] {
  if (typeof file.deployScript !== "object") return [];
  return Object.entries(file.deployScript.env ?? {}).map(([name, template]) => {
    const values = Object.fromEntries(
      templateVariables(template).map((variable) => [variable, env[variable] ?? ""]),
    );
    const value = renderTemplate(template, values);
    if (value.includes("\n")) {
      throw new ValidationError(
        `Deploy script variable ${name} has a value on several lines`,
        "deployScript",
      );
    }
    return [name, value];
  });
}

/** A value in single quotes for the shell. */
function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

/** The first line when it is a `#!` line, then the other lines. */
function splitShebang(content: string): [string[], string[]] {
  const lines = content.split("\n");
  return lines[0]?.startsWith("#!") ? [[lines[0]], lines.slice(1)] : [[], lines];
}

/** The script with an `export NAME='value'` line for each variable, after the `#!` line. */
export function withDeployVariables(content: string, variables: DeployVariable[]): string {
  if (variables.length === 0) return content;
  const [shebang, rest] = splitShebang(content);
  const exports = variables.map(([name, value]) => `export ${name}=${shellQuote(value)}`);
  return [...shebang, ...exports, ...rest].join("\n");
}

/** The script without the `export` lines of these variables that follow the `#!` line. */
export function withoutDeployVariables(content: string, names: string[]): string {
  if (names.length === 0) return content;
  const [shebang, rest] = splitShebang(content);
  let start = 0;
  while (start < rest.length && names.some((name) => rest[start].startsWith(`export ${name}=`))) {
    start++;
  }
  return [...shebang, ...rest.slice(start)].join("\n");
}
