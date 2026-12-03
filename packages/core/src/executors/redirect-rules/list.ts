import type { RedirectRuleAttributes } from "@studiometa/forge-api";
import { RedirectRuleAttributesSchema } from "@studiometa/forge-api";
import type { ExecutorContext, ExecutorResult } from "../../context.ts";
import { ROUTES } from "../../routes.ts";
import { listAllPages } from "../../utils/list-all-pages.ts";

import type { ListRedirectRulesOptions } from "./types.ts";

/**
 * List the redirect rules of a site, from every page, in their order.
 */
export async function listRedirectRules(
  options: ListRedirectRulesOptions,
  ctx: ExecutorContext,
): Promise<ExecutorResult<Array<RedirectRuleAttributes & { id: number }>>> {
  return {
    data: await listAllPages(
      ROUTES.redirectRules.list,
      ctx,
      { server_id: options.server_id, site_id: options.site_id },
      RedirectRuleAttributesSchema,
    ),
  };
}
