import { getDefaultStore, type DemoStore } from "./db.ts";

const LINQ_MESSAGES_URL = "https://api.linqapp.com/api/partner/v3/messages";

export interface TextDelivery {
  messageId: number;
  providerMessageId: string | null;
}

export type SendText = (
  phone: string,
  body: string,
  idempotencyKey?: string,
) => Promise<TextDelivery>;

interface TextSenderOptions {
  store?: DemoStore;
  env?: Record<string, string | undefined>;
  fetch?: typeof globalThis.fetch;
}

export function normalizeLinqRecipient(value: string) {
  const recipient = value.trim();
  if (recipient.includes("@")) return recipient;
  const digits = recipient.replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return recipient;
}

export function createTextSender(options: TextSenderOptions = {}): SendText {
  const store = options.store ?? getDefaultStore();
  const env = options.env ?? process.env;
  const fetchImplementation = options.fetch ?? globalThis.fetch;

  return async (phone, body, idempotencyKey) => {
    const recipient = normalizeLinqRecipient(phone);
    if (!recipient) throw new Error("Linq recipient phone is required");
    if (!body.trim()) throw new Error("Linq message body is required");

    const messageId = store.recordMessage({
      channel: "linq",
      direction: "outbound",
      toAddress: recipient,
      body,
      status: "pending",
    });

    try {
      const apiKey = env.LINQ_API_KEY;
      if (!apiKey) throw new Error("Missing Linq configuration: LINQ_API_KEY");
      if (!fetchImplementation) throw new Error("No fetch implementation is available for Linq");

      const response = await fetchImplementation(LINQ_MESSAGES_URL, {
        method: "POST",
        headers: {
          authorization: `Bearer ${apiKey}`,
          "content-type": "application/json",
          "idempotency-key": idempotencyKey ?? `message:${messageId}`,
        },
        body: JSON.stringify({
          to: [recipient],
          message: { parts: [{ type: "text", value: body }] },
        }),
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(
          `Linq message failed (${response.status}): ${detail || response.statusText}`,
        );
      }

      const payload = (await response.json()) as {
        message_id?: string;
        id?: string;
        message?: { id?: string };
        chat?: { message?: { id?: string } };
      };
      const providerMessageId =
        payload.message_id ?? payload.id ?? payload.message?.id ?? payload.chat?.message?.id ?? null;
      store.updateMessageDelivery(messageId, "sent", providerMessageId);
      return { messageId, providerMessageId };
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      store.updateMessageDelivery(messageId, "failed", null, detail);
      throw error;
    }
  };
}

export const sendText: SendText = (...arguments_) => createTextSender()(...arguments_);
