import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { Webhook } from "svix";

import { buildLinqInboundDispatch } from "../agent/channels/linq.ts";
import {
  parseAgentMailWebhook,
  toAgentMailSessionMessage,
} from "../agent/channels/mail.ts";
import { DemoStore } from "../agent/lib/db.ts";
import { createTextSender, normalizeLinqRecipient } from "../agent/lib/linq.ts";

test("Linq normalizes US sandbox recipients to E.164", () => {
  assert.equal(normalizeLinqRecipient("302-332-4599"), "+13023324599");
  assert.equal(normalizeLinqRecipient("+1 (302) 332-4599"), "+13023324599");
});

async function withStore(run: (store: DemoStore) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "dogathon-adapter-"));
  const store = new DemoStore(join(directory, "demo.db"));
  try {
    await run(store);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("direct Linq outbound uses the partner v3 payload and idempotency key", async () => {
  await withStore(async (store) => {
    let request: { input: string; init?: RequestInit } | undefined;
    const sendText = createTextSender({
      store,
      env: { LINQ_API_KEY: "linq-demo-key" },
      fetch: async (input, init) => {
        request = { input: String(input), init };
        return Response.json(
          { chat: { message: { id: "linq-message-1" } } },
          { status: 201 },
        );
      },
    });

    const result = await sendText(
      "+12025550101",
      "Hi Sarah — can you foster Maisie?",
      "foster-sarah:dog-maisie",
    );

    assert.equal(request?.input, "https://api.linqapp.com/api/partner/v3/messages");
    assert.equal(request?.init?.method, "POST");
    const headers = new Headers(request?.init?.headers);
    assert.equal(headers.get("authorization"), "Bearer linq-demo-key");
    assert.equal(headers.get("idempotency-key"), "foster-sarah:dog-maisie");
    assert.deepEqual(JSON.parse(String(request?.init?.body)), {
      to: ["+12025550101"],
      message: { parts: [{ type: "text", value: "Hi Sarah — can you foster Maisie?" }] },
    });
    assert.equal(result.providerMessageId, "linq-message-1");
    assert.deepEqual(
      store.listMessages().map(({ direction, status }) => ({ direction, status })),
      [{ direction: "outbound", status: "sent" }],
    );
  });
});

test("Linq inbound dispatch provides verified sender and chat context", () => {
  assert.deepEqual(
    buildLinqInboundDispatch({
      chatId: "chat-123",
      author: { id: "+12025550101", fullName: "Sarah Demo", isBot: false },
    }),
    {
      auth: null,
      title: "Linq: Sarah Demo",
      context: [
        "Verified Linq sender id: +12025550101.",
        "Verified Linq chat id: chat-123.",
        "Sender display name: Sarah Demo.",
        "Use the deterministic inbound router before choosing an outreach or foster-loop handler.",
      ],
    },
  );
  assert.equal(
    buildLinqInboundDispatch({
      chatId: "chat-123",
      author: { id: "eve", isBot: true },
    }),
    null,
  );
});

test("AgentMail production webhook verifies the raw body and official event shape", () => {
  const payload = JSON.stringify({
    event_type: "message.received",
    message: {
      message_id: "msg-123",
      subject: "Urgent foster list",
      text: "Two dogs need foster placement.",
      html: "<p>Two dogs need foster placement.</p>",
      extracted_text: "Two dogs need foster placement.",
    },
  });
  const secret = `whsec_${Buffer.alloc(32, 7).toString("base64")}`;
  const webhook = new Webhook(secret);
  const id = "msg_test_123";
  const timestamp = new Date();
  const headers = {
    "svix-id": id,
    "svix-timestamp": String(Math.floor(timestamp.getTime() / 1000)),
    "svix-signature": webhook.sign(id, timestamp, payload),
  };

  const event = parseAgentMailWebhook(payload, headers, secret);

  assert.equal(event.event_type, "message.received");
  assert.equal(event.message.message_id, "msg-123");
  assert.equal(
    toAgentMailSessionMessage(event),
    "Subject: Urgent foster list\n\nTwo dogs need foster placement.",
  );
});

test("AgentMail production webhook fails closed without a secret", () => {
  assert.throws(
    () => parseAgentMailWebhook("{}", {}, undefined),
    /Missing AgentMail webhook configuration: AGENTMAIL_WEBHOOK_SECRET/,
  );
});
