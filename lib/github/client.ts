import { Octokit } from "@octokit/rest";
import type { RepoRef, CommitInfo, PRInfo, IssueInfo, BlameLine } from "./types";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

/** Lists commits that touched a specific file, most recent first. */
export async function listCommitsForFile(
  repo: RepoRef,
  path: string,
  perPage = 30
): Promise<CommitInfo[]> {
  const { data } = await octokit.repos.listCommits({
    owner: repo.owner,
    repo: repo.repo,
    path,
    per_page: perPage,
  });

  return data.map((c) => ({
    sha: c.sha,
    message: c.commit.message,
    author: c.commit.author?.name ?? "unknown",
    date: c.commit.author?.date ?? "",
    filesChanged: [],
  }));
}

/** Fetches full commit detail including diff/patch per file. */
export async function getCommit(repo: RepoRef, sha: string): Promise<CommitInfo> {
  const { data } = await octokit.repos.getCommit({
    owner: repo.owner,
    repo: repo.repo,
    ref: sha,
  });

  return {
    sha: data.sha,
    message: data.commit.message,
    author: data.commit.author?.name ?? "unknown",
    date: data.commit.author?.date ?? "",
    filesChanged: (data.files ?? []).map((f) => f.filename ?? ""),
    diff: (data.files ?? [])
      .map((f) => `--- ${f.filename} ---\n${f.patch ?? ""}`)
      .join("\n\n"),
  };
}

/** Line-level blame for a file on a branch, via GitHub's GraphQL API (REST has no blame endpoint). */
export async function getBlame(
  repo: RepoRef,
  path: string,
  branch = "main"
): Promise<BlameLine[]> {
  const query = `
    query Blame($owner: String!, $repo: String!, $path: String!, $branch: String!) {
      repository(owner: $owner, name: $repo) {
        ref(qualifiedName: $branch) {
          target {
            ... on Commit {
              blame(path: $path) {
                ranges {
                  startingLine
                  endingLine
                  commit { oid message }
                }
              }
            }
          }
        }
      }
    }
  `;

  const result: any = await octokit.graphql(query, {
    owner: repo.owner,
    repo: repo.repo,
    path,
    branch,
  });

  const ranges = result?.repository?.ref?.target?.blame?.ranges ?? [];
  const lines: BlameLine[] = [];
  for (const range of ranges) {
    for (let ln = range.startingLine; ln <= range.endingLine; ln++) {
      lines.push({ sha: range.commit.oid, line: ln, message: range.commit.message });
    }
  }
  return lines;
}

/** Pulls issue numbers referenced by "closes #123" / "fixes #123" style text. */
export function extractLinkedIssues(text: string): number[] {
  const matches = text.matchAll(/(?:close[sd]?|fixe[sd]?|resolve[sd]?)\s+#(\d+)/gi);
  return Array.from(matches).map((m) => parseInt(m[1], 10));
}

export async function getPR(repo: RepoRef, number: number): Promise<PRInfo> {
  const { data: pr } = await octokit.pulls.get({
    owner: repo.owner,
    repo: repo.repo,
    pull_number: number,
  });

  const { data: comments } = await octokit.issues.listComments({
    owner: repo.owner,
    repo: repo.repo,
    issue_number: number,
  });

  return {
    number: pr.number,
    title: pr.title,
    body: pr.body ?? "",
    comments: comments.map((c) => ({ author: c.user?.login ?? "unknown", body: c.body ?? "" })),
    mergedAt: pr.merged_at,
    linkedIssues: extractLinkedIssues(pr.body ?? ""),
  };
}

export async function getIssue(repo: RepoRef, number: number): Promise<IssueInfo> {
  const { data: issue } = await octokit.issues.get({
    owner: repo.owner,
    repo: repo.repo,
    issue_number: number,
  });

  const { data: comments } = await octokit.issues.listComments({
    owner: repo.owner,
    repo: repo.repo,
    issue_number: number,
  });

  return {
    number: issue.number,
    title: issue.title,
    body: issue.body ?? "",
    comments: comments.map((c) => ({ author: c.user?.login ?? "unknown", body: c.body ?? "" })),
  };
}

/** Finds a PR that references a given commit sha, if one exists (best-effort via search). */
export async function findPRForCommit(repo: RepoRef, sha: string): Promise<number | null> {
  const { data } = await octokit.search.issuesAndPullRequests({
    q: `repo:${repo.owner}/${repo.repo} is:pr ${sha}`,
  });
  return data.items.length > 0 ? data.items[0].number : null;
}

/** Posts a comment on an issue or PR (same endpoint on GitHub). Used by the field-report feature, not the archaeologist. */
export async function postComment(repo: RepoRef, issueOrPrNumber: number, body: string) {
  return octokit.issues.createComment({
    owner: repo.owner,
    repo: repo.repo,
    issue_number: issueOrPrNumber,
    body,
  });
}

/** Searches code in the repo for a keyword, returning matching file paths. */
export async function searchCodeInRepo(
  repo: RepoRef,
  keyword: string,
  maxResults = 3
): Promise<string[]> {
  const { data } = await octokit.search.code({
    q: `${keyword} repo:${repo.owner}/${repo.repo}`,
    per_page: maxResults,
  });
  return data.items.map((item) => item.path);
}

/** Searches commit messages/content for a keyword. Fallback for when code search is unindexed. */
export async function searchCommitsInRepo(
  repo: RepoRef,
  keyword: string,
  maxResults = 5
): Promise<string[]> {
  const { data } = await octokit.search.commits({
    q: `${keyword} repo:${repo.owner}/${repo.repo}`,
    per_page: maxResults,
  });
  return data.items.map((item) => item.sha);
}