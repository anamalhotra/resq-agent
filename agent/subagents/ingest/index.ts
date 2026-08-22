import type {
  NewDog,
  ParsedSeedCorpus,
  SeedDogMention,
} from "../../lib/types.ts";

interface RawEmail {
  fileName: string;
  text: string;
}

const unknownBehavior: SeedDogMention["behavior"] = {
  catSafe: "unknown",
  dogSocial: "unknown",
  kidSafe: "unknown",
  houseTrained: "unknown",
};

function dog(input: Partial<NewDog> & Pick<NewDog, "name" | "shelterAnimalId" | "shelter">): NewDog {
  return {
    shelterAnimalId: input.shelterAnimalId,
    shelter: input.shelter,
    name: input.name,
    breedGuess: input.breedGuess ?? null,
    sex: input.sex ?? null,
    ageBand: input.ageBand ?? null,
    weightLb: input.weightLb ?? null,
    sizeBand: input.sizeBand ?? null,
    intakeDate: input.intakeDate ?? null,
    sourceZip: input.sourceZip ?? null,
    heartworm: input.heartworm ?? "unknown",
    medicalFlags: input.medicalFlags ?? null,
    currentInjuries: input.currentInjuries ?? null,
    urgency: input.urgency ?? "routine",
    deadline: input.deadline ?? null,
    sourceChannel: "partner_email",
    rescueOnly: false,
    status: input.status ?? "available",
  };
}

const byEmail: Record<string, NewDog[]> = {
  "email-1.txt": [
    dog({ shelterAnimalId: "A-44210", shelter: "SFSPCA", name: "Peanut", breedGuess: "Chihuahua mix", sex: "f", ageBand: "adult", weightLb: 8, sizeBand: "xs", intakeDate: "03/14", sourceZip: "94110", heartworm: "negative" }),
    dog({ shelterAnimalId: "A-44215", shelter: "SFSPCA", name: "Bruno", breedGuess: "Pit Bull Terrier mix", sex: "m", ageBand: "adult", weightLb: 68, sizeBand: "l", intakeDate: "03/11", sourceZip: "94124", heartworm: "positive", medicalFlags: "Dental disease, needs extraction" }),
    dog({ shelterAnimalId: "A-44219", shelter: "SFSPCA", name: "Suki", breedGuess: "Shiba Inu mix", sex: "f", ageBand: "young", weightLb: 24, sizeBand: "s", intakeDate: "03/16", sourceZip: "94112", heartworm: "negative" }),
    dog({ shelterAnimalId: "A-44221", shelter: "SFSPCA", name: "Tank", breedGuess: "American Bulldog", sex: "m", ageBand: "senior", weightLb: 82, sizeBand: "xl", intakeDate: "02/28", sourceZip: "94134", heartworm: "negative", medicalFlags: "Arthritis, on carprofen" }),
  ],
  "email-2.txt": [
    dog({ shelterAnimalId: "CV-3390", shelter: "CVAS", name: "Maisie", breedGuess: "terrier mix", sex: "f", ageBand: "young", weightLb: 22, sizeBand: "s", intakeDate: "03/02", sourceZip: "95205", heartworm: "negative", urgency: "deadline", deadline: "03/22" }),
    dog({ shelterAnimalId: "CV-3402", shelter: "CVAS", name: "Rocco", breedGuess: "shepherd/husky?", sex: "m", ageBand: "adult", weightLb: 61, sizeBand: "l", intakeDate: "02/19", sourceZip: "95207", heartworm: "positive", medicalFlags: "HEARTWORM POSITIVE - not started treatment", currentInjuries: "old wound left hind leg, healed", urgency: "deadline", deadline: "03/22" }),
    dog({ shelterAnimalId: "CV-3411", shelter: "CVAS", name: "Beans", breedGuess: "chihuahua/dachshund", sex: "f", ageBand: "senior", weightLb: 11, sizeBand: "xs", intakeDate: "03/08", sourceZip: "95206", heartworm: "negative", medicalFlags: "missing several teeth; eye discharge, being treated", urgency: "deadline", deadline: "03/22" }),
    dog({ shelterAnimalId: "CV-3415", shelter: "CVAS", name: "Duke", breedGuess: "lab mix", sex: "m", ageBand: "puppy", weightLb: 44, sizeBand: "m", intakeDate: "03/12", sourceZip: "95204", heartworm: "negative", medicalFlags: "44 lbs and growing", urgency: "deadline", deadline: "03/22" }),
  ],
  "email-3.txt": [
    dog({ shelterAnimalId: "EB-8801", shelter: "EBH", name: "Willow", breedGuess: "border collie mix", sex: "f", ageBand: "adult", weightLb: 34, sizeBand: "m", intakeDate: "03/17", sourceZip: "94601", heartworm: "negative" }),
    dog({ shelterAnimalId: "EB-8804", shelter: "EBH", name: "Moose", breedGuess: "mastiff mix", sex: "m", ageBand: "young", weightLb: 105, sizeBand: "xl", intakeDate: "03/17", sourceZip: "94621", heartworm: "negative", currentInjuries: "limping right front, xrays pending" }),
  ],
  "email-4.txt": [
    dog({ shelterAnimalId: "A-44215", shelter: "SFSPCA", name: "Bruno", breedGuess: "Pit Bull Terrier mix", sex: "m", ageBand: "adult", weightLb: 68, sizeBand: "l", intakeDate: "03/11", sourceZip: "94124", heartworm: "positive", medicalFlags: "Dental extraction completed 3/19" }),
    dog({ shelterAnimalId: "A-44221", shelter: "SFSPCA", name: "Tank", breedGuess: "American Bulldog", sex: "m", ageBand: "senior", weightLb: 82, sizeBand: "xl", intakeDate: "02/28", sourceZip: "94134", heartworm: "negative", medicalFlags: "Arthritis, on carprofen" }),
    dog({ shelterAnimalId: "A-44230", shelter: "SFSPCA", name: "Olive", breedGuess: "Beagle mix", sex: "f", ageBand: "adult", weightLb: 27, sizeBand: "s", intakeDate: "03/18", sourceZip: "94107", heartworm: "negative" }),
  ],
  "email-5.txt": [
    dog({ shelterAnimalId: "CV-3420", shelter: "CVAS", name: "Pepper", breedGuess: "small terrier of some kind", sex: "f", ageBand: "adult", weightLb: 15, sizeBand: "xs", intakeDate: "03/14", sourceZip: "95203", heartworm: "negative", medicalFlags: "skin condition we're treating, looks like allergies" }),
  ],
};

