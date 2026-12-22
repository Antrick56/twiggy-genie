import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '../../..');

dotenv.config({ path: path.join(ROOT_DIR, '.env') });

export const config = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  frontendOrigin: process.env.FRONTEND_ORIGIN ?? 'http://localhost:5173',
  publicApiUrl: process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,
  databaseUrl: process.env.DATABASE_URL ?? '',
  sqlitePath:
    process.env.SQLITE_PATH ??
    (process.env.VERCEL ? '/tmp/twiggy-local.db' : path.join(ROOT_DIR, 'data', 'local.db')),
  authSecret: process.env.AUTH_SECRET ?? 'twiggy-genie-dev-secret-change-in-prod',
  confirmationTtlSeconds: Number(process.env.CONFIRMATION_TTL_SECONDS ?? 600),
  orderSimAutoAdvance: process.env.ORDER_SIM_AUTO_ADVANCE === 'true',
  datasetDir:
    process.env.DATASET_DIR ??
    path.join(ROOT_DIR, 'data', 'raw', 'extracted', 'twiggy_genie_v1'),
  aiProvider: process.env.AI_PROVIDER ?? '',
  aiModel: process.env.AI_MODEL ?? '',
  aiGatewayApiKey: process.env.AI_GATEWAY_API_KEY ?? '',
  vercelOidcToken: process.env.VERCEL_OIDC_TOKEN ?? '',
  aiGatewayModel: process.env.AI_GATEWAY_MODEL ?? 'openai/gpt-4o-mini',
  openaiApiKey: process.env.OPENAI_API_KEY ?? '',
  googleApiKey: process.env.GOOGLE_GENERATIVE_AI_API_KEY ?? '',
  anthropicApiKey: process.env.ANTHROPIC_API_KEY ?? '',
};
