import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { DemoStore } from "../agent/lib/db.ts";
import { createTextSender } from "../agent/lib/linq.ts";
import { routeInbound, type RouteHandlers } from "../agent/lib/router.ts";
import { seedDatabase } from "../scripts/seed.ts";

const repoRoot = resolve(import.meta.dirname, "..");

async function withStore(run: (store: DemoStore) => Promise<void>) {
  const directory = await mkdtemp(join(tmpdir(), "dogathon-u1-"));
  const store = new DemoStore(join(directory, "demo.db"));
  try {
    await run(store);
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
}

function handlers(calls: string[]): RouteHandlers {
  return {
    handleJill: async () => calls.push("jill"),
    handleFosterLoop: async () => calls.push("foster-loop"),
    handleOutreach: async () => calls.push("outreach"),
  };
}

test("an unknown number gets the pass-it-on reply and creates no observation", async () => {
  await withStore(async (store) => {
    const delivered: Array<{ to: string; body: string }> = [];
    const sendText = createTextSender({
      store,
      env: { LINQ_API_KEY: "linq-demo-key" },
      fetch: async (_input, init) => {
        const payload = JSON.parse(String(init?.body));
        delivered.push({ to: payload.to[0], body: payload.message.parts[0].value });
        return Response.json({ message_id: "linq-demo-unknown" });
      },
    });

    const result = await routeInbound(
      { from: "+12025550199", body: "Can you help with a dog?" },
      {
        store,
        jillPhone: "+12025550100",
        sendText,
        handlers: handlers([]),
      },
    );

    assert.equal(result.route, "unknown");
    assert.equal(store.countObservations(), 0);
    assert.equal(delivered.length, 1);
    assert.match(delivered[0].body, /work with Jill at Copper's Dream/i);
    assert.match(delivered[0].body, /pass (?:this|your message) (?:on|along)/i);
    assert.deepEqual(
      store.listMessages().map(({ direction, status }) => ({ direction, status })),
      [
        { direction: "inbound", status: "received" },
        { direction: "outbound", status: "sent" },
      ],
    );
  });
});

test("Jill is routed first even if her number is also on a foster placement", async () => {
  await withStore(async (store) => {
    const calls: string[] = [];
    const foster = store.createFoster({
      name: "Jill demo overlap",
      mobileNumber: "+12025550100",
      household: {},
    });
    const dog = store.createDog({ name: "Maisie" });
    const thread = store.createThread({
      fosterId: foster.id,
      roundId: "round-1",
      mode: "outreach",
      dogStatuses: { [dog.id]: "contacted" },
    });
    store.createPlacement({ dogId: dog.id, fosterId: foster.id, threadId: thread.id });

    const result = await routeInbound(
      { from: "+12025550100", body: "STOP" },
      {
        store,
        jillPhone: "+12025550100",
        sendText: async () => ({ messageId: 0, providerMessageId: "unused" }),
        handlers: handlers(calls),
      },
    );

    assert.equal(result.route, "jill");
    assert.deepEqual(calls, ["jill"]);
  });
});

test("an active placement routes to the foster loop before open outreach", async () => {
  await withStore(async (store) => {
    const calls: string[] = [];
    const foster = store.createFoster({
      name: "Sarah",
      mobileNumber: "+12025550101",
      household: { cats: true },
    });
    const dog = store.createDog({ name: "Maisie" });
    const thread = store.createThread({
      fosterId: foster.id,
      roundId: "round-1",
      mode: "outreach",
      dogStatuses: { [dog.id]: "contacted" },
    });
    store.createPlacement({ dogId: dog.id, fosterId: foster.id, threadId: thread.id });

    const result = await routeInbound(
      { from: foster.mobileNumber, body: "She settled right in." },
      {
        store,
        jillPhone: "+12025550100",
        sendText: async () => ({ messageId: 0, providerMessageId: "unused" }),
        handlers: handlers(calls),
      },
    );

    assert.equal(result.route, "foster_loop");
    assert.deepEqual(calls, ["foster-loop"]);
  });
});

test("an open outreach thread routes to outreach when there is no placement", async () => {
  await withStore(async (store) => {
    const calls: string[] = [];
    const foster = store.createFoster({
      name: "Mike",
      mobileNumber: "+12025550102",
      household: { dogs: true },
    });
    store.createThread({
      fosterId: foster.id,
      roundId: "round-1",
      mode: "outreach",
      dogStatuses: { "1": "contacted" },
    });

    const result = await routeInbound(
      { from: foster.mobileNumber, body: "Could take her Saturday" },
      {
        store,
        jillPhone: "+12025550100",
        sendText: async () => ({ messageId: 0, providerMessageId: "unused" }),
        handlers: handlers(calls),
      },
    );

    assert.equal(result.route, "outreach");
    assert.deepEqual(calls, ["outreach"]);
  });
});

test("seed creates eight demo fosters and the pinned rescue profile", async () => {
  await withStore(async (store) => {
    const result = await seedDatabase({ store, dataDirectory: join(repoRoot, "data") });

    assert.equal(result.fosters, 8);
    assert.equal(store.countFosters(), 8);
    assert.deepEqual(store.getRescueProfile(), {
      name: "Copper's Dream",
      size_ceiling_lb: 40,
      max_distance_mi: null,
      heartworm_positive: "ask",
      medical_budget: "limited",
      breed_restrictions: [],
      accepts: ["foster"],
      channels: ["partner_email", "social_post"],
    });
  });
});

test("all six email fixtures are verbatim sections from the seed document", async () => {
  const source = await readFile(
    join(repoRoot, "docs/teammates/seed-emails-and-ground-truth.md"),
    "utf8",
  );

  for (let emailNumber = 1; emailNumber <= 6; emailNumber += 1) {
    const section = source.match(
      new RegExp(`## Email ${emailNumber} —[^\\n]*\\n\\n([\\s\\S]*?)\\n\\n---`),
    );
    assert.ok(section, `Email ${emailNumber} exists in the source document`);
    const fixture = await readFile(
      join(repoRoot, `data/emails/email-${emailNumber}.txt`),
      "utf8",
    );
    assert.equal(fixture, `${section[1]}\n`);
  }
});

test("Linq records a failed outbound and names missing configuration", async () => {
  await withStore(async (store) => {
    const sendText = createTextSender({ store, env: {} });

    await assert.rejects(
      sendText("+12025550101", "Hello from the demo", "foster-1:dog-1"),
      /Missing Linq configuration: LINQ_API_KEY/,
    );
    assert.deepEqual(
      store.listMessages().map(({ direction, status }) => ({ direction, status })),
      [{ direction: "outbound", status: "failed" }],
    );
  });
});
