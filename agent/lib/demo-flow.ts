import { createTextSender } from "./linq.ts";
import { createJillSummarySender, type JillSummary } from "./agentmail.ts";
import { maisieCatsReply } from "./live-linq.ts";
import { traitConfidence, traitSummary } from "./traits.ts";
import { getDefaultStore, type DemoStore } from "./db.ts";
import type { Observation, Thread } from "./types.ts";

type DemoEnvironment = Record<string, string | undefined>;

export interface ReplayEntry {
  at: string;
  text: string;
  observations: Array<{
    traitKey: string;
    valence: string;
    directness?: string;
  }>;
  marketableMoments?: string[];
  redFlag?: "food_guarding";
}

interface DemoOptions {
  store?: DemoStore;
  env?: DemoEnvironment;
  sendJillSummary?: (summary: JillSummary) => Promise<{
    messageId: string;
    threadId: string;
  }>;
}

async function deliver(
  store: DemoStore,
  env: DemoEnvironment,
  input: {
    to: string;
    body: string;
    idempotencyKey: string;
    threadId?: number;
    fosterId?: number;
  },
) {
  if (env.DEMO_TRANSPORT === "linq" && env.LINQ_API_KEY) {
    // A Linq sandbox may use DEMO_SMS_TO to route every persona to its one
    // verified device. Without that explicit override, honor the foster fixture.
    const recipient = env.DEMO_SMS_TO ?? input.to;
    const recipientSuffix = recipient.replace(/\D/g, "").slice(-4);
    try {
      return await createTextSender({ store, env })(
        recipient,
        input.body,
        `${input.idempotencyKey}:${recipientSuffix}`,
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : "Linq delivery failed";
      console.error(`[Resq Agent demo] ${detail}`);
      return { messageId: null, providerMessageId: null };
    }
  }
  const messageId = store.recordMessage({
    threadId: input.threadId,
    fosterId: input.fosterId,
    channel: "linq",
    direction: "outbound",
    toAddress: input.to,
    body: input.body,
    providerMessageId: `demo:${input.idempotencyKey}`,
    status: "sent",
  });
  console.log(`[Resq Agent demo → ${input.to}] ${input.body}`);
  return { messageId, providerMessageId: `demo:${input.idempotencyKey}` };
}

async function deliverJillEmail(
  store: DemoStore,
  env: DemoEnvironment,
  summary: JillSummary,
  injectedSender?: DemoOptions["sendJillSummary"],
) {
  const configured = env.AGENTMAIL_API_KEY && env.AGENTMAIL_INBOX_ID && env.JILL_EMAIL;
  const sender = injectedSender ?? (configured ? createJillSummarySender({ env }) : null);
  if (!sender) return null;

  const messageId = store.recordMessage({
    channel: "agentmail",
    direction: "outbound",
    toAddress: env.JILL_EMAIL ?? "jill-demo",
    body: `${summary.subject}\n\n${summary.text}`,
    status: "pending",
  });
  try {
    const result = await sender(summary);
    store.updateMessageDelivery(messageId, "sent", result.messageId);
    return result;
  } catch (error) {
    const detail = error instanceof Error ? error.message : "AgentMail delivery failed";
    store.updateMessageDelivery(messageId, "failed", null, detail);
    console.error(`[Resq Agent AgentMail] ${detail}`);
    return null;
  }
}

function requiredThread(store: DemoStore, fosterKey: string) {
  const foster = store.getFosterByKey(fosterKey);
  if (!foster) throw new Error(`Demo foster ${fosterKey} is missing. Run npm run seed.`);
  const thread = store.listThreads().find(({ fosterId }) => fosterId === foster.id);
  if (!thread) throw new Error(`Demo outreach for ${foster.name} has not started.`);
  return { foster, thread };
}

function updateDogStatus(store: DemoStore, thread: Thread, dogId: number, status: "yes" | "closed") {
  return store.updateThread(thread.id, {
    dogStatuses: { ...thread.dogStatuses, [dogId]: status },
  });
}

export async function approveAndStartDemoRound(options: DemoOptions = {}) {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  const approvedMatches = store.approvePendingMatches();
  const matches = store.listDemoMatches();
  const targets = [
    { dog: "Maisie", foster: "sarah" },
    { dog: "Maisie", foster: "priya" },
    { dog: "Duke", foster: "mike" },
  ];
  const threads: Thread[] = [];

  for (const target of targets) {
    const match = matches.find(
      ({ dog, foster }) => dog.name === target.dog && foster.key === target.foster,
    );
    if (!match) continue;
    const existing = store.getThreadByFosterAndRound(match.fosterId, match.roundId);
    if (existing) {
      threads.push(existing);
      continue;
    }
    const thread = store.createThread({
      fosterId: match.fosterId,
      roundId: match.roundId,
      mode: "outreach",
      dogStatuses: { [match.dogId]: "contacted" },
    });
    threads.push(thread);
    const description = [
      match.dog.ageBand,
      match.dog.breedGuess,
      match.dog.weightLb ? `${match.dog.weightLb} lb` : null,
    ].filter(Boolean).join(" · ");
    await deliver(store, env, {
      to: match.foster.mobileNumber,
      threadId: thread.id,
      fosterId: match.foster.id,
      idempotencyKey: `demo:${match.roundId}:${match.foster.key}:${match.dog.name}`,
      body: `Hi ${match.foster.name.split(" ")[0]} — I’m the Copper's Dream AI coordinator working with Jill. ${match.dog.name} is ${description}${match.dog.deadline ? ` and needs a foster by ${match.dog.deadline}` : ""}. Could you take her, and when? Text JILL anytime for a person.`,
    });
  }

  return { approvedMatches, threads };
}

export async function simulateSarahQuestion(options: DemoOptions = {}) {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  const { foster, thread } = requiredThread(store, "sarah");
  const dog = store.getDogByName("Maisie");
  if (!dog) throw new Error("Maisie is missing. Run npm run ingest.");
  store.recordMessage({
    threadId: thread.id,
    fosterId: foster.id,
    channel: "linq",
    direction: "inbound",
    fromAddress: foster.mobileNumber,
    body: "Is she good with cats? And when do you need her by?",
    status: "received",
  });
  return deliver(store, env, {
    to: foster.mobileNumber,
    threadId: thread.id,
    fosterId: foster.id,
    idempotencyKey: "demo:sarah:cats-question",
    body: maisieCatsReply(dog.deadline ?? "03/22"),
  });
}

export async function simulateSarahYes(options: DemoOptions = {}) {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  const { foster, thread } = requiredThread(store, "sarah");
  const dog = store.getDogByName("Maisie");
  if (!dog) throw new Error("Maisie is missing. Run npm run ingest.");
  store.recordMessage({
    threadId: thread.id,
    fosterId: foster.id,
    channel: "linq",
    direction: "inbound",
    fromAddress: foster.mobileNumber,
    body: "Yes, I can take her Saturday.",
    status: "received",
  });
  updateDogStatus(store, thread, dog.id, "yes");
  await deliver(store, env, {
    to: foster.mobileNumber,
    threadId: thread.id,
    fosterId: foster.id,
    idempotencyKey: "demo:sarah:yes-confirmed",
    body: "Amazing — I’ve let Jill know you can take Maisie Saturday. I’ll confirm as soon as Jill picks.",
  });
  const jillPhone = env.JILL_PHONE ?? "jill-demo";
  const jillText = await deliver(store, env, {
    to: jillPhone,
    idempotencyKey: "demo:jill:sarah-yes",
    body: "Jill update — Maisie: Sarah Demo said yes for Saturday. Priya Demo is still pending. Reply Sarah to place Maisie.",
  });
  await deliverJillEmail(store, env, {
    subject: "Maisie: Sarah can foster Saturday",
    text: "Sarah Demo said yes for Maisie starting Saturday. Priya Demo is still pending. Reply by phone with Sarah to confirm the placement.",
    idempotencyKey: "demo:jill:sarah-yes-email",
  }, options.sendJillSummary);
  return jillText;
}

export async function simulateJillPickSarah(options: DemoOptions = {}) {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  const dog = store.getDogByName("Maisie");
  if (!dog) throw new Error("Maisie is missing. Run npm run ingest.");
  const { foster, thread } = requiredThread(store, "sarah");
  store.recordMessage({
    channel: "internal",
    direction: "inbound",
    fromAddress: env.JILL_PHONE ?? "jill-demo",
    body: "Sarah",
    status: "received",
  });
  let placement = store.getActivePlacementByDogName("Maisie");
  if (!placement) {
    placement = store.createPlacement({ dogId: dog.id, fosterId: foster.id, threadId: thread.id });
  }
  store.updateThread(thread.id, {
    mode: "placed",
    status: "open",
    dogStatuses: { ...thread.dogStatuses, [dog.id]: "yes" },
  });
  await deliver(store, env, {
    to: foster.mobileNumber,
    threadId: thread.id,
    fosterId: foster.id,
    idempotencyKey: "demo:sarah:placed",
    body: "You’re confirmed for Maisie — thank you, Sarah! Jill will coordinate the handoff.",
  });

  for (const otherThread of store.listThreads()) {
    if (otherThread.id === thread.id || !(String(dog.id) in otherThread.dogStatuses)) continue;
    const otherFoster = store.getFosterById(otherThread.fosterId)!;
    updateDogStatus(store, otherThread, dog.id, "closed");
    await deliver(store, env, {
      to: otherFoster.mobileNumber,
      threadId: otherThread.id,
      fosterId: otherFoster.id,
      idempotencyKey: `demo:${otherFoster.key}:covered`,
      body: "Maisie is covered for now — thank you. We may circle back if anything changes.",
    });
  }

  await deliver(store, env, {
    to: foster.mobileNumber,
    threadId: thread.id,
    fosterId: foster.id,
    idempotencyKey: "demo:sarah:arrival",
    body: "I’ll stay on this same thread to help Jill learn how Maisie is doing. Text JILL anytime for a person. Did she get settled in okay?",
  });
  return placement;
}

export async function replayMaisie(
  entries: ReplayEntry[],
  options: DemoOptions = {},
) {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  let placement = store.getActivePlacementByDogName("Maisie");
  if (!placement) {
    await approveAndStartDemoRound({ store, env });
    await simulateSarahYes({ store, env });
    placement = await simulateJillPickSarah({ store, env });
  }
  const dog = store.getDogById(placement.dogId)!;
  const foster = store.getFosterById(placement.fosterId)!;

  for (const entry of entries) {
    const messageId = store.recordMessage({
      threadId: placement.threadId,
      fosterId: foster.id,
      channel: "linq",
      direction: "inbound",
      fromAddress: foster.mobileNumber,
      body: entry.text,
      status: "received",
      createdAt: entry.at,
    });
    for (const observation of entry.observations) {
      store.appendObservation({
        dogId: dog.id,
        fosterId: foster.id,
        placementId: placement.id,
        messageId,
        quote: entry.text,
        observedAt: entry.at,
        traitKey: observation.traitKey,
        valence: observation.valence,
        directness: observation.directness,
      });
    }
    for (const quote of entry.marketableMoments ?? []) {
      store.appendObservation({
        dogId: dog.id,
        fosterId: foster.id,
        placementId: placement.id,
        messageId,
        quote,
        observedAt: entry.at,
        traitKey: "marketable_moment",
        valence: "positive",
        kind: "marketable",
      });
    }
    if (entry.redFlag) {
      await deliver(store, env, {
        to: env.JILL_PHONE ?? "jill-demo",
        idempotencyKey: `demo:jill:red-flag:${entry.at}`,
        body: `🚩 Jill red-flag page — Maisie / Sarah Demo: “${entry.text}”`,
      });
      await deliver(store, env, {
        to: foster.mobileNumber,
        threadId: placement.threadId,
        fosterId: foster.id,
        idempotencyKey: `demo:sarah:red-flag:${entry.at}`,
        body: "Thanks for telling me. For now, feed Maisie somewhere separate and give her space around the bowl. I’ve flagged this for Jill.",
      });
    }
  }

  const observations = store.listObservationsForDog(dog.id, "trait");
  for (const key of new Set(observations.map(({ traitKey }) => traitKey))) {
    const evidence = observations.filter(({ traitKey }) => traitKey === key);
    store.upsertTrait({
      dogId: dog.id,
      key,
      confidence: traitConfidence(evidence),
      summary: traitSummary(key, evidence),
    });
  }
  return { placement, observations: store.countObservations() };
}
