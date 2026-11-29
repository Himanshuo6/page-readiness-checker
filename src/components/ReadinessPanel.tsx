"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { analyzeDocument, FIX_LABELS, scoreFindings } from "@/src/lib/rules";
import { resolveField, type PageDataSource, type PageRef } from "@/src/lib/datasource";
import type { Category, Finding, ReadinessReport, SuggestResponse } from "@/src/lib/types";

type Filter = "Issues" | "All" | Category;
const FILTERS: Filter[] = ["Issues", "All", "SEO", "Accessibility", "AI Discoverability", "Content Quality"];

interface Props {
  page: PageRef | null;
  source: PageDataSource | null;
  /** Optional banner (e.g. "Demo mode"). */
  banner?: React.ReactNode;
}

export default function ReadinessPanel({ page, source, banner }: Props) {
  const [report, setReport] = useState<ReadinessReport | null>(null);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>("Issues");
  const [lastRun, setLastRun] = useState<Date | null>(null);
  /** Rows fixed since the last run stay visible (with their confirmation) under "Issues". */
  const [recentlyFixed, setRecentlyFixed] = useState<Set<string>>(new Set());

  const run = useCallback(async () => {
    if (!page || !source) return;
    setLoading(true);
    setError(null);
    try {
      const [html, pageFields] = await Promise.all([
        source.getHtml(page),
        source.getFields(page).catch(() => ({} as Record<string, string>)),
      ]);
      const doc = new DOMParser().parseFromString(html, "text/html");
      setReport(analyzeDocument(doc));
      setFields(pageFields);
      setLastRun(new Date());
      setRecentlyFixed(new Set());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [page, source]);

  useEffect(() => {
    run();
  }, [run]);

  const visible = useMemo(() => {
    if (!report) return [];
    return report.findings.filter((f) =>
      filter === "Issues" ? !f.passed || recentlyFixed.has(f.id) : filter === "All" ? true : f.category === filter,
    );
  }, [report, filter, recentlyFixed]);

  const counts = useMemo(() => {
    const failing = report?.findings.filter((f) => !f.passed && !f.id.startsWith("a11y.img-alt.item:")) ?? [];
    return {
      error: failing.filter((f) => f.severity === "error").length,
      warning: failing.filter((f) => f.severity === "warning").length,
      info: failing.filter((f) => f.severity === "info").length,
    };
  }, [report]);

  /** Mark a finding as resolved locally after a successful apply, and re-score. */
  const markFixed = (id: string) => {
    setRecentlyFixed((s) => new Set(s).add(id));
    setReport((r) => {
      if (!r) return r;
      const findings = r.findings.map((f) => (f.id === id ? { ...f, passed: true } : f));
      return { ...r, findings, ...scoreFindings(findings) };
    });
  };

  return (
    <div className="prc">
      {banner}
      <header className="prc-header">
        <div>
          <h1>Page Readiness</h1>
          <p className="prc-sub">
            {page ? <>{page.name}{page.language ? ` · ${page.language.toUpperCase()}` : ""}</> : "Waiting for page context…"}
          </p>
        </div>
        <button className="btn btn-ghost" onClick={run} disabled={loading || !page} aria-label="Re-run checks">
          {loading ? "Checking…" : "↻ Re-run"}
        </button>
      </header>

      {error && (
        <div className="prc-error" role="alert">
          <strong>Could not check this page.</strong> {error}
        </div>
      )}

      {report && (
        <>
          <section className="prc-score" aria-label="Readiness score">
            <ScoreRing score={report.score} grade={report.grade} />
            <div className="prc-score-meta">
              <div className="prc-counts">
                <span className="pill pill-error">{counts.error} critical</span>
                <span className="pill pill-warning">{counts.warning} warnings</span>
                <span className="pill pill-info">{counts.info} tips</span>
              </div>
              <dl className="prc-stats">
                <div><dt>Words</dt><dd>{report.stats.words}</dd></div>
                <div><dt>Images</dt><dd>{report.stats.images}</dd></div>
                <div><dt>Links</dt><dd>{report.stats.links}</dd></div>
                <div><dt>Headings</dt><dd>{report.stats.headings}</dd></div>
              </dl>
            </div>
          </section>

          <nav className="prc-filters" aria-label="Filter checks">
            {FILTERS.map((f) => (
              <button key={f} className={`chip ${filter === f ? "chip-active" : ""}`} onClick={() => setFilter(f)}>
                {f}
              </button>
            ))}
          </nav>

          <ul className="prc-list">
            {visible.length === 0 && <li className="prc-empty">🎉 Nothing to fix here.</li>}
            {visible.map((f) => (
              <FindingRow key={f.id} finding={f} report={report} page={page!} source={source!} fields={fields} onFixed={markFixed} />
            ))}
          </ul>

          {source?.brandReview && <BrandReview source={source} text={report.pageText} />}

          {lastRun && <p className="prc-foot">Last checked {lastRun.toLocaleTimeString()}</p>}
        </>
      )}

      {!report && !error && <SkeletonList />}
    </div>
  );
}

function ScoreRing({ score, grade }: { score: number; grade: string }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  const tone = score >= 80 ? "var(--ok)" : score >= 50 ? "var(--warn)" : "var(--bad)";
  return (
    <div className="ring" role="img" aria-label={`Score ${score} out of 100, grade ${grade}`}>
      <svg viewBox="0 0 80 80" width="88" height="88">
        <circle cx="40" cy="40" r={r} fill="none" stroke="var(--track)" strokeWidth="8" />
        <circle
          cx="40" cy="40" r={r} fill="none" stroke={tone} strokeWidth="8" strokeLinecap="round"
          strokeDasharray={c} strokeDashoffset={c * (1 - score / 100)} transform="rotate(-90 40 40)"
          style={{ transition: "stroke-dashoffset .6s ease" }}
        />
      </svg>
      <div className="ring-label">
        <span className="ring-score">{score}</span>
        <span className="ring-grade" style={{ color: tone }}>Grade {grade}</span>
      </div>
    </div>
  );
}

function FindingRow({
  finding, report, page, source, fields, onFixed,
}: {
  finding: Finding;
  report: ReadinessReport;
  page: PageRef;
  source: PageDataSource;
  fields: Record<string, string>;
  onFixed: (id: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [suggestion, setSuggestion] = useState<SuggestResponse | null>(null);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState<"suggest" | "apply" | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const targetField = finding.fix ? resolveField(finding.fix.kind, fields) : undefined;

  const suggest = async () => {
    if (!finding.fix) return;
    setBusy("suggest");
    setStatus(null);
    try {
      const res = await fetch("/api/suggest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kind: finding.fix.kind,
          pageTitle: report.pageTitle,
          pageText: report.pageText,
          currentValue: finding.fix.currentValue,
          target: finding.fix.target,
          language: page.language,
        }),
      });
      if (!res.ok) throw new Error(`Suggestion service returned ${res.status}`);
      const data = (await res.json()) as SuggestResponse;
      setSuggestion(data);
      setDraft(data.suggestion);
      setOpen(true);
    } catch (e) {
      setStatus(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!targetField) return;
    setBusy("apply");
    setStatus(null);
    try {
      await source.updateFields(page, { [targetField]: draft });
      await source.reloadCanvas?.().catch(() => undefined);
      setStatus(`Saved to “${targetField}”.`);
      onFixed(finding.id);
    } catch (e) {
      setStatus(`Save failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setStatus("Copied to clipboard.");
    } catch {
      setStatus("Copy failed. Select the text and copy it manually.");
    }
  };

  const icon = finding.passed ? "✓" : finding.severity === "error" ? "!" : finding.severity === "warning" ? "▲" : "i";

  return (
    <li className={`finding ${finding.passed ? "is-pass" : `is-${finding.severity}`}`}>
      <div className="finding-head">
        <span className="finding-icon" aria-hidden>{icon}</span>
        <button className="finding-title" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <span>{finding.title}</span>
          <span className="finding-cat">{finding.category}</span>
        </button>
        {finding.fix && !finding.passed && (
          <button className="btn btn-ai" onClick={suggest} disabled={busy !== null}>
            {busy === "suggest" ? "Thinking…" : "✨ AI Fix"}
          </button>
        )}
      </div>

      {open && (
        <div className="finding-body">
          <p>{finding.detail}</p>
          {finding.evidence && finding.evidence.length > 0 && (
            <ul className="evidence">
              {finding.evidence.map((e, i) => <li key={i}><code>{e}</code></li>)}
            </ul>
          )}

          {suggestion && finding.fix && (
            <div className="suggestion">
              <label htmlFor={`s-${finding.id}`}>
                Suggested {FIX_LABELS[finding.fix.kind].toLowerCase()}
                <span className={`badge ${suggestion.source === "ai" ? "badge-ai" : ""}`}>
                  {suggestion.source === "ai" ? "AI" : "Content-based"}
                </span>
              </label>
              <textarea id={`s-${finding.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} />
              <div className="suggestion-meta">{draft.length} characters</div>
              {suggestion.note && <p className="hint">{suggestion.note}</p>}
              {targetField && (
                <div className="field-current">
                  Current value of “{targetField}”: <code>{fields[targetField] || "(empty)"}</code>
                  {targetField.toLowerCase() === "title" && (
                    <p className="warn">
                      On many templates the Title field is also shown as the page heading. Check where it
                      appears before you apply. Copy is the safer choice if you only want to change the browser title.
                    </p>
                  )}
                </div>
              )}
              <div className="actions">
                {targetField ? (
                  <button className="btn btn-primary" onClick={apply} disabled={busy !== null || !draft.trim()}>
                    {busy === "apply" ? "Saving…" : `Apply to “${targetField}”`}
                  </button>
                ) : (
                  <span className="hint">
                    {finding.fix.kind === "altText"
                      ? "Paste this into the image's Alt field in the component or the DAM asset."
                      : "No matching field on this page template. Copy the text into the right field."}
                  </span>
                )}
                <button className="btn btn-ghost" onClick={copy}>Copy</button>
              </div>
            </div>
          )}
          {status && <p className="status" role="status">{status}</p>}
        </div>
      )}
      {!open && status && <p className="status" role="status">{status}</p>}
    </li>
  );
}

