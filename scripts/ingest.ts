import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { DemoStore, getDefaultStore } from "../agent/lib/db.ts";
import {
  canonicalizeSeedCorpus,
  parseSeedCorpus,
} from "../agent/subagents/ingest/index.ts";
import { buildClaimRecommendations } from "../agent/subagents/match/index.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function ingestDemo(options: {
  store?: DemoStore;
  dataDirectory?: string;
} = {}) {
  const store = options.store ?? getDefaultStore();
  const dataDirectory = options.dataDirectory ?? join(repoRoot, "data");
  const profile = store.getRescueProfile();
  const fosters = store.listFosters();
  if (!profile || fosters.length === 0) {
    throw new Error("Demo roster is not seeded. Run `npm run seed` first.");
  }

  const emails = await Promise.all(
    Array.from({ length: 6 }, async (_, index) => {
      const fileName = `email-${index + 1}.txt`;
      return {
        fileName,
        text: await readFile(join(dataDirectory, "emails", fileName), "utf8"),
      };
    }),
  );
  const parsed = parseSeedCorpus(emails);
  const canonical = canonicalizeSeedCorpus(parsed);
  const recommendations = buildClaimRecommendations(canonical, fosters, profile);

  store.resetClaimData();
  const fosterByKey = new Map(fosters.map((foster) => [foster.key, foster]));
  for (const recommendation of [
    ...recommendations.claimable,
    ...recommendations.blocked,
    ...recommendations.placed,
  ]) {
    const persistedDog = store.createDog(recommendation.dog);
    for (const fosterKey of recommendation.fosterKeys) {
      const foster = fosterByKey.get(fosterKey);
      if (!foster) throw new Error(`Unknown foster key in claim recommendation: ${fosterKey}`);
      store.createMatch({
        dogId: persistedDog.id,
        fosterId: foster.id,
        roundId: "seed-demo",
        score: recommendation.score,
        reasons: recommendation.reasons,
      });
    }
  }

  return {
    sourceMentions: parsed.sourceMentions.length,
    ignoredEmails: parsed.ignoredEmails.length,
    behavioralData: parsed.sourceMentions.filter((mention) =>
      Object.values(mention.behavior).some((value) => value !== "unknown"),
    ).length,
    canonicalDogs: canonical.length,
    blockedDogs: recommendations.blocked.length,
    pendingMatches: store.countMatches("pending"),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await ingestDemo();
  console.log(`Source dog mentions: ${result.sourceMentions} across 5 broadcasts`);
  console.log(`Ignored emails: ${result.ignoredEmails}`);
  console.log(`Behavioral data present: ${result.behavioralData}/${result.sourceMentions}`);
  console.log(`Canonical unique dogs: ${result.canonicalDogs}`);
  console.log(`Blocked dogs: ${result.blockedDogs} (Moose, Tank)`);
  console.log(`Pending targeted matches: ${result.pendingMatches}`);
}
