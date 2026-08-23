import { getDefaultStore, type DemoStore } from "./db.ts";
import { normalizeLinqRecipient } from "./linq.ts";

export interface LiveLinqText {
  from: string;
  chatId: string;
  body: string;
}

interface LiveLinqDependencies {
  store?: DemoStore;
  respond(reply: string): Promise<string | null>;
}

export function maisieCatsReply(deadline = "03/22") {
  return `Yes — Maisie lived with a cat in a previous foster home and did well! Her deadline is ${deadline}. When would you be available to take her?`;
}

function availabilityReply(body: string) {
  const offersToFoster = /\b(?:i can|i could|i'm able to|i am able to)\b.*\b(?:take|foster|pick (?:her )?up)\b/i.test(body);
  if (!offersToFoster) return null;
  const timing = body.match(/\b(?:today|tomorrow)(?:\s+(?:morning|afternoon|evening))?\b/i)?.[0];
  return `Amazing — I’ve recorded that you can take Maisie${timing ? ` ${timing.toLowerCase()}` : ""}. Jill will confirm the placement and pickup details shortly. Text JILL anytime for a person.`;
}

export async function handleLiveLinqText(
  input: LiveLinqText,
  dependencies: LiveLinqDependencies,
) {
  const store = dependencies.store ?? getDefaultStore();
  const from = normalizeLinqRecipient(input.from);
  store.recordMessage({
    channel: "linq",
    direction: "inbound",
    fromAddress: from,
    body: input.body,
    providerMessageId: input.chatId,
    status: "received",
  });

  const dog = store.getDogByName("Maisie");
  const asksAboutCats = /\bcats?\b/i.test(input.body);
  const reply = availabilityReply(input.body) ?? (asksAboutCats
    ? maisieCatsReply(dog?.deadline ?? "03/22")
    : "Hi — I’m the Copper's Dream AI coordinator. Ask me: Is Maisie good with cats, and when is her deadline? Text JILL anytime for a person.");
  const providerMessageId = await dependencies.respond(reply);
  store.recordMessage({
    channel: "linq",
    direction: "outbound",
    toAddress: from,
    body: reply,
    providerMessageId,
    status: "sent",
  });
  return { reply };
}
