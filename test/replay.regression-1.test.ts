import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { DemoStore } from "../agent/lib/db.ts";
import { runDemoReplay } from "../scripts/replay.ts";

// Regression: ISSUE-003 — Eve's compiled route could not find replay-maisie.json at runtime
// Found by /qa on 2026-08-22
// Report: .gstack/qa-reports/qa-report-127-0-0-1-2026-08-22.md
test("the default replay path uses the bundled fixture", async () => {
  const directory = await mkdtemp(join(tmpdir(), "resq-qa-replay-"));
  const store = new DemoStore(join(directory, "demo.db"));
  try {
    const result = await runDemoReplay({ store, env: {} });
    assert.ok(result.observations >= 10);
    assert.equal(
      store.getDogCardByName("Maisie")?.traits.find(({ key }) => key === "cat_compatibility")?.confidence,
      "contested",
    );
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
