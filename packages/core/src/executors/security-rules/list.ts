import type { SecurityRuleAttributes } from "@studiometa/forge-api";
import { SecurityRuleAttributesSchema } from "@studiometa/forge-api";
import type { ExecutorContext, ExecutorResult } from "../../context.ts";
import { ROUTES } from "../../routes.ts";
import { listAllPages } from "../../utils/list-all-pages.ts";

import type { ListSecurityRulesOptions } from "./types.ts";

/**
 * List the security rules of a site, from every page.
 */
export async function listSecurityRules(
  options: ListSecurityRulesOptions,
  ctx: ExecutorContext,
): Promise<ExecutorResult<Array<SecurityRuleAttributes & { id: number }>>> {
  return {
    data: await listAllPages(
      ROUTES.securityRules.list,
      ctx,
      { server_id: options.server_id, site_id: options.site_id },
      SecurityRuleAttributesSchema,
    ),
  };
}
