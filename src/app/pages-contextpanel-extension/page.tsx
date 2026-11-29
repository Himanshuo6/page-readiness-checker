"use client";

import { useEffect, useMemo, useState } from "react";
import type { ApplicationContext, PagesContext } from "@sitecore-marketplace-sdk/client";
import { useMarketplaceClient } from "@/src/utils/hooks/useMarketplaceClient";
import ReadinessPanel from "@/src/components/ReadinessPanel";
import { createSitecoreDataSource } from "@/src/lib/sitecore";
import type { PageRef } from "@/src/lib/datasource";

/**
 * Pages Context Panel extension point.
 * Renders inside the SitecoreAI Page Builder and audits whichever page the author has open.
 */
export default function PagesContextPanelExtension() {
  const { client, error, isInitialized } = useMarketplaceClient();
  const [pagesContext, setPagesContext] = useState<PagesContext>();
  const [appContext, setAppContext] = useState<ApplicationContext>();

  useEffect(() => {
    if (!client || !isInitialized) return;
    client.query("application.context").then((res) => setAppContext(res.data)).catch(console.error);
    client
      .query("pages.context", { subscribe: true, onSuccess: (ctx) => setPagesContext(ctx) })
      .catch(console.error);
  }, [client, isInitialized]);

  const contextId = appContext?.resourceAccess?.[0]?.context?.preview ?? appContext?.resources?.[0]?.context?.preview;

  const source = useMemo(
    () => (client && contextId ? createSitecoreDataSource(client, contextId) : null),
    [client, contextId],
  );

  const info = pagesContext?.pageInfo;
  const pageId = info?.id;
  const language = info?.language;
  const page: PageRef | null = useMemo(
    () =>
      pageId && language
        ? {
            id: pageId,
            name: info?.displayName || info?.name || "Page",
            path: info?.path,
            language,
            siteName: pagesContext?.siteInfo?.name,
          }
        : null,
    // Re-run only when the author switches page, language or version.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [pageId, language, info?.version, pagesContext?.siteInfo?.name],
  );

  if (error) {
    return (
      <div className="prc">
        <div className="prc-error" role="alert">
          <strong>Not connected to SitecoreAI.</strong> Open this app from the Page Builder context panel.{" "}
          <a href="/demo">Try the demo</a> to see it without a Sitecore tenant.
        </div>
      </div>
    );
  }

  return <ReadinessPanel page={page} source={source} />;
}
