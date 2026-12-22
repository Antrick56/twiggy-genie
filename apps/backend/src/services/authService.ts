import crypto from 'node:crypto';
import {
  CITY_CENTERS,
  normalizeAllergenList,
  type DietType,
  type UserProfile,
} from '@twiggy/shared';
import { parseJsonField, type DbClient } from '../db/database.js';

export class AuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 401,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

interface UserRow {
  id: string;
  name: string;
  email: string;
  password_hash: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string;
  default_budget: number;
  is_eval_user: number | boolean;
  created_at: string;
  updated_at: string;
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function mapUserRow(row: UserRow): UserProfile {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    address: row.address,
    city: row.city,
    lat: row.lat,
    lng: row.lng,
    diet: row.diet,
    allergens: parseJsonField<string[]>(row.allergens, []),
    defaultBudget: Number(row.default_budget),
    isEvalUser: Boolean(row.is_eval_user),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export class AuthService {
  constructor(private readonly db: DbClient) {}

  private async issueToken(userId: string, label = 'session', ttlDays = 30): Promise<string> {
    const rawToken = `tg_${crypto.randomBytes(32).toString('base64url')}`;
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expires = new Date(now.getTime() + ttlDays * 24 * 60 * 60 * 1000);

    await this.db.run(
      `INSERT INTO auth_tokens (token_hash, user_id, label, expires_at, revoked_at, created_at)
       VALUES (?, ?, ?, ?, NULL, ?)`,
      [tokenHash, userId, label, expires.toISOString(), now.toISOString()],
    );

    return rawToken;
  }

  async register(input: {
    name: string;
    email: string;
    password: string;
    address: string;
    city: string;
    diet: DietType;
    allergens: string[];
    defaultBudget: number;
  }): Promise<{ user: UserProfile; token: string }> {
    const email = input.email.toLowerCase();
    const existing = await this.db.get<{ id: string }>('SELECT id FROM users WHERE email = ?', [email]);
    if (existing) {
      throw new AuthError('An account with this email already exists.', 409);
    }

    const id = `usr_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const coords = CITY_CENTERS[input.city] ?? CITY_CENTERS.Bengaluru;
    const normalizedAllergens = normalizeAllergenList(input.allergens);
    const passwordHash = hashPassword(input.password);

    await this.db.run(
      `INSERT INTO users (id, name, email, password_hash, address, city, lat, lng, diet, allergens, default_budget, is_eval_user, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        id,
        input.name,
        email,
        passwordHash,
        input.address,
        input.city,
        coords.lat,
        coords.lng,
        input.diet,
        JSON.stringify(normalizedAllergens),
        input.defaultBudget,
        now,
        now,
      ],
    );

    const row = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
    const token = await this.issueToken(id, 'web');
    return { user: mapUserRow(row!), token };
  }

  async login(email: string, password: string): Promise<{ user: UserProfile; token: string }> {
    const row = await this.db.get<UserRow>('SELECT * FROM users WHERE email = ?', [email.toLowerCase()]);
    if (!row || !verifyPassword(password, row.password_hash)) {
      throw new AuthError('Invalid email or password.', 401);
    }
    const token = await this.issueToken(row.id, 'web');
    return { user: mapUserRow(row), token };
  }

  async createEvalToken(input: {
    diet: DietType;
    allergens: string[];
    city: string;
    budget: number;
    name?: string;
    address?: string;
  }): Promise<{ token: string; user: UserProfile }> {
    const id = `eval_${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const coords = CITY_CENTERS[input.city] ?? CITY_CENTERS.Bengaluru;
    const normalizedAllergens = normalizeAllergenList(input.allergens);
    const randomPwHash = hashPassword(crypto.randomBytes(24).toString('hex'));

    await this.db.run(
      `INSERT INTO users (id, name, email, password_hash, address, city, lat, lng, diet, allergens, default_budget, is_eval_user, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
      [
        id,
        input.name ?? `Eval User (${input.city})`,
        `${id}@eval.twiggy-genie.local`,
        randomPwHash,
        input.address ?? `${input.city} Central`,
        input.city,
        coords.lat,
        coords.lng,
        input.diet,
        JSON.stringify(normalizedAllergens),
        input.budget,
        now,
        now,
      ],
    );

    const row = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
    const token = await this.issueToken(id, 'eval-mcp', 7);
    return { token, user: mapUserRow(row!) };
  }

  async verifyBearerToken(rawToken: string): Promise<UserProfile> {
    if (!rawToken || !rawToken.trim()) {
      throw new AuthError('Missing bearer token.', 401);
    }
    const tokenHash = hashToken(rawToken.trim());
    const tokenRow = await this.db.get<{ user_id: string; expires_at: string; revoked_at: string | null }>(
      'SELECT user_id, expires_at, revoked_at FROM auth_tokens WHERE token_hash = ?',
      [tokenHash],
    );

    if (!tokenRow || tokenRow.revoked_at) {
      throw new AuthError('Invalid or revoked bearer token.', 401);
    }
    if (new Date(tokenRow.expires_at).getTime() <= Date.now()) {
      throw new AuthError('Bearer token has expired.', 401);
    }

    const userRow = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [tokenRow.user_id]);
    if (!userRow) {
      throw new AuthError('Authenticated user not found.', 401);
    }
    return mapUserRow(userRow);
  }

  async logout(rawToken: string): Promise<void> {
    const tokenHash = hashToken(rawToken.trim());
    await this.db.run('UPDATE auth_tokens SET revoked_at = ? WHERE token_hash = ?', [
      new Date().toISOString(),
      tokenHash,
    ]);
  }

  async getProfile(userId: string): Promise<UserProfile> {
    const row = await this.db.get<UserRow>('SELECT * FROM users WHERE id = ?', [userId]);
    if (!row) throw new AuthError('User not found.', 404);
    return mapUserRow(row);
  }

  async updateProfile(
    userId: string,
    updates: {
      name?: string;
      address?: string;
      city?: string;
      diet?: DietType;
      allergens?: string[];
      defaultBudget?: number;
    },
  ): Promise<UserProfile> {
    const current = await this.getProfile(userId);
    const nextCity = updates.city ?? current.city;
    const coords = updates.city ? (CITY_CENTERS[nextCity] ?? { lat: current.lat, lng: current.lng }) : { lat: current.lat, lng: current.lng };
    const nextAllergens =
      updates.allergens !== undefined ? normalizeAllergenList(updates.allergens) : current.allergens;
    const now = new Date().toISOString();

    await this.db.run(
      `UPDATE users
       SET name = ?, address = ?, city = ?, lat = ?, lng = ?, diet = ?, allergens = ?, default_budget = ?, updated_at = ?
       WHERE id = ?`,
      [
        updates.name ?? current.name,
        updates.address ?? current.address,
        nextCity,
        coords.lat,
        coords.lng,
        updates.diet ?? current.diet,
        JSON.stringify(nextAllergens),
        updates.defaultBudget ?? current.defaultBudget,
        now,
        userId,
      ],
    );

    return this.getProfile(userId);
  }
}
