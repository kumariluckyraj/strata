import { queryChunks } from "@/lib/rag/pinecone";
import type { ArchaeologistStateType } from "../state";

/**
 * RAG search over the repo's indexed commit/PR/issue history.
 * On the first pass this searches the raw question. On later passes
 * (after a rejected hypothesis) it searches question + hypothesis text,
 * so a wrong guess actually steers the next search instead of repeating it.
 */
export async function retrieveNode(state: ArchaeologistStateType) {
  const searchQuery = state.hypothesis
    ? `${state.question} ${state.hypothesis.claim}`
    : state.question;

  const results = await queryChunks(searchQuery, state.repo, 6);

  // Also specifically surface PR/issue-type chunks even if they don't
  // rank in the top-N by raw similarity — commit diffs otherwise dominate.
  const allResults = await queryChunks(searchQuery, state.repo, 20);
  const prIssueResults = allResults.filter((r) => r.metadata.sourceType !== "commit").slice(0, 2);

  const merged = [...results, ...prIssueResults].filter(
    (r, i, arr) => arr.findIndex((x) => x.metadata.sourceId === r.metadata.sourceId) === i
  );

  return {
    retrievedChunks: merged.map((r) => r.metadata),
    trace: [
      {
        node: "retrieve",
        summary: `Searched memory for "${searchQuery.slice(0, 90)}" — found ${merged.length} candidate sources.`,
        timestamp: Date.now(),
      },
    ],
  };
}