import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { replayMaisie, type ReplayEntry } from "../agent/lib/demo-flow.ts";
import { DemoStore, getDefaultStore } from "../agent/lib/db.ts";
import bundledReplay from "../data/replay-maisie.json" with { type: "json" };
import { ingestDemo } from "./ingest.ts";
import { seedDatabase } from "./seed.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

export async function runDemoReplay(options: {
  store?: DemoStore;
  dataDirectory?: string;
  env?: Record<string, string | undefined>;
} = {}) {
  const store = options.store ?? getDefaultStore();
  const dataDirectory = options.dataDirectory ?? join(repoRoot, "data");
  if (!store.getDogByName("Maisie") || !store.getFosterByKey("sarah")) {
    await seedDatabase({ store, dataDirectory });
    await ingestDemo({ store, dataDirectory });
  }
  const fixture = options.dataDirectory
    ? JSON.parse(await readFile(join(dataDirectory, "replay-maisie.json"), "utf8")) as ReplayEntry[]
    : bundledReplay as ReplayEntry[];
  return replayMaisie(fixture, { store, env: options.env });
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await runDemoReplay();
  console.log(`Resq Agent replayed ${result.observations} quoted observations for Maisie.`);
  console.log("Dog card ready at /demo; Jill red-flag page recorded.");
}
