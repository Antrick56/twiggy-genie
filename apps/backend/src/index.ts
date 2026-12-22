import { config } from './config.js';
import { createDbClient } from './db/database.js';
import { ensureDatasetSeeded } from './services/datasetService.js';
import { createApp } from './app.js';

async function main() {
  const db = await createDbClient();
  await ensureDatasetSeeded(db);

  const ctx = createApp(db);
  const server = ctx.app.listen(config.port, () => {
    const base = `http://localhost:${config.port}`;
    ctx.setPublicBaseUrl(base);
    console.log(`Twiggy Genie API & MCP server listening on ${base}`);
    console.log(`MCP Streamable HTTP endpoint: ${base}/mcp`);
  });

  const shutdown = async () => {
    ctx.commerceService.shutdown();
    server.close();
    await db.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start backend server:', err);
  process.exit(1);
});
