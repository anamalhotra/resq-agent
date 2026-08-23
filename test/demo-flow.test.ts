import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import {
  approveAndStartDemoRound,
  simulateJillPickSarah,
  simulateSarahQuestion,
  simulateSarahYes,
} from "../agent/lib/demo-flow.ts";
import { DemoStore } from "../agent/lib/db.ts";
import { ingestDemo } from "../scripts/ingest.ts";
import { runDemoReplay } from "../scripts/replay.ts";
import { seedDatabase } from "../scripts/seed.ts";

const dataDirectory = resolve(import.meta.dirname, "../data");

async function withDemo(run: (store: DemoStore) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "dogathon-demo-flow-"));
  const store = new DemoStore(join(directory, "demo.db"));
  try {
    await seedDatabase({ store, dataDirectory });
    await ingestDemo({ store, dataDirectory });
    await run(store);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

test("one-click demo outreach moves Sarah from question to placement without providers", async () => {
  await withDemo(async (store) => {
    const emails: Array<{ subject: string; text: string; idempotencyKey?: string }> = [];
    const result = await approveAndStartDemoRound({ store, env: {} });

    assert.ok(result.approvedMatches > 0);
    assert.equal(result.threads.length, 3);
    assert.equal(store.listThreads().length, 3);
    const firstTexts = store.listMessages();
    assert.equal(firstTexts.length, 3);
    assert.ok(firstTexts.every(({ status }) => status === "sent"));
    assert.ok(firstTexts.every(({ body }) => /AI coordinator working with Jill/i.test(body)));
    assert.ok(firstTexts.every(({ body }) => /Maisie|Duke/.test(body)));

    await simulateSarahQuestion({ store, env: {} });
    assert.match(store.listMessages().at(-1)?.body ?? "", /previous foster home/i);
    assert.match(store.listMessages().at(-1)?.body ?? "", /did well/i);
    assert.match(store.listMessages().at(-1)?.body ?? "", /3\/22/);
    assert.match(store.listMessages().at(-1)?.body ?? "", /available|take her/i);

    await simulateSarahYes({
      store,
      env: {},
      sendJillSummary: async (summary) => {
        emails.push(summary);
        return { messageId: "agentmail-message-1", threadId: "agentmail-thread-1" };
      },
    });
    assert.match(store.listMessages().findLast(({ body }) => /Jill update/i.test(body))?.body ?? "", /Sarah Demo.*Saturday/i);
    assert.equal(emails.length, 1);
    assert.match(emails[0].subject, /Maisie.*Sarah/i);
    assert.ok(store.listMessages().some(({ channel, providerMessageId }) =>
      channel === "agentmail" && providerMessageId === "agentmail-message-1"
    ));

    await simulateJillPickSarah({ store, env: {} });
    const placement = store.getActivePlacementByDogName("Maisie");
    assert.ok(placement);
    assert.equal(store.getThreadById(placement.threadId)?.mode, "placed");
    assert.ok(
      store.listThreads()
        .filter(({ id }) => id !== placement.threadId)
        .some(({ dogStatuses }) => Object.values(dogStatuses).includes("closed")),
    );
    assert.match(store.listMessages().at(-1)?.body ?? "", /settled in/i);
  });
});

test("fixed replay builds a quote-backed dog card and records the red-flag page", async () => {
  await withDemo(async (store) => {
    await approveAndStartDemoRound({ store, env: {} });
    await simulateSarahYes({ store, env: {} });
    await simulateJillPickSarah({ store, env: {} });
    const replay = await runDemoReplay({ store, dataDirectory, env: {} });

    assert.ok(replay.observations >= 10);
    const card = store.getDogCardByName("Maisie");
    assert.ok(card);
    assert.equal(card.traits.find(({ key }) => key === "crate_tolerance")?.confidence, "established");
    assert.equal(card.traits.find(({ key }) => key === "cat_compatibility")?.confidence, "contested");
    assert.ok(card.traits.every(({ observations }) => observations.length > 0));
    assert.ok(card.marketableMoments.some(({ quote }) => /squeaky ball/i.test(quote)));
    assert.ok(card.unknowns.includes("kids"));
    assert.ok(store.listMessages().some(({ body }) => /red-flag page/i.test(body)));

  });
});
