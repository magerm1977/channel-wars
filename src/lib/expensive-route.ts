import { NextResponse } from "next/server";
import { clientIp, rateLimit } from "./rate-limit";
import { expensiveRateLimits } from "./ops";

export function rejectIfLimited(
  request: Request,
  kind: keyof ReturnType<typeof expensiveRateLimits>,
): NextResponse | null {
  const ip = clientIp(request.headers);
  const { limit, windowMs } = expensiveRateLimits()[kind];
  const result = rateLimit(`${kind}:${ip}`, limit, windowMs);
  if (!result.ok) {
    return NextResponse.json(
      { error: "Too many requests. Wait a moment." },
      {
        status: 429,
        headers: {
          "Retry-After": String(Math.max(1, Math.ceil(result.retryAfterMs / 1000))),
          "Cache-Control": "no-store",
        },
      },
    );
  }
  return null;
}
