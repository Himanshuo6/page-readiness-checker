import { describe, expect, it } from "vitest";
import { parseHTML } from "linkedom";
import { analyzeDocument } from "../src/lib/rules";
import { heuristicSuggestion, altFromFileName } from "../src/lib/heuristics";
import { resolveField, flattenFields } from "../src/lib/datasource";
import { createDemoDataSource, demoPages } from "../src/lib/demo";

const analyze = (html: string) => analyzeDocument(parseHTML(html).document as unknown as Document);
const byId = (r: ReturnType<typeof analyze>, id: string) => r.findings.find((f) => f.id === id)!;

describe("rule engine", () => {
  it("flags the problem page and offers fixes", async () => {
    const src = createDemoDataSource();
    const [bad] = demoPages();
    const r = analyze(await src.getHtml(bad));
    expect(byId(r, "seo.meta-description.missing").passed).toBe(false);
    expect(byId(r, "seo.meta-description.missing").fix?.kind).toBe("metaDescription");
    expect(byId(r, "seo.h1.single").passed).toBe(false);
    expect(byId(r, "seo.heading-order").passed).toBe(false);
    expect(byId(r, "a11y.img-alt").passed).toBe(false);
    expect(byId(r, "a11y.link-name").passed).toBe(false);
    expect(byId(r, "a11y.link-text").passed).toBe(false);
    expect(byId(r, "content.placeholder").passed).toBe(false);
    expect(byId(r, "content.dead-links").passed).toBe(false);
    expect(byId(r, "content.mixed-content").passed).toBe(false);
    expect(byId(r, "seo.html-lang").passed).toBe(false);
    expect(r.findings.some((f) => f.fix?.kind === "altText")).toBe(true);
    expect(r.score).toBeLessThan(50);
  });

  it("scores the optimised page highly", async () => {
    const src = createDemoDataSource();
    const [, good] = demoPages();
    const r = analyze(await src.getHtml(good));
    const failing = r.findings.filter((f) => !f.passed).map((f) => f.id);
    expect(failing).toEqual([]);
    expect(r.score).toBe(100);
    expect(r.grade).toBe("A");
  });

  it("applying a field fix improves the score", async () => {
    const src = createDemoDataSource();
    const [bad] = demoPages();
    const before = analyze(await src.getHtml(bad)).score;
    await src.updateFields(bad, { MetaDescription: "Nimbus helps marketing teams plan, build and launch campaigns faster with shared workflows and live analytics." });
    const after = analyze(await src.getHtml(bad));
    expect(byId(after, "seo.meta-description.length").passed).toBe(true);
    expect(after.score).toBeGreaterThan(before);
  });

  it("treats alt=\"\" as decorative and noindex as an error", () => {
    const r = analyze(`<html lang="en"><head><title>x</title><meta name="robots" content="noindex"></head><body><img src="a.png" alt=""></body></html>`);
    expect(byId(r, "a11y.img-alt").passed).toBe(true);
    expect(byId(r, "seo.indexable").passed).toBe(false);
  });

  it("detects invalid JSON-LD", () => {
    const r = analyze(`<html><head><script type="application/ld+json">{bad</script></head><body></body></html>`);
    expect(byId(r, "aeo.structured-data").passed).toBe(false);
  });
});

describe("helpers", () => {
  it("heuristic description stays within limits", () => {
    const s = heuristicSuggestion({ kind: "metaDescription", pageTitle: "T", pageText: "First sentence about the product launch today. Second sentence that explains benefits for marketing teams in detail. Third one." });
    expect(s.length).toBeGreaterThan(20);
    expect(s.length).toBeLessThanOrEqual(160);
  });
  it("alt text from file name", () => {
    expect(altFromFileName("https://x/media/team-collaboration-workshop_1200x630.png?w=1")).toBe("Team collaboration workshop");
  });
  it("maps fixes onto SXA field names", () => {
    const fields = flattenFields({ Title: { value: "a" }, MetaDescription: "b", OpenGraphTitle: null });
    expect(resolveField("metaDescription", fields)).toBe("MetaDescription");
    expect(resolveField("ogTitle", fields)).toBe("OpenGraphTitle");
    expect(resolveField("metaTitle", fields)).toBe("Title");
    expect(resolveField("altText", fields)).toBeUndefined();
  });
});

describe("tidy suggestions", () => {
  it("calms shouty headings and builds 'Heading | Brand' titles", async () => {
    const { tidy } = await import("../src/lib/heuristics");
    expect(tidy("BUILT FOR THE RIDE OF YOUR LIFE!!")).toBe("Built for the ride of your life!");
    expect(tidy("Be a Part of Our Family..!")).toBe("Be a Part of Our Family!");
    const t = heuristicSuggestion({ kind: "metaTitle", pageTitle: "BizAuto", pageText: "BUILT FOR THE RIDE OF YOUR LIFE!!\nPower. Precision. Performance." });
    expect(t).toBe("Built for the ride of your life | BizAuto");
  });
});
