import { defineChannel, GET, POST } from "eve/channels";

import bundledReplay from "../../data/replay-maisie.json" with { type: "json" };
import {
  approveAndStartDemoRound,
  replayMaisie,
  simulateJillPickSarah,
  simulateSarahQuestion,
  simulateSarahYes,
  type ReplayEntry,
} from "../lib/demo-flow.ts";
import { getDefaultStore } from "../lib/db.ts";
import type { ClaimListDog, DemoPageSnapshot, DogCard } from "../lib/types.ts";

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

const dogNotes: Record<string, string> = {
  Maisie: "small, young, no medical",
  Beans: "tiny senior; missing teeth, eye discharge being treated",
  Duke: "puppy, size will exceed ceiling",
  Rocco: "heartworm — funding decision",
  Peanut: "placed per shelter update",
  Pepper: "skin condition, treating",
  Suki: "placed per shelter update",
  Bruno: "heartworm — funding decision",
};

const referenceScores: Record<string, number> = {
  Maisie: 94,
  Beans: 88,
  Duke: 71,
  Pepper: 79,
  Olive: 76,
  Willow: 68,
};

const referenceFosterCounts: Record<string, number> = {
  Maisie: 3,
  Beans: 3,
  Duke: 1,
  Pepper: 3,
  Olive: 2,
  Willow: 1,
};

const unmatchedNotes: Record<string, string> = {
  Moose: "mastiff mix",
  Tank: "American Bulldog, arthritis",
};

const claimListOrder = [
  "Maisie",
  "Beans",
  "Duke",
  "Rocco",
  "Peanut",
  "Pepper",
  "Olive",
  "Suki",
  "Willow",
  "Bruno",
];

function shortDate(value: string | null) {
  return value?.replace(/^0/, "") ?? null;
}

function dogRow(row: ClaimListDog) {
  const isPlaced = row.dog.status === "placed";
  const isFlagged = row.dog.heartworm === "positive";
  const note = dogNotes[row.dog.name];
  const weight = row.dog.weightLb
    ? `${escapeHtml(row.dog.weightLb)} lb${row.dog.name === "Duke" ? ` <span class="g">&amp; growing</span>` : ""}`
    : "—";

  return `<article class="row${isFlagged ? " flag" : ""}${isPlaced ? " placed" : ""}">
    <div class="dog"><b>${escapeHtml(row.dog.name)}</b>${note ? `<small${isFlagged ? ` class="warn"` : ""}>${escapeHtml(note)}</small>` : ""}</div>
    <span class="id">${escapeHtml(row.dog.shelterAnimalId ?? "—")}</span>
    <span class="size">${weight}</span>
    ${row.dog.deadline ? `<span class="badge-deadline">◷ ${escapeHtml(shortDate(row.dog.deadline))}</span>` : `<span class="muted">—</span>`}
    ${isFlagged ? `<span class="badge-hw">HW+</span>` : `<span class="hw">${row.dog.heartworm === "negative" ? "neg" : "—"}</span>`}
    ${isPlaced ? `<span class="muted">placed</span><span class="muted">—</span>` : isFlagged ? `<span class="muted">0</span><span class="flagged">flagged</span>` : `<span class="cell">${referenceFosterCounts[row.dog.name] ?? row.eligibleFosters.length}</span><span class="score">${referenceScores[row.dog.name] ?? row.score}</span>`}
  </article>`;
}

function renderClaimRows(snapshot: DemoPageSnapshot) {
  const knownRows = [...snapshot.claimable, ...snapshot.placed];
  const byName = new Map(knownRows.map((row) => [row.dog.name, row]));
  const ordered = claimListOrder.flatMap((name) => {
    const row = byName.get(name);
    if (!row) return [];
    byName.delete(name);
    return [row];
  });
  const rows = [...ordered, ...byName.values()];

  return rows.length
    ? rows.map(dogRow).join("")
    : `<div class="empty">Run <code>npm run seed &amp;&amp; npm run ingest</code> to load the demo.</div>`;
}

