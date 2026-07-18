import { getLLM } from "@/lib/llm/groq";
import type { ArchaeologistStateType } from "../state";

/**
 * Composes the answer actually shown to the user. Always states plainly
 * whether the explanation was verified against a primary source or is a
 * best-effort guess after exhausting the backtrack budget — never presents
 * an unverified hypothesis as settled fact.
 */
export async function finalizeNode(state: ArchaeologistStateType) {
  const llm = getLLM(0.3);

  const result = await llm.invoke([
  {
    role: "system",
    content:
      "Write a final, plain-language answer to the user's question about why code exists, based on " +
      "the hypothesis and verification result below. Cite specific commits, PRs, or issues by ID if " +
      "one was found. If verification did not conclusively support the hypothesis, say so honestly and " +
      "present it as the best-supported guess rather than a confirmed fact. Write only the answer itself " +
      "— do not mention schemas, field names, JSON, or any internal reasoning process.",
  },
  {
    role: "user",
    content:
      `Question: ${state.question}\n\n` +
      `Final hypothesis: ${state.hypothesis?.claim}\n` +
      `Verification: ${state.verification?.supported ? "Supported" : "Not conclusively supported"} — ${
        state.verification?.evidence
      }`,
  },
]);

  return {
    finalAnswer: result.content as string,
    trace: [{ node: "finalize", summary: "Composed final answer.", timestamp: Date.now() }],
  };
}
