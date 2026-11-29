import type { FixKind } from "./types";

export interface PageRef {
  id: string;
  name: string;
  path?: string;
  language: string;
  siteName?: string;
}

/**
 * Abstraction over "where the page comes from" so the same panel works:
 *  - inside SitecoreAI Page Builder (Marketplace SDK, see sitecore.ts), and
 *  - in the standalone demo mode used for screenshots, video and reviewers without a tenant.
 */
export interface PageDataSource {
  /** Rendered HTML of the page as visitors/crawlers see it. */
  getHtml(page: PageRef): Promise<string>;
  /** Raw field values of the page item (used to map fixes onto real fields). */
  getFields(page: PageRef): Promise<Record<string, string>>;
  /** Writes field values back to the page item. */
  updateFields(page: PageRef, fields: Record<string, string>): Promise<void>;
  /** Optional: refresh the Page Builder canvas after a write. */
  reloadCanvas?(): Promise<void>;
  /** Optional: Sitecore AI Brand Review of the page text against a brand kit. */
  brandReview?(brandkitId: string, text: string): Promise<unknown>;
}

/**
 * Candidate field names per fix, in priority order. Covers SitecoreAI / XM Cloud headless SXA
 * page templates (`_Seo Metadata`, `_OpenGraph`) plus common custom naming.
 * Matching is case-insensitive and ignores spaces/underscores.
 */
export const FIELD_CANDIDATES: Record<Exclude<FixKind, "altText">, string[]> = {
  metaTitle: ["MetaTitle", "Meta Title", "PageTitle", "BrowserTitle", "SeoTitle", "Title"],
  metaDescription: ["MetaDescription", "Meta Description", "Description", "SeoDescription"],
  ogTitle: ["OpenGraphTitle", "OgTitle", "Og Title"],
  ogDescription: ["OpenGraphDescription", "OgDescription", "Og Description"],
};

const norm = (s: string) => s.toLowerCase().replace(/[\s_-]/g, "");

export function resolveField(kind: FixKind, fields: Record<string, string>): string | undefined {
  if (kind === "altText") return undefined;
  const available = new Map(Object.keys(fields).map((k) => [norm(k), k]));
  for (const candidate of FIELD_CANDIDATES[kind]) {
    const hit = available.get(norm(candidate));
    if (hit) return hit;
  }
  return undefined;
}

/** Agent API returns fields as either plain values or `{ value }` objects. Flatten to strings. */
export function flattenFields(raw: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw || typeof raw !== "object") return out;
  if (Array.isArray(raw)) {
    for (const f of raw as Array<{ name?: string; value?: unknown }>) {
      if (f?.name) out[f.name] = stringify(f.value);
    }
    return out;
  }
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    out[k] = stringify(v && typeof v === "object" && "value" in (v as object) ? (v as { value: unknown }).value : v);
  }
  return out;
}

function stringify(v: unknown): string {
  if (v == null) return "";
  return typeof v === "string" ? v : typeof v === "object" ? JSON.stringify(v) : String(v);
}
