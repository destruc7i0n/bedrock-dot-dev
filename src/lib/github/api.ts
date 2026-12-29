import { GITHUB_API_URL } from "./constants";

export interface GithubReleasePartial {
  tag_name: string;
  name: string;
  published_at: string;
  html_url: string;
}

// list all releases from the repo from all time, paginating if necessary
export async function listReleases(
  repo: string,
): Promise<GithubReleasePartial[]> {
  let releases: GithubReleasePartial[] = [];
  const perPage = 100;
  let page = 1;

  while (true) {
    // https://api.github.com/repos/bedrock-dot-dev/docs/releases?page=1
    try {
      const res = await fetch(
        `${GITHUB_API_URL}/repos/${repo}/releases?page=${page}&per_page=${perPage}`,
      );

      if (!res.ok) {
        const body = await res.text().catch(() => "");
        console.error(
          `Could not list GitHub releases for ${repo} on page ${page}: ${res.status} ${res.statusText}${body ? ` - ${body}` : ""}`,
        );
        return [];
      }

      const json = await res.json();
      releases = [...releases, ...(json as GithubReleasePartial[])];
      if (json.length < perPage) break;
      page++;
    } catch (error) {
      console.error(
        `Could not list GitHub releases for ${repo} on page ${page}:`,
        error,
      );
      return [];
    }
  }

  return releases;
}
