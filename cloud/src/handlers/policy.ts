// GET  /v1/policy — any member fetches the org policy (the CLI pulls this and
//                    enforces caps + allowlists client-side, and CI can too).
// PUT  /v1/policy — admins set it.

import { OrgPolicySchema } from "../domain/policy.js";
import { getPolicy, putPolicy } from "../aws/dynamo.js";
import { handle, json, parseBody, principal, requireAdmin, HttpError } from "./http.js";

export const handler = handle(async (event) => {
  const who = principal(event);
  const method = event.requestContext.http.method;

  if (method === "GET") {
    const policy = await getPolicy(who.orgId);
    return json(200, { org: who.orgId, policy: policy ?? {} });
  }

  if (method === "PUT") {
    requireAdmin(who);
    const parsed = OrgPolicySchema.safeParse(parseBody(event));
    if (!parsed.success) throw new HttpError(400, "Invalid policy: " + parsed.error.issues[0]?.message);
    await putPolicy(who.orgId, parsed.data);
    return json(200, { org: who.orgId, policy: parsed.data });
  }

  throw new HttpError(405, "Method not allowed.");
});
