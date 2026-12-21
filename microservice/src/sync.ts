// Background sync: followed packages get new versions, every import records whether its source was withdrawn.

import { serviceClient, subscribedTenants } from "./context.js";
import { syncAllImports } from "./hub.js";

const intervalMs = Math.max(60_000, Number(process.env.HUB_SYNC_INTERVAL_SECONDS ?? 300) * 1000);
let running = false;

/** One pass over every tenant the hub runs in, each with its own service user. */
export async function syncAll(): Promise<void> {
  if (running) return; // a slow pass must not overlap the next one
  running = true;
  const started = Date.now();
  let added = 0;
  try {
    for (const tenant of await subscribedTenants()) {
      try {
        const client = await serviceClient(tenant);
        const { domainName } = await client.get<{ domainName: string }>("/tenant/currentTenant");
        const results = await syncAllImports({ client, tenant, domain: domainName });
        for (const r of results) {
          added += r.added.length;
          if (r.added.length) console.log(`sync: ${tenant} import ${r.localId} got ${r.added.join(", ")}`);
        }
      } catch (e) {
        console.warn(`sync: tenant ${tenant} failed:`, (e as Error).message);
      }
    }
  } finally {
    running = false;
  }
  if (added) console.log(`sync: pass done in ${Date.now() - started} ms, ${added} versions added`);
}

/** Starts the periodic sync; the first pass runs a minute after startup. */
export function startSync() {
  setTimeout(() => {
    void syncAll();
    setInterval(() => void syncAll(), intervalMs);
  }, 60_000);
  console.log(`sync: every ${intervalMs / 1000} s`);
}
