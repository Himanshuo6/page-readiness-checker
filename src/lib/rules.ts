import type { Category, Finding, FixKind, ReadinessReport, Severity } from "./types";

/**
 * Page Readiness rule engine.
 *
 * Works on a parsed DOM `Document` (browser `DOMParser` in the app, `linkedom` in tests),
 * so it can audit the HTML returned by SitecoreAI's `xmc.agent.pagesGetPageHtml`
 * exactly as a crawler, screen reader or AI answer engine would see it.
 */

export const LIMITS = {
  titleMin: 30,
  titleMax: 60,
  descriptionMin: 70,
  descriptionMax: 160,
  minWords: 300,
  introMinWords: 25,
} as const;

const WEIGHT: Record<Severity, number> = { error: 10, warning: 5, info: 2 };

const GENERIC_LINK_TEXT = new Set([
  "click here",
  "here",
  "read more",
  "more",
  "learn more",
  "link",
  "this",
  "this link",
  "details",
]);

const PLACEHOLDER_PATTERNS = [/lorem ipsum/i, /\bTODO\b/, /\bTBD\b/, /\[placeholder\]/i, /dolor sit amet/i];

type Rule = Omit<Finding, "category"> & { category: Category };

const text = (el: Element | null | undefined) => (el?.textContent ?? "").replace(/\s+/g, " ").trim();
const meta = (doc: Document, selector: string) => doc.querySelector(selector)?.getAttribute("content")?.trim() ?? "";
const countWords = (s: string) => (s.match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu) ?? []).length;

function rule(
  id: string,
  category: Category,
  severity: Severity,
  passed: boolean,
  title: string,
  detail: string,
  extra: Partial<Pick<Finding, "evidence" | "fix">> = {},
): Rule {
  return { id, category, severity, passed, title, detail, ...extra };
}

/** Strip scripts/styles/noscript so text metrics reflect what a reader sees. */
function readableBody(doc: Document): Element | null {
  const body = doc.body;
  if (!body) return null;
  const clone = body.cloneNode(true) as Element;
  clone.querySelectorAll("script, style, noscript, template, svg").forEach((n) => n.remove());
  return clone;
}

/** Text with one line per block element, so headings and paragraphs never run together. */
function blockText(root: Element | null): string {
  if (!root) return "";
  const blocks = Array.from(root.querySelectorAll("h1, h2, h3, h4, h5, h6, p, li, td, th, dt, dd, blockquote, figcaption"))
    .filter((el) => !el.parentElement?.closest("p, li, td, th, dd, blockquote"))
    .map(text)
    .filter(Boolean);
  return blocks.length ? blocks.join("\n") : text(root);
}

function mainContent(body: Element | null): Element | null {
  if (!body) return null;
  return body.querySelector("main") ?? body;
}

