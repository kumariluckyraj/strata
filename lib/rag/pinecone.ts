import { Pinecone } from "@pinecone-database/pinecone";

const pc = new Pinecone({ apiKey: process.env.PINECONE_API_KEY! });
const INDEX_NAME = process.env.PINECONE_INDEX_NAME ?? "codebase-archaeologist";

// Pinecone's hosted embedding model, used directly through the same SDK
// so we don't need a separate embeddings provider (e.g. OpenAI) alongside Groq.
const EMBED_MODEL = "multilingual-e5-large";

export function getIndex() {
  return pc.index(INDEX_NAME);
}

export async function embedTexts(texts: string[]): Promise<number[][]> {
  const response = await pc.inference.embed(EMBED_MODEL, texts, {
    inputType: "passage",
  } as any);
  return (response.data as any[]).map((d) => d.values);
}

export async function embedQuery(text: string): Promise<number[]> {
  const response = await pc.inference.embed(EMBED_MODEL, [text], {
    inputType: "query",
  } as any);
  return (response.data as any[])[0].values;
}

export interface RagChunkMetadata {
  repo: string;
  sourceType: "commit" | "pr" | "issue";
  sourceId: string;
  text: string;
}

export interface RagChunk {
  id: string;
  text: string;
  metadata: RagChunkMetadata;
}

/** Embeds and writes a batch of chunks into Pinecone. Call in batches of ~50-100. */
export async function upsertChunks(chunks: RagChunk[]) {
  if (chunks.length === 0) return;
  const index = getIndex();
  const vectors = await embedTexts(chunks.map((c) => c.text));

  await index.upsert(
    chunks.map((c, i) => ({
      id: c.id,
      values: vectors[i],
      metadata: c.metadata as unknown as Record<string, string>,
    }))
  );
}

/** Similarity search scoped to one repo. Used by the retrieve node every graph iteration. */
export async function queryChunks(
  query: string,
  repo: string,
  topK = 8
): Promise<{ score: number; metadata: RagChunkMetadata }[]> {
  const index = getIndex();
  const vector = await embedQuery(query);

  const result = await index.query({
    vector,
    topK,
    filter: { repo: { $eq: repo } },
    includeMetadata: true,
  });

  return (result.matches ?? []).map((m) => ({
    score: m.score ?? 0,
    metadata: m.metadata as unknown as RagChunkMetadata,
  }));
}

/**
 * Cheap existence check for "has this repo/file ever been ingested?".
 * Used by the ask route to decide whether to trigger on-demand ingestion
 * before running the graph. topK: 1 keeps this fast/cheap vs a real search.
 */
export async function hasIndexedData(repo: string): Promise<boolean> {
  const index = getIndex();
  // A zero vector still works for existence checks scoped by metadata filter —
  // we don't care about similarity here, just "does anything match this repo".
  const probeVector = new Array(1024).fill(0);
  const result = await index.query({
    vector: probeVector,
    topK: 1,
    filter: { repo: { $eq: repo } },
    includeMetadata: false,
  });
  return (result.matches ?? []).length > 0;
}