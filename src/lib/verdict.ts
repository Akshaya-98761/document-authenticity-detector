export type Verdict = "Real" | "Fake" | "Suspicious";

export interface AnalysisResult {
  verdict: Verdict;
  confidence: number;
  documentType: string;
  summary: string;
}

/** Parse and normalise the model's JSON answer into a safe result. */
export function parseAnalysis(text: string): AnalysisResult {
  const match = text.match(/\{[\s\S]*\}/);
  if (!match) throw new Error("The AI did not return a readable result.");
  const raw = JSON.parse(match[0]) as Record<string, unknown>;
  const v = String(raw['verdict'] ?? "").toLowerCase();
  const verdict: Verdict = v.startsWith("real") ? "Real" : v.startsWith("fake") ? "Fake" : "Suspicious";
  let confidence = Math.round(Number(raw['confidence']));
  if (!Number.isFinite(confidence)) confidence = 50;
  confidence = Math.min(100, Math.max(0, confidence));
  return {
    verdict,
    confidence,
    documentType: String(raw['documentType'] ?? "Unknown").slice(0, 80) || "Unknown",
    summary: String(raw['summary'] ?? "").slice(0, 600),
  };
}
