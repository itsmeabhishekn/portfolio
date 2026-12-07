/**
 * Known skills: canonical name -> pattern. Profile skills are matched through
 * this table too, so "Postgres" in a post counts for "PostgreSQL" in the profile.
 * Patterns run on lower-cased text.
 */
const SKILLS: [string, RegExp][] = [
  ["Node.js", /\bnode(?:\.|\s)?js\b|\bnodejs\b|\bnode\b(?!\s*(?:red|modules))/],
  ["NestJS", /\bnest(?:\.|\s)?js\b|\bnestjs\b/],
  ["TypeScript", /\btypescript\b|\bts\b(?=\s*[,/)])/],
  ["JavaScript", /\bjavascript\b|\bes6\b|\bjs\b(?=\s*[,/)])/],
  // Bare "express" is too common in English ("express interest").
  ["Express", /\bexpress(?:\.?js|\s+js|\s+framework)\b|\bnode(?:\.?js)?\s*[/&,+]\s*express\b|\bexpress\s*[/&,+]\s*node/],
  ["Kafka", /\bkafka\b/],
  ["RabbitMQ", /\brabbitmq\b/],
  ["Redis", /\bredis\b/],
  ["Docker", /\bdocker\b/],
  ["Kubernetes", /\bkubernetes\b|\bk8s\b/],
  ["MongoDB", /\bmongo(?:db)?\b|\bmongoose\b/],
  ["PostgreSQL", /\bpostgres(?:ql)?\b|\bpsql\b/],
  ["MySQL", /\bmysql\b/],
  ["SQL", /\bsql\b/],
  ["Elasticsearch", /\belastic\s?search\b/],
  ["GraphQL", /\bgraphql\b/],
  ["Microservices", /\bmicro[-\s]?services?\b/],
  ["REST", /\brest(?:ful)?\s*(?:apis?|services?)\b/],
  ["React", /\breact(?:\.?js)?\b(?!\s*native)/],
  ["React Native", /\breact\s*native\b/],
  ["Next.js", /\bnext(?:\.|\s)?js\b|\bnextjs\b/],
  ["Angular", /\bangular(?:js)?\b/],
  ["Vue", /\bvue(?:\.?js)?\b/],
  ["AWS", /\baws\b|\bamazon web services\b|\blambda\b|\bec2\b|\bs3\b/],
  ["Azure", /\bazure\b/],
  ["GCP", /\bgcp\b|\bgoogle cloud\b/],
  ["Terraform", /\bterraform\b/],
  ["CI/CD", /\bci\s*\/\s*cd\b|\bgithub actions\b|\bjenkins\b/],
  ["Java", /\bjava\b(?!\s*script)/],
  ["Spring", /\bspring(?:\s*boot)?\b/],
  ["Python", /\bpython\b/],
  ["Django", /\bdjango\b/],
  ["Go", /\bgolang\b/],
  ["PHP", /\bphp\b/],
  ["Laravel", /\blaravel\b/],
  [".NET", /\.net\b|\bc#|\basp\.net\b/],
  ["Ruby", /\bruby\b|\brails\b/],
  ["Flutter", /\bflutter\b/],
  ["Salesforce", /\bsalesforce\b/],
];

const BY_NAME = new Map(SKILLS.map(([name, re]) => [name.toLowerCase(), re]));

/** Canonical skills found in the text, in table order. */
export function extractSkills(...texts: (string | string[] | null | undefined)[]): string[] {
  const haystack = texts
    .flat()
    .filter(Boolean)
    .join("\n")
    .toLowerCase();
  if (!haystack) return [];
  return SKILLS.filter(([, re]) => re.test(haystack)).map(([name]) => name);
}

/** Does this text mention the skill? Unknown skills fall back to a word match. */
export function mentionsSkill(skill: string, text: string): boolean {
  const lower = text.toLowerCase();
  const re = BY_NAME.get(skill.toLowerCase());
  if (re) return re.test(lower);
  const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(lower);
}

/** Map a profile skill name to the canonical name ("postgres" -> "PostgreSQL"). */
export function canonicalSkill(skill: string): string {
  const lower = skill.trim().toLowerCase();
  for (const [name, re] of SKILLS) {
    if (name.toLowerCase() === lower || re.test(lower)) return name;
  }
  return skill.trim();
}
