import "server-only";

import { createHmac } from "node:crypto";

import { env } from "@/env";

/**
 * Fire a Paperclip routine trigger via its public `fire` endpoint using the
 * HMAC-SHA256 signing mode. The routine is owned by the CMO agent; each fire
 * creates a run issue parented under AIS-33 and wakes CMO.
 *
 * Docs: references/routines.md in the paperclip skill. The server verifies
 * `X-Paperclip-Signature: sha256=<hex>` where the signed payload is
 * `${timestamp}.${rawBody}`.
 */

export type RoutineFireResult =
  | { ok: true; status: number }
  | { ok: false; status: number; body: string };

export async function firePaperclipRoutine(payload: unknown): Promise<RoutineFireResult> {
  if (!env.PAPERCLIP_ROUTINE_WEBHOOK_URL || !env.PAPERCLIP_ROUTINE_WEBHOOK_SECRET) {
    return {
      ok: false,
      status: 0,
      body: "PAPERCLIP_ROUTINE_WEBHOOK_URL or _SECRET not set",
    };
  }
  const rawBody = JSON.stringify(payload);
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHmac("sha256", env.PAPERCLIP_ROUTINE_WEBHOOK_SECRET)
    .update(`${timestamp}.${rawBody}`)
    .digest("hex");

  const resp = await fetch(env.PAPERCLIP_ROUTINE_WEBHOOK_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Paperclip-Timestamp": timestamp,
      "X-Paperclip-Signature": `sha256=${signature}`,
    },
    body: rawBody,
  });
  if (!resp.ok) {
    const body = await resp.text().catch(() => "<no body>");
    return { ok: false, status: resp.status, body };
  }
  return { ok: true, status: resp.status };
}
