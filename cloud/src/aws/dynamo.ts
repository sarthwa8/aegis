// DynamoDB single-table adapter. One table, keyed by org, holds three item
// kinds distinguished by the sort key:
//
//   PK = ORG#<orgId>
//     SK = DEVICE#<deviceId>     → { head, developer, updatedAt }   (chain head)
//     SK = SPEND#<ts>#<hash>     → one stored spend record          (idempotent)
//     SK = POLICY                → the org's policy document
//
// Records are keyed by their content hash, so a replayed batch writes them
// idempotently and can never double-count spend.

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import type { SyncBatch } from "../domain/batch.js";
import type { StoredSpend } from "../domain/aggregate.js";
import type { OrgPolicy } from "../domain/policy.js";

const TABLE = process.env.AEGIS_TABLE ?? "aegis-spend";
const doc = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

const orgPk = (orgId: string) => `ORG#${orgId}`;
const deviceSk = (deviceId: string) => `DEVICE#${deviceId}`;
const spendSk = (ts: string, hash: string) => `SPEND#${ts}#${hash}`;

export async function getDeviceHead(orgId: string, deviceId: string): Promise<string | null> {
  const res = await doc.send(
    new GetCommand({ TableName: TABLE, Key: { pk: orgPk(orgId), sk: deviceSk(deviceId) } }),
  );
  return (res.Item?.head as string | undefined) ?? null;
}

/**
 * Persist a verified batch. Records are written idempotently first, then the
 * device head is advanced with an optimistic-lock condition (head must still
 * equal prevHead). A lost race throws ConditionalCheckFailed → the handler
 * returns 409 and the client re-syncs from the new head.
 */
export async function storeBatch(batch: SyncBatch, newHead: string): Promise<void> {
  // 1. Idempotent record writes, 25 at a time (BatchWrite limit).
  for (let i = 0; i < batch.records.length; i += 25) {
    const chunk = batch.records.slice(i, i + 25);
    await doc.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: chunk.map((r) => ({
            PutRequest: {
              Item: {
                pk: orgPk(batch.orgId),
                sk: spendSk(r.ts, r.hash),
                developer: batch.developer,
                deviceId: batch.deviceId,
                projectDir: r.projectDir,
                sessionId: r.sessionId,
                model: r.model,
                ts: r.ts,
                costUsd: r.costUsd,
                inputTokens: r.usage.input,
                outputTokens: r.usage.output,
                hash: r.hash,
              },
            },
          })),
        },
      }),
    );
  }

  // 2. Advance the head under an optimistic lock.
  await doc.send(
    new PutCommand({
      TableName: TABLE,
      Item: {
        pk: orgPk(batch.orgId),
        sk: deviceSk(batch.deviceId),
        head: newHead,
        developer: batch.developer,
        updatedAt: new Date().toISOString(),
      },
      ConditionExpression:
        "attribute_not_exists(head) OR head = :prev",
      ExpressionAttributeValues: { ":prev": batch.prevHead },
    }),
  );
}

export async function querySpend(
  orgId: string,
  opts: { sinceMs?: number; developer?: string } = {},
): Promise<StoredSpend[]> {
  const items: StoredSpend[] = [];
  let ExclusiveStartKey: Record<string, unknown> | undefined;
  do {
    const res = await doc.send(
      new QueryCommand({
        TableName: TABLE,
        KeyConditionExpression: "pk = :pk AND begins_with(sk, :spend)",
        ExpressionAttributeValues: { ":pk": orgPk(orgId), ":spend": "SPEND#" },
        ExclusiveStartKey,
      }),
    );
    for (const it of res.Items ?? []) {
      const rec = it as unknown as StoredSpend & { ts: string };
      if (opts.sinceMs !== undefined && Date.parse(rec.ts) < opts.sinceMs) continue;
      if (opts.developer && rec.developer !== opts.developer) continue;
      items.push({
        developer: rec.developer,
        projectDir: rec.projectDir,
        model: rec.model,
        ts: rec.ts,
        costUsd: rec.costUsd,
        inputTokens: rec.inputTokens,
        outputTokens: rec.outputTokens,
      });
    }
    ExclusiveStartKey = res.LastEvaluatedKey;
  } while (ExclusiveStartKey);
  return items;
}

export async function getPolicy(orgId: string): Promise<OrgPolicy | null> {
  const res = await doc.send(
    new GetCommand({ TableName: TABLE, Key: { pk: orgPk(orgId), sk: "POLICY" } }),
  );
  return (res.Item?.policy as OrgPolicy | undefined) ?? null;
}

export async function putPolicy(orgId: string, policy: OrgPolicy): Promise<void> {
  await doc.send(
    new PutCommand({
      TableName: TABLE,
      Item: { pk: orgPk(orgId), sk: "POLICY", policy, updatedAt: new Date().toISOString() },
    }),
  );
}
