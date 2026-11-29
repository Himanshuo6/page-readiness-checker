<img src="public/logo.png" width="72" alt="" align="left">

# Page Readiness Checker for SitecoreAI

A Sitecore Marketplace app that sits in the Page Builder's context panel and tells you whether the page you're editing is ready to publish. It checks SEO, accessibility, AI discoverability and basic content quality, gives the page a score, and for the common problems (missing meta description, short title, missing alt text) it can draft a fix and save it straight to the page field.

![Demo](docs/demo.gif)

Full-quality video: [docs/demo.mp4](docs/demo.mp4). You can also try it without a Sitecore tenant: run `npm run dev` and open `http://localhost:3000/demo`.

## Why I built this

On most projects I've worked on, SEO and accessibility issues get found after the page is live, usually from a crawler report or an audit weeks later. By then the author has moved on and fixing it becomes a ticket. With AI search, a few more things matter now too: a clear summary at the top, structured data, a proper heading outline. Most authors don't know to check for those.

I wanted the checks to happen while the author is still on the page, inside SitecoreAI, with a quick way to fix the easy ones. The Marketplace SDK made that possible without touching the head application or the content model.

## Running in SitecoreAI

Here it is installed as a custom Marketplace app and running in the context panel of a live SitecoreAI Page Builder, checking the Home page of a test site:

![Page Readiness Checker running in the SitecoreAI Page Builder](docs/06-live-sitecoreai-page-builder.png)

It picked up the open page and language from the Page Builder, pulled the rendered HTML (52 words, 19 images, 35 links, 11 headings) and scored it 70/C. The main issues are a 7-character page title, a 30-character meta description and a missing Open Graph image, and both text issues have an AI Fix button.

## Screenshots from the demo

| Page that needs work | AI Fix suggestion | Page that's ready | Dark mode |
|---|---|---|---|
| ![](docs/01-issues.png) | ![](docs/02-ai-fix-full.png) | ![](docs/04-ready-page.png) | ![](docs/05-dark-all-checks.png) |

## What it checks

| Category | Checks |
|---|---|
| SEO | Title present and 30–60 characters, meta description present and 70–160 characters, exactly one H1, heading levels in order, canonical URL, not set to `noindex`, Open Graph title/description/image |
| Accessibility | Images have alt text, links have an accessible name, no "click here" style links, buttons have an accessible name, `<html lang>` is set |
| AI discoverability | Valid schema.org JSON-LD, at least ~300 words of content, a summary paragraph near the top, question-style headings, lists or tables |
| Content quality | No lorem ipsum / TODO / TBD, no links pointing to `#` or `javascript:`, no `http://` resources on the page |

Each check has a severity (critical, warning or tip) and the score is weighted by it, so a missing H1 costs more than a missing Open Graph title.

The checks run against the **rendered HTML** of the page (from the Agent API), not the raw field values. That way they see what a visitor, crawler or AI assistant actually gets, including whatever the components output.

## AI Fix

Clicking **AI Fix** on an issue sends the page text to a small API route in the app (`/api/suggest`), which asks Claude for a suggestion. You can edit it before saving. **Apply** writes it to the matching field on the page item and reloads the canvas.

If no API key is configured, the route falls back to a suggestion built from the page content itself, such as the first proper sentences for a description. So the button still does something useful out of the box.

Alt text can't be applied automatically, because images live in component datasources or the DAM rather than on the page item. For those the panel gives you the text to copy.

There's also a **Brand Review** section that sends the page copy to Sitecore's AI Brand Review skill (`ai.skills.generateBrandReview`) with a Brand Kit ID.

## How it's put together

```
Page Builder
 └─ Pages context panel (iframe) ── Marketplace Client SDK
      pages.context (subscribe)             current page, language, version
      xmc.agent.pagesGetPageHtml            rendered HTML → rule engine
      xmc.agent.contentGetContentItemById   page fields (to know where a fix goes)
      /api/suggest                          AI Fix suggestions
      xmc.agent.contentUpdateContent        save the fix
      pages.reloadCanvas                    refresh the editor
      ai.skills.generateBrandReview         Brand Review
```

```
src/
  app/pages-contextpanel-extension/page.tsx   extension point, SDK wiring
  app/demo/page.tsx                           same panel running on sample pages
  app/api/suggest/route.ts                    AI Fix endpoint
  components/ReadinessPanel.tsx               the UI
  lib/rules.ts                                checks and scoring
  lib/sitecore.ts                             calls to the Marketplace SDK
  lib/datasource.ts                           data source interface, field mapping
  lib/heuristics.ts                           fallback suggestions
  lib/demo.ts                                 sample pages for the demo
tests/rules.test.ts
```

The panel talks to a small `PageDataSource` interface rather than to the SDK directly. The real extension uses the SDK implementation and `/demo` uses an in-memory one, which is also how the screenshots and video were made.

## Running it

```bash
npm install
npm run dev     # then open http://localhost:3000/demo
npm test
```

On `/demo` you can switch between the two sample pages, or paste any public URL (your own site's live pages, for example) into the box at the top. You can also link straight to a check with `/demo?url=https://www.example.com/page`. When checking a URL, AI Fix suggestions are copy-only, since there are no Sitecore fields to save to.

For LLM suggestions, copy `.env.example` to `.env.local` and set `ANTHROPIC_API_KEY`.

| Variable | Default | |
|---|---|---|
| `ANTHROPIC_API_KEY` | not set | Enables LLM suggestions. Without it you get content-based ones. |
| `PRC_MODEL` | `claude-opus-5-5` | Model used for suggestions |

## Installing it in SitecoreAI

1. Deploy the app somewhere with HTTPS (Vercel works fine), and add `ANTHROPIC_API_KEY` there if you want it.
2. In the Sitecore Cloud Portal, go to **Marketplace → Developer studio** and create a custom app.
3. Add the **Pages context panel** extension point with the route `/pages-contextpanel-extension`.
4. Under API access, enable the SitecoreAI APIs, plus the AI skills APIs if you want Brand Review.
5. Set the deployment URL to your deployed app (or `http://localhost:3000` while developing), then activate and install it on your environment.
6. Open a page in the Page Builder and pick **Page Readiness Checker** from the context panel.

Sitecore's docs cover the portal side in more detail: [Sitecore Marketplace for developers](https://doc.sitecore.com/mp/en/developers/marketplace/introduction-to-the-sitecore-marketplace.html).

### Which field a fix is saved to

The app picks the first field on the page item that matches one of these names (case and spaces ignored). You can change the lists in `FIELD_CANDIDATES` in `src/lib/datasource.ts`.

| Fix | Field names it looks for |
|---|---|
| Page title | `MetaTitle`, `PageTitle`, `BrowserTitle`, `SeoTitle`, `Title` |
| Meta description | `MetaDescription`, `Description`, `SeoDescription` |
| Open Graph title / description | `OpenGraphTitle` / `OpenGraphDescription` |

If none of them exist on the template, you get a Copy button instead of Apply.

## What I'd like to add next

- A dashboard widget that lists every page on a site by score
- Applying alt text through the image's datasource or DAM asset
- Per-site thresholds for the checks
- Checks for missing language versions

Issues and pull requests are welcome.

## Credits

Built by Himanshu Bhatt, starting from Sitecore's [Marketplace Starter](https://github.com/Sitecore/marketplace-starter) and the [Marketplace SDK](https://doc.sitecore.com/mp/en/developers/sdk/). Apache 2.0 licensed, see [LICENSE](LICENSE) and [NOTICE](NOTICE).

This is a personal community project, not an official Sitecore product.
