import assert from "node:assert/strict";
import test from "node:test";

import { createJillSummarySender } from "../agent/lib/agentmail.ts";

// Regression: ISSUE-002 — colons in the idempotency key caused AgentMail HTTP 400
// Found by /qa on 2026-08-22
// Report: .gstack/qa-reports/qa-report-127-0-0-1-2026-08-22.md
test("AgentMail receives a provider-safe idempotency key", async () => {
  let receivedKey: string | undefined;
  const client = {
    inboxes: {
      messages: {
        send: async (_inbox: string, _message: unknown, options?: { idempotencyKey?: string }) => {
          receivedKey = options?.idempotencyKey;
          return { messageId: "agentmail-message-1", threadId: "agentmail-thread-1" };
        },
      },
    },
  };
  const send = createJillSummarySender({
    env: {
      AGENTMAIL_API_KEY: "agentmail-key",
      AGENTMAIL_INBOX_ID: "resq@example.com",
      JILL_EMAIL: "jill@example.com",
    },
    client: client as never,
  });

  await send({
    subject: "Maisie update",
    text: "Sarah can help Saturday.",
    idempotencyKey: "demo:jill:sarah-yes-email",
  });

  assert.equal(receivedKey, "demo-jill-sarah-yes-email");
});
