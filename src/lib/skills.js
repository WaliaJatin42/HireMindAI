/**
 * Normalizes a skill label into a canonical display name and unique slug so
 * "Node.js", "node js", and "NODE.JS" resolve to the same skill record.
 */
export function normalizeSkillName(raw) {
  const name = String(raw ?? "")
    .trim()
    .replace(/\s+/g, " ");
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return { name, slug };
}

/**
 * Deduplicates a list of raw skill strings by normalized slug.
 */
export function deduplicateSkills(rawList = []) {
  const map = new Map();
  for (const raw of rawList) {
    const normalized = normalizeSkillName(raw);
    if (!normalized.slug) continue;
    if (!map.has(normalized.slug)) {
      map.set(normalized.slug, normalized);
    }
  }
  return Array.from(map.values());
}

/**
 * Upserts normalized skills inside a Prisma client/transaction and returns Map<slug, Skill>.
 */
export async function upsertNormalizedSkills(prismaClient, rawList = []) {
  const unique = deduplicateSkills(rawList);
  const result = new Map();

  for (const item of unique) {
    const skill = await prismaClient.skill.upsert({
      where: { slug: item.slug },
      update: {},
      create: { name: item.name, slug: item.slug },
    });
    result.set(item.slug, skill);
  }

  return result;
}
