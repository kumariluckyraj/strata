export interface RepoRef {
  owner: string;
  repo: string;
}

export interface CommitInfo {
  sha: string;
  message: string;
  author: string;
  date: string;
  filesChanged: string[];
  diff?: string;
}

export interface PRInfo {
  number: number;
  title: string;
  body: string;
  comments: { author: string; body: string }[];
  mergedAt: string | null;
  linkedIssues: number[];
}

export interface IssueInfo {
  number: number;
  title: string;
  body: string;
  comments: { author: string; body: string }[];
}

export interface BlameLine {
  sha: string;
  line: number;
  message: string;
}
