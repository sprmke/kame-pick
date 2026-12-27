import { createHash } from "node:crypto";

/** Primary checkout port. */
const DEFAULT_DEV_PORT = 3000;
const PORT_RANGE = 100;

/** Sticky port in 3300-3399 for a worktree path. */
export function worktreePort(worktree) {
  const hash = createHash("sha1").update(worktree).digest().readUInt16BE(0);
  return 3300 + (hash % PORT_RANGE);
}

function stickyPort() {
  const worktree = process.env.ORCA_WORKTREE_PATH;
  const root = process.env.ORCA_ROOT_PATH;
  if (!worktree || worktree === root) return DEFAULT_DEV_PORT;
  return worktreePort(worktree);
}

/** Local Vite port. The worktree launcher bumps it on a collision. */
export const LOCAL_DEV_PORT =
  Number(process.env.LOCAL_DEV_PORT) || stickyPort();
