export function visitsSentTotal(outboundClicks: number, xClicks: number): number {
  const outbound = Number.isFinite(outboundClicks) ? Math.max(0, outboundClicks) : 0;
  const x = Number.isFinite(xClicks) ? Math.max(0, xClicks) : 0;
  return outbound + x;
}

export function formatVisitsSent(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `${safe} VISITS SENT`;
}

export function formatCrtVisitsSent(count: number): string {
  const safe = Number.isFinite(count) && count > 0 ? Math.floor(count) : 0;
  return `VISITS SENT · ${safe}`;
}

export type OccupancyVisitRow = {
  channelNumber: number;
  broadcasterId: string;
  occupancyEndedAt: string | null;
  outboundClicks: number;
  xClicks: number;
};

export function currentOccupancyVisitsByChannel(
  rows: OccupancyVisitRow[],
): Map<number, number> {
  const totals = new Map<number, number>();
  for (const row of rows) {
    if (row.occupancyEndedAt) continue;
    totals.set(row.channelNumber, visitsSentTotal(row.outboundClicks, row.xClicks));
  }
  return totals;
}

export function lifetimeVisitsByBroadcaster(rows: OccupancyVisitRow[]): Map<string, number> {
  const totals = new Map<string, number>();
  for (const row of rows) {
    const amount = visitsSentTotal(row.outboundClicks, row.xClicks);
    totals.set(row.broadcasterId, (totals.get(row.broadcasterId) ?? 0) + amount);
  }
  return totals;
}

export function transferChannelOccupancy(
  rows: OccupancyVisitRow[],
  channelNumber: number,
  newBroadcasterId: string,
): OccupancyVisitRow[] {
  const next: OccupancyVisitRow[] = rows.map((row) =>
    row.channelNumber === channelNumber && !row.occupancyEndedAt
      ? { ...row, occupancyEndedAt: new Date().toISOString() }
      : row,
  );
  next.push({
    channelNumber,
    broadcasterId: newBroadcasterId,
    occupancyEndedAt: null,
    outboundClicks: 0,
    xClicks: 0,
  });
  return next;
}
