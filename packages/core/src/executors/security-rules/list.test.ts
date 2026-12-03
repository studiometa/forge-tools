import { describe, expect, it, vi } from "vitest";

import { mockListDocument } from "../../test-helpers.ts";
import { createTestExecutorContext } from "../../context.ts";
import { listSecurityRules } from "./list.ts";

describe("listSecurityRules", () => {
  it("should list security rules and format output", async () => {
    const getMock = async () =>
      mockListDocument("security-rules", [
        {
          id: 1,
          attributes: {
            name: "Staging Auth",
            path: "/admin",
            status: null,
            created_at: "2024-01-01T00:00:00.000000Z",
            updated_at: "2024-01-01T00:00:00.000000Z",
          },
        },
      ]);

    const ctx = createTestExecutorContext({
      client: { get: getMock } as never,
      organizationSlug: "test-org",
    });

    const result = await listSecurityRules({ server_id: "123", site_id: "456" }, ctx);

    expect(result.data).toHaveLength(1);
  });

  it("should handle empty list", async () => {
    const ctx = createTestExecutorContext({
      client: {
        get: async () => mockListDocument("security-rules", []),
      } as never,
      organizationSlug: "test-org",
    });

    const result = await listSecurityRules({ server_id: "123", site_id: "456" }, ctx);

    expect(result.data).toHaveLength(0);
  });

  it("follows the next pages", async () => {
    const first = mockListDocument("security-rules", []);
    const get = vi
      .fn()
      .mockResolvedValueOnce({ ...first, meta: { ...first.meta, next_cursor: "c2" } })
      .mockResolvedValueOnce(first);
    const ctx = createTestExecutorContext({ client: { get } as never, organizationSlug: "org" });

    await listSecurityRules({ server_id: "123", site_id: "456" }, ctx);

    expect(get).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(get.mock.calls[1][0] as string)).toContain("page[cursor]=c2");
  });
});
