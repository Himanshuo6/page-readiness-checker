"use client";

import { useEffect, useMemo, useState } from "react";
import ReadinessPanel from "@/src/components/ReadinessPanel";
import { createDemoDataSource, createUrlDataSource, demoPages } from "@/src/lib/demo";
import type { PageRef } from "@/src/lib/datasource";

/**
 * Standalone demo: the real panel running against sample pages or any public URL,
 * no Sitecore tenant needed. A URL can also be passed as /demo?url=https://...
 */
export default function DemoPage() {
  const samples = useMemo(() => demoPages(), []);
  const sampleSource = useMemo(() => createDemoDataSource(), []);
  const urlSource = useMemo(() => createUrlDataSource(), []);

  const [sampleId, setSampleId] = useState(samples[0].id);
  const [urlInput, setUrlInput] = useState("");
  const [checkedUrl, setCheckedUrl] = useState<string | null>(null);

  useEffect(() => {
    const fromQuery = new URLSearchParams(window.location.search).get("url");
    if (fromQuery) {
      setUrlInput(fromQuery);
      setCheckedUrl(fromQuery);
    }
  }, []);

  const checkUrl = (e: React.FormEvent) => {
    e.preventDefault();
    const value = urlInput.trim();
    if (!value) return;
    setCheckedUrl(value);
    const q = new URL(window.location.href);
    q.searchParams.set("url", value);
    window.history.replaceState(null, "", q);
  };

  const backToSamples = (id: string) => {
    setSampleId(id);
    setCheckedUrl(null);
    window.history.replaceState(null, "", window.location.pathname);
  };

  const urlPage: PageRef | null = checkedUrl ? { id: checkedUrl, name: prettyUrl(checkedUrl), language: "" } : null;
  const page = urlPage ?? samples.find((p) => p.id === sampleId)!;

  return (
    <ReadinessPanel
      key={page.id}
      page={page}
      source={urlPage ? urlSource : sampleSource}
      banner={
        <div className="demo-banner">
          <div>
            <strong>Demo mode</strong>: no SitecoreAI connection.
            <label>
              {" "}Sample page:
              <select value={urlPage ? "" : sampleId} onChange={(e) => backToSamples(e.target.value)}>
                {urlPage && <option value="">(checking a URL)</option>}
                {samples.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </label>
          </div>
          <form className="demo-url" onSubmit={checkUrl}>
            <input
              type="text" inputMode="url" aria-label="Page URL to check"
              placeholder="Or check any public URL, e.g. https://www.example.com/about"
              value={urlInput} onChange={(e) => setUrlInput(e.target.value)}
            />
            <button className="btn btn-primary" type="submit" disabled={!urlInput.trim()}>Check</button>
          </form>
          {urlPage && <p className="hint">Checking a live URL: AI Fix gives suggestions to copy. Saving to fields works inside SitecoreAI.</p>}
        </div>
      }
    />
  );
}

function prettyUrl(u: string) {
  try {
    const url = new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`);
    return url.hostname + (url.pathname === "/" ? "" : url.pathname);
  } catch {
    return u;
  }
}
