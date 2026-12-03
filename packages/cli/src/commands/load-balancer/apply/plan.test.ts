import { describe, expect, it } from "vitest";

import { certificate, domain, node, site } from "../../sites/apply/test-fixtures.ts";
import { type RemoteState, buildPlan, describeChange, describeNode, sameNodes } from "./plan.ts";
import { TARGET, balancerFile } from "./test-fixtures.ts";

function state(overrides: Partial<RemoteState> = {}): RemoteState {
  return {
    serverId: "300",
    site: site(600, "example.com"),
    nodes: [node(123), node(124, { weight: 2 })],
    domains: ["example.com", "www.example.com"],
    primaryDomain: domain(600, "example.com", "primary"),
    target: TARGET,
    ...overrides,
  };
}

describe("buildPlan", () => {
  it("plans nothing when Forge matches the file", () => {
    expect(buildPlan(balancerFile(), state()).changes).toEqual([]);
    expect(
      buildPlan(balancerFile(), state({ nodes: [node(124, { weight: 2 }), node(123)] })).changes,
    ).toEqual([]);
  });

  it("creates a missing site, then adds its aliases", () => {
    const plan = buildPlan(
      balancerFile({ method: "least_conn", wildcards: true }),
      state({ site: null, nodes: [], domains: [], primaryDomain: null }),
    );
    expect(plan.changes).toEqual([
      {
        action: "create-load-balancer-site",
        domain: "www.example.com",
        method: "least_conn",
        wildcards: true,
        nodes: TARGET,
      },
      { action: "add-alias", name: "example.com" },
    ]);
  });

  it("replaces nodes that differ", () => {
    for (const nodes of [
      [node(123)],
      [node(123), node(124)],
      [node(123), node(124, { weight: 2, port: 8080 })],
      [node(123), node(124, { weight: 2, backup: true })],
      [node(123, { down: true }), node(124, { weight: 2 })],
    ]) {
      expect(buildPlan(balancerFile(), state({ nodes })).changes).toEqual([
        {
          action: "update-load-balancer-nodes",
          site: "example.com",
          method: "round_robin",
          from: nodes.map(({ id: _, ...rest }) => rest),
          to: TARGET,
        },
      ]);
    }
  });

  it("adds the domain and the aliases that the site does not have, without case", () => {
    expect(
      buildPlan(
        balancerFile({ aliases: ["example.com", "example.org"] }),
        state({ domains: ["EXAMPLE.com"] }),
      ).changes,
    ).toEqual([
      { action: "add-alias", name: "www.example.com" },
      { action: "add-alias", name: "example.org" },
    ]);
  });
});

describe("buildPlan with force", () => {
  it("replaces nodes that match, to set the method", () => {
    expect(
      buildPlan(balancerFile({ method: "ip_hash" }), state(), { force: true }).changes,
    ).toEqual([
      {
        action: "update-load-balancer-nodes",
        site: "example.com",
        method: "ip_hash",
        from: TARGET,
        to: TARGET,
      },
    ]);
  });

  it("creates a missing site once", () => {
    const plan = buildPlan(
      balancerFile(),
      state({ site: null, nodes: [], domains: [], primaryDomain: null }),
      { force: true },
    );
    expect(plan.changes.map((change) => change.action)).toEqual([
      "create-load-balancer-site",
      "add-alias",
    ]);
  });
});

describe("buildPlan with a www redirect", () => {
  it("updates the www redirect of the primary domain when it differs", () => {
    expect(buildPlan(balancerFile({ wwwRedirect: "to-www" }), state()).changes).toEqual([
      {
        action: "update-www-redirect",
        id: 600,
        domain: "example.com",
        from: "none",
        to: "to-www",
      },
    ]);
  });

  it("plans nothing when it matches, when the file has none, or without a primary domain", () => {
    expect(buildPlan(balancerFile({ wwwRedirect: "none" }), state()).changes).toEqual([]);
    expect(buildPlan(balancerFile(), state()).changes).toEqual([]);
    expect(
      buildPlan(balancerFile({ wwwRedirect: "to-www" }), state({ primaryDomain: null })).changes,
    ).toEqual([]);
  });
});

