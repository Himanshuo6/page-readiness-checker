export type Severity = "error" | "warning" | "info";

export type Category = "SEO" | "Accessibility" | "AI Discoverability" | "Content Quality";

/** Kinds of fixes the "AI Fix" button can generate a suggestion for. */
export type FixKind = "metaTitle" | "metaDescription" | "ogTitle" | "ogDescription" | "altText";

export interface Finding {
  /** Stable rule identifier, e.g. `seo.meta-description.missing`. */
  id: string;
  category: Category;
  severity: Severity;
  passed: boolean;
  title: string;
  /** Human friendly explanation of what was found and why it matters. */
  detail: string;
  /** Optional element-level evidence (image src, heading text, link href…). */
  evidence?: string[];
  fix?: {
    kind: FixKind;
    /** Current value (if any) that the suggestion will replace. */
    currentValue?: string;
    /** For alt text fixes: the image the suggestion is for. */
    target?: string;
  };
}

export interface ReadinessReport {
  score: number;
  grade: "A" | "B" | "C" | "D" | "F";
  findings: Finding[];
  stats: {
    words: number;
    images: number;
    links: number;
    headings: number;
  };
  /** Plain text of the page body, used as context for AI suggestions. */
  pageText: string;
  pageTitle: string;
}

export interface SuggestRequest {
  kind: FixKind;
  pageTitle: string;
  pageText: string;
  currentValue?: string;
  target?: string;
  language?: string;
}

export interface SuggestResponse {
  suggestion: string;
  source: "ai" | "heuristic";
  note?: string;
}
