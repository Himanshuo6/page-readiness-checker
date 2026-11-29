import Link from "next/link";

export default function Home() {
  return (
    <main className="prc">
      <h1 style={{ fontSize: 22 }}>Page Readiness Checker</h1>
      <p>
        A SitecoreAI Marketplace app that audits the page you are editing for SEO, accessibility and AI
        discoverability, then helps you fix issues with AI-generated suggestions you can apply to the page fields.
      </p>
      <ul>
        <li>
          Extension route (Pages Context Panel): <code>/pages-contextpanel-extension</code>
        </li>
        <li>
          <Link href="/demo">Open the demo</Link> to try it with sample pages or any public URL, without a Sitecore tenant.
        </li>
      </ul>
    </main>
  );
}
