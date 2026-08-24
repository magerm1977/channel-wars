import { z } from "zod";
import { normalizeXHandle, sanitizeWebsiteUrl } from "./urls";

export const checkoutPayloadSchema = z
  .object({
    channelNumber: z.number().int().min(1).max(69),
    name: z.string().trim().min(2).max(40),
    tagline: z.string().trim().max(80).optional().default(""),
    websiteUrl: z.string().trim().max(300).optional().default(""),
    xHandle: z.string().trim().max(80).optional().default(""),
    logoPath: z.string().trim().max(500).optional().nullable(),
    email: z.string().trim().email().max(200),
    termsAccepted: z.literal(true),
    termsVersion: z.string().min(1),
  })
  .superRefine((value, ctx) => {
    const website = value.websiteUrl ? sanitizeWebsiteUrl(value.websiteUrl) : null;
    const handle = value.xHandle ? normalizeXHandle(value.xHandle) : null;
    if (value.websiteUrl && !website) {
      ctx.addIssue({
        code: "custom",
        path: ["websiteUrl"],
        message: "Enter a valid https website URL.",
      });
    }
    if (value.xHandle && !handle) {
      ctx.addIssue({
        code: "custom",
        path: ["xHandle"],
        message: "Enter a valid X handle.",
      });
    }
    if (!website && !handle) {
      ctx.addIssue({
        code: "custom",
        path: ["websiteUrl"],
        message: "Provide a website URL or an X handle.",
      });
    }
  });

export type CheckoutPayload = z.infer<typeof checkoutPayloadSchema>;

export function parsedDestinations(payload: CheckoutPayload) {
  return {
    websiteUrl: payload.websiteUrl ? sanitizeWebsiteUrl(payload.websiteUrl) : null,
    xHandle: payload.xHandle ? normalizeXHandle(payload.xHandle) : null,
  };
}

export function slugFromName(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return base || "broadcaster";
}

