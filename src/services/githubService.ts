/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export interface GitHubRepo {
  id: number;
  name: string;
  full_name: string;
  description: string;
  stargazers_count: number;
  forks_count: number;
  open_issues_count: number;
  subscribers_count: number; // Watchers
  network_count: number;
  owner: {
    login: string;
    avatar_url: string;
  };
  html_url: string;
  created_at: string;
  updated_at: string;
  pushed_at: string;
  size: number;
  language: string;
}

export interface GitHubTreeItem {
  path: string;
  mode: string;
  type: 'blob' | 'tree';
  sha: string;
  size?: number;
  url: string;
}

export interface GitHubTree {
  sha: string;
  url: string;
  tree: GitHubTreeItem[];
  truncated: boolean;
}

export async function fetchRepoData(owner: string, repo: string): Promise<GitHubRepo & { default_branch: string }> {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}`);
  if (!response.ok) {
    if (response.status === 403) {
      throw new Error('GitHub API rate limit exceeded. Please try again later or provide a PAT.');
    }
    throw new Error(`Failed to fetch repo data: ${response.statusText}`);
  }
  return response.json();
}

export async function fetchRepoTree(owner: string, repo: string, branch: string): Promise<GitHubTree> {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/git/trees/${branch}?recursive=1`);
  if (!response.ok) {
    throw new Error(`Failed to fetch repo tree: ${response.statusText}`);
  }
  return response.json();
}

export async function fetchReadme(owner: string, repo: string): Promise<string> {
  const response = await fetch(`https://api.github.com/repos/${owner}/${repo}/readme`, {
    headers: {
      Accept: 'application/vnd.github.v3.raw',
    },
  });
  if (!response.ok) return '';
  return response.text();
}

export function parseGitHubUrl(url: string): { owner: string; repo: string } | null {
  try {
    const cleanUrl = url.replace(/\/$/, '');
    const parts = cleanUrl.split('/');
    if (parts.length < 2) return null;
    
    // Handle formats like "owner/repo" or "https://github.com/owner/repo"
    const repo = parts.pop()!;
    const owner = parts.pop()!;
    
    if (!owner || !repo) return null;
    return { owner, repo };
  } catch {
    return null;
  }
}
