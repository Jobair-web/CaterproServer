import { describe, expect, it } from "vitest";
import { escapeRegex, parsePackageQuery } from "../src/utils/packageQuery";

describe("parsePackageQuery", () => {
  it("applies defaults", () => {
    const p = parsePackageQuery({});
    expect(p.sort).toBe("newest");
    expect(p.page).toBe(1);
    expect(p.limit).toBe(12);
    expect(p.skip).toBe(0);
    expect(p.sortSpec).toEqual({ createdAt: -1 });
    expect(p.q).toBeUndefined();
    expect(p.category).toBeUndefined();
  });

  it("parses search, category (slug or id) and price range", () => {
    const p = parsePackageQuery({
      q: "  biryani ",
      category: "wedding",
      minPrice: "500",
      maxPrice: "1500",
      sort: "price_asc",
      page: "3",
      limit: "20",
    });
    expect(p.q).toBe("biryani");
    expect(p.category).toBe("wedding");
    expect(p.minPrice).toBe(500);
    expect(p.maxPrice).toBe(1500);
    expect(p.sortSpec).toEqual({ pricePerPerson: 1 });
    expect(p.skip).toBe(40);
  });

  it("supports price_desc sort", () => {
    expect(parsePackageQuery({ sort: "price_desc" }).sortSpec).toEqual({
      pricePerPerson: -1,
    });
  });

  it("clamps limit to 100", () => {
    expect(parsePackageQuery({ limit: "5000" }).limit).toBe(100);
  });

  it("rejects invalid sort", () => {
    expect(() => parsePackageQuery({ sort: "cheapest" })).toThrow(/sort/);
  });

  it("rejects negative or non-numeric prices", () => {
    expect(() => parsePackageQuery({ minPrice: "-5" })).toThrow(/minPrice/);
    expect(() => parsePackageQuery({ maxPrice: "abc" })).toThrow(/maxPrice/);
  });

  it("rejects minPrice greater than maxPrice", () => {
    expect(() => parsePackageQuery({ minPrice: "1000", maxPrice: "500" })).toThrow(
      /minPrice/
    );
  });

  it("rejects non-integer page/limit", () => {
    expect(() => parsePackageQuery({ page: "0" })).toThrow(/page/);
    expect(() => parsePackageQuery({ page: "1.5" })).toThrow(/page/);
    expect(() => parsePackageQuery({ limit: "-2" })).toThrow(/limit/);
  });

  it("treats empty strings as absent", () => {
    const p = parsePackageQuery({ q: "  ", category: "", minPrice: "" });
    expect(p.q).toBeUndefined();
    expect(p.category).toBeUndefined();
    expect(p.minPrice).toBeUndefined();
  });
});

describe("escapeRegex", () => {
  it("escapes regex metacharacters", () => {
    expect(escapeRegex("a.b*c?")).toBe("a\\.b\\*c\\?");
    expect(escapeRegex("(test)")).toBe("\\(test\\)");
  });
});