function BrandReview({ source, text }: { source: PageDataSource; text: string }) {
  const [brandkitId, setBrandkitId] = useState("");
  const [result, setResult] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setErr(null);
    try {
      setResult(await source.brandReview!(brandkitId.trim(), text));
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="brand">
      <summary>Brand Review <span className="badge badge-ai">Sitecore AI</span></summary>
      <p className="hint">Check this page&apos;s copy against a Brand Kit using Sitecore&apos;s AI Brand Review skill.</p>
      <div className="actions">
        <input
          aria-label="Brand kit ID" placeholder="Brand kit ID" value={brandkitId}
          onChange={(e) => setBrandkitId(e.target.value)}
        />
        <button className="btn btn-primary" onClick={run} disabled={busy || !brandkitId.trim()}>
          {busy ? "Reviewing…" : "Review"}
        </button>
      </div>
      {err && <p className="status">{err}</p>}
      {result != null && <BrandResult data={result} />}
    </details>
  );
}

/** The Brand Review response schema is not typed in the SDK yet, so render it generically. */
function BrandResult({ data }: { data: unknown }) {
  const obj = (data ?? {}) as Record<string, unknown>;
  const score = obj.score ?? obj.overallScore ?? obj.compliance_score ?? obj.complianceScore;
  return (
    <div className="brand-result">
      {score != null && <p><strong>Brand compliance:</strong> {String(score)}</p>}
      <pre>{JSON.stringify(data, null, 2).slice(0, 4000)}</pre>
    </div>
  );
}

function SkeletonList() {
  return (
    <div aria-hidden className="skeleton">
      <div className="sk sk-ring" />
      {Array.from({ length: 5 }).map((_, i) => <div key={i} className="sk sk-row" />)}
    </div>
  );
}
