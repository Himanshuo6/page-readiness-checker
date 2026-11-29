import type { PageDataSource, PageRef } from "./datasource";

/**
 * In-memory demo pages that mimic a SitecoreAI headless SXA site.
 * `updateFields` rewrites the page's <head> so a re-run shows the improvement,
 * exactly like applying a fix in the real Page Builder.
 */

interface DemoPage {
  ref: PageRef;
  fields: Record<string, string>;
  body: string;
  extraHead?: string;
  lang?: string;
}

const IMG = "https://images.unsplash.com/photo-1556761175-5973dc0f32e7?w=1200";

const DEMO_PAGES: DemoPage[] = [
  {
    ref: { id: "demo-product-launch", name: "Product Launch (needs work)", language: "en", path: "/sitecore/content/demo/Home/launch", siteName: "demo" },
    fields: { Title: "Launch", MetaDescription: "", MetaKeywords: "", OpenGraphTitle: "", OpenGraphDescription: "", OpenGraphImageUrl: "" },
    lang: "",
    body: `
      <header><a href="/"><img src="/logo.svg"></a><button><svg></svg></button></header>
      <main>
        <h1>Introducing Nimbus</h1>
        <h1>The fastest way to launch</h1>
        <img src="https://cdn.example.com/media/hero-banner_final_v2.jpg">
        <p>Nimbus helps marketing teams plan, build and launch campaigns in days instead of weeks. Shared workflows keep content, design and legal in sync, and live analytics show what works.</p>
        <h4>Features</h4>
        <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit. TODO: replace with real copy from product team.</p>
        <img src="http://cdn.example.com/media/team-collaboration-workshop.png">
        <a href="#">Click here</a> to start your trial, or <a href="/pricing">read more</a>.
        <a href="https://twitter.com/example"><i class="icon-twitter"></i></a>
      </main>`,
  },
  {
    ref: { id: "demo-guide", name: "Composable DXP Guide (ready)", language: "en", path: "/sitecore/content/demo/Home/guides/composable-dxp", siteName: "demo" },
    fields: {
      Title: "What Is a Composable DXP? A Practical Guide for 2026",
      MetaDescription: "Learn what a composable DXP is, how it differs from a monolithic suite, and a five-step plan to migrate your content, search and personalization.",
      OpenGraphTitle: "What Is a Composable DXP? A Practical Guide",
      OpenGraphDescription: "A five-step plan to move from a monolithic suite to a composable DXP.",
      OpenGraphImageUrl: IMG,
    },
    lang: "en",
    extraHead: `<link rel="canonical" href="https://www.example.com/guides/composable-dxp">
      <script type="application/ld+json">{"@context":"https://schema.org","@graph":[{"@type":"Article","headline":"What Is a Composable DXP?"},{"@type":"FAQPage","mainEntity":[]}]}</script>`,
    body: `
      <main>
        <h1>What is a composable DXP?</h1>
        <p>A composable digital experience platform (DXP) is a set of best-of-breed, API-first services, such as content management, search, personalization and commerce, that you assemble to fit your business instead of buying one monolithic suite. Teams adopt it to ship faster, swap vendors without replatforming and scale each capability independently.</p>
        <img src="${IMG}" alt="Marketing team planning a composable architecture on a whiteboard">
        <h2>How does a composable DXP differ from a suite?</h2>
        <p>A traditional suite bundles every capability into a single release cycle. A composable stack decouples them through APIs, so the content team can update the CMS while the commerce team upgrades checkout on its own schedule. ${"Each service exposes well-documented APIs and webhooks, and a front-end framework such as Next.js composes them into a fast, personalised experience. ".repeat(6)}</p>
        <h2>Five steps to migrate</h2>
        <ol><li>Audit content and integrations</li><li>Model content for headless delivery</li><li>Choose your front-end framework</li><li>Migrate search and personalization</li><li>Measure, then iterate</li></ol>
        <h3>Which capabilities should move first?</h3>
        <p>${"Start with the capability that blocks your roadmap most often, typically content delivery or search, and prove value in one region before you scale. ".repeat(5)}</p>
        <table><tr><th>Capability</th><th>Suite</th><th>Composable</th></tr><tr><td>Release cadence</td><td>Quarterly</td><td>Daily</td></tr></table>
        <p>Ready to plan your migration? <a href="/contact">Talk to a solution architect</a>.</p>
      </main>`,
  },
];

function renderHtml(p: DemoPage): string {
  const f = p.fields;
  const metaTag = (attr: string, key: string, val: string) => (val ? `<meta ${attr}="${key}" content="${escapeAttr(val)}">` : "");
  return `<!doctype html><html${p.lang ? ` lang="${p.lang}"` : ""}><head>
    <title>${escapeHtml(f.Title ?? "")}</title>
    ${metaTag("name", "description", f.MetaDescription ?? "")}
    ${metaTag("property", "og:title", f.OpenGraphTitle ?? "")}
    ${metaTag("property", "og:description", f.OpenGraphDescription ?? "")}
    ${metaTag("property", "og:image", f.OpenGraphImageUrl ?? "")}
    ${p.extraHead ?? ""}
  </head><body>${p.body}</body></html>`;
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s: string) => escapeHtml(s).replace(/"/g, "&quot;");

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function demoPages(): PageRef[] {
  return DEMO_PAGES.map((p) => p.ref);
}

export function createDemoDataSource(): PageDataSource {
  const pages = new Map(DEMO_PAGES.map((p) => [p.ref.id, { ...p, fields: { ...p.fields } }]));
  const get = (ref: PageRef) => {
    const p = pages.get(ref.id);
    if (!p) throw new Error(`Unknown demo page ${ref.id}`);
    return p;
  };
  return {
    async getHtml(ref) {
      await delay(350);
      return renderHtml(get(ref));
    },
    async getFields(ref) {
      return { ...get(ref).fields };
    },
    async updateFields(ref, fields) {
      await delay(400);
      Object.assign(get(ref).fields, fields);
    },
  };
}

/** Audits any public URL via /api/fetch-page. No fields are known, so fixes are copy-only. */
export function createUrlDataSource(): PageDataSource {
  return {
    async getHtml(ref) {
      const res = await fetch(`/api/fetch-page?url=${encodeURIComponent(ref.id)}`);
      const data = (await res.json()) as { html?: string; error?: string };
      if (!res.ok || !data.html) throw new Error(data.error ?? `Request failed (${res.status})`);
      return data.html;
    },
    async getFields() {
      return {};
    },
    async updateFields() {
      throw new Error("Saving is only available inside SitecoreAI.");
    },
  };
}
