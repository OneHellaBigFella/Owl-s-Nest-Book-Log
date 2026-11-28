import "server-only";
import { createBackend } from "../sheets";
import { Store } from "../sheets/store";

const g = globalThis as unknown as { __shelfStore?: Store };

/** One Store per server instance (survives hot reloads in dev). */
export function getStore(): Store {
  return (g.__shelfStore ??= new Store(createBackend(), { cacheMs: 15_000 }));
}

export { applyToTx } from "./store.apply";