describe("sameNodes", () => {
  it("compares nodes in any order", () => {
    expect(sameNodes(TARGET, [...TARGET].toReversed())).toBe(true);
    expect(sameNodes(TARGET, [TARGET[0], TARGET[0]])).toBe(false);
    expect(sameNodes(TARGET, [TARGET[0]])).toBe(false);
  });
});

describe("describeChange", () => {
  it("describes each change", () => {
    expect(describeNode({ server_id: 1, port: 80, weight: 3, backup: true, down: true })).toBe(
      "server 1:80 weight 3 backup down",
    );
    expect(
      describeChange({
        action: "create-load-balancer-site",
        domain: "www.example.com",
        method: "round_robin",
        wildcards: true,
        nodes: TARGET,
      }),
    ).toBe(
      "+ create load balancer site www.example.com (method: round_robin, wildcards): server 123:80, server 124:80 weight 2",
    );
    expect(
      describeChange({
        action: "create-load-balancer-site",
        domain: "www.example.com",
        method: "ip_hash",
        wildcards: false,
        nodes: [TARGET[0]],
      }),
    ).toBe("+ create load balancer site www.example.com (method: ip_hash): server 123:80");
    expect(
      describeChange({
        action: "update-load-balancer-nodes",
        site: "example.com",
        method: "round_robin",
        from: [],
        to: TARGET,
      }),
    ).toBe(
      "~ update load balancer nodes of example.com (method: round_robin): (none) → server 123:80, server 124:80 weight 2",
    );
    expect(
      describeChange({
        action: "update-www-redirect",
        id: 600,
        domain: "example.com",
        from: "none",
        to: "from-www",
      }),
    ).toBe("~ update www redirect of example.com: none → from-www");
    expect(describeChange({ action: "add-alias", name: "example.com" })).toBe(
      "+ add alias example.com",
    );
  });
});

describe("buildPlan with a certificate", () => {
  it("requests a certificate for each domain without one, and keeps an active one", () => {
    const plan = buildPlan(
      balancerFile({ certificate: "letsencrypt" }),
      state({
        certificates: {
          "www.example.com": { domainId: 600, certificates: [certificate(1)] },
          "example.com": { domainId: 60000, certificates: [] },
        },
      }),
    );
    expect(plan).toEqual({
      changes: [{ action: "create-certificate", domain: "example.com", type: "letsencrypt" }],
      warnings: [],
    });
    expect(describeChange(plan.changes[0])).toBe(
      "+ request letsencrypt certificate for example.com",
    );
  });

  it("requests a failed certificate again only with force", () => {
    const failed = state({
      certificates: {
        "www.example.com": { domainId: 600, certificates: [certificate(1)] },
        "example.com": {
          domainId: 60000,
          certificates: [certificate(2, { active: false, status: "failed" })],
        },
      },
    });
    const file = balancerFile({ certificate: "letsencrypt" });
    expect(buildPlan(file, failed).changes).toEqual([]);
    expect(buildPlan(file, failed).warnings).toHaveLength(1);
    expect(
      buildPlan(file, failed, { force: true }).changes.filter((c) =>
        c.action.endsWith("certificate"),
      ),
    ).toEqual([{ action: "create-certificate", domain: "example.com", type: "letsencrypt" }]);
  });

  it("warns about a certificate in the site file of a node", () => {
    const file = balancerFile();
    file.sites[0].file = { ...file.sites[0].file, certificate: "letsencrypt" };
    expect(buildPlan(file, state()).warnings).toEqual([
      'The site file of production declares a certificate: the domains point to the load balancer, so declare "certificate" in the load balancer file and remove it from the site file.',
    ]);
  });
});
