import { slugFromName } from "./validation";

/** Same verified email may buy as a new brand; never overwrite another channel's identity. */
export function shouldReuseBroadcaster(
  existingName: string,
  incomingName: string,
): boolean {
  return slugFromName(existingName) === slugFromName(incomingName);
}
