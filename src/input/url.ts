export interface Reference {
  repo: string;
  id: string;
  attempt?: number;
}

export function reference(input: string): Reference {
  const invalid = () =>
    new Error('Paste a GitHub Actions run URL like https://github.com/owner/repo/actions/runs/123.');
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw invalid();
  }
  if (url.protocol !== 'https:' || url.host !== 'github.com' || url.username || url.password)
    throw invalid();
  const match =
    /^\/([a-z0-9-]{1,39}\/[a-z0-9_.-]{1,100})\/actions\/runs\/([1-9]\d{0,18})(?:\/attempts\/([1-9]\d{0,5}))?(?:\/job\/\d+)?\/?$/i.exec(
      url.pathname,
    );
  if (!match) throw invalid();
  return { repo: match[1], id: match[2], attempt: match[3] ? Number(match[3]) : undefined };
}

export function runURL(ref: Reference): string {
  const base = `https://github.com/${ref.repo}/actions/runs/${ref.id}`;
  return ref.attempt ? `${base}/attempts/${ref.attempt}` : base;
}
