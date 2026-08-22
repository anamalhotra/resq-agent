import { readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { DemoStore, getDefaultStore } from "../agent/lib/db.ts";
import type { FosterFixture, RescueProfile } from "../agent/lib/types.ts";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "..");

function parsePhoneOverrides(value: string | undefined) {
  if (!value) return {};
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("FOSTER_PHONES must be a JSON object keyed by foster id");
  }
  const overrides: Record<string, string> = {};
  for (const [key, phone] of Object.entries(parsed)) {
    if (typeof phone !== "string" || !phone.trim()) {
      throw new Error(`FOSTER_PHONES.${key} must be a phone-number string`);
    }
    overrides[key] = phone;
  }
  return overrides;
}

export async function seedDatabase(options: {
  store?: DemoStore;
  dataDirectory?: string;
  fosterPhones?: string;
} = {}) {
  const store = options.store ?? getDefaultStore();
  const dataDirectory = options.dataDirectory ?? join(repoRoot, "data");
  const [fosterSource, rescueSource] = await Promise.all([
    readFile(join(dataDirectory, "foster-network.json"), "utf8"),
    readFile(join(dataDirectory, "rescue.json"), "utf8"),
  ]);
  const fosters = JSON.parse(fosterSource) as FosterFixture[];
  const rescue = JSON.parse(rescueSource) as RescueProfile;
  const fosterPhones = parsePhoneOverrides(options.fosterPhones ?? process.env.FOSTER_PHONES);

  await Promise.all(
    Array.from({ length: 6 }, (_, index) =>
      readFile(join(dataDirectory, "emails", `email-${index + 1}.txt`), "utf8"),
    ),
  );

  store.resetDemoData();
  for (const foster of fosters) {
    store.createFosterFromFixture(foster, fosterPhones[foster.key]);
  }
  store.setRescueProfile(rescue);

  return { fosters: store.countFosters(), emails: 6, rescue };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = await seedDatabase();
  console.log(
    `Seeded ${result.fosters} fosters and ${result.emails} email fixtures; rescue size ceiling ${result.rescue.size_ceiling_lb} lb, heartworm ${result.rescue.heartworm_positive}.`,
  );
}
