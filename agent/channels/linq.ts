import { linqChannel } from "eve/channels/linq";

interface LinqInboundIdentity {
  chatId: string;
  author: {
    id: string;
    fullName?: string;
    isBot: boolean;
  };
}

export function buildLinqInboundDispatch(input: LinqInboundIdentity) {
  if (input.author.isBot) return null;
  const displayName = input.author.fullName?.trim();
  const context = [
    `Verified Linq sender id: ${input.author.id}.`,
    `Verified Linq chat id: ${input.chatId}.`,
  ];
  if (displayName) context.push(`Sender display name: ${displayName}.`);
  context.push(
    "Use the deterministic inbound router before choosing an outreach or foster-loop handler.",
  );
  return {
    auth: null,
    title: `Linq: ${displayName || input.author.id}`,
    context,
  } as const;
}

export default linqChannel({
  credentials: {
    apiKey: () => {
      if (!process.env.LINQ_API_KEY) {
        throw new Error("Missing Linq configuration: LINQ_API_KEY");
      }
      return process.env.LINQ_API_KEY;
    },
    signingSecret: () => {
      if (!process.env.LINQ_WEBHOOK_SECRET) {
        throw new Error("Missing Linq webhook configuration: LINQ_WEBHOOK_SECRET");
      }
      return process.env.LINQ_WEBHOOK_SECRET;
    },
  },
  onMessage(ctx, message) {
    return buildLinqInboundDispatch({
      chatId: ctx.thread.id,
      author: {
        id: message.author.id,
        fullName: message.author.fullName,
        isBot: message.author.isBot,
      },
    });
  },
});