export function analyzeDocument(doc: Document): ReadinessReport {
  const findings: Rule[] = [];
  const body = readableBody(doc);
  const main = mainContent(body);
  const pageText = blockText(main);
  const words = countWords(pageText);
  const pageTitle = text(doc.querySelector("title"));

  // ---------------------------------------------------------------- SEO
  const titleLen = pageTitle.length;
  if (!pageTitle) {
    findings.push(
      rule("seo.title.missing", "SEO", "error", false, "Page title is missing",
        "Search engines and AI assistants use the <title> as the page headline in results.",
        { fix: { kind: "metaTitle" } }),
    );
  } else {
    const ok = titleLen >= LIMITS.titleMin && titleLen <= LIMITS.titleMax;
    findings.push(
      rule("seo.title.length", "SEO", "warning", ok,
        ok ? "Page title length is good" : `Page title is ${titleLen < LIMITS.titleMin ? "too short" : "too long"} (${titleLen} chars)`,
        `Aim for ${LIMITS.titleMin}–${LIMITS.titleMax} characters so it is descriptive and not truncated in results.`,
        ok ? { evidence: [pageTitle] } : { evidence: [pageTitle], fix: { kind: "metaTitle", currentValue: pageTitle } }),
    );
  }

  const description = meta(doc, 'meta[name="description" i]');
  if (!description) {
    findings.push(
      rule("seo.meta-description.missing", "SEO", "error", false, "Meta description is missing",
        "Without a description, search engines and AI answer engines guess a snippet from random page text.",
        { fix: { kind: "metaDescription" } }),
    );
  } else {
    const len = description.length;
    const ok = len >= LIMITS.descriptionMin && len <= LIMITS.descriptionMax;
    findings.push(
      rule("seo.meta-description.length", "SEO", "warning", ok,
        ok ? "Meta description length is good" : `Meta description is ${len < LIMITS.descriptionMin ? "too short" : "too long"} (${len} chars)`,
        `Aim for ${LIMITS.descriptionMin}–${LIMITS.descriptionMax} characters that summarise the page and invite the click.`,
        ok ? { evidence: [description] } : { evidence: [description], fix: { kind: "metaDescription", currentValue: description } }),
    );
  }

  const h1s = Array.from(body?.querySelectorAll("h1") ?? []);
  findings.push(
    rule("seo.h1.single", "SEO", "error", h1s.length === 1,
      h1s.length === 1 ? "Exactly one H1 heading" : h1s.length === 0 ? "No H1 heading found" : `${h1s.length} H1 headings found`,
      "A single, descriptive H1 tells crawlers and screen readers what the page is about.",
      { evidence: h1s.map(text).filter(Boolean).slice(0, 5) }),
  );

  const headings = Array.from(body?.querySelectorAll("h1, h2, h3, h4, h5, h6") ?? []);
  const skipped: string[] = [];
  let prev = 0;
  for (const h of headings) {
    const level = Number(h.tagName.substring(1));
    if (prev && level > prev + 1) skipped.push(`H${prev} → H${level}: "${text(h).slice(0, 60)}"`);
    prev = level;
  }
  findings.push(
    rule("seo.heading-order", "SEO", "warning", skipped.length === 0,
      skipped.length === 0 ? "Heading levels are in order" : `Heading levels skip ${skipped.length} time(s)`,
      "Skipping heading levels (e.g. H2 → H4) breaks the document outline used by assistive tech and AI summarisers.",
      { evidence: skipped.slice(0, 5) }),
  );

  const canonical = doc.querySelector('link[rel="canonical" i]')?.getAttribute("href");
  findings.push(
    rule("seo.canonical", "SEO", "warning", !!canonical,
      canonical ? "Canonical URL is set" : "Canonical URL is missing",
      "A canonical link prevents duplicate-content issues across hosts, languages and query strings.",
      canonical ? { evidence: [canonical] } : {}),
  );

  const lang = doc.documentElement?.getAttribute("lang");
  findings.push(
    rule("seo.html-lang", "Accessibility", "warning", !!lang,
      lang ? `Page language declared (${lang})` : "Page language is not declared",
      "The <html lang> attribute drives screen reader pronunciation and language targeting in search.",
    ),
  );

  const robots = meta(doc, 'meta[name="robots" i]').toLowerCase();
  const noindex = robots.includes("noindex");
  findings.push(
    rule("seo.indexable", "SEO", "error", !noindex,
      noindex ? "Page is set to noindex" : "Page is indexable",
      noindex
        ? "This page will not appear in search or AI answer engines. Make sure that is intended before publishing."
        : "No robots noindex directive found.",
      noindex ? { evidence: [robots] } : {}),
  );

  const ogTitle = meta(doc, 'meta[property="og:title" i]');
  const ogDescription = meta(doc, 'meta[property="og:description" i]');
  const ogImage = meta(doc, 'meta[property="og:image" i]');
  findings.push(
    rule("social.og-title", "SEO", "info", !!ogTitle,
      ogTitle ? "Open Graph title is set" : "Open Graph title is missing",
      "Used as the headline when the page is shared on LinkedIn, Teams, Slack and other platforms.",
      ogTitle ? {} : { fix: { kind: "ogTitle" } }),
    rule("social.og-description", "SEO", "info", !!ogDescription,
      ogDescription ? "Open Graph description is set" : "Open Graph description is missing",
      "Used as the summary when the page is shared on social and collaboration platforms.",
      ogDescription ? {} : { fix: { kind: "ogDescription" } }),
    rule("social.og-image", "SEO", "warning", !!ogImage,
      ogImage ? "Open Graph image is set" : "Open Graph image is missing",
      "Shared links without an image get far less engagement. Pick a 1200×630 image from Content Hub/DAM.",
      ogImage ? { evidence: [ogImage] } : {}),
  );

  // ---------------------------------------------------------------- Accessibility
  const images = Array.from(body?.querySelectorAll("img") ?? []);
  const missingAlt = images.filter((img) => !img.hasAttribute("alt") && img.getAttribute("role") !== "presentation");
  findings.push(
    rule("a11y.img-alt", "Accessibility", "error", missingAlt.length === 0,
      missingAlt.length === 0
        ? `All ${images.length} image(s) have alt text`
        : `${missingAlt.length} of ${images.length} image(s) have no alt text`,
      "Alt text is read by screen readers and used by search/AI to understand images. Use alt=\"\" only for purely decorative images.",
      { evidence: missingAlt.map((i) => i.getAttribute("src") ?? "(no src)").slice(0, 10) }),
  );
  // One fixable finding per image so authors can fix them individually.
  for (const img of missingAlt.slice(0, 10)) {
    const src = img.getAttribute("src") ?? "";
    findings.push(
      rule(`a11y.img-alt.item:${src}`, "Accessibility", "info", false,
        `Suggest alt text for ${shortName(src)}`,
        "Generate a concise, descriptive alt text for this image.",
        { evidence: [src], fix: { kind: "altText", target: src } }),
    );
  }

  const links = Array.from(body?.querySelectorAll("a[href]") ?? []);
  const emptyLinks = links.filter((a) => !text(a) && !a.getAttribute("aria-label") && !a.querySelector("img[alt]:not([alt=''])"));
  findings.push(
    rule("a11y.link-name", "Accessibility", "error", emptyLinks.length === 0,
      emptyLinks.length === 0 ? "All links have an accessible name" : `${emptyLinks.length} link(s) have no accessible name`,
      "Icon-only links need visible text or an aria-label, otherwise screen readers announce only the URL.",
      { evidence: emptyLinks.map((a) => a.getAttribute("href") ?? "").slice(0, 5) }),
  );

  const genericLinks = links.filter((a) => GENERIC_LINK_TEXT.has(text(a).toLowerCase()));
  findings.push(
    rule("a11y.link-text", "Accessibility", "warning", genericLinks.length === 0,
      genericLinks.length === 0 ? "Link text is descriptive" : `${genericLinks.length} link(s) use generic text like "click here"`,
      "Descriptive link text helps screen reader users scanning links and gives search engines context about the target.",
      { evidence: genericLinks.map((a) => `"${text(a)}" → ${a.getAttribute("href")}`).slice(0, 5) }),
  );

  const buttons = Array.from(body?.querySelectorAll("button") ?? []);
  const unnamedButtons = buttons.filter((b) => !text(b) && !b.getAttribute("aria-label") && !b.getAttribute("title"));
  findings.push(
    rule("a11y.button-name", "Accessibility", "warning", unnamedButtons.length === 0,
      unnamedButtons.length === 0 ? "All buttons have an accessible name" : `${unnamedButtons.length} button(s) have no accessible name`,
      "Icon buttons need an aria-label so assistive technology can announce their purpose.",
    ),
  );

  // ---------------------------------------------------------------- AI Discoverability
  const jsonLd = Array.from(doc.querySelectorAll('script[type="application/ld+json" i]'));
  const schemaTypes = jsonLd.flatMap((s) => {
    try {
      const data = JSON.parse(s.textContent ?? "");
      const items = Array.isArray(data) ? data : data["@graph"] ?? [data];
      return items.map((i: { "@type"?: string | string[] }) => [i?.["@type"]].flat().join("/")).filter(Boolean);
    } catch {
      return ["(invalid JSON-LD)"];
    }
  });
  findings.push(
    rule("aeo.structured-data", "AI Discoverability", "warning", schemaTypes.length > 0 && !schemaTypes.includes("(invalid JSON-LD)"),
      schemaTypes.length ? `Structured data found: ${schemaTypes.join(", ")}` : "No structured data (JSON-LD) found",
      "Schema.org JSON-LD (Article, Product, FAQPage, Organization…) helps search and generative engines understand and cite the page.",
    ),
  );

  findings.push(
    rule("aeo.content-depth", "AI Discoverability", "warning", words >= LIMITS.minWords,
      `${words} words of main content`,
      `Pages with fewer than ~${LIMITS.minWords} words rarely get cited by AI answer engines. Add substance: who, what, why and how.`,
    ),
  );

  const firstParagraph = Array.from(main?.querySelectorAll("p") ?? []).map(text).find((p) => countWords(p) >= 8) ?? "";
  const introOk = countWords(firstParagraph) >= LIMITS.introMinWords;
  findings.push(
    rule("aeo.answer-first", "AI Discoverability", "info", introOk,
      introOk ? "Page opens with a clear summary paragraph" : "No clear summary paragraph near the top",
      "Answer engines favour pages that state the key answer in the first paragraph (\"answer first, details after\").",
      firstParagraph ? { evidence: [firstParagraph.slice(0, 160) + (firstParagraph.length > 160 ? "…" : "")] } : {}),
  );

  const subHeadings = headings.filter((h) => h.tagName !== "H1").map(text);
  const questionHeadings = subHeadings.filter((h) => /\?\s*$/.test(h) || /^(how|what|why|when|where|who|which|can|does|is|are)\b/i.test(h));
  findings.push(
    rule("aeo.question-headings", "AI Discoverability", "info", questionHeadings.length > 0,
      questionHeadings.length ? `${questionHeadings.length} question-style heading(s)` : "No question-style headings",
      "Headings phrased as the questions your audience asks (\"How does X work?\") map directly onto AI and voice queries.",
      { evidence: questionHeadings.slice(0, 5) }),
  );

  const scannable = (main?.querySelectorAll("ul, ol, table, dl").length ?? 0) > 0;
  findings.push(
    rule("aeo.scannable", "AI Discoverability", "info", scannable,
      scannable ? "Content includes lists or tables" : "No lists or tables in the content",
      "Lists and tables are easy for both people and LLMs to extract facts from.",
    ),
  );

  // ---------------------------------------------------------------- Content Quality
  const placeholders = PLACEHOLDER_PATTERNS.filter((p) => p.test(pageText)).map((p) => p.source.replace(/\\b/g, ""));
  findings.push(
    rule("content.placeholder", "Content Quality", "error", placeholders.length === 0,
      placeholders.length === 0 ? "No placeholder text found" : "Placeholder text found on the page",
      "Lorem ipsum, TODO and TBD text should never reach production.",
      { evidence: placeholders }),
  );

  const deadLinks = links.filter((a) => {
    const href = (a.getAttribute("href") ?? "").trim();
    return href === "" || href === "#" || href.toLowerCase().startsWith("javascript:");
  });
  findings.push(
    rule("content.dead-links", "Content Quality", "warning", deadLinks.length === 0,
      deadLinks.length === 0 ? "No empty or placeholder links" : `${deadLinks.length} link(s) point to "#" or nowhere`,
      "Links to # or javascript: are usually unfinished CTAs.",
      { evidence: deadLinks.map((a) => `"${text(a) || "(no text)"}"`).slice(0, 5) }),
  );

  const insecure = Array.from(body?.querySelectorAll("img[src^='http:'], script[src^='http:'], iframe[src^='http:']") ?? []);
  findings.push(
    rule("content.mixed-content", "Content Quality", "warning", insecure.length === 0,
      insecure.length === 0 ? "No insecure (http://) embedded resources" : `${insecure.length} resource(s) loaded over http://`,
      "Browsers block or warn on mixed content on HTTPS sites.",
      { evidence: insecure.map((e) => e.getAttribute("src") ?? "").slice(0, 5) }),
  );

  return buildReport(findings, {
    words,
    images: images.length,
    links: links.length,
    headings: headings.length,
  }, pageText, pageTitle || text(h1s[0]));
}