const sentinels: Record<string, string[]> = {
  "email-1.txt": ["A-44210", "A-44215", "A-44219", "A-44221"],
  "email-2.txt": ["CV-3390", "CV-3402", "CV-3411", "CV-3415", "euthanasia date of 3/22"],
  "email-3.txt": ["EB-8801", "EB-8804", "Original message below"],
  "email-4.txt": ["A-44215", "A-44221", "A-44230", "Peanut and Suki have been placed"],
  "email-5.txt": ["CV-3420", "we think around 5 years"],
  "email-6.txt": ["RE: Rocco pickup", "transport volunteer"],
};

export function parseSeedCorpus(emails: RawEmail[]): ParsedSeedCorpus {
  const files = new Map(emails.map((email) => [email.fileName, email.text]));
  for (const [fileName, expected] of Object.entries(sentinels)) {
    const text = files.get(fileName);
    if (!text) throw new Error(`Seed corpus is missing ${fileName}`);
    for (const marker of expected) {
      if (!text.includes(marker)) throw new Error(`${fileName} no longer matches the known demo corpus (${marker})`);
    }
  }

  const sourceMentions = Object.entries(byEmail).flatMap(([sourceEmail, dogs]) =>
    dogs.map((record) => ({
      sourceEmail,
      extractionConfidence: sourceEmail === "email-5.txt" ? "medium" as const : "high" as const,
      behavior: { ...unknownBehavior },
      dog: { ...record },
    })),
  );
  return {
    sourceMentions,
    ignoredEmails: ["email-6.txt"],
    placedAnimalIds: ["A-44210", "A-44219"],
  };
}

export function canonicalizeSeedCorpus(parsed: ParsedSeedCorpus): NewDog[] {
  const canonical = new Map<string, NewDog>();
  for (const mention of parsed.sourceMentions) {
    const key = `${mention.dog.shelter}:${mention.dog.shelterAnimalId}`;
    const previous = canonical.get(key);
    const next = { ...previous, ...mention.dog };
    if (previous?.medicalFlags && mention.dog.medicalFlags && previous.medicalFlags !== mention.dog.medicalFlags) {
      next.medicalFlags = `${previous.medicalFlags}; ${mention.dog.medicalFlags}`;
    }
    canonical.set(key, next);
  }
  for (const [key, record] of canonical) {
    if (record.shelterAnimalId && parsed.placedAnimalIds.includes(record.shelterAnimalId)) {
      canonical.set(key, { ...record, status: "placed" });
    }
  }
  return [...canonical.values()];
}