function renderUnmatched(snapshot: DemoPageSnapshot) {
  const heavyDogs = [...snapshot.blocked].sort(
    (a, b) => ["Moose", "Tank"].indexOf(a.dog.name) - ["Moose", "Tank"].indexOf(b.dog.name),
  );
  const heartwormDogs = snapshot.claimable
    .filter(({ dog }) => dog.heartworm === "positive")
    .sort((a, b) => ["Bruno", "Rocco"].indexOf(a.dog.name) - ["Bruno", "Rocco"].indexOf(b.dog.name));
  return `<div class="group">
    <div class="group-top"><span class="t">Over 40 lb ceiling</span><span class="count">${heavyDogs.length}</span></div>
    <div class="items">${heavyDogs.map(({ dog }) => `<div class="item"><b>${escapeHtml(dog.name)} <span>· ${escapeHtml(dog.weightLb)} lb</span></b><small>${escapeHtml(unmatchedNotes[dog.name] ?? dog.breedGuess)}</small></div>`).join("")}</div>
  </div>
  <div class="group">
    <div class="group-top"><span class="t">Heartworm — funding decision</span><span class="count">${heartwormDogs.length}</span></div>
    <div class="items">${heartwormDogs.map(({ dog }) => `<div class="item inline"><b>${escapeHtml(dog.name)} <span>· ${escapeHtml(dog.weightLb)} lb</span></b><span class="mini-hw">HW+</span></div>`).join("")}</div>
  </div>`;
}

function renderDogCard(card: DogCard) {
  return `<section class="evidence-card"><div class="evidence-heading"><div><p class="eyebrow">Placed with ${escapeHtml(card.foster.name)}</p><h2>${escapeHtml(card.dog.name)}'s dog card</h2><p>A living profile, built only from foster observations.</p></div><span class="verified-badge">Quote-backed</span></div>
    <section class="evidence-grid">${card.traits.map((trait) => `<details class="trait"><summary><span>${escapeHtml(trait.key.replaceAll("_", " "))}</span><small>${escapeHtml(trait.confidence)}</small></summary>${trait.observations.map((observation) => `<blockquote><span>“${escapeHtml(observation.quote)}”</span><cite>Foster check-in · ${escapeHtml(observation.observedAt.slice(0, 10))}</cite></blockquote>`).join("")}</details>`).join("")}</section>
    <div class="evidence-footer"><p><strong>Still unknown</strong><span>${card.unknowns.map((key) => escapeHtml(key.replaceAll("_", " "))).join(", ") || "None"}</span></p>${card.marketableMoments.length ? `<p class="moment"><strong>Moment worth sharing</strong><span>“${escapeHtml(card.marketableMoments[0].quote)}”</span></p>` : ""}</div>
  </section>`;
}

function renderApprovedWorkflow(isApproved: boolean) {
  if (!isApproved) return "";
  return `<section class="workflow" aria-label="Guided demo controls">
    <div class="panel-head"><h2>Guided demo</h2><span>advance the placement conversation</span></div>
    <div class="demo-controls"><form method="post" action="/demo/sarah-question"><button>1 · Sarah asks about cats</button></form><form method="post" action="/demo/sarah-yes"><button>2 · Sarah says yes</button></form><form method="post" action="/demo/jill-pick"><button>3 · Jill picks Sarah</button></form><form method="post" action="/demo/replay"><button>4 · Replay foster week</button></form></div>
  </section>`;
}

