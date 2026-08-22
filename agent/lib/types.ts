export type HeartwormStatus = "positive" | "negative" | "unknown";
export type ThreadMode = "outreach" | "placed";
export type DogOutreachStatus = "contacted" | "yes" | "no" | "closed";

export interface Dog {
  id: number;
  shelterAnimalId: string | null;
  shelter: string | null;
  name: string;
  breedGuess: string | null;
  sex: string | null;
  ageBand: string | null;
  weightLb: number | null;
  sizeBand: string | null;
  intakeDate: string | null;
  sourceZip: string | null;
  heartworm: HeartwormStatus;
  medicalFlags: string | null;
  currentInjuries: string | null;
  urgency: "routine" | "deadline";
  deadline: string | null;
  sourceChannel: "partner_email" | "social_post" | "manual";
  rescueOnly: boolean;
  status: "available" | "placed" | "screened_out";
}

export interface Foster {
  id: number;
  key: string;
  name: string;
  mobileNumber: string;
  household: Record<string, unknown>;
  preferences: string[];
  cannot: string[];
  active: boolean;
}

export interface Match {
  id: number;
  dogId: number;
  fosterId: number;
  roundId: string;
  score: number;
  reasons: string[];
  status: "pending" | "approved" | DogOutreachStatus;
}

export interface Thread {
  id: number;
  fosterId: number;
  roundId: string;
  mode: ThreadMode;
  dogStatuses: Record<string, DogOutreachStatus>;
  status: "open" | "closed";
}

export interface Placement {
  id: number;
  dogId: number;
  fosterId: number;
  threadId: number;
  status: "active" | "completed";
  placedAt: string;
}

export interface Message {
  id: number;
  threadId: number | null;
  fosterId: number | null;
  channel: "linq" | "agentmail" | "internal";
  direction: "inbound" | "outbound";
  fromAddress: string | null;
  toAddress: string | null;
  body: string;
  providerMessageId: string | null;
  status: "pending" | "received" | "sent" | "failed";
  error: string | null;
  createdAt: string;
}

export interface RescueProfile {
  name: string;
  size_ceiling_lb: number;
  max_distance_mi: number | null;
  heartworm_positive: "accept" | "decline" | "ask";
  medical_budget: string;
  breed_restrictions: string[];
  accepts: string[];
  channels: string[];
}

export interface FosterFixture {
  key: string;
  name: string;
  mobile_number: string;
  household: Record<string, unknown>;
  preferences: string[];
  cannot: string[];
  active?: boolean;
}

export type NewDog = Omit<Dog, "id">;

export interface SeedDogMention {
  sourceEmail: string;
  extractionConfidence: "high" | "medium";
  behavior: {
    catSafe: "unknown";
    dogSocial: "unknown";
    kidSafe: "unknown";
    houseTrained: "unknown";
  };
  dog: NewDog;
}

export interface ParsedSeedCorpus {
  sourceMentions: SeedDogMention[];
  ignoredEmails: string[];
  placedAnimalIds: string[];
}

export interface ClaimRecommendation {
  dog: NewDog;
  score: number;
  reasons: string[];
  flags: string[];
  fosterKeys: string[];
}

export interface ClaimListDog {
  dog: Dog;
  score: number;
  reasons: string[];
  eligibleFosters: string[];
  matchStatus: "pending" | "approved" | null;
}

export interface ClaimListSnapshot {
  sourceMentions: number;
  behavioralDataPresent: number;
  canonicalDogs: number;
  claimable: ClaimListDog[];
  blocked: ClaimListDog[];
  placed: ClaimListDog[];
  pendingMatches: number;
  approvedMatches: number;
}

export interface DemoMatch extends Match {
  dog: Dog;
  foster: Foster;
}

export interface Observation {
  id: number;
  dogId: number;
  fosterId: number;
  placementId: number | null;
  messageId: number | null;
  quote: string;
  observedAt: string;
  traitKey: string;
  valence: string;
  directness: string;
  kind: "trait" | "marketable";
}

export type TraitConfidence = "single report" | "emerging" | "established" | "contested";

export interface Trait {
  id: number;
  dogId: number;
  key: string;
  confidence: TraitConfidence;
  summary: string | null;
  updatedAt: string;
}

export interface DogCardTrait extends Trait {
  observations: Observation[];
}

export interface DogCard {
  dog: Dog;
  foster: Foster;
  placement: Placement;
  traits: DogCardTrait[];
  marketableMoments: Observation[];
  unknowns: string[];
}

export interface DemoPageSnapshot extends ClaimListSnapshot {
  activity: Message[];
  dogCards: DogCard[];
}
