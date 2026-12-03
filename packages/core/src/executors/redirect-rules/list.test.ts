import { describe, expect, it, vi } from "vitest";

import { mockListDocument } from "../../test-helpers.ts";
import { createTestExecutorContext } from "../../context.ts";
import { listRedirectRules } from "./list.ts";

describe("listRedirectRules", () => {
  it("should list redirect rules and format output", async () => {
    const getMock = async () =>
      mockListDocument("redirect-rules", [
        {
          id: 1,
          attributes: {
            from: "/old",
            to: "/new",
            type: "permanent",
            status: "active",
            created_at: "2024-01-01T00:00:00.000000Z",
            updated_at: "2024-01-01T00:00:00.000000Z",
          },
        },
      ]);

    const ctx = createTestExecutorContext({
      client: { get: getMock } as never,
      organizationSlug: "test-org",
    });

    const result = await listRedirectRules({ server_id: "123", site_id: "456" }, ctx);

    expect(result.data).toHaveLength(1);
  });

  it("should handle empty list", async () => {
    const ctx = createTestExecutorContext({
      client: {
        get: async () => mockListDocument("redirect-rules", []),
      } as never,
      organizationSlug: "test-org",
    });

    const result = await listRedirectRules({ server_id: "123", site_id: "456" }, ctx);

    expect(result.data).toHaveLength(0);
  });

  it("follows the next pages", async () => {
    const first = mockListDocument("redirect-rules", []);
    const get = vi
      .fn()
      .mockResolvedValueOnce({ ...first, meta: { ...first.meta, next_cursor: "c2" } })
      .mockResolvedValueOnce(first);
    const ctx = createTestExecutorContext({ client: { get } as never, organizationSlug: "org" });

    await listRedirectRules({ server_id: "123", site_id: "456" }, ctx);

    expect(get).toHaveBeenCalledTimes(2);
    expect(decodeURIComponent(get.mock.calls[1][0] as string)).toContain("page[cursor]=c2");
  });
});
