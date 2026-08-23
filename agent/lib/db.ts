import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";

import type {
  ClaimListDog,
  ClaimListSnapshot,
  DemoMatch,
  DemoPageSnapshot,
  Dog,
  DogCard,
  Foster,
  FosterFixture,
  Match,
  Message,
  Observation,
  Placement,
  RescueProfile,
  Thread,
  ThreadMode,
  Trait,
  TraitConfidence,
} from "./types.ts";

function now() {
  return new Date().toISOString();
}

function asNumber(value: number | bigint) {
  return typeof value === "bigint" ? Number(value) : value;
}

function jsonObject(value: string) {
  return JSON.parse(value) as Record<string, unknown>;
}

function jsonStrings(value: string) {
  return JSON.parse(value) as string[];
}

export class DemoStore {
  readonly path: string;
  readonly #database: DatabaseSync;

  constructor(path = resolve(process.cwd(), process.env.DEMO_DB_PATH ?? "data/demo.db")) {
    this.path = path;
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    this.#database = new DatabaseSync(path);
    this.#database.exec("PRAGMA foreign_keys = ON;");
    this.initializeSchema();
  }

  initializeSchema() {
    this.#database.exec(`
      CREATE TABLE IF NOT EXISTS dogs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        shelter_animal_id TEXT,
        shelter TEXT,
        name TEXT NOT NULL,
        breed_guess TEXT,
        sex TEXT,
        age_band TEXT,
        weight_lb REAL,
        size_band TEXT,
        intake_date TEXT,
        source_zip TEXT,
        heartworm TEXT NOT NULL DEFAULT 'unknown' CHECK (heartworm IN ('positive', 'negative', 'unknown')),
        medical_flags TEXT,
        current_injuries TEXT,
        urgency TEXT NOT NULL DEFAULT 'routine' CHECK (urgency IN ('routine', 'deadline')),
        deadline TEXT,
        source_channel TEXT NOT NULL DEFAULT 'manual' CHECK (source_channel IN ('partner_email', 'social_post', 'manual')),
        rescue_only INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'placed', 'screened_out')),
        raw_source TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (shelter, shelter_animal_id)
      );

      CREATE TABLE IF NOT EXISTS fosters (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        foster_key TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        mobile_number TEXT NOT NULL UNIQUE,
        household_json TEXT NOT NULL DEFAULT '{}',
        preferences_json TEXT NOT NULL DEFAULT '[]',
        cannot_json TEXT NOT NULL DEFAULT '[]',
        active INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS matches (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dog_id INTEGER NOT NULL REFERENCES dogs(id),
        foster_id INTEGER NOT NULL REFERENCES fosters(id),
        round_id TEXT NOT NULL,
        score REAL NOT NULL DEFAULT 0,
        reasons_json TEXT NOT NULL DEFAULT '[]',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (dog_id, foster_id, round_id)
      );

      CREATE TABLE IF NOT EXISTS threads (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        foster_id INTEGER NOT NULL REFERENCES fosters(id),
        round_id TEXT NOT NULL,
        mode TEXT NOT NULL CHECK (mode IN ('outreach', 'placed')),
        dog_statuses_json TEXT NOT NULL DEFAULT '{}',
        status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        UNIQUE (foster_id, round_id)
      );

      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        thread_id INTEGER REFERENCES threads(id),
        foster_id INTEGER REFERENCES fosters(id),
        channel TEXT NOT NULL CHECK (channel IN ('linq', 'agentmail', 'internal')),
        direction TEXT NOT NULL CHECK (direction IN ('inbound', 'outbound')),
        from_address TEXT,
        to_address TEXT,
        body TEXT NOT NULL,
        provider_message_id TEXT,
        status TEXT NOT NULL CHECK (status IN ('pending', 'received', 'sent', 'failed')),
        error TEXT,
        created_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS placements (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dog_id INTEGER NOT NULL REFERENCES dogs(id),
        foster_id INTEGER NOT NULL REFERENCES fosters(id),
        thread_id INTEGER NOT NULL REFERENCES threads(id),
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'completed')),
        placed_at TEXT NOT NULL,
        ended_at TEXT
      );

      CREATE TABLE IF NOT EXISTS observations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dog_id INTEGER NOT NULL REFERENCES dogs(id),
        foster_id INTEGER NOT NULL REFERENCES fosters(id),
        placement_id INTEGER REFERENCES placements(id),
        message_id INTEGER REFERENCES messages(id),
        quote TEXT NOT NULL,
        observed_at TEXT NOT NULL,
        trait_key TEXT NOT NULL,
        valence TEXT NOT NULL,
        directness TEXT NOT NULL,
        kind TEXT NOT NULL DEFAULT 'trait'
      );

      CREATE TABLE IF NOT EXISTS traits (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        dog_id INTEGER NOT NULL REFERENCES dogs(id),
        trait_key TEXT NOT NULL,
        confidence TEXT NOT NULL,
        summary TEXT,
        updated_at TEXT NOT NULL,
        UNIQUE (dog_id, trait_key)
      );

      CREATE TABLE IF NOT EXISTS rescue_profile (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        profile_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
    `);
  }

  resetDemoData() {
    this.#database.exec(`
      DELETE FROM traits;
      DELETE FROM observations;
      DELETE FROM placements;
      DELETE FROM messages;
      DELETE FROM threads;
      DELETE FROM matches;
      DELETE FROM dogs;
      DELETE FROM fosters;
      DELETE FROM rescue_profile;
    `);
  }

  resetClaimData() {
    this.#database.exec(`
      DELETE FROM matches;
      DELETE FROM dogs;
    `);
  }

  close() {
    this.#database.close();
  }

  createFoster(input: {
    key?: string;
    name: string;
    mobileNumber: string;
    household: Record<string, unknown>;
    preferences?: string[];
    cannot?: string[];
    active?: boolean;
  }): Foster {
    const timestamp = now();
    const key = input.key ?? input.name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
    const result = this.#database
      .prepare(`
        INSERT INTO fosters (
          foster_key, name, mobile_number, household_json, preferences_json,
          cannot_json, active, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        key,
        input.name,
        input.mobileNumber,
        JSON.stringify(input.household),
        JSON.stringify(input.preferences ?? []),
        JSON.stringify(input.cannot ?? []),
        input.active === false ? 0 : 1,
        timestamp,
        timestamp,
      );
    return this.getFosterById(asNumber(result.lastInsertRowid))!;
  }

  createFosterFromFixture(foster: FosterFixture, phoneOverride?: string) {
    return this.createFoster({
      key: foster.key,
      name: foster.name,
      mobileNumber: phoneOverride ?? foster.mobile_number,
      household: foster.household,
      preferences: foster.preferences,
      cannot: foster.cannot,
      active: foster.active,
    });
  }

  getFosterById(id: number): Foster | null {
    const row = this.#database.prepare("SELECT * FROM fosters WHERE id = ?").get(id);
    return row ? this.mapFoster(row) : null;
  }

  getFosterByPhone(mobileNumber: string): Foster | null {
    const row = this.#database
      .prepare("SELECT * FROM fosters WHERE mobile_number = ? AND active = 1")
      .get(mobileNumber);
    return row ? this.mapFoster(row) : null;
  }

  getFosterByKey(key: string): Foster | null {
    const row = this.#database.prepare("SELECT * FROM fosters WHERE foster_key = ?").get(key);
    return row ? this.mapFoster(row) : null;
  }

  countFosters() {
    const row = this.#database.prepare("SELECT COUNT(*) AS count FROM fosters").get() as {
      count: number;
    };
    return row.count;
  }

  listFosters(): Foster[] {
    return this.#database
      .prepare("SELECT * FROM fosters WHERE active = 1 ORDER BY id")
      .all()
      .map((row) => this.mapFoster(row));
  }

  private mapFoster(row: Record<string, unknown>): Foster {
    return {
      id: Number(row.id),
      key: String(row.foster_key),
      name: String(row.name),
      mobileNumber: String(row.mobile_number),
      household: jsonObject(String(row.household_json)),
      preferences: jsonStrings(String(row.preferences_json)),
      cannot: jsonStrings(String(row.cannot_json)),
      active: Boolean(row.active),
    };
  }

  createDog(input: Partial<Omit<Dog, "id">> & { name: string }): Dog {
    const timestamp = now();
    const result = this.#database
      .prepare(`
        INSERT INTO dogs (
          shelter_animal_id, shelter, name, breed_guess, sex, age_band, weight_lb,
          size_band, intake_date, source_zip, heartworm, medical_flags,
          current_injuries, urgency, deadline, source_channel, rescue_only, status,
          created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.shelterAnimalId ?? null,
        input.shelter ?? null,
        input.name,
        input.breedGuess ?? null,
        input.sex ?? null,
        input.ageBand ?? null,
        input.weightLb ?? null,
        input.sizeBand ?? null,
        input.intakeDate ?? null,
        input.sourceZip ?? null,
        input.heartworm ?? "unknown",
        input.medicalFlags ?? null,
        input.currentInjuries ?? null,
        input.urgency ?? "routine",
        input.deadline ?? null,
        input.sourceChannel ?? "manual",
        input.rescueOnly ? 1 : 0,
        input.status ?? "available",
        timestamp,
        timestamp,
      );
    return this.getDogById(asNumber(result.lastInsertRowid))!;
  }

  getDogById(id: number): Dog | null {
    const row = this.#database.prepare("SELECT * FROM dogs WHERE id = ?").get(id) as
      | Record<string, unknown>
      | undefined;
    if (!row) return null;
    return {
      id: Number(row.id),
      shelterAnimalId: row.shelter_animal_id === null ? null : String(row.shelter_animal_id),
      shelter: row.shelter === null ? null : String(row.shelter),
      name: String(row.name),
      breedGuess: row.breed_guess === null ? null : String(row.breed_guess),
      sex: row.sex === null ? null : String(row.sex),
      ageBand: row.age_band === null ? null : String(row.age_band),
      weightLb: row.weight_lb === null ? null : Number(row.weight_lb),
      sizeBand: row.size_band === null ? null : String(row.size_band),
      intakeDate: row.intake_date === null ? null : String(row.intake_date),
      sourceZip: row.source_zip === null ? null : String(row.source_zip),
      heartworm: String(row.heartworm) as Dog["heartworm"],
      medicalFlags: row.medical_flags === null ? null : String(row.medical_flags),
      currentInjuries: row.current_injuries === null ? null : String(row.current_injuries),
      urgency: String(row.urgency) as Dog["urgency"],
      deadline: row.deadline === null ? null : String(row.deadline),
      sourceChannel: String(row.source_channel) as Dog["sourceChannel"],
      rescueOnly: Boolean(row.rescue_only),
      status: String(row.status) as Dog["status"],
    };
  }

  getDogByName(name: string): Dog | null {
    const row = this.#database.prepare("SELECT id FROM dogs WHERE name = ? LIMIT 1").get(name) as
      | { id: number }
      | undefined;
    return row ? this.getDogById(Number(row.id)) : null;
  }

  listDogs(): Dog[] {
    const rows = this.#database.prepare(`
      SELECT id FROM dogs
      ORDER BY CASE urgency WHEN 'deadline' THEN 0 ELSE 1 END, name
    `).all();
    return rows.map((row) => this.getDogById(Number(row.id))!);
  }

  createMatch(input: {
    dogId: number;
    fosterId: number;
    roundId: string;
    score: number;
    reasons: string[];
    status?: Match["status"];
  }): Match {
    const timestamp = now();
    const result = this.#database.prepare(`
      INSERT INTO matches (
        dog_id, foster_id, round_id, score, reasons_json, status, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.dogId,
      input.fosterId,
      input.roundId,
      input.score,
      JSON.stringify(input.reasons),
      input.status ?? "pending",
      timestamp,
      timestamp,
    );
    return {
      id: asNumber(result.lastInsertRowid),
      dogId: input.dogId,
      fosterId: input.fosterId,
      roundId: input.roundId,
      score: input.score,
      reasons: input.reasons,
      status: input.status ?? "pending",
    };
  }

  countMatches(status?: Match["status"]) {
    const row = status
      ? this.#database.prepare("SELECT COUNT(*) AS count FROM matches WHERE status = ?").get(status)
      : this.#database.prepare("SELECT COUNT(*) AS count FROM matches").get();
    return Number((row as { count: number }).count);
  }

  approvePendingMatches() {
    const result = this.#database
      .prepare("UPDATE matches SET status = 'approved', updated_at = ? WHERE status = 'pending'")
      .run(now());
    return Number(result.changes);
  }

  listDemoMatches(status: Match["status"] = "approved"): DemoMatch[] {
    const rows = this.#database.prepare(`
      SELECT m.id, m.dog_id, m.foster_id, m.round_id, m.score, m.reasons_json, m.status
      FROM matches m
      JOIN dogs d ON d.id = m.dog_id
      WHERE m.status = ? AND d.name IN ('Maisie', 'Beans', 'Duke')
      ORDER BY CASE d.name WHEN 'Maisie' THEN 0 WHEN 'Beans' THEN 1 ELSE 2 END,
        m.score DESC, m.id
    `).all(status);
    return rows.map((row) => ({
      id: Number(row.id),
      dogId: Number(row.dog_id),
      fosterId: Number(row.foster_id),
      roundId: String(row.round_id),
      score: Number(row.score),
      reasons: jsonStrings(String(row.reasons_json)),
      status: String(row.status) as Match["status"],
      dog: this.getDogById(Number(row.dog_id))!,
      foster: this.getFosterById(Number(row.foster_id))!,
    }));
  }

  getClaimListSnapshot(): ClaimListSnapshot {
    const rows = this.listDogs().map((dog): ClaimListDog => {
      const matches = this.#database.prepare(`
        SELECT m.score, m.reasons_json, m.status, f.name AS foster_name
        FROM matches m JOIN fosters f ON f.id = m.foster_id
        WHERE m.dog_id = ? ORDER BY m.score DESC, f.name
      `).all(dog.id);
      const statuses = new Set(matches.map((row) => String(row.status)));
      return {
        dog,
        score: matches.length ? Number(matches[0].score) : 0,
        reasons: matches.length
          ? jsonStrings(String(matches[0].reasons_json))
          : dog.status === "screened_out"
            ? [`${dog.weightLb} lb exceeds the 40 lb demo rescue ceiling`]
            : dog.status === "placed"
              ? ["Shelter reported placed"]
              : [],
        eligibleFosters: matches.map((row) => String(row.foster_name)),
        matchStatus: statuses.has("pending") ? "pending" : statuses.has("approved") ? "approved" : null,
      };
    });
    const claimable = rows
      .filter(({ dog }) => dog.status === "available")
      .sort((a, b) =>
        Number(b.dog.urgency === "deadline") - Number(a.dog.urgency === "deadline")
          || b.score - a.score
          || a.dog.name.localeCompare(b.dog.name),
      );
    return {
      sourceMentions: 14,
      behavioralDataPresent: 0,
      canonicalDogs: rows.length,
      claimable,
      blocked: rows.filter(({ dog }) => dog.status === "screened_out"),
      placed: rows.filter(({ dog }) => dog.status === "placed"),
      pendingMatches: this.countMatches("pending"),
      approvedMatches: this.countMatches("approved"),
    };
  }

  createThread(input: {
    fosterId: number;
    roundId: string;
    mode: ThreadMode;
    dogStatuses: Thread["dogStatuses"];
  }): Thread {
    const timestamp = now();
    const result = this.#database
      .prepare(`
        INSERT INTO threads (
          foster_id, round_id, mode, dog_statuses_json, status, created_at, updated_at
        ) VALUES (?, ?, ?, ?, 'open', ?, ?)
      `)
      .run(
        input.fosterId,
        input.roundId,
        input.mode,
        JSON.stringify(input.dogStatuses),
        timestamp,
        timestamp,
      );
    return this.getThreadById(asNumber(result.lastInsertRowid))!;
  }

  getThreadByFosterAndRound(fosterId: number, roundId: string): Thread | null {
    const row = this.#database
      .prepare("SELECT * FROM threads WHERE foster_id = ? AND round_id = ?")
      .get(fosterId, roundId);
    return row ? this.mapThread(row) : null;
  }

  listThreads(): Thread[] {
    return this.#database
      .prepare("SELECT * FROM threads ORDER BY id")
      .all()
      .map((row) => this.mapThread(row));
  }

  updateThread(
    id: number,
    input: Partial<Pick<Thread, "mode" | "status" | "dogStatuses">>,
  ): Thread {
    const current = this.getThreadById(id);
    if (!current) throw new Error(`Thread ${id} was not found`);
    this.#database.prepare(`
      UPDATE threads
      SET mode = ?, status = ?, dog_statuses_json = ?, updated_at = ?
      WHERE id = ?
    `).run(
      input.mode ?? current.mode,
      input.status ?? current.status,
      JSON.stringify(input.dogStatuses ?? current.dogStatuses),
      now(),
      id,
    );
    return this.getThreadById(id)!;
  }

  getThreadById(id: number): Thread | null {
    const row = this.#database.prepare("SELECT * FROM threads WHERE id = ?").get(id);
    return row ? this.mapThread(row) : null;
  }

  getOpenOutreachThread(fosterId: number): Thread | null {
    const row = this.#database
      .prepare(`
        SELECT * FROM threads
        WHERE foster_id = ? AND mode = 'outreach' AND status = 'open'
        ORDER BY id DESC LIMIT 1
      `)
      .get(fosterId);
    return row ? this.mapThread(row) : null;
  }

  private mapThread(row: Record<string, unknown>): Thread {
    return {
      id: Number(row.id),
      fosterId: Number(row.foster_id),
      roundId: String(row.round_id),
      mode: String(row.mode) as Thread["mode"],
      dogStatuses: jsonObject(String(row.dog_statuses_json)) as Thread["dogStatuses"],
      status: String(row.status) as Thread["status"],
    };
  }

  createPlacement(input: { dogId: number; fosterId: number; threadId: number }): Placement {
    const placedAt = now();
    const result = this.#database
      .prepare(`
        INSERT INTO placements (dog_id, foster_id, thread_id, status, placed_at)
        VALUES (?, ?, ?, 'active', ?)
      `)
      .run(input.dogId, input.fosterId, input.threadId, placedAt);
    return this.getPlacementById(asNumber(result.lastInsertRowid))!;
  }

  getPlacementById(id: number): Placement | null {
    const row = this.#database.prepare("SELECT * FROM placements WHERE id = ?").get(id);
    return row ? this.mapPlacement(row) : null;
  }

  getActivePlacement(fosterId: number): Placement | null {
    const row = this.#database
      .prepare(`
        SELECT * FROM placements
        WHERE foster_id = ? AND status = 'active'
        ORDER BY id DESC LIMIT 1
      `)
      .get(fosterId);
    return row ? this.mapPlacement(row) : null;
  }

  getActivePlacementByDogName(name: string): Placement | null {
    const row = this.#database.prepare(`
      SELECT p.* FROM placements p
      JOIN dogs d ON d.id = p.dog_id
      WHERE d.name = ? AND p.status = 'active'
      ORDER BY p.id DESC LIMIT 1
    `).get(name);
    return row ? this.mapPlacement(row) : null;
  }

  listActivePlacements(): Placement[] {
    return this.#database
      .prepare("SELECT * FROM placements WHERE status = 'active' ORDER BY id")
      .all()
      .map((row) => this.mapPlacement(row));
  }

  private mapPlacement(row: Record<string, unknown>): Placement {
    return {
      id: Number(row.id),
      dogId: Number(row.dog_id),
      fosterId: Number(row.foster_id),
      threadId: Number(row.thread_id),
      status: String(row.status) as Placement["status"],
      placedAt: String(row.placed_at),
    };
  }

  recordMessage(input: {
    threadId?: number | null;
    fosterId?: number | null;
    channel: Message["channel"];
    direction: Message["direction"];
    fromAddress?: string | null;
    toAddress?: string | null;
    body: string;
    providerMessageId?: string | null;
    status: Message["status"];
    error?: string | null;
    createdAt?: string;
  }) {
    const result = this.#database
      .prepare(`
        INSERT INTO messages (
          thread_id, foster_id, channel, direction, from_address, to_address,
          body, provider_message_id, status, error, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `)
      .run(
        input.threadId ?? null,
        input.fosterId ?? null,
        input.channel,
        input.direction,
        input.fromAddress ?? null,
        input.toAddress ?? null,
        input.body,
        input.providerMessageId ?? null,
        input.status,
        input.error ?? null,
        input.createdAt ?? now(),
      );
    return asNumber(result.lastInsertRowid);
  }

  updateMessageDelivery(
    id: number,
    status: Extract<Message["status"], "sent" | "failed">,
    providerMessageId?: string | null,
    error?: string | null,
  ) {
    this.#database
      .prepare(`
        UPDATE messages SET status = ?, provider_message_id = ?, error = ? WHERE id = ?
      `)
      .run(status, providerMessageId ?? null, error ?? null, id);
  }

  listMessages(): Message[] {
    const rows = this.#database.prepare("SELECT * FROM messages ORDER BY id").all();
    return rows.map((row) => ({
      id: Number(row.id),
      threadId: row.thread_id === null ? null : Number(row.thread_id),
      fosterId: row.foster_id === null ? null : Number(row.foster_id),
      channel: String(row.channel) as Message["channel"],
      direction: String(row.direction) as Message["direction"],
      fromAddress: row.from_address === null ? null : String(row.from_address),
      toAddress: row.to_address === null ? null : String(row.to_address),
      body: String(row.body),
      providerMessageId:
        row.provider_message_id === null ? null : String(row.provider_message_id),
      status: String(row.status) as Message["status"],
      error: row.error === null ? null : String(row.error),
      createdAt: String(row.created_at),
    }));
  }

  countObservations() {
    const row = this.#database.prepare("SELECT COUNT(*) AS count FROM observations").get() as {
      count: number;
    };
    return row.count;
  }

  appendObservation(input: {
    dogId: number;
    fosterId: number;
    placementId?: number | null;
    messageId?: number | null;
    quote: string;
    observedAt: string;
    traitKey: string;
    valence: string;
    directness?: string;
    kind?: Observation["kind"];
  }): Observation {
    const result = this.#database.prepare(`
      INSERT INTO observations (
        dog_id, foster_id, placement_id, message_id, quote, observed_at,
        trait_key, valence, directness, kind
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      input.dogId,
      input.fosterId,
      input.placementId ?? null,
      input.messageId ?? null,
      input.quote,
      input.observedAt,
      input.traitKey,
      input.valence,
      input.directness ?? "observed",
      input.kind ?? "trait",
    );
    return this.getObservationById(asNumber(result.lastInsertRowid))!;
  }

  getObservationById(id: number): Observation | null {
    const row = this.#database.prepare("SELECT * FROM observations WHERE id = ?").get(id);
    return row ? this.mapObservation(row) : null;
  }

  listObservationsForDog(dogId: number, kind?: Observation["kind"]): Observation[] {
    const rows = kind
      ? this.#database
          .prepare("SELECT * FROM observations WHERE dog_id = ? AND kind = ? ORDER BY observed_at, id")
          .all(dogId, kind)
      : this.#database
          .prepare("SELECT * FROM observations WHERE dog_id = ? ORDER BY observed_at, id")
          .all(dogId);
    return rows.map((row) => this.mapObservation(row));
  }

  private mapObservation(row: Record<string, unknown>): Observation {
    return {
      id: Number(row.id),
      dogId: Number(row.dog_id),
      fosterId: Number(row.foster_id),
      placementId: row.placement_id === null ? null : Number(row.placement_id),
      messageId: row.message_id === null ? null : Number(row.message_id),
      quote: String(row.quote),
      observedAt: String(row.observed_at),
      traitKey: String(row.trait_key),
      valence: String(row.valence),
      directness: String(row.directness),
      kind: String(row.kind) as Observation["kind"],
    };
  }

  upsertTrait(input: {
    dogId: number;
    key: string;
    confidence: TraitConfidence;
    summary: string;
  }): Trait {
    this.#database.prepare(`
      INSERT INTO traits (dog_id, trait_key, confidence, summary, updated_at)
      VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(dog_id, trait_key) DO UPDATE SET
        confidence = excluded.confidence,
        summary = excluded.summary,
        updated_at = excluded.updated_at
    `).run(input.dogId, input.key, input.confidence, input.summary, now());
    const row = this.#database
      .prepare("SELECT * FROM traits WHERE dog_id = ? AND trait_key = ?")
      .get(input.dogId, input.key);
    return this.mapTrait(row!);
  }

  listTraitsForDog(dogId: number): Trait[] {
    return this.#database
      .prepare("SELECT * FROM traits WHERE dog_id = ? ORDER BY trait_key")
      .all(dogId)
      .map((row) => this.mapTrait(row));
  }

  private mapTrait(row: Record<string, unknown>): Trait {
    return {
      id: Number(row.id),
      dogId: Number(row.dog_id),
      key: String(row.trait_key),
      confidence: String(row.confidence) as Trait["confidence"],
      summary: row.summary === null ? null : String(row.summary),
      updatedAt: String(row.updated_at),
    };
  }

  getDogCardByName(name: string): DogCard | null {
    const dog = this.getDogByName(name);
    const placement = this.getActivePlacementByDogName(name);
    if (!dog || !placement) return null;
    const foster = this.getFosterById(placement.fosterId)!;
    const observations = this.listObservationsForDog(dog.id);
    const traits = this.listTraitsForDog(dog.id).map((trait) => ({
      ...trait,
      observations: observations.filter(
        ({ kind, traitKey }) => kind === "trait" && traitKey === trait.key,
      ),
    }));
    const known = new Set(traits.map(({ key }) => key));
    const unknowns = ["cat_compatibility", "kids", "time_alone", "food_guarding"]
      .filter((key) => !known.has(key));
    return {
      dog,
      foster,
      placement,
      traits,
      marketableMoments: observations.filter(({ kind }) => kind === "marketable"),
      unknowns,
    };
  }

  getDemoPageSnapshot(): DemoPageSnapshot {
    return {
      ...this.getClaimListSnapshot(),
      activity: this.listMessages().slice(-40).reverse(),
      dogCards: this.listActivePlacements()
        .map(({ dogId }) => this.getDogById(dogId))
        .filter((dog): dog is Dog => Boolean(dog))
        .map(({ name }) => this.getDogCardByName(name))
        .filter((card): card is DogCard => Boolean(card)),
    };
  }

  setRescueProfile(profile: RescueProfile) {
    this.#database
      .prepare(`
        INSERT INTO rescue_profile (id, profile_json, updated_at)
        VALUES (1, ?, ?)
        ON CONFLICT(id) DO UPDATE SET profile_json = excluded.profile_json,
          updated_at = excluded.updated_at
      `)
      .run(JSON.stringify(profile), now());
  }

  getRescueProfile(): RescueProfile | null {
    const row = this.#database.prepare("SELECT profile_json FROM rescue_profile WHERE id = 1").get() as
      | { profile_json: string }
      | undefined;
    return row ? (JSON.parse(row.profile_json) as RescueProfile) : null;
  }
}

let defaultStore: DemoStore | undefined;

export function getDefaultStore() {
  defaultStore ??= new DemoStore();
  return defaultStore;
}
