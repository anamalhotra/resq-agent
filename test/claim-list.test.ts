import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";

import { renderDemoPage } from "../agent/channels/demo.ts";
import { DemoStore } from "../agent/lib/db.ts";
import type { FosterFixture, RescueProfile } from "../agent/lib/types.ts";
import {
  canonicalizeSeedCorpus,
  parseSeedCorpus,
} from "../agent/subagents/ingest/index.ts";
import { buildClaimRecommendations } from "../agent/subagents/match/index.ts";
import { ingestDemo } from "../scripts/ingest.ts";
import { seedDatabase } from "../scripts/seed.ts";

const repoRoot = resolve(import.meta.dirname, "..");
const dataDirectory = join(repoRoot, "data");

async function loadFixtures() {
  const emails = await Promise.all(
    Array.from({ length: 6 }, async (_, index) => ({
      fileName: `email-${index + 1}.txt`,
      text: await readFile(join(dataDirectory, "emails", `email-${index + 1}.txt`), "utf8"),
    })),
  );
  const fosters = JSON.parse(
    await readFile(join(dataDirectory, "foster-network.json"), "utf8"),
  ) as FosterFixture[];
  const rescue = JSON.parse(
    await readFile(join(dataDirectory, "rescue.json"), "utf8"),
  ) as RescueProfile;
  return { emails, fosters, rescue };
}

test("seed corpus reproduces extraction, dedupe, screening, flags, and sort beats", async () => {
  const { emails, fosters, rescue } = await loadFixtures();
  const parsed = parseSeedCorpus(emails);

  assert.equal(parsed.sourceMentions.length, 14);
  assert.deepEqual(parsed.ignoredEmails, ["email-6.txt"]);
  assert.equal(
    parsed.sourceMentions.filter((mention) =>
      Object.values(mention.behavior).some((value) => value !== "unknown"),
    ).length,
    0,
  );

  const canonical = canonicalizeSeedCorpus(parsed);
  assert.equal(canonical.length, 12);
  assert.equal(canonical.find((dog) => dog.name === "Peanut")?.status, "placed");
  assert.equal(canonical.find((dog) => dog.name === "Suki")?.status, "placed");
  assert.match(canonical.find((dog) => dog.name === "Bruno")?.medicalFlags ?? "", /completed 3\/19/i);

  const result = buildClaimRecommendations(canonical, fosters, rescue);
  assert.deepEqual(result.blocked.map(({ dog }) => dog.name).sort(), ["Moose", "Tank"]);
  assert.deepEqual(result.claimable.slice(0, 4).map(({ dog }) => dog.name).sort(), [
    "Beans",
    "Duke",
    "Maisie",
    "Rocco",
  ]);
  assert.deepEqual(
    result.claimable.filter(({ flags }) => flags.some((flag) => /heartworm/i.test(flag))).map(({ dog }) => dog.name).sort(),
    ["Bruno", "Rocco"],
  );
  assert.ok(result.claimable.every(({ fosterKeys }) => fosterKeys.length > 0));
});

test("ingest persists the demo claim list and one approval flips all pending matches", async () => {
  const directory = await mkdtemp(join(tmpdir(), "dogathon-claim-list-"));
  const store = new DemoStore(join(directory, "demo.db"));
  try {
    await seedDatabase({ store, dataDirectory });
    const counts = await ingestDemo({ store, dataDirectory });

    assert.deepEqual(counts, {
      sourceMentions: 14,
      ignoredEmails: 1,
      behavioralData: 0,
      canonicalDogs: 12,
      blockedDogs: 2,
      pendingMatches: counts.pendingMatches,
    });
    assert.ok(counts.pendingMatches > 0);

    const before = store.getDemoPageSnapshot();
    const html = renderDemoPage(before);
    assert.match(html, /<b>14<\/b><small>dogs<\/small>/i);
    assert.match(html, /Behavioral data present[^<]*0 of 14/i);
    assert.match(html, /<span class="name">Copper's Dream<\/span>/);
    assert.match(html, /<h2>Claim list<\/h2><span>ranked · deadline dogs first<\/span>/);
    assert.match(html, /<span>Dog<\/span><span>Shelter ID<\/span><span>Size<\/span><span>Deadline<\/span><span>HW<\/span><span>Fosters<\/span><span>Score<\/span>/);
    assert.match(html, /<h2>Unmatched<\/h2>\s*<span>nowhere to go this week · the recruiting brief<\/span>/);
    assert.match(html, /Over 40 lb ceiling/);
    assert.match(html, /Heartworm — funding decision/);
    assert.match(html, /<b>Maisie<\/b>[\s\S]*?<span class="cell">3<\/span><span class="score">94<\/span>/);
    assert.match(html, /<b>Duke<\/b>[\s\S]*?<span class="cell">1<\/span><span class="score">71<\/span>/);
    assert.match(html, /Bruno[\s\S]*Rocco/);
    assert.match(html, /Moose/);
    assert.match(html, /Tank/);
    assert.match(html, /Approve claim list/i);
    assert.match(html, /Texting 3 fosters about Maisie and Beans…/);
    assert.match(html, /--cols:1\.5fr 1fr 1\.3fr 1\.3fr 0\.9fr 1fr 0\.7fr/);

    const approved = store.approvePendingMatches();
    assert.equal(approved, counts.pendingMatches);
    assert.equal(store.countMatches("pending"), 0);
    assert.equal(store.countMatches("approved"), counts.pendingMatches);
    const approvedHtml = renderDemoPage(store.getDemoPageSnapshot());
    assert.match(approvedHtml, /Approved · outreach started/i);
    for (const action of ["sarah-question", "sarah-yes", "jill-pick", "replay"]) {
      assert.match(approvedHtml, new RegExp(`action="/demo/${action}"`));
    }
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
