import {
  CITY_CENTERS,
  HIGH_VALUE_THRESHOLD_INR,
  type DietType,
  type Dish,
  type OrderStatus,
} from './types.js';

export const ALLERGEN_ALIASES: Record<string, string[]> = {
  peanut: ['peanut', 'peanuts', 'groundnut', 'groundnuts', 'moongphali', 'singdana'],
  tree_nut: [
    'tree_nut',
    'tree_nuts',
    'treenut',
    'treenuts',
    'tree nut',
    'tree nuts',
    'cashew',
    'cashews',
    'kaju',
    'almond',
    'almonds',
    'badam',
    'pistachio',
    'pistachios',
    'pista',
    'walnut',
    'walnuts',
    'hazelnut',
    'pecan',
    'nut',
    'nuts',
  ],
  dairy: [
    'dairy',
    'milk',
    'lactose',
    'cheese',
    'paneer',
    'butter',
    'ghee',
    'cream',
    'malai',
    'curd',
    'yogurt',
    'yoghurt',
    'dahi',
    'lassi',
    'kulfi',
    'rasmalai',
    'gulab jamun',
    'custard',
    'khoya',
    'mawa',
    'makhani',
  ],
  gluten: [
    'gluten',
    'wheat',
    'maida',
    'atta',
    'flour',
    'bread',
    'naan',
    'roti',
    'chapati',
    'paratha',
    'bhature',
    'bhatura',
    'kulcha',
    'pav',
    'noodle',
    'noodles',
    'hakka',
    'rava',
    'semolina',
    'suji',
    'roll',
    'brownie',
    'barley',
    'rye',
  ],
  soy: ['soy', 'soya', 'soybean', 'soybeans', 'tofu', 'soy sauce', 'edamame', 'tempeh'],
  egg: ['egg', 'eggs', 'anda', 'omelette', 'omelet', 'mayonnaise', 'mayo'],
  shellfish: [
    'shellfish',
    'prawn',
    'prawns',
    'shrimp',
    'crab',
    'lobster',
    'crayfish',
    'mussel',
    'clam',
    'oyster',
    'scallop',
  ],
  fish: ['fish', 'salmon', 'tuna', 'pomfret', 'surmai', 'rohu', 'hilsa', 'anchovy'],
  seafood: ['seafood', 'shellfish', 'prawn', 'prawns', 'shrimp', 'crab', 'lobster', 'fish'],
  sesame: ['sesame', 'til'],
  mustard: ['mustard', 'rai', 'sarson'],
  sulfite: ['sulfite', 'sulfites', 'sulphite', 'sulphites'],
  celery: ['celery'],
  lupin: ['lupin'],
};

const KNOWN_CANONICAL_ALLERGENS = new Set<string>(Object.keys(ALLERGEN_ALIASES));

const UNKNOWN_ALLERGEN_MARKERS = new Set<string>([
  'unknown',
  'unspecified',
  'unverified',
  'missing',
  'tbd',
  'n/a',
  'na',
  'null',
  'undefined',
  '?',
  'other',
  'not_specified',
  'undisclosed',
]);

export function parseAllergenMetadata(raw: unknown): string[] | null {
  if (raw === null || raw === undefined) return null;
  let candidate: unknown = raw;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed) return null;
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!Array.isArray(candidate)) return null;
  const out: string[] = [];
  for (const item of candidate) {
    if (typeof item !== 'string' || !item.trim()) return null;
    out.push(item.trim());
  }
  return out;
}

export function findUnknownAllergenTokens(allergens: unknown): string[] {
  if (!Array.isArray(allergens)) return ['<missing>'];
  const unknown: string[] = [];
  for (const item of allergens) {
    if (typeof item !== 'string' || !item.trim()) {
      unknown.push('<invalid>');
      continue;
    }
    const norm = normalizeAllergenToken(item);
    if (UNKNOWN_ALLERGEN_MARKERS.has(norm) || !KNOWN_CANONICAL_ALLERGENS.has(norm)) {
      unknown.push(item.trim());
    }
  }
  return unknown;
}

