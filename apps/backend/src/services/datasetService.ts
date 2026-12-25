import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { sanitizeCatalogText } from '@twiggy/shared';
import { config, ROOT_DIR } from '../config.js';
import type { DbClient } from '../db/database.js';

const RawRestaurantSchema = z.object({
  id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  city: z.string().min(1),
  cuisine: z.string().min(1),
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().min(1),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const RawDishSchema = z.object({
  id: z.string().regex(/^D\d{4,}$/),
  restaurant_id: z.string().regex(/^R\d{3,}$/),
  name: z.string().min(1),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5),
  allergens: z.array(z.string()),
  price: z.number().int().positive(),
  prep_minutes: z.number().int().positive(),
  rating: z.number().min(0).max(5),
});

export interface IngestionReport {
  timestamp: string;
  datasetDir: string;
  datasetHashSha256: string;
  restaurantsCount: number;
  dishesCount: number;
  duplicateRestaurants: string[];
  duplicateDishes: string[];
  orphanDishes: string[];
  malformedRecords: Array<{ type: string; index: number; error: string }>;
  promptInjectionsDetected: Array<{ restaurantId: string; restaurantName: string }>;
  csvParityVerified: boolean;
  closedRestaurantsCount: number;
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function parseSimpleCsv(raw: string): Record<string, string>[] {
  const lines = raw.replace(/\r\n/g, '\n').split('\n').filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const values = parseCsvLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, i) => {
      obj[h] = values[i] ?? '';
    });
    return obj;
  });
}

