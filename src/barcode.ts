import { ScannedProduct } from './types';

// Open Food Facts: free, open product database (https://world.openfoodfacts.org), ODbL licence.
const OFF_URL = 'https://world.openfoodfacts.org/api/v2/product/';
const FIELDS = 'code,product_name,product_name_en,brands,serving_size,serving_quantity,nutriments';

export type LookupResult =
  | { status: 'found'; product: ScannedProduct }
  | { status: 'no-nutrition'; name: string } // product known, but no calorie info
  | { status: 'not-found' }
  | { status: 'offline' };

const n = (v: unknown): number | undefined => {
  const x = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(x) ? x : undefined;
};
const r1 = (x: number) => Math.round(x * 10) / 10;

/** Barcodes are often printed as UPC-A (12 digits) but stored as EAN-13 with a leading 0, or vice versa. */
function variants(code: string): string[] {
  const c = code.replace(/\D/g, '');
  const out = [c];
  if (c.length === 12) out.push('0' + c);
  if (c.length === 13 && c.startsWith('0')) out.push(c.slice(1));
  return out;
}

export function sameBarcode(a: string, b: string): boolean {
  return variants(a).includes(b.replace(/\D/g, ''));
}

async function fetchOne(code: string): Promise<any | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 10000);
  try {
    const res = await fetch(`${OFF_URL}${code}.json?fields=${FIELDS}`, {
      signal: ctrl.signal,
      headers: { 'User-Agent': 'MyDiet/1.0 (personal diet app)' },
    });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    return json?.status === 1 && json.product ? json.product : null;
  } finally {
    clearTimeout(timer);
  }
}

export async function lookupBarcode(code: string): Promise<LookupResult> {
  let p: any = null;
  try {
    for (const c of variants(code)) {
      p = await fetchOne(c);
      if (p) break;
    }
  } catch {
    return { status: 'offline' };
  }
  if (!p) return { status: 'not-found' };

  const name: string = (p.product_name_en || p.product_name || '').trim();
  const brand: string = String(p.brands || '').split(',')[0].trim();
  const nu = p.nutriments || {};
  const servingGrams = n(p.serving_quantity);

  // Prefer per-100 g values; fall back to per-serving values scaled up.
  const per100 = (key: string): number | undefined => {
    const v = n(nu[`${key}_100g`]);
    if (v !== undefined) return v;
    const s = n(nu[`${key}_serving`]);
    return s !== undefined && servingGrams ? (s * 100) / servingGrams : undefined;
  };
  let kcal = per100('energy-kcal');
  if (kcal === undefined) {
    const kj = per100('energy-kj') ?? per100('energy');
    if (kj !== undefined) kcal = kj / 4.184;
  }
  if (kcal === undefined) return { status: 'no-nutrition', name: [brand, name].filter(Boolean).join(' ') };

  return {
    status: 'found',
    product: {
      code: String(p.code || code),
      name: name || 'Unnamed product',
      brand,
      kcal: Math.round(kcal),
      protein: r1(per100('proteins') ?? 0),
      carbs: r1(per100('carbohydrates') ?? 0),
      fat: r1(per100('fat') ?? 0),
      servingGrams: servingGrams && servingGrams > 0 ? servingGrams : undefined,
      servingLabel: p.serving_size ? String(p.serving_size) : undefined,
    },
  };
}