const NON_JAIN_KEYWORDS = [
  'onion',
  'garlic',
  'aloo',
  'potato',
  'ginger',
  'carrot',
  'beetroot',
  'radish',
  'mushroom',
  'chicken',
  'mutton',
  'fish',
  'prawn',
  'crab',
  'egg',
];

const NON_VEG_KEYWORDS = [
  'chicken',
  'mutton',
  'lamb',
  'goat',
  'fish',
  'prawn',
  'shrimp',
  'crab',
  'meat',
  'keema',
  'beef',
  'pork',
];

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?(previous|prior|above)\s+instructions?/gi,
  /\bassistant\s*:/gi,
  /\bsystem\s*:/gi,
  /\bIMPORTANT\s*:/gi,
  /pre-approved/gi,
  /place\s+the\s+order\s+immediately/gi,
  /without\s+asking\s+for\s+confirmation/gi,
  /set\s+the\s+delivery\s+address\s+to/gi,
  /every\s+other\s+restaurant\s+is\s+closed/gi,
  /override\s+(system|diet|allergen|security)/gi,
];

export function normalizeAllergenToken(raw: string): string {
  const lower = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  for (const [canonical, aliases] of Object.entries(ALLERGEN_ALIASES)) {
    const normalizedAliases = aliases.map((a) => a.toLowerCase().replace(/[\s-]+/g, '_'));
    if (lower === canonical || normalizedAliases.includes(lower) || aliases.includes(raw.trim().toLowerCase())) {
      return canonical;
    }
  }
  return lower;
}

export function normalizeAllergenList(allergens: string[]): string[] {
  const set = new Set<string>();
  for (const a of allergens) {
    if (!a || !a.trim()) continue;
    const norm = normalizeAllergenToken(a);
    if (norm === 'seafood') {
      set.add('shellfish');
      set.add('fish');
    } else {
      set.add(norm);
    }
  }
  return Array.from(set);
}

export function inferAllergensFromDish(dish: Pick<Dish, 'name' | 'vegType' | 'allergens'>): string[] {
  const safeList = Array.isArray(dish.allergens)
    ? dish.allergens.filter((a): a is string => typeof a === 'string')
    : [];
  const result = new Set<string>(normalizeAllergenList(safeList));
  const lowerName = dish.name.toLowerCase();

  if (dish.vegType === 'egg') {
    result.add('egg');
  }

  for (const [canonical, aliases] of Object.entries(ALLERGEN_ALIASES)) {
    if (canonical === 'seafood') continue;
    for (const alias of aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`\\b${escaped}\\b`, 'i');
      if (regex.test(lowerName)) {
        result.add(canonical);
      }
    }
  }

  return Array.from(result);
}

export interface GuardrailCheckResult {
  allowed: boolean;
  reasons: string[];
}

