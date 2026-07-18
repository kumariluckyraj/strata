import type { CommitInfo, PRInfo, IssueInfo } from "@/lib/github/types";
import type { RagChunk } from "./pinecone";

export function chunkCommit(repo: string, commit: CommitInfo): RagChunk {
  const text = [
    `Commit ${commit.sha} by ${commit.author} on ${commit.date}`,
    `Message: ${commit.message}`,
    `Files changed: ${commit.filesChanged.join(", ")}`,
    commit.diff ? `Diff:\n${commit.diff.slice(0, 4000)}` : "",
  ].join("\n");

  return {
    id: `commit-${repo}-${commit.sha}`,
    text,
    metadata: {
      repo,
      sourceType: "commit",
      sourceId: commit.sha,
      text: text.slice(0, 1000),
    },
  };
}

export function chunkPR(repo: string, pr: PRInfo): RagChunk {
  const commentsText = pr.comments.map((c) => `${c.author}: ${c.body}`).join("\n");
  const text = `PR #${pr.number}: ${pr.title}\nBody: ${pr.body}\nComments:\n${commentsText}`;

  return {
    id: `pr-${repo}-${pr.number}`,
    text,
    metadata: {
      repo,
      sourceType: "pr",
      sourceId: String(pr.number),
      text: text.slice(0, 1000),
    },
  };
}

export function chunkIssue(repo: string, issue: IssueInfo): RagChunk {
  const commentsText = issue.comments.map((c) => `${c.author}: ${c.body}`).join("\n");
  const text = `Issue #${issue.number}: ${issue.title}\nBody: ${issue.body}\nComments:\n${commentsText}`;

  return {
    id: `issue-${repo}-${issue.number}`,
    text,
    metadata: {
      repo,
      sourceType: "issue",
      sourceId: String(issue.number),
      text: text.slice(0, 1000),
    },
  };
}
