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
  const reply = asksAboutCats
    ? `Cats are not known yet from the shelter record. Maisie’s deadline is ${dog?.deadline ?? "03/22"}. When would you be available to take her?`
    : "Hi — I’m the Copper's Dream AI coordinator. Ask me: Is Maisie good with cats, and when is her deadline? Text JILL anytime for a person.";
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
