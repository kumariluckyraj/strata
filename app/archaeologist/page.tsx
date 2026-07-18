"use client";

import { useState } from "react";

interface TraceStep {
  node: string;
  summary: string;
  timestamp: number;
}

interface AskResult {
  answer: string;
  trace: TraceStep[];
  hypothesis: { claim: string; confidence: number } | null;
  verification: { supported: boolean; evidence: string } | null;
  backtracks: number;
  justIngested: boolean;
}

export default function ArchaeologistPage() {
  const [repo, setRepo] = useState("acme/payments-api");
  const [question, setQuestion] = useState("Why does this retry sleep for exactly 4300ms?");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AskResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask() {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/archaeologist/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ repo, question }),
      });

      if (!res.ok) {
        // Error responses aren't guaranteed to be valid JSON (e.g. a raw
        // 502 from an unhandled throw) — fall back gracefully instead of
        // letting a second parse error mask the real one.
        let message = `Request failed (${res.status})`;
        try {
          const body = await res.json();
          message = body.error ?? message;
        } catch {
          // response wasn't JSON — keep the generic status-based message
        }
        throw new Error(message);
      }

      setResult(await res.json());
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#0c0b09] text-[#e7ddc9] font-mono">
      <div className="max-w-2xl mx-auto px-6 py-16">

        {/* Header */}
        <div className="mb-12 border-b border-[#3a3327] pb-6">
          <div className="text-[10px] tracking-[0.25em] uppercase text-[#8a7a55] mb-2">
            excavation site / dig log
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-[#f2e9d5]">
            Codebase Archaeologist
          </h1>
        </div>

        {/* Form */}
        <div className="mb-10 space-y-5">
          <div>
            <label className="block text-[10px] tracking-[0.2em] uppercase text-[#8a7a55] mb-1.5">
              site / owner-repo
            </label>
            <input
              value={repo}
              onChange={(e) => setRepo(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#151310] border border-[#3a3327] rounded-sm text-[#f2e9d5] placeholder-[#5a5138] outline-none focus:border-[#c9963f] transition-colors"
            />
          </div>

          <div>
            <label className="block text-[10px] tracking-[0.2em] uppercase text-[#8a7a55] mb-1.5">
              inquiry
            </label>
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              className="w-full px-3 py-2.5 bg-[#151310] border border-[#3a3327] rounded-sm text-[#f2e9d5] placeholder-[#5a5138] outline-none focus:border-[#c9963f] transition-colors"
            />
          </div>

          <button
            onClick={ask}
            disabled={loading}
            className="px-5 py-2.5 bg-[#c9963f] text-[#151310] font-bold text-sm tracking-wide rounded-sm hover:bg-[#dcae5c] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
          >
            {loading ? "DIGGING…" : "BEGIN DIG"}
          </button>

          {loading && (
            <p className="text-[11px] text-[#8a7a55]">
              First questions about a repo can take up to a minute — indexing commit history before searching.
            </p>
          )}
        </div>

        {error && (
          <div className="mb-8 px-3 py-2.5 bg-[#2a1512] border border-[#5a2a24] rounded-sm text-[#e8a89a] text-sm">
            ✕ {error}
          </div>
        )}

        {/* Result */}
        {result && (
          <div className="space-y-10">
            {result.justIngested && (
              <div className="px-3 py-2 bg-[#151310] border border-[#3a3327] rounded-sm text-[11px] text-[#8a7a55]">
                This site was indexed for the first time just now.
              </div>
            )}

            <div>
              <div className="text-[10px] tracking-[0.2em] uppercase text-[#8a7a55] mb-2">
                findings
              </div>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#f2e9d5]">
                {result.answer}
              </p>
            </div>

            <div>
              <div className="flex items-baseline justify-between mb-4 border-b border-[#3a3327] pb-2">
                <span className="text-[10px] tracking-[0.2em] uppercase text-[#8a7a55]">
                  strata / excavation trace
                </span>
                <span className="text-[10px] text-[#8a7a55]">
                  {result.backtracks} backtrack{result.backtracks === 1 ? "" : "s"}
                </span>
              </div>

              {/* Strata list — each step is a sediment layer, deepest at bottom */}
              <div className="relative pl-8">
                <div className="absolute left-[11px] top-1 bottom-1 w-px bg-[#3a3327]" />
                {result.trace?.map((t, i) => (
                  <div key={i} className="relative pb-6 last:pb-0">
                    <div className="absolute -left-8 top-0.5 w-[22px] h-[22px] rounded-full bg-[#151310] border border-[#c9963f] flex items-center justify-center text-[9px] text-[#c9963f] font-bold">
                      {i}
                    </div>
                    <div className="text-sm">
                      <span className="text-[#c9963f] font-bold">{t.node}</span>
                      <span className="text-[#8a7a55]">
                        {" "}
                        · depth {i}
                      </span>
                      <p className="text-[#c7bc9f] mt-0.5 leading-relaxed">{t.summary}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {result.hypothesis && (
              <div className="px-4 py-3 bg-[#151310] border border-[#3a3327] rounded-sm">
                <div className="text-[10px] tracking-[0.2em] uppercase text-[#8a7a55] mb-1">
                  hypothesis · {(result.hypothesis.confidence * 100).toFixed(0)}% confidence
                </div>
                <p className="text-sm text-[#f2e9d5]">{result.hypothesis.claim}</p>
              </div>
            )}

            {result.verification && (
              <div
                className={`px-4 py-3 border rounded-sm ${
                  result.verification.supported
                    ? "bg-[#122016] border-[#2e4a34] text-[#a8d4b3]"
                    : "bg-[#2a1512] border-[#5a2a24] text-[#e8a89a]"
                }`}
              >
                <div className="text-[10px] tracking-[0.2em] uppercase mb-1 opacity-80">
                  {result.verification.supported ? "verified" : "unsupported"}
                </div>
                <p className="text-sm">{result.verification.evidence}</p>
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}