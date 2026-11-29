import { LIMITS } from "./rules";
import type { SuggestRequest } from "./types";

/**
 * Deterministic, content-based suggestions. Used when no LLM key is configured,
 * or when the LLM call fails, so the "AI Fix" button always gives the author something useful.
 */
export function heuristicSuggestion(req: SuggestRequest): string {
  const sentences = splitSentences(req.pageText);
  const firstLine = req.pageText.split(/\n/)[0]?.trim() ?? "";
  const title = (req.pageTitle && req.pageTitle.length >= 15 ? req.pageTitle : firstLine || req.pageTitle || "").trim();

  switch (req.kind) {
    case "metaTitle":
    case "ogTitle":
      return clamp(title || "Untitled page", LIMITS.titleMax);
    case "metaDescription":
    case "ogDescription": {
      let out = "";
      for (const s of sentences) {
        if (s.length < 20) continue;
        if ((out + " " + s).trim().length > LIMITS.descriptionMax) break;
        out = (out + " " + s).trim();
        if (out.length >= LIMITS.descriptionMin) break;
      }
      return out || clamp(req.pageText.split(/\n+/).join(". "), LIMITS.descriptionMax);
    }
    case "altText":
      return altFromFileName(req.target ?? "");
  }
}

/** Sentences from paragraph-like lines first (8+ words); headings and short labels are skipped. */
function splitSentences(text: string): string[] {
  const lines = text.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const prose = lines.filter((l) => l.split(/\s+/).length >= 8);
  const source = prose.length ? prose : lines;
  return source
    .flatMap((l) => l.match(/[^.!?]+[.!?]+|[^.!?]+$/g) ?? [l])
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => s && !/lorem ipsum|\bTODO\b|\bTBD\b/i.test(s));
}

function clamp(s: string, max: number) {
  const clean = s.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  return cut.slice(0, cut.lastIndexOf(" ") > 0 ? cut.lastIndexOf(" ") : cut.length).replace(/[,;:\-–]$/, "") + "…";
}

export function altFromFileName(src: string): string {
  const file = decodeURIComponent(src.split("?")[0].split("/").pop() ?? "")
    .replace(/\.[a-z0-9]+$/i, "")
    .replace(/[-_]+/g, " ")
    .replace(/\b\d{2,}x\d{2,}\b/gi, "")
    .replace(/\b(img|image|photo|pic|hero|banner|final|copy|v\d+)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!file) return "Describe what this image shows and why it is on the page";
  return file.charAt(0).toUpperCase() + file.slice(1);
}
