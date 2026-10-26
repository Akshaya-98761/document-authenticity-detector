import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { parseAnalysis } from "./verdict";

const MAX_BYTES = 8 * 1024 * 1024;

const PROMPT = `You are a forensic document examiner. Inspect the attached document (it may be an ID card such as Aadhaar or PAN, a certificate, invoice, or any other document) for signs of forgery or tampering:
- inconsistent fonts, spacing, alignment or kerning
- cloned / pasted regions, mismatched backgrounds, edge halos, blur or compression differences
- photo replaced or edited, misaligned holograms, seals, logos, QR codes
- invalid formats (e.g. Aadhaar is 12 digits, PAN is 5 letters + 4 digits + 1 letter), impossible dates, spelling errors
- signs of being a screenshot of a template, sample, or AI-generated image
Respond ONLY with JSON: {"verdict":"Real"|"Fake"|"Suspicious","confidence":0-100,"documentType":"short name","summary":"one or two sentences on the key evidence"}`;

export const analyzeDocument = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: unknown) =>
    z
      .object({
        fileName: z.string().min(1).max(200),
        mimeType: z.enum(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
        base64: z.string().min(10),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    if ((data.base64.length * 3) / 4 > MAX_BYTES) throw new Error("File is larger than 8 MB.");
    const apiKey = process.env['LOVABLE_API_KEY'];
    if (!apiKey) throw new Error("AI is not configured.");

    const { createOpenAI } = await import("@ai-sdk/openai");
    const { streamText } = await import("ai");
    const { createLovableAiGatewayRunIdFetch } = await import("./ai-gateway.server");
    const runIdFetch = createLovableAiGatewayRunIdFetch();
    const provider = createOpenAI({
      baseURL: "https://ai.gateway.lovable.dev/v1",
      apiKey,
      headers: { "Lovable-API-Key": apiKey, "X-Lovable-AIG-SDK": "vercel-ai-sdk" },
      fetch: runIdFetch.fetch,
    });

    const bytes = Uint8Array.from(atob(data.base64), (c) => c.charCodeAt(0));
    const filePart =
      data.mimeType === "application/pdf"
        ? { type: "file" as const, data: bytes, mediaType: "application/pdf", filename: data.fileName }
        : { type: "image" as const, image: bytes, mediaType: data.mimeType };

    let text: string;
    try {
      const result = streamText({
        model: provider.responses("openai/gpt-6-astra"),
        maxRetries: 0,
        messages: [{ role: "user", content: [{ type: "text", text: PROMPT }, filePart] }],
        providerOptions: {
          openai: {
            forceReasoning: true,
            reasoningEffort: "medium",
            reasoningSummary: "auto",
            store: false,
            include: ["reasoning.encrypted_content"],
          },
        },
      });
      text = await result.text;
    } catch (e) {
      const status = (e as { statusCode?: number }).statusCode;
      if (status === 429) throw new Error("Too many checks right now. Please wait a minute and try again.");
      if (status === 402) throw new Error("AI credits are used up. Please add credits to continue.");
      throw new Error(e instanceof Error ? e.message : "Analysis failed.");
    }

    const analysis = parseAnalysis(text);
    const { error } = await context.supabase.from("document_checks").insert({
      user_id: context.userId,
      file_name: data.fileName,
      document_type: analysis.documentType,
      verdict: analysis.verdict,
      confidence: analysis.confidence,
      summary: analysis.summary,
    });
    if (error) console.error("save failed", error);
    return analysis;
  });
