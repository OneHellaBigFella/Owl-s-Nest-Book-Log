import "server-only";
import { createBackend } from "../sheets";
import { Store, type Tx } from "../sheets/store";
import type { Change } from "../ops";

const g = globalThis as unknown as { __shelfStore?: Store };

/** One Store per server instance (survives hot reloads in dev). */
export function getStore(): Store {
  return (g.__shelfStore ??= new Store(createBackend(), { cacheMs: 15_000 }));
}

export function applyToTx(tx: Tx, changes: Change[]) {
  for (const c of changes) {
    if (c.t === "insert") tx.insert(c.tab, c.rec as never);
    else if (c.t === "update") tx.update(c.tab, c.id, c.patch as never, c.base as never);
    else if (c.t === "delete") tx.delete(c.tab, c.ids);
    else tx.setSetting(c.key, c.value);
  }
}
