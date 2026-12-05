import { z } from "zod";

const identifier = z.string().min(1).max(120);
const numeric = z.union([z.number().finite().min(0).max(1e12),
  z.string().regex(/^\d{1,12}(?:\.\d{1,12})?$/)]);
const dimension = z.strictObject({ value: numeric, unit: z.string().min(1).max(16) });
const opening = z.strictObject({ width: dimension, height: dimension, x: dimension.optional(), y: dimension.optional() });
export const inputs = z.strictObject({ width: dimension.optional(), height: dimension.optional(), length: dimension.optional(),
  area: dimension.optional(), quantity: numeric.optional(), openings: z.array(opening).max(40).optional() });
export const previewSchema = z.strictObject({ offerId: identifier, inputs });
export const quoteSchema = z.strictObject({
  projectId: identifier, lines: z.array(z.strictObject({
    id: identifier, assetId: identifier, offerId: identifier, inputs,
  })).min(1).max(100),
});
export const listSchema = z.object({ page: z.coerce.number().int().min(1).max(1000).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(36), search: z.string().max(80).optional(),
  category: identifier.optional(), room: identifier.optional() });
export const registrationSchema = z.strictObject({ scopeKey: identifier, label: z.string().trim().min(1).max(120),
  offerIds: z.array(identifier).min(1).max(20) });

