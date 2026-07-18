import { z } from "zod";
import { getCommit, getPR, getIssue } from "@/lib/github/client";
import { getLLM } from "@/lib/llm/groq";
import type { ArchaeologistStateType } from "../state";

const VerdictSchema = z.object({
  supported: z.boolean(),
  evidence: z.string(),
  newLeads: z
    .array(z.object({ type: z.enum(["commit", "pr", "issue"]), id: z.string() }))
    .default([]),
});

/**
 * This is the "verify" step that makes the graph trustworthy rather than
 * just confident: it re-fetches the LIVE source from GitHub (not the RAG
 * cache, which can be stale or incomplete) and asks the model to judge,
 * honestly, whether that source actually supports the hypothesis.
 * If it doesn't, any new leads mentioned in the source get carried
 * forward so the next retrieve/hypothesize pass isn't starting blind.
 */
export async function verifyNode(state: ArchaeologistStateType) {
  const target = state.hypothesis?.checkTarget;

  if (!target) {
    return {
      verification: {
        supported: false,
        evidence: "No verifiable source was identified in the hypothesis.",
        newLeads: [],
      },
      trace: [
        { node: "verify", summary: "No check target — skipping live verification.", timestamp: Date.now() },
      ],
    };
  }

  const [owner, repo] = state.repo.split("/");
  let sourceText = "";

  try {
    if (target.type === "commit") {
      const c = await getCommit({ owner, repo }, target.id);
      sourceText = `Commit ${c.sha}: ${c.message}\nDiff:\n${c.diff?.slice(0, 3000)}`;
    } else if (target.type === "pr") {
      const pr = await getPR({ owner, repo }, parseInt(target.id, 10));
      sourceText = `PR #${pr.number}: ${pr.title}\n${pr.body}\nComments:\n${pr.comments
        .map((c) => `${c.author}: ${c.body}`)
        .join("\n")}`;
    } else {
      const issue = await getIssue({ owner, repo }, parseInt(target.id, 10));
      sourceText = `Issue #${issue.number}: ${issue.title}\n${issue.body}\nComments:\n${issue.comments
        .map((c) => `${c.author}: ${c.body}`)
        .join("\n")}`;
    }
  } catch (err) {
    sourceText = `(Failed to fetch live source: ${(err as Error).message})`;
  }

  const llm = getLLM(0).withStructuredOutput(VerdictSchema, { name: "verify_hypothesis" });

  const result = await llm.invoke([
    {
      role: "system",
      content:
        "You verify a hypothesis about why code exists against a primary source (a live commit, PR, " +
        "or issue). Judge honestly whether the source actually supports the claim — do not rationalize " +
        "a weak match as support. If it doesn't fully support it but points elsewhere, list any other " +
        "commit/PR/issue IDs mentioned in the source as new leads worth checking next.",
    },
    {
      role: "user",
      content: `Hypothesis: "${state.hypothesis?.claim}"\n\nPrimary source (${target.type} ${target.id}):\n${sourceText}`,
    },
  ]);

  return {
    verification: result,
    checkedSources: [`${target.type}-${target.id}`],
    trace: [
      {
        node: "verify",
        summary: `Checked ${target.type} ${target.id} — ${result.supported ? "supported" : "not supported"}.`,
        timestamp: Date.now(),
      },
    ],
  };
}
