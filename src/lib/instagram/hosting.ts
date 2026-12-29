// Putting the pictures where Instagram can fetch them.
//
// The API takes no uploads, only a public URL, and nothing we already run can
// be counted on to be up and hold a file. The repository is public, so the
// pictures go to a branch of it and are read from raw.githubusercontent.com.
//
// Every run replaces the branch with one parentless commit, so the pictures
// never pile up in the history, and the URL names that commit rather than the
// branch, so no cache can answer with the previous run's poster.

const BRANCH = 'instagram-media';

/** Without this, Vercel would build a preview of the site from the branch. */
const VERCEL_CONFIG = JSON.stringify({ git: { deploymentEnabled: false } });

const TIMEOUT_MS = 30_000;
const VISIBLE_ATTEMPTS = 10;

export type HostingConfig = { repository: string; token: string };

export function readHostingConfig(
  env: Record<string, string | undefined> = process.env
): HostingConfig {
  const repository = env.GITHUB_REPOSITORY?.trim();
  const token = env.GITHUB_TOKEN?.trim();
  if (!repository || !token) {
    throw new Error('GITHUB_REPOSITORY and GITHUB_TOKEN are needed to host the pictures.');
  }
  return { repository, token };
}

export type HostingOptions = {
  /** Tests replace the network and the clock. */
  fetch?: typeof fetch;
  wait?: (ms: number) => Promise<void>;
};

/** Hosts the files and returns their public URLs, in the order given. */
export async function hostImages(
  files: { name: string; bytes: Buffer }[],
  config: HostingConfig,
  options: HostingOptions = {}
): Promise<string[]> {
  const request = options.fetch ?? fetch;
  const wait = options.wait ?? ((ms: number) => new Promise((done) => setTimeout(done, ms)));

  async function git(method: 'POST' | 'PATCH', path: string, body: unknown): Promise<Response> {
    return request(`https://api.github.com/repos/${config.repository}/git/${path}`, {
      method,
      headers: {
        authorization: `Bearer ${config.token}`,
        accept: 'application/vnd.github+json',
        'content-type': 'application/json',
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }
  async function create(path: string, body: unknown): Promise<string> {
    const response = await git('POST', path, body);
    if (!response.ok) throw new Error(`GitHub refused git/${path}: HTTP ${response.status}`);
    return ((await response.json()) as { sha: string }).sha;
  }

  const tree: Record<string, string>[] = [
    { path: 'vercel.json', mode: '100644', type: 'blob', content: VERCEL_CONFIG },
  ];
  for (const { name, bytes } of files) {
    const sha = await create('blobs', { content: bytes.toString('base64'), encoding: 'base64' });
    tree.push({ path: name, mode: '100644', type: 'blob', sha });
  }
  const commit = await create('commits', {
    message: 'Pictures for the Instagram API to fetch',
    tree: await create('trees', { tree }),
    parents: [],
  });

  const moved = await git('PATCH', `refs/heads/${BRANCH}`, { sha: commit, force: true });
  if (!moved.ok) {
    // The first run has no branch to move.
    const created = await git('POST', 'refs', { ref: `refs/heads/${BRANCH}`, sha: commit });
    if (!created.ok) {
      throw new Error(`GitHub refused to update the ${BRANCH} branch: HTTP ${created.status}`);
    }
  }

  const urls = files.map(
    ({ name }) => `https://raw.githubusercontent.com/${config.repository}/${commit}/${name}`
  );
  for (const url of urls) {
    for (let attempt = 1; ; attempt += 1) {
      const response = await request(url, {
        method: 'HEAD',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (response.ok) break;
      if (attempt === VISIBLE_ATTEMPTS) {
        throw new Error(
          `The hosted picture is not publicly readable (HTTP ${response.status}). ` +
            'This needs the repository to be public.'
        );
      }
      await wait(2_000);
    }
  }
  return urls;
}
