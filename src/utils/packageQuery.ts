/**
 * Pure parsing/validation of the public package-list query string.
 * Unit-tested in tests/. Category slug->id resolution happens in the
 * controller (needs DB); everything else is decided here.
 */

export type PackageSort = "price_asc" | "price_desc" | "newest";

export interface ParsedPackageQuery {
  q?: string;
  category?: string; // category id OR slug, as supplied
  minPrice?: number;
  maxPrice?: number;
  sort: PackageSort;
  page: number;
  limit: number;
  skip: number;
  sortSpec: Record<string, 1 | -1>;
}

const SORTS: Record<PackageSort, Record<string, 1 | -1>> = {
  price_asc: { pricePerPerson: 1 },
  price_desc: { pricePerPerson: -1 },
  newest: { createdAt: -1 },
};

function parseNonNegativeNumber(value: unknown, field: string): number | undefined {
  if (value === undefined || value === "") return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`${field} must be a non-negative number`);
  }
  return n;
}

function parsePositiveInt(value: unknown, fallback: number, field: string): number {
  if (value === undefined || value === "") return fallback;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error(`${field} must be a positive integer`);
  }
  return n;
}

export function parsePackageQuery(
  query: Record<string, unknown>
): ParsedPackageQuery {
  const sortRaw = (query.sort as string) || "newest";
  if (!(sortRaw in SORTS)) {
    throw new Error("sort must be one of price_asc, price_desc, newest");
  }
  const sort = sortRaw as PackageSort;

  const minPrice = parseNonNegativeNumber(query.minPrice, "minPrice");
  const maxPrice = parseNonNegativeNumber(query.maxPrice, "maxPrice");
  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new Error("minPrice cannot be greater than maxPrice");
  }

  const page = parsePositiveInt(query.page, 1, "page");
  const limit = Math.min(parsePositiveInt(query.limit, 12, "limit"), 100);

  const q = typeof query.q === "string" && query.q.trim() ? query.q.trim() : undefined;
  const category =
    typeof query.category === "string" && query.category.trim()
      ? query.category.trim()
      : undefined;

  return {
    q,
    category,
    minPrice,
    maxPrice,
    sort,
    page,
    limit,
    skip: (page - 1) * limit,
    sortSpec: SORTS[sort],
  };
}

/** Escape user input before using it in a Mongo $regex. */
export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