function shortName(src: string) {
  const name = src.split("?")[0].split("/").pop() || src;
  return name.length > 40 ? name.slice(0, 37) + "…" : name;
}

export function scoreFindings(findings: Finding[]) {
  // Per-image helper rows are actionable shortcuts, not separate scored checks.
  const scored = findings.filter((f) => !f.id.startsWith("a11y.img-alt.item:"));
  const total = scored.reduce((sum, f) => sum + WEIGHT[f.severity], 0);
  const earned = scored.reduce((sum, f) => sum + (f.passed ? WEIGHT[f.severity] : 0), 0);
  const score = total === 0 ? 100 : Math.round((earned / total) * 100);
  const grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 65 ? "C" : score >= 50 ? "D" : "F";
  return { score, grade } as const;
}

function buildReport(
  findings: Finding[],
  stats: ReadinessReport["stats"],
  pageText: string,
  pageTitle: string,
): ReadinessReport {
  const { score, grade } = scoreFindings(findings);
  const order: Record<Severity, number> = { error: 0, warning: 1, info: 2 };
  findings.sort((a, b) => Number(a.passed) - Number(b.passed) || order[a.severity] - order[b.severity]);
  return { score, grade, findings, stats, pageText: pageText.slice(0, 6000), pageTitle };
}

export const FIX_LABELS: Record<FixKind, string> = {
  metaTitle: "Page title",
  metaDescription: "Meta description",
  ogTitle: "Open Graph title",
  ogDescription: "Open Graph description",
  altText: "Image alt text",
};
