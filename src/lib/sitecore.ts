import type { ClientSDK } from "@sitecore-marketplace-sdk/client";
import { flattenFields, type PageDataSource, type PageRef } from "./datasource";

/**
 * SDK responses wrap the REST result (`{ data, error, response }`) inside `res.data`.
 * Unwrap defensively so we work across SDK minor versions.
 */
function unwrap<T>(res: unknown): T {
  let cur = res as { data?: unknown; error?: unknown } | undefined;
  for (let i = 0; i < 3 && cur && typeof cur === "object" && "data" in cur; i++) {
    if (cur.error) throw new Error(typeof cur.error === "string" ? cur.error : JSON.stringify(cur.error));
    cur = cur.data as typeof cur;
  }
  return cur as T;
}

export function createSitecoreDataSource(client: ClientSDK, sitecoreContextId: string): PageDataSource {
  return {
    async getHtml(page: PageRef) {
      const res = await client.query("xmc.agent.pagesGetPageHtml", {
        params: {
          path: { pageId: page.id },
          query: { language: page.language, sitecoreContextId },
        },
      });
      const data = unwrap<{ html?: string } | string>(res);
      const html = typeof data === "string" ? data : data?.html;
      if (!html) throw new Error("SitecoreAI returned no HTML for this page.");
      return html;
    },

    async getFields(page: PageRef) {
      const res = await client.query("xmc.agent.contentGetContentItemById", {
        params: {
          path: { itemId: page.id },
          query: { language: page.language, sitecoreContextId },
        },
      });
      const item = unwrap<{ fields?: unknown }>(res);
      return flattenFields(item?.fields);
    },

    async updateFields(page: PageRef, fields: Record<string, string>) {
      const res = await client.mutate("xmc.agent.contentUpdateContent", {
        params: {
          path: { itemId: page.id },
          query: { sitecoreContextId },
          body: { fields, language: page.language, siteName: page.siteName ?? null },
        },
      });
      unwrap(res);
    },

    async reloadCanvas() {
      await client.mutate("pages.reloadCanvas");
    },

    async brandReview(brandkitId: string, text: string) {
      const res = await client.mutate("ai.skills.generateBrandReview", {
        params: {
          query: { sitecoreContextId },
          body: { brandkitId, input: { text } },
        },
      });
      return unwrap(res);
    },
  };
}
