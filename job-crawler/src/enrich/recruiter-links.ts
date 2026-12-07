export type SearchLink = { label: string; url: string };

/**
 * Search links you open yourself. We never fetch LinkedIn: these are plain
 * search URLs for LinkedIn's people search and a Google site: search.
 */
export function recruiterSearchLinks(company: string): SearchLink[] {
  const roles: [string, string][] = [
    ["Recruiters", "recruiter"],
    ["HR", "HR"],
    ["Engineering managers", "engineering manager"],
  ];
  const links: SearchLink[] = [];
  for (const [label, role] of roles) {
    const query = `${company} ${role}`;
    links.push({
      label: `${label} on LinkedIn`,
      url: `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(query)}`,
    });
    links.push({
      label: `${label} via Google`,
      url: `https://www.google.com/search?q=${encodeURIComponent(`site:linkedin.com/in "${company}" ${role}`)}`,
    });
  }
  return links;
}
