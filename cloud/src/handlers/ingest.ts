// POST /v1/ingest — a device pushes a batch of hash-chained spend records.
// The server verifies the batch continues the device's stored chain head and
// that the internal chain is intact, then records it. Verification is what lets
// the org trust these numbers without trusting the developer's machine.

import { SyncBatchSchema } from "../domain/batch.js";
import { verifyBatch } from "../domain/batch.js";
import { getDeviceHead, storeBatch } from "../aws/dynamo.js";
import { handle, json, parseBody, principal, HttpError } from "./http.js";

export const handler = handle(async (event) => {
  const who = principal(event);
  const parsed = SyncBatchSchema.safeParse(parseBody(event));
  if (!parsed.success) throw new HttpError(400, "Invalid batch: " + parsed.error.issues[0]?.message);
  const batch = parsed.data;

  // Org scoping comes from the verified token — the body can't claim another org.
  if (batch.orgId !== who.orgId) throw new HttpError(403, "Batch org does not match your identity.");

  const storedHead = await getDeviceHead(batch.orgId, batch.deviceId);
  const verdict = verifyBatch(batch, storedHead);

  if (!verdict.ok) {
    if (verdict.reason === "chain_head_mismatch") {
      // The device is out of sync (gap, fork, or already-synced). Tell it where
      // the server actually is so it can re-sync from there.
      return json(409, { error: "chain_head_mismatch", serverHead: storedHead });
    }
    return json(422, { error: verdict.reason, brokenAt: verdict.brokenAt });
  }

  try {
    await storeBatch(batch, verdict.newHead);
  } catch (err) {
    // Optimistic-lock loss: another sync advanced the head first.
    if ((err as { name?: string }).name === "ConditionalCheckFailedException") {
      const head = await getDeviceHead(batch.orgId, batch.deviceId);
      return json(409, { error: "chain_head_mismatch", serverHead: head });
    }
    throw err;
  }

  return json(200, { accepted: verdict.recordCount, newHead: verdict.newHead });
});
