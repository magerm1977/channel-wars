export const CHANNEL_COUNT = 69 as const;

export const CHANNEL_IDENTITIES = {
  1: "THE ORIGINAL",
  2: "THE SEQUEL",
  3: "THE VCR",
  4: "THE FOURTH",
  5: "HIGH FIVE",
  6: "SIX PACK",
  7: "LUCKY SEVEN",
  8: "INFINITY",
  9: "CLOUD NINE",
  10: "PERFECT TEN",
  11: "TURN IT UP",
  12: "THE DOZEN",
  13: "THE CURSED",
  14: "FORTNIGHT",
  15: "QUARTER HOUR",
  16: "SWEET SIXTEEN",
  17: "MAGAZINE",
  18: "LEGAL",
  19: "LATE SHOW",
  20: "SCORE",
  21: "BLACKJACK",
  22: "DOUBLE TWO",
  23: "THE ENIGMA",
  24: "ALL DAY",
  25: "QUARTER",
  26: "ALPHABET",
  27: "THE CLUB",
  28: "DAYS",
  29: "LEAP YEAR",
  30: "PRIME TIME",
  31: "CALENDAR",
  32: "32-BIT",
  33: "LONG PLAY",
  34: "STUDIO",
  35: "MM",
  36: "TRIPLE DOZEN",
  37: "PRIME CUT",
  38: "TEST PATTERN",
  39: "STEPS",
  40: "FORTY WINKS",
  41: "THE LOCAL",
  42: "THE ANSWER",
  43: "THE MIX",
  44: "BACKBONE",
  45: "SIDE A",
  46: "TWO DOZEN",
  47: "THE AGENT",
  48: "THE SET",
  49: "SEVEN SQUARED",
  50: "HALF CENTURY",
  51: "CLASSIFIED",
  52: "THE DECK",
  53: "THE WEEK",
  54: "STUDIO HOUR",
  55: "NIGHT OWL",
  56: "THE FIFTIES",
  57: "THE VARIETY",
  58: "FIFTY-ATE",
  59: "MINUTE",
  60: "THE HOUR",
  61: "THE EXIT",
  62: "THE ROUTE",
  63: "ENDGAME",
  64: "64-BIT",
  65: "OVERTIME",
  66: "EXECUTE",
  67: "SIX SEVEN",
  68: "ALMOST NICE",
  69: "NICE",
} as const satisfies Record<number, string>;

export type ChannelNumber = keyof typeof CHANNEL_IDENTITIES;

export function isChannelNumber(value: number): value is ChannelNumber {
  return Number.isInteger(value) && value >= 1 && value <= CHANNEL_COUNT;
}

export function parseChannelNumber(raw: string | number): ChannelNumber | null {
  const value = typeof raw === "number" ? raw : Number.parseInt(raw, 10);
  if (!isChannelNumber(value)) return null;
  return value;
}

export function getChannelIdentity(number: ChannelNumber): string {
  return CHANNEL_IDENTITIES[number];
}

export function allChannelNumbers(): ChannelNumber[] {
  return Array.from({ length: CHANNEL_COUNT }, (_, i) => (i + 1) as ChannelNumber);
}
