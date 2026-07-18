/**
 * Populates Pinecone with a file's commit/PR/issue history so the
 * archaeologist graph has something to search. Run this once per file
 * you want to be able to ask questions about — or let the ask route
 * trigger it automatically the first time a question comes in for a
 * file that hasn't been indexed yet (see lib/rag/ingest.ts).
 *
 * Usage: npm run ingest -- acme/payments-api src/billing/retry_handler.py
 */
import "dotenv/config";
import { ingestFile } from "@/lib/rag/ingest";

async function main() {
  const [ownerRepo, filePath] = process.argv.slice(2);
  if (!ownerRepo || !filePath) {
    console.error("Usage: npm run ingest -- <owner/repo> <path/to/file>");
    process.exit(1);
  }

  console.log(`Walking commit history for ${filePath} in ${ownerRepo}...`);
  const { commitsFound, chunksIndexed } = await ingestFile(ownerRepo, filePath, 50);
  console.log(`Found ${commitsFound} commits touching this file.`);
  console.log(`Embedded and upserted ${chunksIndexed} chunks into Pinecone.`);
  console.log("Done. You can now ask questions about this file via /api/archaeologist/ask.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});