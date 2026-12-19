// Reads public GitHub data with the GraphQL API and saves it to profile/data/github.json.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(await readFile(path.join(here, 'config.json'), 'utf8'));
const token = process.env.GITHUB_TOKEN;

if (!token) {
  console.log('GITHUB_TOKEN is not set, so nothing was fetched. The cards will use sample data.');
  process.exit(0);
}
if (!cfg.username || cfg.username.startsWith('your-')) {
  console.log('Set "username" in profile/config.json first. Nothing was fetched.');
  process.exit(0);
}

async function gql(query, variables) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'profile-cards' },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(`GraphQL error: ${JSON.stringify(json.errors ?? json.message)}`);
  return json.data;
}

const main = await gql(`
  query($login: String!) {
    user(login: $login) {
      login name
      followers { totalCount }
      repositories(ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) { totalCount }
      contributionsCollection {
        totalCommitContributions totalPullRequestContributions totalIssueContributions
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      }
    }
  }`, { login: cfg.username });
const u = main.user;
if (!u) throw new Error(`User "${cfg.username}" was not found.`);

let stars = 0, after = null;
const langs = new Map();
for (let page = 0; page < 10; page++) {
  const r = (await gql(`
    query($login: String!, $after: String) {
      user(login: $login) {
        repositories(first: 100, after: $after, ownerAffiliations: OWNER, isFork: false, privacy: PUBLIC) {
          pageInfo { hasNextPage endCursor }
          nodes { stargazerCount languages(first: 10, orderBy: { field: SIZE, direction: DESC }) { edges { size node { name color } } } }
        }
      }
    }`, { login: cfg.username, after })).user.repositories;
  for (const repo of r.nodes) {
    stars += repo.stargazerCount;
    for (const e of repo.languages.edges) {
      const l = langs.get(e.node.name) ?? { name: e.node.name, color: e.node.color, size: 0 };
      l.size += e.size;
      langs.set(e.node.name, l);
    }
  }
  if (!r.pageInfo.hasNextPage) break;
  after = r.pageInfo.endCursor;
}

const cc = u.contributionsCollection;
const out = {
  login: u.login,
  name: u.name,
  fetchedAt: new Date().toISOString(),
  totals: {
    commits: cc.totalCommitContributions,
    prs: cc.totalPullRequestContributions,
    issues: cc.totalIssueContributions,
    stars,
    repos: u.repositories.totalCount,
    followers: u.followers.totalCount,
  },
  calendar: {
    total: cc.contributionCalendar.totalContributions,
    weeks: cc.contributionCalendar.weeks.map((w) => w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount }))),
  },
  languages: [...langs.values()].sort((a, b) => b.size - a.size),
};
await mkdir(path.join(here, 'data'), { recursive: true });
await writeFile(path.join(here, 'data', 'github.json'), JSON.stringify(out, null, 2));
console.log(`Saved data for ${u.login}: ${out.calendar.total} contributions, ${stars} stars, ${out.languages.length} languages.`);
