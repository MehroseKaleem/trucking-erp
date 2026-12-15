// Daily backup: writes backups/trucking-erp-YYYY-MM-DD.json and keeps the last 30 days.
// Run: npm run db:backup   (schedule it daily with Windows Task Scheduler or cron)
import { mkdir, readdir, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { exportAllData } from "../src/lib/backup";
import { db } from "../src/lib/db";

const KEEP_DAYS = 30;
const dir = path.resolve(process.env.BACKUP_DIR || "backups");

async function main() {
  await mkdir(dir, { recursive: true });
  const data = await exportAllData();
  const file = path.join(dir, `trucking-erp-${data.exportedAt.slice(0, 10)}.json`);
  await writeFile(file, JSON.stringify(data));
  console.log(`Backup written: ${file}`);

  const cutoff = Date.now() - KEEP_DAYS * 86400000;
  for (const f of await readdir(dir)) {
    const m = f.match(/^trucking-erp-(\d{4}-\d{2}-\d{2})\.json$/);
    if (m && new Date(m[1]).getTime() < cutoff) {
      await unlink(path.join(dir, f));
      console.log(`Removed old backup: ${f}`);
    }
  }
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => db.$disconnect());
