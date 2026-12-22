import { createDbClient } from '../db/database.js';
import { ingestDataset } from '../services/datasetService.js';

async function main() {
  const db = await createDbClient();
  try {
    const report = await ingestDataset(db);
    console.log(JSON.stringify(report, null, 2));
  } finally {
    await db.close();
  }
}

main().catch((err) => {
  console.error('Ingestion failed:', err);
  process.exit(1);
});
