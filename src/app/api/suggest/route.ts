import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";
import { heuristicSuggestion } from "@/src/lib/heuristics";
import { LIMITS } from "@/src/lib/rules";
import type { FixKind, SuggestRequest, SuggestResponse } from "@/src/lib/types";

const MODEL = process.env.PRC_MODEL || "claude-opus-5-5";

const INSTRUCTIONS: Record<FixKind, string> = {
  metaTitle: `Write an SEO page title of ${LIMITS.titleMin}-${LIMITS.titleMax} characters. Put the primary topic first. No brand suffix unless it is in the content. No quotes.`,
  metaDescription: `Write a meta description of ${LIMITS.descriptionMin}-${LIMITS.descriptionMax} characters. Summarise the page's key answer and give a reason to click. Active voice, no quotes, no emoji.`,
  ogTitle: `Write an Open Graph (social share) title of at most ${LIMITS.titleMax} characters that would make a professional audience click.`,
  ogDescription: `Write an Open Graph (social share) description of at most ${LIMITS.descriptionMax} characters.`,
  altText:
    "Write concise alt text (max 125 characters) for the image below, using the page content for context. Describe what the image shows and why it matters on this page. Do not start with 'Image of' or 'Picture of'.",
};

const KINDS = new Set<FixKind>(Object.keys(INSTRUCTIONS) as FixKind[]);

export async function POST(req: Request) {
  let body: SuggestRequest;
  try {
    body = (await req.json()) as SuggestRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }
  if (!body || !KINDS.has(body.kind)) {
    return NextResponse.json({ error: "Unknown fix kind" }, { status: 400 });
  }

  const fallback = (note: string): SuggestResponse => ({ suggestion: heuristicSuggestion(body), source: "heuristic", note });

  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    return NextResponse.json(fallback("No LLM key configured. Showing a suggestion based on the page content."));
  }

  try {
    const suggestion = await generateWithClaude(body);
    if (!suggestion) return NextResponse.json(fallback("The model returned no usable suggestion."));
    return NextResponse.json({ suggestion, source: "ai" } satisfies SuggestResponse);
  } catch (error) {
    console.error("AI suggestion failed", error);
    return NextResponse.json(fallback("AI service unavailable. Showing a suggestion based on the page content."));
  }
}

async function generateWithClaude(body: SuggestRequest): Promise<string | null> {
  const client = new Anthropic();
  const context = [
    `Page title: ${body.pageTitle || "(none)"}`,
    body.language ? `Language: write the suggestion in the page language (${body.language}).` : "",
    body.currentValue ? `Current value: ${body.currentValue}` : "Current value: (empty)",
    body.target ? `Image URL: ${body.target}` : "",
    `Page content (truncated):\n${body.pageText.slice(0, 6000)}`,
  ]
    .filter(Boolean)
    .join("\n");

  const content: Anthropic.ContentBlockParam[] = [];
  if (body.kind === "altText" && body.target && /^https:\/\//i.test(body.target)) {
    content.push({ type: "image", source: { type: "url", url: body.target } });
  }
  content.push({ type: "text", text: `${INSTRUCTIONS[body.kind]}\n\n${context}` });

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 2000,
    output_config: {
      effort: "low",
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          properties: { suggestion: { type: "string" } },
          required: ["suggestion"],
          additionalProperties: false,
        },
      },
    },
    system:
      "You are an SEO, accessibility and content-design assistant embedded in the SitecoreAI page builder. Return only the requested text in the `suggestion` field. Never invent facts that are not supported by the page content.",
    messages: [{ role: "user", content }],
  });

  if (response.stop_reason === "refusal") return null;
  const textBlock = response.content.find((b): b is Anthropic.TextBlock => b.type === "text");
  if (!textBlock) return null;
  const parsed = JSON.parse(textBlock.text) as { suggestion?: string };
  return parsed.suggestion?.trim() || null;
}
