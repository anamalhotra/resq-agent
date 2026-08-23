import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { approveAndStartDemoRound, simulateSarahQuestion } from "../agent/lib/demo-flow.ts";
import { DemoStore } from "../agent/lib/db.ts";
import { ingestDemo } from "../scripts/ingest.ts";
import { seedDatabase } from "../scripts/seed.ts";

// Regression: ISSUE-001 — a Linq sandbox rejection crashed the guided demo route
// Found by /qa on 2026-08-22
// Report: .gstack/qa-reports/qa-report-127-0-0-1-2026-08-22.md
test("guided demo continues when live Linq delivery rejects a demo recipient", async () => {
  const directory = await mkdtemp(join(tmpdir(), "resq-qa-linq-"));
  const store = new DemoStore(join(directory, "demo.db"));
  const originalFetch = globalThis.fetch;
  try {
    const dataDirectory = resolve(import.meta.dirname, "../data");
    await seedDatabase({ store, dataDirectory });
    await ingestDemo({ store, dataDirectory });
    await approveAndStartDemoRound({ store, env: {} });
    globalThis.fetch = async () => new Response("Recipient not allowed", { status: 403 });

    await assert.doesNotReject(() => simulateSarahQuestion({
      store,
      env: { DEMO_TRANSPORT: "linq", LINQ_API_KEY: "sandbox-key" },
    }));
    assert.ok(store.listMessages().some(({ status, body }) =>
      status === "failed" && /previous foster home/i.test(body)
    ));
  } finally {
    globalThis.fetch = originalFetch;
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
