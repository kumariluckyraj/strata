import { z } from "zod";
import { getLLM } from "@/lib/llm/groq";
import type { ArchaeologistStateType } from "../state";

const HypothesisSchema = z.object({
  claim: z.string().describe("Best-guess explanation for why the code/behavior exists"),
  confidence: z.number().min(0).max(1),
  checkTargetType: z.enum(["commit", "pr", "issue", "none"]),
  checkTargetId: z
    .string()
    .describe("The commit sha, PR number, or issue number to verify against; empty string if none"),
});

/**
 * Forms ONE specific, checkable hypothesis from retrieved context, and picks
 * the single best primary source to verify it against. If this is a retry
 * after a failed verification, it's told what was already ruled out so it
 * doesn't propose the same dead end twice.
 */
export async function hypothesizeNode(state: ArchaeologistStateType) {
  // No indexed evidence at all — don't let the model invent a citation.
  if (state.retrievedChunks.length === 0) {
    return {
      hypothesis: {
        claim:
          "No indexed commit, PR, or issue history was found for this file — this repo/file may not have been ingested yet.",
        confidence: 0,
        checkTarget: null,
      },
      trace: [
        {
          node: "hypothesize",
          summary: "No retrieved chunks — skipping hypothesis generation.",
          timestamp: Date.now(),
        },
      ],
    };
  }

  const llm = getLLM(0.2).withStructuredOutput(HypothesisSchema, {
    name: "form_hypothesis",
  });

  const context = state.retrievedChunks
  .map((c) => `[${c.sourceType} ${c.sourceId}] ${c.text}`)
  .join("\n\n");

console.log(`[hypothesizeNode] context sources: ${state.retrievedChunks.map((c) => `${c.sourceType}-${c.sourceId}`).join(", ")}`);


  const previousAttempt = state.verification
    ? `\n\nYour previous hypothesis was: "${state.hypothesis?.claim}". ` +
      `It was checked against a primary source and found ${
        state.verification.supported ? "supported" : "NOT supported"
      }. Evidence: ${state.verification.evidence}. ` +
      `Already-checked sources (do not re-propose): ${state.checkedSources.join(", ") || "none"}. ` +
      `Form a new, different hypothesis using any new leads or remaining context.`
    : "";

  const result = await llm.invoke([
    {
      role: "system",
     content:
  "You are a code archaeologist. Given retrieved commit/PR/issue context, form ONE specific, " +
  "falsifiable hypothesis for why the code in question exists. You may ONLY reference commit " +
  "SHAs, PR numbers, or issue numbers that literally appear in the retrieved context below — " +
  "never invent or guess an ID that isn't present. If ANY commit, PR, or issue appears in the " +
  "context that plausibly relates to your hypothesis, you MUST set checkTargetType and " +
  "checkTargetId to point at it — do not set checkTargetType to \"none\" unless the context is " +
  "completely empty or contains nothing remotely relevant.",
    },
    {
      role: "user",
      content: `Question: ${state.question}\n\nRetrieved context:\n${context}${previousAttempt}`,
    },
  ]);

  return {
    hypothesis: {
      claim: result.claim,
      confidence: result.confidence,
      checkTarget:
        result.checkTargetType === "none"
          ? null
          : { type: result.checkTargetType, id: result.checkTargetId },
    },
    trace: [
      {
        node: "hypothesize",
        summary: `Hypothesis: "${result.claim}" (confidence ${result.confidence.toFixed(2)})`,
        timestamp: Date.now(),
      },
    ],
  };
}