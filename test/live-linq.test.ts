import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { DemoStore } from "../agent/lib/db.ts";
import { handleLiveLinqText } from "../agent/lib/live-linq.ts";
import { ingestDemo } from "../scripts/ingest.ts";
import { seedDatabase } from "../scripts/seed.ts";

test("a real Linq cats question gets a grounded reply and appears in demo activity", async () => {
  const directory = await mkdtemp(join(tmpdir(), "resq-live-linq-"));
  const store = new DemoStore(join(directory, "demo.db"));
  const replies: string[] = [];
  try {
    const dataDirectory = resolve(import.meta.dirname, "../data");
    await seedDatabase({ store, dataDirectory });
    await ingestDemo({ store, dataDirectory });

    const result = await handleLiveLinqText(
      {
        from: "+13023324599",
        chatId: "linq-chat-1",
        body: "Is Maisie good with cats, and when is her deadline?",
      },
      {
        store,
        respond: async (reply) => {
          replies.push(reply);
          return "linq-reply-1";
        },
      },
    );

    assert.match(result.reply, /previous foster home.*cat|cat.*previous foster home/i);
    assert.match(result.reply, /did well/i);
    assert.match(result.reply, /03\/22/);
    assert.deepEqual(replies, [result.reply]);
    const activity = store.getDemoPageSnapshot().activity;
    assert.ok(activity.some(({ direction, body }) =>
      direction === "inbound" && /good with cats/i.test(body)
    ));
    assert.ok(activity.some(({ direction, providerMessageId }) =>
      direction === "outbound" && providerMessageId === "linq-reply-1"
    ));
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("a foster's availability advances the live Linq placement conversation", async () => {
  const directory = await mkdtemp(join(tmpdir(), "resq-live-linq-"));
  const store = new DemoStore(join(directory, "demo.db"));
  const replies: string[] = [];
  try {
    const result = await handleLiveLinqText(
      {
        from: "+13023324599",
        chatId: "linq-chat-1",
        body: "I can take her tomorrow afternoon",
      },
      {
        store,
        respond: async (reply) => {
          replies.push(reply);
          return "linq-reply-2";
        },
      },
    );

    assert.match(result.reply, /recorded.*tomorrow afternoon/i);
    assert.match(result.reply, /Jill.*confirm/i);
    assert.deepEqual(replies, [result.reply]);
    const activity = store.getDemoPageSnapshot().activity;
    assert.ok(activity.some(({ direction, body }) =>
      direction === "inbound" && /tomorrow afternoon/i.test(body)
    ));
    assert.ok(activity.some(({ direction, providerMessageId }) =>
      direction === "outbound" && providerMessageId === "linq-reply-2"
    ));
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
