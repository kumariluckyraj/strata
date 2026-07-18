import { StateGraph, END, START } from "@langchain/langgraph";
import { ArchaeologistState, type ArchaeologistStateType } from "./state";
import { retrieveNode } from "./nodes/retrieve";
import { hypothesizeNode } from "./nodes/hypothesize";
import { verifyNode } from "./nodes/verify";
import { finalizeNode } from "./nodes/finalize";

/**
 * The core routing decision: after verifying a hypothesis, do we accept it,
 * or go back and try again? This is what makes the graph "iterative" rather
 * than a straight pipeline — a rejected hypothesis actively loops back to
 * retrieve, carrying forward what was already ruled out.
 */
function routeAfterVerify(state: ArchaeologistStateType): "finalize" | "backtrack" {
  const supported = state.verification?.supported ?? false;
  const confidenceHigh = (state.hypothesis?.confidence ?? 0) >= 0.7;

  if (supported && confidenceHigh) return "finalize";
  if (state.backtrackCount >= state.maxBacktracks) return "finalize";
  return "backtrack";
}

export function buildArchaeologistGraph() {
  const graph = new StateGraph(ArchaeologistState)
    .addNode("retrieve", retrieveNode)
    .addNode("hypothesize", hypothesizeNode)
    .addNode("verify", verifyNode)
    .addNode("finalize", finalizeNode)
    .addNode("backtrack", async (state: ArchaeologistStateType) => ({
      backtrackCount: state.backtrackCount + 1,
    }))
    .addEdge(START, "retrieve")
    .addEdge("retrieve", "hypothesize")
    .addEdge("hypothesize", "verify")
    .addConditionalEdges("verify", routeAfterVerify, {
      finalize: "finalize",
      backtrack: "backtrack",
    })
    .addEdge("backtrack", "retrieve")
    .addEdge("finalize", END);

  return graph.compile();
}
