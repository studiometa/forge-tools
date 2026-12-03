import { describe, expect, it } from "vitest";

import { ValidationError } from "../../../errors.ts";
import {
  deployScriptPath,
  deployVariableNames,
  renderDeployVariables,
  withDeployVariables,
  withoutDeployVariables,
} from "./deploy-script.ts";

const file = {
  deployScript: {
    file: "../deploy.sh",
    env: { RELEASE_VERSION: "{{ RELEASE_VERSION }}", COMMIT: "sha-{{CI_COMMIT_SHA}}" },
  },
};

describe("deployScriptPath", () => {
  it("reads both forms", () => {
    expect(deployScriptPath({ deployScript: "deploy.sh" })).toBe("deploy.sh");
    expect(deployScriptPath(file)).toBe("../deploy.sh");
    expect(deployScriptPath({})).toBeUndefined();
  });
});

describe("deployVariableNames", () => {
  it("gives the names of the object form only", () => {
    expect(deployVariableNames(file)).toEqual(["RELEASE_VERSION", "COMMIT"]);
    expect(deployVariableNames({ deployScript: "deploy.sh" })).toEqual([]);
    expect(deployVariableNames({ deployScript: { file: "deploy.sh" } })).toEqual([]);
  });
});

describe("renderDeployVariables", () => {
  it("renders the environment, with an empty value for a missing variable", () => {
    expect(renderDeployVariables(file, { CI_COMMIT_SHA: "abc" })).toEqual([
      ["RELEASE_VERSION", ""],
      ["COMMIT", "sha-abc"],
    ]);
    expect(renderDeployVariables({ deployScript: "deploy.sh" }, {})).toEqual([]);
    expect(renderDeployVariables({ deployScript: { file: "deploy.sh" } }, {})).toEqual([]);
  });

  it("refuses a value on several lines", () => {
    expect(() => renderDeployVariables(file, { RELEASE_VERSION: "a\nb" })).toThrow(ValidationError);
  });
});

describe("withDeployVariables and withoutDeployVariables", () => {
  const variables: Array<[string, string]> = [
    ["RELEASE_VERSION", "2026.12.1"],
    ["COMMIT", "it's"],
  ];

  it("writes the variables after the #! line, and removes them again", () => {
    const script = "#!/bin/bash\nset -e\ngit pull\n";
    const written = withDeployVariables(script, variables);
    expect(written).toBe(
      "#!/bin/bash\nexport RELEASE_VERSION='2026.12.1'\nexport COMMIT='it'\\''s'\nset -e\ngit pull\n",
    );
    expect(withoutDeployVariables(written, ["RELEASE_VERSION", "COMMIT"])).toBe(script);
  });

  it("writes the variables at the top of a script without #!", () => {
    expect(withDeployVariables("git pull", [["COMMIT", "abc"]])).toBe(
      "export COMMIT='abc'\ngit pull",
    );
    expect(withoutDeployVariables("export COMMIT='abc'\ngit pull", ["COMMIT"])).toBe("git pull");
  });

  it("keeps the script without variables, and the exports of the script itself", () => {
    expect(withDeployVariables("git pull", [])).toBe("git pull");
    expect(withoutDeployVariables("export COMMIT=1\ngit pull", [])).toBe(
      "export COMMIT=1\ngit pull",
    );
    expect(withoutDeployVariables("git pull\nexport COMMIT=1", ["COMMIT"])).toBe(
      "git pull\nexport COMMIT=1",
    );
  });
});
