import type { Observation, TraitConfidence } from "./types.ts";

export function traitConfidence(
  observations: Pick<Observation, "valence">[],
): TraitConfidence {
  const valences = new Set(observations.map(({ valence }) => valence));
  if (valences.size > 1) return "contested";
  if (observations.length >= 3) return "established";
  if (observations.length === 2) return "emerging";
  return "single report";
}

export function traitSummary(
  key: string,
  observations: Pick<Observation, "valence">[],
) {
  if (new Set(observations.map(({ valence }) => valence)).size > 1) {
    return `${key.replaceAll("_", " ")}: conflicting foster reports`;
  }
  const valence = observations[0]?.valence ?? "unknown";
  return `${key.replaceAll("_", " ")}: ${valence}`;
}