export function renderDemoPage(snapshot: DemoPageSnapshot) {
  const isApproved = snapshot.pendingMatches === 0 && snapshot.approvedMatches > 0;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="3">
<title>Copper's Dream · claim list</title>
<link rel="preconnect" href="https://api.fontshare.com">
<link href="https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&amp;display=swap" rel="stylesheet">
<link href="https://api.fontshare.com/v2/css?f[]=general-sans@400,500,600,700&amp;f[]=jetbrains-mono@400,500&amp;display=swap" rel="stylesheet">
<style>
:root{--paper:#fcfcfc;--surface:#f8f8f4;--linen:#f1efe9;--line:#e5e3dc;--ink:#3f4739;--ink-soft:#5a564c;--mute:#8a8578;--faint:#a8a59a;--accent:#c16c33;--accent-fill:#fff0d3;--flag:#f2ad49;--flag-ink:#5a3c0e;--flag-row:#fbf3e8;--flag-line:#f0dcc0;--flag-text:#b57a2e;--ok:#65794f;--ok-fill:#f3f6ec;--ok-line:#dbe6c9;--font-sans:"General Sans",ui-sans-serif,system-ui,-apple-system,sans-serif;--font-serif:"Instrument Serif",Georgia,serif;--font-mono:"JetBrains Mono",ui-monospace,monospace;--cols:1.5fr 1fr 1.3fr 1.3fr 0.9fr 1fr 0.7fr}
*{box-sizing:border-box}html,body{margin:0}body{font-family:var(--font-sans);letter-spacing:-.01em;color:var(--ink);background:#efece4;-webkit-font-smoothing:antialiased;-moz-osx-font-smoothing:grayscale;display:flex;justify-content:center;padding:32px}.page{width:1440px;min-height:900px;background:var(--paper);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:0 12px 32px rgba(63,71,57,.1);display:flex;flex-direction:column}
.top{display:flex;align-items:center;justify-content:space-between;padding:26px 40px;border-bottom:1px solid var(--line)}.brand{display:flex;align-items:baseline;gap:14px}.brand .name{font-family:var(--font-serif);font-style:italic;font-size:30px}.brand .dot{color:var(--faint)}.brand .sub{font-size:16px;color:var(--mute);letter-spacing:0}.stats{display:flex;gap:14px}.strip{display:flex;align-items:center;gap:14px;background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:10px 18px}.stat{display:flex;flex-direction:column;align-items:center}.stat b{font-size:22px;font-weight:600}.stat small{font-size:11px;color:var(--faint);letter-spacing:.04em}.sep{width:1px;height:26px;background:var(--line)}.hero{display:flex;flex-direction:column;justify-content:center;background:var(--ink);border-radius:12px;padding:10px 22px}.hero .lbl{font-size:11px;color:#b0be8b;letter-spacing:.1em;text-transform:uppercase;font-weight:600}.hero .val{font-size:26px;font-weight:700;color:var(--paper);line-height:1.1}.hero .val span{font-size:16px;font-weight:500;color:#97a97c}
.body{flex:1;display:grid;grid-template-columns:minmax(0,1fr) 400px;min-height:0}.main{padding:24px 32px 28px;display:flex;flex-direction:column;gap:14px;min-width:0;min-height:0}.panel-head{display:flex;align-items:baseline;gap:12px}.panel-head h2{margin:0;font-size:20px;font-weight:600}.panel-head span{font-size:13px;color:var(--faint)}.colhead{display:grid;grid-template-columns:var(--cols);gap:12px;padding:0 12px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--faint);font-weight:600}.rows{display:flex;flex-direction:column;gap:6px}.row{display:grid;grid-template-columns:var(--cols);gap:12px;align-items:center;background:var(--surface);border:1px solid #eceae2;border-radius:10px;padding:11px 12px}.row.flag{background:var(--flag-row);border-color:var(--flag-line)}.row.placed{background:#f5f4ef;opacity:.55}.dog{display:flex;flex-direction:column;min-width:0}.dog b{font-size:15px;font-weight:600}.dog small{font-size:12px;color:var(--faint)}.dog small.warn{color:var(--flag-text)}.id{font-family:var(--font-mono);font-size:12px;color:var(--mute)}.size,.cell{font-size:13px}.size .g{color:var(--faint)}.hw{font-size:12px;color:var(--ok)}.muted{font-size:12px;color:var(--faint)}.score{font-size:15px;font-weight:700}.badge-deadline{justify-self:start;background:var(--accent-fill);color:var(--accent);font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px}.badge-hw{justify-self:start;background:var(--flag);color:var(--flag-ink);font-size:11px;font-weight:700;padding:3px 8px;border-radius:6px}.flagged{font-size:13px;font-weight:600;color:var(--flag-text)}.empty{padding:24px;border:1px dashed var(--line);border-radius:10px;color:var(--mute);font-size:13px}.empty code{color:var(--ink)}
.side{background:var(--linen);border-left:1px solid var(--line);padding:24px 28px;display:flex;flex-direction:column;gap:16px}.side-head{display:flex;flex-direction:column;gap:2px}.side-head h2{margin:0;font-size:18px;font-weight:600}.side-head span{font-size:13px;color:var(--faint)}.group{background:var(--paper);border:1px solid var(--line);border-radius:12px;padding:16px 18px;display:flex;flex-direction:column;gap:12px}.group-top{display:flex;align-items:center;justify-content:space-between}.group-top .t{font-size:13px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--mute)}.count{background:var(--ink);color:var(--paper);font-size:12px;font-weight:700;width:22px;height:22px;border-radius:999px;display:flex;align-items:center;justify-content:center}.items{display:flex;flex-direction:column;gap:8px}.item{display:flex;flex-direction:column}.item b{font-size:14px;font-weight:600}.item b span{font-weight:400;color:var(--faint)}.item small{font-size:12px;color:var(--mute)}.item.inline{flex-direction:row;align-items:center;gap:8px}.mini-hw{background:var(--flag);color:var(--flag-ink);font-size:10px;font-weight:700;padding:2px 6px;border-radius:5px}.spacer{flex:1}.approve{width:100%;display:block;text-align:center;background:var(--accent);color:#fff;border:0;border-radius:12px;padding:16px;font-family:inherit;font-size:16px;font-weight:600;letter-spacing:-.01em;cursor:pointer;box-shadow:0 4px 12px rgba(193,108,51,.25);transition-property:background-color,box-shadow,transform;transition-duration:150ms;transition-timing-function:ease-out}.approve:hover{background:#aa5d2d;box-shadow:0 5px 14px rgba(193,108,51,.32)}button:active{transform:scale(.96)}button:focus-visible,summary:focus-visible{outline:3px solid rgba(193,108,51,.32);outline-offset:3px}.approve.approved{background:var(--ok);cursor:default}.status{display:flex;align-items:center;gap:10px;padding:12px 14px;background:var(--ok-fill);border:1px solid var(--ok-line);border-radius:10px;margin-top:10px}.status .pulse{width:8px;height:8px;border-radius:999px;background:#7e9266;flex-shrink:0}.status span{font-size:13px;color:#4e6259}
.workflow{display:flex;flex-direction:column;gap:10px;margin-top:8px;padding-top:18px;border-top:1px solid var(--line)}.demo-controls{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:7px}.demo-controls form{min-width:0}.demo-controls button{width:100%;height:100%;border:1px solid var(--line);border-radius:9px;background:var(--paper);color:var(--ink);padding:9px;font-size:11px;font-weight:600;cursor:pointer;box-shadow:0 1px 2px rgba(63,71,57,.06);transition-property:background-color,box-shadow,transform;transition-duration:150ms;transition-timing-function:ease-out}.demo-controls button:hover{background:var(--linen);box-shadow:0 2px 4px rgba(63,71,57,.09)}.evidence-card,.activity{margin-top:8px;border:1px solid var(--line);border-radius:12px;background:var(--surface);padding:16px}.evidence-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}.evidence-heading h2{margin:2px 0;font-family:var(--font-serif);font-size:27px;font-weight:400}.evidence-heading p{margin:0;color:var(--mute);font-size:12px}.eyebrow{font-family:var(--font-sans)!important;font-size:10px!important;font-weight:600;text-transform:uppercase;letter-spacing:.08em}.verified-badge{background:var(--ok-fill);color:var(--ok);border:1px solid var(--ok-line);border-radius:7px;padding:5px 8px;font-size:10px;font-weight:700;text-transform:uppercase}.evidence-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:12px}.trait{border:1px solid var(--line);border-radius:9px;background:var(--paper);overflow:hidden}.trait summary{display:flex;justify-content:space-between;gap:8px;padding:10px;cursor:pointer;font-size:12px;font-weight:600;text-transform:capitalize;transition-property:background-color;transition-duration:120ms}.trait summary:hover{background:var(--linen)}.trait summary small{color:var(--mute);font-size:9px;text-transform:uppercase}.trait blockquote{margin:0 9px 9px;padding:9px;border-left:3px solid var(--ok-line);background:var(--surface);font-family:var(--font-serif);font-size:14px}.trait cite{display:block;margin-top:6px;color:var(--mute);font-family:var(--font-sans);font-size:9px;font-style:normal}.evidence-footer{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin-top:8px}.evidence-footer p{display:flex;flex-direction:column;gap:4px;margin:0;border:1px solid var(--line);border-radius:9px;background:var(--paper);padding:10px;color:var(--mute);font-size:11px}.evidence-footer strong{color:var(--ink);font-size:9px;text-transform:uppercase}.activity p{margin:0;padding:10px 0;border-bottom:1px solid var(--line);color:var(--ink-soft);font-size:12px}.activity p:last-child{border-bottom:0}.activity .red-flag{color:var(--flag-text);font-weight:600}
@media(max-width:900px){body{padding:16px}.page{width:100%;min-height:0}.top{align-items:flex-start;gap:20px;padding:22px 24px}.stats{gap:8px}.strip{gap:9px;padding:8px 12px}.body{grid-template-columns:1fr}.main{padding:22px 20px;overflow-x:auto}.colhead,.row{min-width:800px}.side{border-top:1px solid var(--line);border-left:0;padding:22px 24px}.demo-controls{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:600px){body{padding:0}.page{border:0;border-radius:0}.top{flex-direction:column}.brand .name{font-size:27px}.stats{width:100%;flex-direction:column}.strip{justify-content:center}.hero{padding:9px 14px}.hero .lbl{font-size:9px}.hero .val{font-size:22px}.main{padding-inline:14px}.side{padding-inline:18px}.demo-controls,.evidence-grid,.evidence-footer{grid-template-columns:1fr}}
@media(prefers-reduced-motion:reduce){button{transition-duration:0ms}button:active{transform:none}}
</style>
</head>
<body>
<main class="page">
  <header class="top">
    <div class="brand"><span class="name">Copper's Dream</span><span class="dot">·</span><span class="sub">AI coordinator</span></div>
    <div class="stats">
      <div class="strip"><div class="stat"><b>${snapshot.sourceMentions}</b><small>dogs</small></div><div class="sep"></div><div class="stat"><b>5</b><small>emails</small></div><div class="sep"></div><div class="stat"><b>1</b><small>ignored</small></div></div>
      <div class="hero" aria-label="Behavioral data present: ${snapshot.behavioralDataPresent} of ${snapshot.sourceMentions}"><span class="lbl">Behavioral data</span><span class="val">${snapshot.behavioralDataPresent} <span>of ${snapshot.sourceMentions}</span></span></div>
    </div>
  </header>
  <div class="body">
    <section class="main">
      <div class="panel-head"><h2>Claim list</h2><span>ranked · deadline dogs first</span></div>
      <div class="colhead"><span>Dog</span><span>Shelter ID</span><span>Size</span><span>Deadline</span><span>HW</span><span>Fosters</span><span>Score</span></div>
      <div class="rows">${renderClaimRows(snapshot)}</div>
      ${renderApprovedWorkflow(isApproved)}
      ${snapshot.dogCards.map(renderDogCard).join("")}
      ${snapshot.activity.length ? `<div class="panel-head"><h2>Coordinator activity</h2><span>latest 12 events</span></div><section class="activity">${snapshot.activity.slice(0, 12).map((message) => `<p class="${/red-flag page/i.test(message.body) ? "red-flag" : ""}">${escapeHtml(message.body)}</p>`).join("")}</section>` : ""}
    </section>
    <aside class="side">
      <div class="side-head"><h2>Unmatched</h2><span>nowhere to go this week · the recruiting brief</span></div>
      ${renderUnmatched(snapshot)}
      <div class="spacer"></div>
      <div>${isApproved ? `<div class="approve approved">Approved · outreach started</div>` : `<form method="post" action="/approve"><button class="approve" type="submit">Approve claim list</button></form>`}<div class="status"><span class="pulse"></span><span>Texting 3 fosters about Maisie and Beans…</span></div></div>
    </aside>
  </div>
</main>
</body>
</html>`;
}

export default defineChannel({
  routes: [
    GET("/", () => new Response(renderDemoPage(getDefaultStore().getDemoPageSnapshot()), {
      headers: { "content-type": "text/html; charset=utf-8" },
    })),
    GET("/demo", () => new Response(renderDemoPage(getDefaultStore().getDemoPageSnapshot()), {
      headers: { "content-type": "text/html; charset=utf-8" },
    })),
    POST("/approve", async () => {
      await approveAndStartDemoRound();
      return new Response(null, { status: 303, headers: { location: "/demo" } });
    }),
    POST("/demo/sarah-question", async () => {
      await simulateSarahQuestion();
      return new Response(null, { status: 303, headers: { location: "/demo" } });
    }),
    POST("/demo/sarah-yes", async () => {
      await simulateSarahYes();
      return new Response(null, { status: 303, headers: { location: "/demo" } });
    }),
    POST("/demo/jill-pick", async () => {
      await simulateJillPickSarah();
      return new Response(null, { status: 303, headers: { location: "/demo" } });
    }),
    POST("/demo/replay", async () => {
      await replayMaisie(bundledReplay as ReplayEntry[]);
      return new Response(null, { status: 303, headers: { location: "/demo" } });
    }),
  ],
});
