// GET /v1/report?by=developer|project|model|day&days=30
// Returns the org's spend rollup. Any member sees org totals; the dashboard
// calls this. Org scoping is enforced from the token.

import { querySpend } from "../aws/dynamo.js";
import { rollup, totalSpend, type Dimension } from "../domain/aggregate.js";
import { handle, json, principal } from "./http.js";

const DIMENSIONS: Dimension[] = ["developer", "project", "model", "day"];

export const handler = handle(async (event) => {
  const who = principal(event);
  const q = event.queryStringParameters ?? {};
  const by = (DIMENSIONS as string[]).includes(q.by ?? "") ? (q.by as Dimension) : "developer";
  const days = q.days ? Math.max(1, parseInt(q.days, 10) || 30) : undefined;
  const sinceMs = days ? Date.now() - days * 24 * 60 * 60 * 1000 : undefined;

  const records = await querySpend(who.orgId, { sinceMs });
  return json(200, {
    org: who.orgId,
    by,
    windowDays: days ?? null,
    totalUsd: totalSpend(records),
    rows: rollup(records, by),
  });
});