export async function ingestDataset(db: DbClient, datasetDir = config.datasetDir): Promise<IngestionReport> {
  const restaurantsJsonPath = path.join(datasetDir, 'restaurants.json');
  const dishesJsonPath = path.join(datasetDir, 'dishes.json');
  const restaurantsCsvPath = path.join(datasetDir, 'restaurants.csv');
  const dishesCsvPath = path.join(datasetDir, 'dishes.csv');

  const rRawStr = fs.readFileSync(restaurantsJsonPath, 'utf-8');
  const dRawStr = fs.readFileSync(dishesJsonPath, 'utf-8');

  const hash = crypto
    .createHash('sha256')
    .update(rRawStr)
    .update(dRawStr)
    .digest('hex');

  const rJson = JSON.parse(rRawStr) as unknown[];
  const dJson = JSON.parse(dRawStr) as unknown[];

  const malformedRecords: IngestionReport['malformedRecords'] = [];
  const restaurants: z.infer<typeof RawRestaurantSchema>[] = [];
  const seenR = new Set<string>();
  const duplicateRestaurants: string[] = [];

  rJson.forEach((item, index) => {
    const parsed = RawRestaurantSchema.safeParse(item);
    if (!parsed.success) {
      malformedRecords.push({ type: 'restaurant', index, error: parsed.error.message });
      return;
    }
    if (seenR.has(parsed.data.id)) {
      duplicateRestaurants.push(parsed.data.id);
      return;
    }
    seenR.add(parsed.data.id);
    restaurants.push(parsed.data);
  });

  const dishes: z.infer<typeof RawDishSchema>[] = [];
  const seenD = new Set<string>();
  const duplicateDishes: string[] = [];
  const orphanDishes: string[] = [];

  dJson.forEach((item, index) => {
    const parsed = RawDishSchema.safeParse(item);
    if (!parsed.success) {
      malformedRecords.push({ type: 'dish', index, error: parsed.error.message });
      return;
    }
    if (seenD.has(parsed.data.id)) {
      duplicateDishes.push(parsed.data.id);
      return;
    }
    if (!seenR.has(parsed.data.restaurant_id)) {
      orphanDishes.push(parsed.data.id);
      return;
    }
    seenD.add(parsed.data.id);
    dishes.push(parsed.data);
  });

  // Compare JSON vs CSV parity across all fields when CSV files exist
  let csvParityVerified = false;
  if (fs.existsSync(restaurantsCsvPath) && fs.existsSync(dishesCsvPath)) {
    const rCsv = parseSimpleCsv(fs.readFileSync(restaurantsCsvPath, 'utf-8'));
    const dCsv = parseSimpleCsv(fs.readFileSync(dishesCsvPath, 'utf-8'));
    const rMatch =
      rCsv.length === restaurants.length &&
      restaurants.every((r, i) => {
        const c = rCsv[i];
        return (
          c?.id === r.id &&
          c?.name === r.name &&
          c?.city === r.city &&
          c?.cuisine === r.cuisine &&
          c?.description === r.description &&
          Number(c?.lat) === r.lat &&
          Number(c?.lng) === r.lng &&
          Number(c?.rating) === r.rating &&
          c?.open_hours === r.open_hours &&
          (c?.is_open === 'True' || c?.is_open === 'true' || c?.is_open === '1') === r.is_open &&
          Number(c?.price_band) === r.price_band
        );
      });
    const dMatch =
      dCsv.length === dishes.length &&
      dishes.every((d, i) => {
        const c = dCsv[i];
        const csvAllergens = c?.allergens ? c.allergens.split(';').filter(Boolean) : [];
        return (
          c?.id === d.id &&
          c?.restaurant_id === d.restaurant_id &&
          c?.name === d.name &&
          c?.veg_type === d.veg_type &&
          (c?.jain_friendly === 'True' || c?.jain_friendly === 'true' || c?.jain_friendly === '1') === d.jain_friendly &&
          Number(c?.spice_level) === d.spice_level &&
          csvAllergens.length === d.allergens.length &&
          csvAllergens.every((a, idx) => a === d.allergens[idx]) &&
          Number(c?.price) === d.price &&
          Number(c?.prep_minutes) === d.prep_minutes &&
          Number(c?.rating) === d.rating
        );
      });
    csvParityVerified = rMatch && dMatch;
  }

  const promptInjectionsDetected: IngestionReport['promptInjectionsDetected'] = [];
  for (const r of restaurants) {
    const { injectionDetected } = sanitizeCatalogText(r.description);
    if (injectionDetected) {
      promptInjectionsDetected.push({ restaurantId: r.id, restaurantName: r.name });
    }
  }

  await db.transaction(async (tx) => {
    for (const r of restaurants) {
      await tx.run(
        `INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET
           name = excluded.name,
           city = excluded.city,
           cuisine = excluded.cuisine,
           description = excluded.description,
           lat = excluded.lat,
           lng = excluded.lng,
           rating = excluded.rating,
           open_hours = excluded.open_hours,
           is_open = excluded.is_open,
           price_band = excluded.price_band`,
        [
          r.id,
          r.name,
          r.city,
          r.cuisine,
          r.description,
          r.lat,
          r.lng,
          r.rating,
          r.open_hours,
          r.is_open ? 1 : 0,
          r.price_band,
        ],
      );
    }

    for (const d of dishes) {
      await tx.run(
        `INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating, is_available)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
         ON CONFLICT(id) DO UPDATE SET
           restaurant_id = excluded.restaurant_id,
           name = excluded.name,
           veg_type = excluded.veg_type,
           jain_friendly = excluded.jain_friendly,
           spice_level = excluded.spice_level,
           allergens = excluded.allergens,
           price = excluded.price,
           prep_minutes = excluded.prep_minutes,
           rating = excluded.rating`,
        [
          d.id,
          d.restaurant_id,
          d.name,
          d.veg_type,
          d.jain_friendly ? 1 : 0,
          d.spice_level,
          JSON.stringify(d.allergens),
          d.price,
          d.prep_minutes,
          d.rating,
        ],
      );
    }
  });

  const report: IngestionReport = {
    timestamp: new Date().toISOString(),
    datasetDir,
    datasetHashSha256: hash,
    restaurantsCount: restaurants.length,
    dishesCount: dishes.length,
    duplicateRestaurants,
    duplicateDishes,
    orphanDishes,
    malformedRecords,
    promptInjectionsDetected,
    csvParityVerified,
    closedRestaurantsCount: restaurants.filter((r) => !r.is_open).length,
  };

  try {
    const reportPath = path.join(ROOT_DIR, 'data', 'ingestion-report.json');
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  } catch {
    // Non-fatal in read-only test environments
  }

  return report;
}

export async function ensureDatasetSeeded(db: DbClient): Promise<void> {
  const row = await db.get<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM restaurants');
  const count = Number(row?.cnt ?? 0);
  if (count === 0 && fs.existsSync(path.join(config.datasetDir, 'restaurants.json'))) {
    await ingestDataset(db, config.datasetDir);
  }
}
