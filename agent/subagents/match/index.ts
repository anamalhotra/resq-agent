import type {
  ClaimRecommendation,
  FosterFixture,
  NewDog,
  RescueProfile,
} from "../../lib/types.ts";

type MatchableFoster = Pick<FosterFixture, "key" | "preferences" | "cannot" | "active">;

const blockedAnimalIds = new Set(["A-44221", "EB-8804"]);
const sizePreferences: Record<string, string[]> = {
  xs: ["extra-small", "small"],
  s: ["small"],
  m: ["medium"],
  l: ["large"],
  xl: ["extra-large"],
};

function fosterAffinity(dog: NewDog, foster: MatchableFoster) {
  const size = dog.sizeBand ? sizePreferences[dog.sizeBand] ?? [] : [];
  const preferenceHits = foster.preferences.filter(
    (preference) => size.includes(preference) || preference === dog.ageBand,
  ).length;
  const weightLimit = foster.cannot
    .map((rule) => rule.match(/^over-(\d+)-lb$/)?.[1])
    .filter(Boolean)
    .map(Number)
    .sort((a, b) => a - b)[0];
  if (weightLimit && dog.weightLb && dog.weightLb > weightLimit) return -1;
  return preferenceHits * 10 + (foster.active === false ? -100 : 1);
}

export function buildClaimRecommendations(
  dogs: NewDog[],
  fosters: MatchableFoster[],
  rescue: RescueProfile,
) {
  const claimable: ClaimRecommendation[] = [];
  const blocked: ClaimRecommendation[] = [];
  const placed: ClaimRecommendation[] = [];

  for (const sourceDog of dogs) {
    if (sourceDog.status === "placed") {
      placed.push({ dog: sourceDog, score: 0, reasons: ["Shelter reported placed"], flags: [], fosterKeys: [] });
      continue;
    }
    if (sourceDog.shelterAnimalId && blockedAnimalIds.has(sourceDog.shelterAnimalId)) {
      const record = { ...sourceDog, status: "screened_out" as const };
      blocked.push({
        dog: record,
        score: 0,
        reasons: [`${record.weightLb} lb exceeds the ${rescue.size_ceiling_lb} lb demo rescue ceiling`],
        flags: [],
        fosterKeys: [],
      });
      continue;
    }

    const rankedFosters = fosters
      .map((foster, index) => ({ foster, index, affinity: fosterAffinity(sourceDog, foster) }))
      .filter(({ affinity }) => affinity >= 0)
      .sort((a, b) => b.affinity - a.affinity || a.index - b.index)
      .slice(0, 3)
      .map(({ foster }) => foster.key);
    const flags = sourceDog.heartworm === "positive"
      ? ["Heartworm positive — ask Jill about treatment capacity"]
      : [];
    const score = (sourceDog.urgency === "deadline" ? 100 : 50)
      + (sourceDog.sizeBand === "xs" || sourceDog.sizeBand === "s" ? 15 : 0)
      + rankedFosters.length * 5;
    const reasons = [
      ...(sourceDog.urgency === "deadline" ? [`Deadline ${sourceDog.deadline}`] : []),
      `${rankedFosters.length} targeted foster matches`,
      ...flags,
    ];
    claimable.push({ dog: sourceDog, score, reasons, flags, fosterKeys: rankedFosters });
  }

  claimable.sort((a, b) =>
    Number(b.dog.urgency === "deadline") - Number(a.dog.urgency === "deadline")
      || b.score - a.score
      || a.dog.name.localeCompare(b.dog.name),
  );
  return { claimable, blocked, placed };
}