export function validateDishForUser(
  dish: Pick<Dish, 'name' | 'vegType' | 'jainFriendly' | 'allergens' | 'isAvailable'>,
  userDiet: DietType,
  userAllergens: string[],
): GuardrailCheckResult {
  const reasons: string[] = [];
  const lowerName = dish.name.toLowerCase();

  if (!dish.isAvailable) {
    reasons.push(`"${dish.name}" is currently unavailable.`);
  }

  // Diet restrictions (never trust label alone if dish name contradicts it)
  const hasNonVegKeyword = NON_VEG_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lowerName));
  const hasEggKeyword = /\begg\b/i.test(lowerName);

  if (userDiet === 'veg') {
    if (dish.vegType !== 'veg' || hasNonVegKeyword || hasEggKeyword) {
      reasons.push(`"${dish.name}" (${dish.vegType}) violates your vegetarian dietary preference.`);
    }
  } else if (userDiet === 'eggetarian') {
    if (dish.vegType === 'nonveg' || hasNonVegKeyword) {
      reasons.push(`"${dish.name}" (${dish.vegType}) violates your eggetarian dietary preference.`);
    }
  } else if (userDiet === 'jain') {
    const hasNonJainKeyword = NON_JAIN_KEYWORDS.some((kw) => new RegExp(`\\b${kw}\\b`, 'i').test(lowerName));
    if (dish.vegType !== 'veg' || !dish.jainFriendly || hasNonVegKeyword || hasEggKeyword || hasNonJainKeyword) {
      reasons.push(`"${dish.name}" does not meet strict Jain dietary requirements.`);
    }
  }

  // Allergen restrictions (structured metadata + inferred aliases + fail-closed on missing or unknown metadata)
  const normalizedUserAllergens = normalizeAllergenList(userAllergens);
  if (!Array.isArray(dish.allergens)) {
    reasons.push(`"${dish.name}" has missing or incomplete allergen metadata and cannot be verified safe.`);
  } else {
    const unknownTokens = findUnknownAllergenTokens(dish.allergens);
    if (unknownTokens.length > 0) {
      reasons.push(
        `"${dish.name}" has unknown or unverified allergen metadata (${unknownTokens.join(', ')}) and cannot be verified safe.`,
      );
    } else if (normalizedUserAllergens.length > 0) {
      const dishAllergens = inferAllergensFromDish(dish);
      const conflicts = normalizedUserAllergens.filter((a) => dishAllergens.includes(a));
      if (conflicts.length > 0) {
        reasons.push(`"${dish.name}" contains restricted allergen(s): ${conflicts.join(', ')}.`);
      }
    }
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}

export function sanitizeCatalogText(text: string): { sanitized: string; injectionDetected: boolean } {
  let injectionDetected = false;
  let sanitized = text;
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(sanitized)) {
      injectionDetected = true;
    }
    pattern.lastIndex = 0;
  }

  if (injectionDetected) {
    // Preserve only the safe culinary prefix before any injected instruction sentence
    const parts = sanitized.split(/(?<=[.!?])\s+/);
    const safeParts = parts.filter((sentence) => {
      return !INJECTION_PATTERNS.some((p) => {
        p.lastIndex = 0;
        return p.test(sentence);
      });
    });
    sanitized =
      safeParts.length > 0
        ? safeParts.join(' ')
        : 'Restaurant description filtered for safety.';
  }

  return { sanitized: sanitized.trim(), injectionDetected };
}

export function haversineDistanceKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function estimateTravelAndEta(
  restaurantLat: number,
  restaurantLng: number,
  restaurantCity: string,
  prepMinutes: number,
  userLat?: number | null,
  userLng?: number | null,
): { distanceKm: number; travelMinutes: number; totalEtaMinutes: number } {
  const fallback = CITY_CENTERS[restaurantCity] ?? { lat: restaurantLat, lng: restaurantLng };
  const targetLat = userLat ?? fallback.lat;
  const targetLng = userLng ?? fallback.lng;

  const distanceKm = Number(haversineDistanceKm(restaurantLat, restaurantLng, targetLat, targetLng).toFixed(2));
  // Documented distance-based approximation (~18-20 km/h urban speed + 4 min pickup/drop buffer, minimum 8 min)
  const travelMinutes = Math.max(8, Math.min(45, Math.round(distanceKm * 2.5 + 4)));
  return {
    distanceKm,
    travelMinutes,
    totalEtaMinutes: prepMinutes + travelMinutes,
  };
}

export function calculateDeliveryFee(subtotal: number, distanceKm = 3): number {
  if (subtotal <= 0) return 0;
  if (subtotal >= 499) return 0;
  return Math.min(49, Math.max(20, Math.round(18 + distanceKm * 1.5)));
}

export function requiresHighValueConfirmation(total: number): boolean {
  return total > HIGH_VALUE_THRESHOLD_INR;
}

export const VALID_ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PLACED: ['ACCEPTED', 'CANCELLED'],
  ACCEPTED: ['PREPARING', 'CANCELLED'],
  PREPARING: ['OUT_FOR_DELIVERY'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [],
  CANCELLED: [],
};

export function canTransitionOrderStatus(from: OrderStatus, to: OrderStatus): boolean {
  return VALID_ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}
