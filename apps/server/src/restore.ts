import { restoreBackup, listBackups } from './backups.js';
import { backupSettings, dbPath, inspectPort } from './config.js';

// pnpm --filter @simsand/server restore [backup]
// Restores the named backup, or the newest one, into the database the server
// would open. Stop the server first; this refuses while one answers locally.
async function main(): Promise<void> {
  const target = dbPath();
  const named = process.argv[2];
  const backup = named ?? listBackups(backupSettings().dir).at(-1);

  if (!backup) throw new Error(`No backups in ${backupSettings().dir}`);

  const running = await fetch(`http://127.0.0.1:${inspectPort()}/health`, { signal: AbortSignal.timeout(1000) })
    .then(() => true, () => false);

  if (running) throw new Error(`A server is answering on port ${inspectPort()}; stop it before restoring`);

  const { tick, kept } = restoreBackup(backup, target);

  console.log(`Restored ${backup} into ${target} (world at tick ${tick}).`);
  if (kept) console.log(`The database it replaced is at ${kept}.`);
  console.log('Start the server to resume that world.');
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
