import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { FileSearch, LogOut, ShieldCheck, Upload } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { useSession } from "@/hooks/use-session";
import { analyzeDocument } from "@/lib/analyze.functions";
import type { AnalysisResult, Verdict } from "@/lib/verdict";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "DocTrust — Detect Fake Documents with AI" },
      { name: "description", content: "Upload an ID card, Aadhaar, PAN or any document and get an AI real/fake verdict with confidence." },
      { property: "og:title", content: "DocTrust — Detect Fake Documents with AI" },
      { property: "og:description", content: "Upload any document and get an AI real/fake verdict with confidence." },
    ],
  }),
  component: Index,
});

const ACCEPT = ["image/jpeg", "image/png", "image/webp", "application/pdf"] as const;
type Mime = (typeof ACCEPT)[number];

interface Check {
  id: string;
  file_name: string;
  document_type: string;
  verdict: string;
  confidence: number;
  created_at: string;
}

const verdictStyle: Record<Verdict, string> = {
  Real: "text-success border-success",
  Fake: "text-destructive border-destructive",
  Suspicious: "text-warning border-warning",
};

function toBase64(file: File) {
  return new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(new Error("Could not read file"));
    r.readAsDataURL(file);
  });
}

function Index() {
  const navigate = useNavigate();
  const { session, loading } = useSession();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [history, setHistory] = useState<Check[]>([]);

  useEffect(() => {
    if (!loading && !session) navigate({ to: "/auth" });
  }, [loading, session, navigate]);

  const loadHistory = useCallback(async () => {
    const { data } = await supabase
      .from("document_checks")
      .select("id,file_name,document_type,verdict,confidence,created_at")
      .order("created_at", { ascending: false })
      .limit(20);
    setHistory(data ?? []);
  }, []);

  useEffect(() => {
    if (session) loadHistory();
  }, [session, loadHistory]);

  function pick(f: File | undefined) {
    setResult(null);
    setError(null);
    if (!f) return;
    if (!ACCEPT.includes(f.type as Mime)) return setError("Please upload a JPG, PNG, WEBP or PDF file.");
    if (f.size > 8 * 1024 * 1024) return setError("File must be under 8 MB.");
    setFile(f);
    setPreview(f.type.startsWith("image/") ? URL.createObjectURL(f) : null);
  }

  async function run() {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const base64 = await toBase64(file);
      const r = await analyzeDocument({ data: { fileName: file.name, mimeType: file.type as Mime, base64 } });
      setResult(r);
      loadHistory();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Analysis failed.");
    } finally {
      setBusy(false);
    }
  }

  if (!session) return null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <header className="mb-10 flex items-center justify-between">
        <div className="flex items-center gap-2 text-primary">
          <ShieldCheck aria-hidden="true" />
          <span className="font-display text-xl font-bold text-foreground">DocTrust</span>
        </div>
        <Button variant="ghost" onClick={() => supabase.auth.signOut()}>
          <LogOut aria-hidden="true" /> Sign out
        </Button>
      </header>

      <h1 className="text-4xl font-bold tracking-tight md:text-5xl">
        Is this document <span className="text-primary">real?</span>
      </h1>
      <p className="mt-3 max-w-xl text-muted-foreground">
        Upload an ID card, Aadhaar, PAN, certificate or any document. AI vision checks fonts, edits, seals and number formats for forgery.
      </p>

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section aria-labelledby="upload-h" className="rounded-xl border bg-card p-6">
          <h2 id="upload-h" className="text-lg font-semibold">Upload document</h2>
          <label
            htmlFor="doc"
            className="mt-4 flex min-h-48 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border-2 border-dashed p-4 text-center text-muted-foreground transition-colors hover:border-primary focus-within:border-primary"
          >
            {preview ? (
              <img src={preview} alt={`Preview of ${file?.name}`} className="max-h-56 rounded object-contain" />
            ) : (
              <>
                <Upload aria-hidden="true" />
                <span>{file ? file.name : "Choose a JPG, PNG, WEBP or PDF (max 8 MB)"}</span>
              </>
            )}
            <input id="doc" type="file" accept={ACCEPT.join(",")} className="sr-only" onChange={(e) => pick(e.target.files?.[0])} />
          </label>
          <Button className="mt-4 w-full" disabled={!file || busy} onClick={run}>
            <FileSearch aria-hidden="true" /> {busy ? "Analyzing…" : "Check document"}
          </Button>
        </section>

        <section aria-labelledby="result-h" aria-live="polite" className="rounded-xl border bg-card p-6">
          <h2 id="result-h" className="text-lg font-semibold">Result</h2>
          {error && <p role="alert" className="mt-4 text-destructive">{error}</p>}
          {!result && !error && <p className="mt-4 text-muted-foreground">{busy ? "Examining the document…" : "Your verdict will appear here."}</p>}
          {result && (
            <div className="mt-4">
              <div className={`inline-block rounded-md border-2 px-4 py-1 font-display text-3xl font-bold ${verdictStyle[result.verdict]}`}>
                {result.verdict.toUpperCase()}
              </div>
              <p className="mt-4 font-mono text-sm text-muted-foreground">Confidence</p>
              <div className="mt-1 flex items-center gap-3">
                <div className="h-2 flex-1 rounded bg-muted" role="progressbar" aria-valuenow={result.confidence} aria-valuemin={0} aria-valuemax={100} aria-label="Confidence">
                  <div className="h-2 rounded bg-primary" style={{ width: `${result.confidence}%` }} />
                </div>
                <span className="font-mono">{result.confidence}%</span>
              </div>
              <p className="mt-4 text-sm"><span className="text-muted-foreground">Type:</span> {result.documentType}</p>
              {result.summary && <p className="mt-2 text-sm">{result.summary}</p>}
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="hist-h" className="mt-10">
        <h2 id="hist-h" className="text-lg font-semibold">Past checks</h2>
        {history.length === 0 ? (
          <p className="mt-3 text-muted-foreground">No checks yet.</p>
        ) : (
          <ul className="mt-3 divide-y rounded-xl border bg-card">
            {history.map((h) => (
              <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <div>
                  <p className="font-medium">{h.file_name}</p>
                  <p className="text-xs text-muted-foreground">{h.document_type} · {new Date(h.created_at).toLocaleString()}</p>
                </div>
                <span className={`rounded border px-2 py-0.5 font-mono text-sm ${verdictStyle[h.verdict as Verdict] ?? ""}`}>
                  {h.verdict} {h.confidence}%
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
