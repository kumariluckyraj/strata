import {
  listCommitsForFile,
  getCommit,
  findPRForCommit,
  getPR,
  getIssue,
  searchCodeInRepo,
  searchCommitsInRepo,
} from "@/lib/github/client";
import { chunkCommit, chunkPR, chunkIssue } from "@/lib/rag/chunk";
import { upsertChunks, type RagChunk } from "@/lib/rag/pinecone";

export interface IngestResult {
  filesIngested: string[];
  commitsFound: number;
  chunksIndexed: number;
}

/** Parses "owner/repo" or a full GitHub URL into { owner, repo }, failing loudly on bad input. */
function parseOwnerRepo(ownerRepo: string): { owner: string; repo: string } {
  const cleaned = ownerRepo.trim().replace(/^https?:\/\/github\.com\//i, "").replace(/\/$/, "");
  const [owner, repo] = cleaned.split("/");
  if (!owner || !repo) {
    throw new Error(`Invalid repo "${ownerRepo}" — expected "owner/repo" format.`);
  }
  return { owner, repo };
}

/** Extracts a rough search keyword from a natural-language question. */
function extractKeyword(question: string): string {
  // crude but effective: pull the most distinctive-looking token
  // (skip common words, prefer longer/technical-looking terms)
  const stopwords = new Set(["why", "does", "this", "the", "is", "are", "for", "what", "how", "used", "in"]);
  const words = question
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !stopwords.has(w));
  return words[0] ?? question;
}

async function ingestOneFile(ownerRepo: string, filePath: string, maxCommits: number) {
  const { owner, repo } = parseOwnerRepo(ownerRepo);
  const repoKey = `${owner}/${repo}`;
  const commits = await listCommitsForFile({ owner, repo }, filePath, maxCommits);

  const chunks: RagChunk[] = [];
  const seenPRs = new Set<number>();
  const seenIssues = new Set<number>();

  for (const c of commits) {
    const full = await getCommit({ owner, repo }, c.sha);
    chunks.push(chunkCommit(repoKey, full));

    const prNumber = await findPRForCommit({ owner, repo }, c.sha);
    if (prNumber && !seenPRs.has(prNumber)) {
      seenPRs.add(prNumber);
      const pr = await getPR({ owner, repo }, prNumber);
      chunks.push(chunkPR(repoKey, pr));

      for (const issueNum of pr.linkedIssues) {
        if (seenIssues.has(issueNum)) continue;
        seenIssues.add(issueNum);
        try {
          const issue = await getIssue({ owner, repo }, issueNum);
          chunks.push(chunkIssue(repoKey, issue));
        } catch {
          // linked "issue" number sometimes points to a PR instead — skip silently
        }
      }
    }
  }

  return { commits: commits.length, chunks };
}

/** Ingest a specific known file (unchanged behavior — used by the CLI script). */
export async function ingestFile(ownerRepo: string, filePath: string, maxCommits = 20): Promise<IngestResult> {
  const { commits, chunks } = await ingestOneFile(ownerRepo, filePath, maxCommits);
  const BATCH = 50;
  for (let i = 0; i < chunks.length; i += BATCH) {
    await upsertChunks(chunks.slice(i, i + BATCH));
  }
  return { filesIngested: [filePath], commitsFound: commits, chunksIndexed: chunks.length };
}

/**
 * Ingest a repo without a known file path — derives a keyword from the
 * question, finds matching files via GitHub code search, and ingests
 * history for each. Used by the ask route when filePath is omitted.
 *
 * Code search can lag behind for less-active repos ("this repository's
 * code is being indexed right now"), so if it returns nothing, this
 * falls back to commit search (a separate, usually-current index) and
 * pulls the files touched by whatever commits matched.
 */
export async function ingestRepoForQuestion(
  ownerRepo: string,
  question: string,
  maxCommitsPerFile = 15,
  maxFiles = 3
): Promise<IngestResult> {
  const { owner, repo } = parseOwnerRepo(ownerRepo);
  const keyword = extractKeyword(question);

  let matchedPaths = await searchCodeInRepo({ owner, repo }, keyword, maxFiles);
  console.log(`[ingestRepoForQuestion] code search for "${keyword}" → ${matchedPaths.length} file(s)`);

  if (matchedPaths.length === 0) {
    const commitShas = await searchCommitsInRepo({ owner, repo }, keyword, maxFiles);
    console.log(`[ingestRepoForQuestion] code search empty, commit search for "${keyword}" → ${commitShas.length} commit(s)`);

    const pathsFromCommits = new Set<string>();
    for (const sha of commitShas) {
      const commit = await getCommit({ owner, repo }, sha);
      for (const f of commit.filesChanged) {
        pathsFromCommits.add(f);
        if (pathsFromCommits.size >= maxFiles) break;
      }
      if (pathsFromCommits.size >= maxFiles) break;
    }

    matchedPaths = Array.from(pathsFromCommits);
    console.log(`[ingestRepoForQuestion] resolved ${matchedPaths.length} file(s) from matched commits`);
  }

  if (matchedPaths.length === 0) {
    return { filesIngested: [], commitsFound: 0, chunksIndexed: 0 };
  }

  let totalCommits = 0;
  let allChunks: RagChunk[] = [];

  for (const path of matchedPaths) {
    const { commits, chunks } = await ingestOneFile(ownerRepo, path, maxCommitsPerFile);
    totalCommits += commits;
    allChunks = allChunks.concat(chunks);
  }

  const BATCH = 50;
  for (let i = 0; i < allChunks.length; i += BATCH) {
    await upsertChunks(allChunks.slice(i, i + BATCH));
  }

  return { filesIngested: matchedPaths, commitsFound: totalCommits, chunksIndexed: allChunks.length };
}