import { z } from "zod";
import { normalizeXHandle, sanitizeWebsiteUrl } from "./urls";

export const CLAIM_TERMS_LABEL =
  "I understand that I am purchasing temporary promotional placement on this channel and another broadcaster may capture it later at the displayed capture price.";

export const CLAIM_REFUND_LABEL =
  "Completed promotional placement purchases are final and non-refundable except where required by law or where Channel Wars cannot deliver the purchased placement.";

export type ClaimFormInput = {
  name: string;
  tagline: string;
  websiteUrl: string;
  xHandle: string;
  email: string;
  termsAccepted: boolean;
  emailRequired: boolean;
};

export type ClaimFormResult =
  | { ok: true; websiteUrl: string | null; xHandle: string | null }
  | { ok: false; field: keyof ClaimFormInput | "destination"; message: string };

export function validateClaimForm(input: ClaimFormInput): ClaimFormResult {
  const name = input.name.trim();
  if (name.length < 2) {
    return { ok: false, field: "name", message: "Enter a company or product name." };
  }
  const tagline = input.tagline.trim();
  if (tagline.length < 2) {
    return { ok: false, field: "tagline", message: "Enter a one-line tagline." };
  }
  const website = input.websiteUrl.trim() ? sanitizeWebsiteUrl(input.websiteUrl) : null;
  if (input.websiteUrl.trim() && !website) {
    return { ok: false, field: "websiteUrl", message: "Enter a valid https website URL." };
  }
  const handle = input.xHandle.trim() ? normalizeXHandle(input.xHandle) : null;
  if (input.xHandle.trim() && !handle) {
    return { ok: false, field: "xHandle", message: "Enter a valid X handle." };
  }
  if (!website && !handle) {
    return {
      ok: false,
      field: "destination",
      message: "Provide a website URL or an X handle.",
    };
  }
  if (input.emailRequired) {
    const parsed = z.string().trim().email().safeParse(input.email);
    if (!parsed.success) {
      return { ok: false, field: "email", message: "Enter a valid email for checkout." };
    }
  }
  if (!input.termsAccepted) {
    return { ok: false, field: "termsAccepted", message: "Confirm the placement terms to continue." };
  }
  return { ok: true, websiteUrl: website, xHandle: handle };
}
