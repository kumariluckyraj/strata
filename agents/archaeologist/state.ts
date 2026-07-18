import { Annotation } from "@langchain/langgraph";
import type { RagChunkMetadata } from "@/lib/rag/pinecone";

export interface TraceStep {
  node: string;
  summary: string;
  timestamp: number;
}

export interface Hypothesis {
  claim: string;
  confidence: number; // 0-1
  checkTarget: { type: "commit" | "pr" | "issue"; id: string } | null;
}

export interface VerificationResult {
  supported: boolean;
  evidence: string;
  newLeads: { type: "commit" | "pr" | "issue"; id: string }[];
}

// LangGraph's Annotation.Root defines both the state shape and how each
// field merges between node calls (the "reducer"). Fields without a
// reducer just get overwritten each time a node returns them.
export const ArchaeologistState = Annotation.Root({
  question: Annotation<string>,
  repo: Annotation<string>, // "owner/repo"
  filePath: Annotation<string | undefined>,

  retrievedChunks: Annotation<RagChunkMetadata[]>({
    reducer: (_curr, next) => next,
    default: () => [],
  }),

  hypothesis: Annotation<Hypothesis | null>({
    reducer: (_curr, next) => next,
    default: () => null,
  }),

  verification: Annotation<VerificationResult | null>({
    reducer: (_curr, next) => next,
    default: () => null,
  }),

  // Accumulates across iterations so the hypothesize node can avoid
  // re-proposing a source that's already been checked and rejected.
  checkedSources: Annotation<string[]>({
    reducer: (curr, next) => Array.from(new Set([...curr, ...next])),
    default: () => [],
  }),

  backtrackCount: Annotation<number>({
    reducer: (_curr, next) => next,
    default: () => 0,
  }),

  maxBacktracks: Annotation<number>({
    reducer: (_curr, next) => next,
    default: () => 3,
  }),

  finalAnswer: Annotation<string | null>({
    reducer: (_curr, next) => next,
    default: () => null,
  }),

  // Human-readable log of what the graph did, shown in the UI so the
  // person can see the actual search -> hypothesis -> verify path.
  trace: Annotation<TraceStep[]>({
    reducer: (curr, next) => [...curr, ...next],
    default: () => [],
  }),
});

export type ArchaeologistStateType = typeof ArchaeologistState.State;
