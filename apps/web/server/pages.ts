import assert from "node:assert/strict";
import {rpc} from "@stellar/stellar-sdk";

// RPC cursors encode a TOID and event index. The first 32 bits are the ledger.
// Stop at a fixed exclusive end, even if new ledgers close during pagination.
export async function collect(source: Pick<rpc.Server,"getEvents">, start: number, end: number,
  contractIds: string[], limit=200) {
  const filters: rpc.Api.EventFilter[] = [{type:"contract",contractIds}];
  const events: rpc.Api.EventResponse[] = [];
  let cursor = "";
  const finish = ((BigInt(end)<<32n)-1n).toString().padStart(19,"0")+"-4294967295";
  for (;;) {
    const page: rpc.Api.GetEventsResponse = await source.getEvents(cursor ?
      {filters,cursor,limit} : {filters,startLedger:start,endLedger:end,limit});
    assert.ok(page.oldestLedger <= start && page.latestLedger >= end-1, "Retention gap");
    assert.ok(/^\d{19}-\d{10}$/.test(page.cursor) && page.cursor > cursor, "Stalled cursor");
    for (const e of page.events) {
      if (e.ledger >= end) return events;
      assert.ok(e.ledger >= start && e.id > cursor && e.id <= page.cursor && e.id > (events.at(-1)?.id ?? ""));
      events.push(e);
    }
    if (page.cursor >= finish) return events;
    cursor = page.cursor;
  }
}
