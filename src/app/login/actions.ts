"use server";

import { headers } from "next/headers";
import { z } from "zod";

import {
  publicBaseUrl,
  requestMagicLink,
} from "@/lib/server/auth/magic-link";
import { RateLimitError } from "@/lib/server/auth/rate-limit";

const EmailSchema = z.string().trim().toLowerCase().email().max(254);

export type RequestMagicLinkResult =
  | { ok: true }
  | { ok: false; error: "invalid_email" | "rate_limited_email" | "rate_limited_ip" | "send_failed" };

export async function requestMagicLinkAction(params: {
  email: string;
}): Promise<RequestMagicLinkResult> {
  const parsed = EmailSchema.safeParse(params.email);
  if (!parsed.success) return { ok: false, error: "invalid_email" };

  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    h.get("x-real-ip")?.trim() ||
    "0.0.0.0";

  const forwardedHost = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const forwardedProto = h.get("x-forwarded-proto") ?? "http";
  const baseUrl = publicBaseUrl(`${forwardedProto}://${forwardedHost}`);

  try {
    await requestMagicLink({ email: parsed.data, ipAddress: ip, baseUrl });
    return { ok: true };
  } catch (err) {
    if (err instanceof RateLimitError) {
      return {
        ok: false,
        error: err.scope === "email" ? "rate_limited_email" : "rate_limited_ip",
      };
    }
    console.error("[auth] magic-link request failed", err);
    return { ok: false, error: "send_failed" };
  }
}
