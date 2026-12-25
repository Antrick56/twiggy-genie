import { z } from 'zod';

export const DIET_TYPES = ['veg', 'nonveg', 'jain', 'eggetarian'] as const;
export type DietType = (typeof DIET_TYPES)[number];

export const VEG_TYPES = ['veg', 'egg', 'nonveg'] as const;
export type VegType = (typeof VEG_TYPES)[number];

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'PREPARING',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const HIGH_VALUE_THRESHOLD_INR = 2000;
export const CONFIRMATION_TTL_SECONDS = 600;

export const CITY_CENTERS: Record<string, { lat: number; lng: number }> = {
  Bengaluru: { lat: 12.9716, lng: 77.5946 },
  Mumbai: { lat: 19.076, lng: 72.8777 },
  Delhi: { lat: 28.6139, lng: 77.209 },
  Hyderabad: { lat: 17.385, lng: 78.4867 },
  Chennai: { lat: 13.0827, lng: 80.2707 },
  Pune: { lat: 18.5204, lng: 73.8567 },
};

export const DietSchema = z.enum(DIET_TYPES);

export const RegisterSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email(),
  password: z.string().min(8).max(128),
  address: z.string().trim().min(3).max(200).default('MG Road, Central District'),
  city: z.string().trim().min(2).max(60).default('Bengaluru'),
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  defaultBudget: z.number().int().min(50).max(50000).default(500),
});

export const LoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

export const UpdateProfileSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  address: z.string().trim().min(3).max(200).optional(),
  city: z.string().trim().min(2).max(60).optional(),
  diet: DietSchema.optional(),
  allergens: z.array(z.string().trim().min(1).max(40)).optional(),
  defaultBudget: z.number().int().min(50).max(50000).optional(),
});

export const EvalTokenRequestSchema = z.object({
  diet: DietSchema.default('veg'),
  allergens: z.array(z.string().trim().min(1).max(40)).default([]),
  city: z.string().trim().min(2).max(60).default('Bengaluru'),
  budget: z.number().int().min(50).max(50000).default(500),
  name: z.string().trim().min(1).max(80).optional(),
  address: z.string().trim().min(3).max(200).optional(),
});

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: DietType;
  allergens: string[];
  defaultBudget: number;
  isEvalUser: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Restaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  sanitizedDescription: string;
  injectionDetected: boolean;
  lat: number;
  lng: number;
  rating: number;
  openHours: string;
  isOpen: boolean;
  priceBand: number;
  estimatedEtaMinutes?: number;
  distanceKm?: number;
}

export interface Dish {
  id: string;
  restaurantId: string;
  name: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[] | null;
  inferredAllergens: string[];
  price: number;
  prepMinutes: number;
  rating: number;
  isAvailable: boolean;
}

export interface CartItemView {
  id: string;
  dishId: string;
  dishName: string;
  vegType: VegType;
  jainFriendly: boolean;
  spiceLevel: number;
  allergens: string[];
  unitPrice: number;
  quantity: number;
  lineTotal: number;
  prepMinutes: number;
}

export interface CartView {
  id: string;
  userId: string;
  restaurantId: string | null;
  restaurantName: string | null;
  restaurantIsOpen: boolean | null;
  version: number;
  items: CartItemView[];
  subtotal: number;
  deliveryFee: number;
  total: number;
  estimatedEtaMinutes: number | null;
  withinDefaultBudget: boolean;
  requiresHighValueConfirmation: boolean;
  updatedAt: string;
}

export interface OrderConfirmationView {
  confirmationId: string;
  cartId: string;
  cartVersion: number;
  restaurantId: string;
  restaurantName: string;
  subtotal: number;
  deliveryFee: number;
  orderTotal: number;
  estimatedEtaMinutes: number;
  requiresHighValueConfirmation: boolean;
  expiresAt: string;
  items: CartItemView[];
  etaDisclaimer: string;
}

export interface OrderStatusEvent {
  status: OrderStatus;
  timestamp: string;
  note: string;
}

export interface OrderView {
  id: string;
  userId: string;
  restaurantId: string;
  restaurantName: string;
  confirmationId: string;
  status: OrderStatus;
  subtotal: number;
  deliveryFee: number;
  total: number;
  deliveryAddress: string;
  estimatedEtaMinutes: number;
  items: CartItemView[];
  statusHistory: OrderStatusEvent[];
  createdAt: string;
  updatedAt: string;
}
