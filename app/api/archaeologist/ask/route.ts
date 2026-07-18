import { NextRequest, NextResponse } from "next/server";
import { buildArchaeologistGraph } from "@/agents/archaeologist/graph";
import { hasIndexedData } from "@/lib/rag/pinecone";
import { ingestFile, ingestRepoForQuestion } from "@/lib/rag/ingest";

export async function POST(req: NextRequest) {
  const { question, repo, filePath } = await req.json();

  if (!question || !repo) {
    return NextResponse.json({ error: "question and repo (owner/repo) are required" }, { status: 400 });
  }

  let justIngested = false;

  const alreadyIndexed = await hasIndexedData(repo);
  if (!alreadyIndexed) {
    try {
      if (filePath) {
        await ingestFile(repo, filePath);
      } else {
        await ingestRepoForQuestion(repo, question);
      }
      justIngested = true;
    } catch (err) {
      return NextResponse.json(
        { error: `Failed to index ${repo}: ${(err as Error).message}` },
        { status: 502 }
      );
    }
  }

  const graph = buildArchaeologistGraph();

  const result = await graph.invoke({
    question,
    repo,
    filePath,
  });

  return NextResponse.json({
    answer: result.finalAnswer,
    trace: result.trace,
    hypothesis: result.hypothesis,
    verification: result.verification,
    backtracks: result.backtrackCount,
    justIngested,
  });
}