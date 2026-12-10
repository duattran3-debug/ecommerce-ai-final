import {
  MAX_SEARCH_RESULTS,
  MAX_TOOL_QUANTITY,
  ToolName,
} from './tool-definitions';

// Strict per-tool argument validation (pure). Anything not declared is rejected, so an LLM (or an injected text)
// can never smuggle `user_id`, `price`, `stock`... into a call.

export class ToolArgError extends Error {}

type Raw = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PRICE = 1_000_000_000;

function only(raw: unknown, allowed: string[]): Raw {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== 'object' || Array.isArray(raw))
    throw new ToolArgError('arguments must be an object');
  const extra = Object.keys(raw).filter((k) => !allowed.includes(k));
  if (extra.length)
    throw new ToolArgError(`unknown argument(s): ${extra.join(', ')}`);
  return raw as Raw;
}
const present = (v: unknown) => v !== undefined && v !== null && v !== '';

function str(o: Raw, key: string, max: number): string | undefined {
  const v = o[key];
  if (!present(v)) return undefined;
  if (typeof v !== 'string') throw new ToolArgError(`${key} must be a string`);
  const t = v.trim();
  if (t.length > max)
    throw new ToolArgError(`${key} must be at most ${max} characters`);
  return t || undefined;
}
function int(
  o: Raw,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const v = o[key];
  if (!present(v)) return undefined;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max)
    throw new ToolArgError(
      `${key} must be an integer between ${min} and ${max}`,
    );
  return v;
}
function num(
  o: Raw,
  key: string,
  min: number,
  max: number,
): number | undefined {
  const v = o[key];
  if (!present(v)) return undefined;
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new ToolArgError(`${key} must be a number between ${min} and ${max}`);
  return v;
}
function requiredId(o: Raw): string {
  const v = o.product_id;
  if (typeof v !== 'string' || !UUID.test(v))
    throw new ToolArgError('product_id must be a UUID');
  return v.toLowerCase();
}
function requiredQty(o: Raw): number {
  const q = int(o, 'quantity', 1, MAX_TOOL_QUANTITY);
  if (q === undefined)
    throw new ToolArgError(`quantity is required (1..${MAX_TOOL_QUANTITY})`);
  return q;
}

export interface SearchArgs {
  query?: string;
  category?: string;
  minPrice?: number;
  maxPrice?: number;
  brand?: string;
  province?: string;
  minRating?: number;
  limit: number;
}
export type ParsedArgs =
  | { tool: 'search_products'; args: SearchArgs }
  | { tool: 'get_product' | 'remove_from_cart'; args: { productId: string } }
  | {
      tool: 'add_to_cart' | 'update_cart_item';
      args: { productId: string; quantity: number };
    }
  | { tool: 'get_cart'; args: Record<string, never> };

export function parseToolArgs(tool: ToolName, raw: unknown): ParsedArgs {
  switch (tool) {
    case 'search_products': {
      const o = only(raw, [
        'query',
        'category',
        'min_price',
        'max_price',
        'brand',
        'province',
        'min_rating',
        'limit',
      ]);
      const args: SearchArgs = {
        query: str(o, 'query', 100),
        category: str(o, 'category', 100),
        minPrice: int(o, 'min_price', 0, MAX_PRICE),
        maxPrice: int(o, 'max_price', 0, MAX_PRICE),
        brand: str(o, 'brand', 100),
        province: str(o, 'province', 60),
        minRating: num(o, 'min_rating', 0, 5),
        limit: int(o, 'limit', 1, MAX_SEARCH_RESULTS) ?? MAX_SEARCH_RESULTS,
      };
      if (
        args.minPrice !== undefined &&
        args.maxPrice !== undefined &&
        args.minPrice > args.maxPrice
      )
        throw new ToolArgError('min_price must not be greater than max_price');
      return { tool, args };
    }
    case 'get_product':
    case 'remove_from_cart':
      return {
        tool,
        args: { productId: requiredId(only(raw, ['product_id'])) },
      };
    case 'add_to_cart':
    case 'update_cart_item': {
      const o = only(raw, ['product_id', 'quantity']);
      return {
        tool,
        args: { productId: requiredId(o), quantity: requiredQty(o) },
      };
    }
    case 'get_cart':
      only(raw, []);
      return { tool, args: {} };
  }
}
