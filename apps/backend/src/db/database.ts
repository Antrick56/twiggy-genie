import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { Pool, type PoolClient } from 'pg';
import { config } from '../config.js';

export type DbParam = string | number | boolean | null;

export interface DbExecutor {
  query<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T[]>;
  get<T = Record<string, unknown>>(sql: string, params?: DbParam[]): Promise<T | undefined>;
  run(sql: string, params?: DbParam[]): Promise<{ changes: number }>;
}

export interface DbClient extends DbExecutor {
  dialect: 'postgres' | 'sqlite';
  transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

function toPgPlaceholders(sql: string): string {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

function normalizeSqliteParams(params: DbParam[]): SQLInputValue[] {
  return params.map((p) => {
    if (typeof p === 'boolean') return p ? 1 : 0;
    return p;
  });
}

class SqliteExecutor implements DbExecutor {
  constructor(protected readonly db: DatabaseSync) {}

  async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const stmt = this.db.prepare(sql);
    return stmt.all(...normalizeSqliteParams(params)) as unknown as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T | undefined> {
    const stmt = this.db.prepare(sql);
    return stmt.get(...normalizeSqliteParams(params)) as unknown as T | undefined;
  }

  async run(sql: string, params: DbParam[] = []): Promise<{ changes: number }> {
    const stmt = this.db.prepare(sql);
    const info = stmt.run(...normalizeSqliteParams(params));
    return { changes: Number(info.changes ?? 0) };
  }
}

class SqliteDbClient extends SqliteExecutor implements DbClient {
  readonly dialect = 'sqlite' as const;

  constructor(dbPath: string, DatabaseSyncCtor: typeof DatabaseSync) {
    if (dbPath !== ':memory:') {
      fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    }
    const db = new DatabaseSyncCtor(dbPath);
    db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');
    super(db);
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = await fn(this);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    }
  }

  async close(): Promise<void> {
    this.db.close();
  }
}

class PgExecutor implements DbExecutor {
  constructor(private readonly runner: Pool | PoolClient) {}

  async query<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T[]> {
    const res = await this.runner.query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }

  async get<T = Record<string, unknown>>(sql: string, params: DbParam[] = []): Promise<T | undefined> {
    const rows = await this.query<T>(sql, params);
    return rows[0];
  }

  async run(sql: string, params: DbParam[] = []): Promise<{ changes: number }> {
    const res = await this.runner.query(toPgPlaceholders(sql), params);
    return { changes: res.rowCount ?? 0 };
  }
}

class PgDbClient extends PgExecutor implements DbClient {
  readonly dialect = 'postgres' as const;
  private readonly pool: Pool;

  constructor(connectionString: string) {
    const pool = new Pool({
      connectionString,
      ssl: connectionString.includes('localhost') || connectionString.includes('127.0.0.1')
        ? false
        : { rejectUnauthorized: false },
    });
    super(pool);
    this.pool = pool;
  }

  async transaction<T>(fn: (tx: DbExecutor) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(new PgExecutor(client));
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async close(): Promise<void> {
    await this.pool.end();
  }
}

export async function createDbClient(options?: { sqlitePath?: string; databaseUrl?: string }): Promise<DbClient> {
  const dbUrl = options?.databaseUrl ?? config.databaseUrl;
  let client: DbClient;
  if (dbUrl) {
    client = new PgDbClient(dbUrl);
  } else {
    const { DatabaseSync } = await import('node:sqlite');
    client = new SqliteDbClient(options?.sqlitePath ?? config.sqlitePath, DatabaseSync);
  }

  await initSchema(client);
  return client;
}

export async function initSchema(db: DbClient): Promise<void> {
  if (db.dialect === 'postgres') {
    const existing = await db.get<{ reg: string | null }>("SELECT to_regclass('public.restaurants')::text AS reg");
    if (existing?.reg) {
      return;
    }
  }

  const statements = [
    `CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      address TEXT NOT NULL DEFAULT 'MG Road, Central District',
      city TEXT NOT NULL DEFAULT 'Bengaluru',
      lat DOUBLE PRECISION,
      lng DOUBLE PRECISION,
      diet TEXT NOT NULL,
      allergens TEXT NOT NULL DEFAULT '[]',
      default_budget INTEGER NOT NULL DEFAULT 500,
      is_eval_user INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS auth_tokens (
      token_hash TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      label TEXT NOT NULL DEFAULT 'session',
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_id ON auth_tokens(user_id)`,
    `CREATE TABLE IF NOT EXISTS restaurants (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      city TEXT NOT NULL,
      cuisine TEXT NOT NULL,
      description TEXT NOT NULL,
      lat DOUBLE PRECISION NOT NULL,
      lng DOUBLE PRECISION NOT NULL,
      rating DOUBLE PRECISION NOT NULL,
      open_hours TEXT NOT NULL,
      is_open INTEGER NOT NULL,
      price_band INTEGER NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_restaurants_city ON restaurants(city)`,
    `CREATE TABLE IF NOT EXISTS dishes (
      id TEXT PRIMARY KEY,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      veg_type TEXT NOT NULL,
      jain_friendly INTEGER NOT NULL,
      spice_level INTEGER NOT NULL,
      allergens TEXT NOT NULL DEFAULT '[]',
      price INTEGER NOT NULL,
      prep_minutes INTEGER NOT NULL,
      rating DOUBLE PRECISION NOT NULL,
      is_available INTEGER NOT NULL DEFAULT 1
    )`,
    `CREATE INDEX IF NOT EXISTS idx_dishes_restaurant_id ON dishes(restaurant_id)`,
    `CREATE TABLE IF NOT EXISTS carts (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT REFERENCES restaurants(id),
      version INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    )`,
    `CREATE TABLE IF NOT EXISTS cart_items (
      id TEXT PRIMARY KEY,
      cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      dish_id TEXT NOT NULL REFERENCES dishes(id),
      quantity INTEGER NOT NULL,
      UNIQUE(cart_id, dish_id)
    )`,
    `CREATE TABLE IF NOT EXISTS order_confirmations (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      cart_id TEXT NOT NULL REFERENCES carts(id) ON DELETE CASCADE,
      cart_version INTEGER NOT NULL,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      order_total INTEGER NOT NULL,
      requires_high_value_confirm INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_order_confirmations_user_id ON order_confirmations(user_id)`,
    `CREATE TABLE IF NOT EXISTS orders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      restaurant_id TEXT NOT NULL REFERENCES restaurants(id),
      restaurant_name TEXT NOT NULL,
      confirmation_id TEXT UNIQUE NOT NULL REFERENCES order_confirmations(id),
      status TEXT NOT NULL,
      subtotal INTEGER NOT NULL,
      delivery_fee INTEGER NOT NULL,
      total INTEGER NOT NULL,
      delivery_address TEXT NOT NULL,
      estimated_eta_minutes INTEGER NOT NULL,
      items TEXT NOT NULL,
      status_history TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_orders_user_id ON orders(user_id)`,
    `CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      tool_traces TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL
    )`,
    `CREATE INDEX IF NOT EXISTS idx_chat_messages_user_id ON chat_messages(user_id)`,
  ];

  for (const sql of statements) {
    await db.run(sql);
  }
}

export function parseJsonField<T>(val: unknown, fallback: T): T {
  if (val === null || val === undefined) return fallback;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return val as T;
}
