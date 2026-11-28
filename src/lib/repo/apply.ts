import type { Change } from "../ops";
import type { Tx } from "./repo";

/** Queue an op's row changes on a Tx. */
export function applyToTx(tx: Tx, changes: Change[]) {
  for (const c of changes) {
    if (c.t === "insert") tx.insert(c.tab, c.rec as never);
    else if (c.t === "update") tx.update(c.tab, c.id, c.patch as never, c.base as never);
    else if (c.t === "delete") tx.delete(c.tab, c.ids);
    else tx.setSetting(c.key, c.value);
  }
}
