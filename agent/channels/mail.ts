import { randomUUID } from "node:crypto";
import { defineChannel, POST } from "eve/channels";
import { Webhook } from "svix";

export interface AgentMailReceivedEvent {
  event_type: "message.received";
  message: {
    message_id: string;
    subject: string;
    text?: string | null;
    html?: string | null;
    extracted_text?: string | null;
  };
}

function headerRecord(headers: Headers | Record<string, string | undefined>) {
  if (headers instanceof Headers) return Object.fromEntries(headers.entries());
  return Object.fromEntries(
    Object.entries(headers).filter((entry): entry is [string, string] => Boolean(entry[1])),
  );
}

function validateReceivedEvent(value: unknown): AgentMailReceivedEvent {
  if (!value || typeof value !== "object") throw new Error("Invalid AgentMail webhook payload");
  const event = value as Record<string, unknown>;
  if (event.event_type !== "message.received") {
    throw new Error("Unsupported AgentMail webhook event_type");
  }
  if (!event.message || typeof event.message !== "object") {
    throw new Error("AgentMail webhook is missing message");
  }
  const message = event.message as Record<string, unknown>;
  if (typeof message.message_id !== "string" || !message.message_id) {
    throw new Error("AgentMail webhook is missing message.message_id");
  }
  if (typeof message.subject !== "string") {
    throw new Error("AgentMail webhook is missing message.subject");
  }
  for (const field of ["text", "html", "extracted_text"] as const) {
    if (message[field] !== undefined && message[field] !== null && typeof message[field] !== "string") {
      throw new Error(`AgentMail webhook message.${field} must be text`);
    }
  }
  return value as AgentMailReceivedEvent;
}

export function parseAgentMailWebhook(
  rawBody: string,
  headers: Headers | Record<string, string | undefined>,
  secret = process.env.AGENTMAIL_WEBHOOK_SECRET,
): AgentMailReceivedEvent {
  if (!secret) {
    throw new Error("Missing AgentMail webhook configuration: AGENTMAIL_WEBHOOK_SECRET");
  }
  const verified = new Webhook(secret).verify(rawBody, headerRecord(headers));
  return validateReceivedEvent(verified);
}

export function toAgentMailSessionMessage(event: AgentMailReceivedEvent) {
  const body =
    event.message.extracted_text?.trim() ||
    event.message.text?.trim() ||
    event.message.html?.trim() ||
    "(No message body provided)";
  return `Subject: ${event.message.subject}\n\n${body}`;
}

export default defineChannel({
  turnPolicy: "queue",
  routes: [
    POST("/mail/inbound", async (request, { from }) => {
      const rawBody = await request.text();
      let event: AgentMailReceivedEvent;
      try {
        event = parseAgentMailWebhook(rawBody, request.headers);
      } catch (error) {
        const detail = error instanceof Error ? error.message : "Invalid AgentMail webhook";
        const missingSecret = detail.includes("AGENTMAIL_WEBHOOK_SECRET");
        return Response.json(
          { error: missingSecret ? "AgentMail webhook is not configured" : "Invalid webhook" },
          { status: missingSecret ? 503 : 401 },
        );
      }

      const session = await from(`agentmail:${event.message.message_id}`).send(
        toAgentMailSessionMessage(event),
        { auth: null },
      );
      return Response.json({ sessionId: session.id }, { status: 202 });
    }),
    POST("/mail/debug", async (request, { from }) => {
      const rawEmail = await request.text();
      if (!rawEmail.trim()) return Response.json({ error: "Raw email text is required" }, { status: 400 });
      const continuation = request.headers.get("x-demo-session") ?? `debug:${randomUUID()}`;
      const session = await from(continuation).send(rawEmail, { auth: null });
      return Response.json({ sessionId: session.id }, { status: 202 });
    }),
  ],
});
