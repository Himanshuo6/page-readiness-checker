"use client";

import { useMemo, useState } from "react";
import ReadinessPanel from "@/src/components/ReadinessPanel";
import { createDemoDataSource, demoPages } from "@/src/lib/demo";

/** Standalone demo: the real panel running against sample pages, no Sitecore tenant needed. */
export default function DemoPage() {
  const pages = useMemo(() => demoPages(), []);
  const source = useMemo(() => createDemoDataSource(), []);
  const [pageId, setPageId] = useState(pages[0].id);
  const page = pages.find((p) => p.id === pageId)!;

  return (
    <ReadinessPanel
      key={pageId}
      page={page}
      source={source}
      banner={
        <div className="demo-banner">
          <strong>Demo mode</strong>: sample pages, no SitecoreAI connection.
          <label>
            {" "}Page:
            <select value={pageId} onChange={(e) => setPageId(e.target.value)}>
              {pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
        </div>
      }
    />
  );
}
