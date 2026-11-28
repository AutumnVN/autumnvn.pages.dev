export interface FeaturedRepo {
    name: string;
    description: string | null;
    language: string | null;
    stars: number;
    forks: number;
    url: string;
}

export interface GithubStats {
    stars: number;
    forks: number;
    repos: number;
    commits: number;
    prs: number;
    issues: number;
    featured: FeaturedRepo[];
}

export interface ProjectsOptions {
    count: number;
    exclude: string[];
}

interface GithubUser {
    public_repos: number;
}

interface GithubRepo {
    name: string;
    description: string | null;
    language: string | null;
    stargazers_count: number;
    forks_count: number;
    fork: boolean;
    html_url: string;
}

const API = 'https://api.github.com';
const TTL = 5 * 60 * 1000;

let cache: { at: number; data: GithubStats | null } | undefined;

export async function getGithub(login: string, projects: ProjectsOptions, token?: string): Promise<GithubStats | null> {
    if (cache && Date.now() - cache.at < TTL) return cache.data;

    const headers: Record<string, string> = {
        accept: 'application/vnd.github+json',
        'user-agent': 'autumnvn',
    };

    if (token) headers.authorization = `Bearer ${token}`;

    try {
        const [userRes, reposRes, commitsRes, prsRes, issuesRes] = await Promise.all([
            fetch(`${API}/users/${login}`, { headers }),
            fetch(`${API}/users/${login}/repos?per_page=100&sort=updated`, { headers }),
            fetch(`${API}/search/commits?q=author:${login}&per_page=1`, { headers }),
            fetch(`${API}/search/issues?q=author:${login}+type:pr&per_page=1`, { headers }),
            fetch(`${API}/search/issues?q=author:${login}+type:issue&per_page=1`, { headers }),
        ]);

        if (!userRes.ok || !reposRes.ok || !commitsRes.ok || !prsRes.ok || !issuesRes.ok) {
            throw new Error(`GitHub responded with ${userRes.status} / ${reposRes.status} / ${commitsRes.status} / ${prsRes.status} / ${issuesRes.status}`);
        }

        const user = (await userRes.json()) as GithubUser;
        const repos = (await reposRes.json()) as GithubRepo[];
        const [commits, prs, issues] = (await Promise.all([commitsRes.json(), prsRes.json(), issuesRes.json()])) as { total_count: number }[];
        const owned = repos.filter((repo) => !repo.fork);

        const data: GithubStats = {
            stars: owned.reduce((sum, repo) => sum + repo.stargazers_count, 0),
            forks: owned.reduce((sum, repo) => sum + repo.forks_count, 0),
            repos: user.public_repos,
            commits: commits.total_count,
            prs: prs.total_count,
            issues: issues.total_count,
            featured: repos
                .filter((repo) => repo.description && !projects.exclude.includes(repo.name))
                .sort((a, b) => b.stargazers_count + b.forks_count - (a.stargazers_count + a.forks_count) || b.stargazers_count - a.stargazers_count)
                .slice(0, projects.count)
                .map((repo) => ({
                    name: repo.name,
                    description: repo.description,
                    language: repo.language,
                    stars: repo.stargazers_count,
                    forks: repo.forks_count,
                    url: repo.html_url,
                })),
        };

        cache = { at: Date.now(), data };
        return data;
    } catch (error) {
        console.error(`GitHub stats unavailable: ${error instanceof Error ? error.message : error}`);

        return cache?.data ?? null;
    }
}
