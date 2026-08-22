import { defineChannel, GET, POST } from "eve/channels";

import { getDefaultStore } from "../lib/db.ts";
import { approveAndStartDemoRound } from "../lib/demo-flow.ts";
import type { ClaimListDog, DemoPageSnapshot, DogCard } from "../lib/types.ts";

function escapeHtml(value: unknown) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function dogRow(row: ClaimListDog) {
  const details = [row.dog.breedGuess, row.dog.ageBand, row.dog.weightLb && `${row.dog.weightLb} lb`]
    .filter(Boolean)
    .join(" · ");
  return `<article class="dog ${row.dog.urgency === "deadline" ? "urgent" : ""}">
    <div class="dog-main">
      <div><h3>${escapeHtml(row.dog.name)}</h3><p>${escapeHtml(details)}</p></div>
      ${row.dog.deadline ? `<span class="badge">Deadline ${escapeHtml(row.dog.deadline)}</span>` : `<span class="score">Score ${row.score}</span>`}
    </div>
    <p class="reasons">${row.reasons.map(escapeHtml).join(" · ")}</p>
    <p class="fosters"><strong>Targeted fosters:</strong> ${row.eligibleFosters.map(escapeHtml).join(", ")}</p>
  </article>`;
}

function renderDogCard(card: DogCard) {
  return `<section class="dog"><div class="dog-main"><div><p class="eyebrow">Placed with ${escapeHtml(card.foster.name)}</p><h2>${escapeHtml(card.dog.name)}'s dog card</h2></div><span class="approved">Quote-backed</span></div>
    <section class="list">${card.traits.map((trait) => `<details class="dog"><summary><strong>${escapeHtml(trait.key.replaceAll("_", " "))}</strong> · ${escapeHtml(trait.confidence)}</summary>${trait.observations.map((observation) => `<blockquote>“${escapeHtml(observation.quote)}”<br><small>${escapeHtml(observation.observedAt.slice(0, 10))}</small></blockquote>`).join("")}</details>`).join("")}</section>
    <p><strong>Still unknown:</strong> ${card.unknowns.map((key) => escapeHtml(key.replaceAll("_", " "))).join(", ") || "None"}</p>
    ${card.marketableMoments.length ? `<p><strong>Moment worth sharing:</strong> “${escapeHtml(card.marketableMoments[0].quote)}”</p>` : ""}
  </section>`;
}

export function renderDemoPage(snapshot: DemoPageSnapshot) {
  const isApproved = snapshot.pendingMatches === 0 && snapshot.approvedMatches > 0;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3">
<title>Resq Agent demo</title><style>
:root{color-scheme:light;font-family:Inter,ui-sans-serif,system-ui;background:#f5f1e8;color:#16251d}*{box-sizing:border-box}body{margin:0}main{max-width:1100px;margin:auto;padding:32px 20px 56px}.top{display:flex;justify-content:space-between;gap:20px;align-items:end}.eyebrow{color:#55705f;font-weight:700;text-transform:uppercase;letter-spacing:.12em;font-size:12px}h1{font-size:clamp(32px,6vw,58px);line-height:.95;margin:8px 0}h2{margin:32px 0 12px}.stats{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin:24px 0}.stat,.dog,.empty{background:#fff;border:1px solid #ddd6c8;border-radius:16px;padding:16px;box-shadow:0 5px 18px #16251d0c}.stat strong{font-size:26px;display:block}.list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.dog-main{display:flex;justify-content:space-between;gap:12px}.dog h3{margin:0;font-size:22px}.dog p{margin:6px 0;color:#526058}.urgent{border-left:5px solid #e56b4b}.badge{background:#fee4db;color:#9b3218;padding:7px 10px;border-radius:99px;font-weight:800;height:max-content}.score{font-weight:800}.reasons{font-size:14px}.fosters{font-size:14px}.blocked{background:#fff2ef}.placed{opacity:.72}button{border:0;border-radius:12px;background:#116149;color:#fff;font-size:17px;font-weight:800;padding:14px 20px;cursor:pointer}.approved{background:#d9eee5;color:#116149;border-radius:12px;padding:14px 18px;font-weight:800}@media(max-width:720px){.stats,.list{grid-template-columns:1fr}.top{align-items:start;flex-direction:column}}
</style></head><body><main>
<section class="top"><div><div class="eyebrow">Copper's Dream · Resq Agent</div><h1>Today’s claim list</h1><p>Five shelter broadcasts distilled into one review.</p></div>
${isApproved ? `<div class="approved">✓ Approved · outreach started</div>` : `<form method="post" action="/approve"><button type="submit">Approve &amp; text 3 fosters</button></form>`}</section>
${isApproved ? `<section style="display:flex;flex-wrap:wrap;gap:8px;margin:22px 0"><form method="post" action="/demo/sarah-question"><button>1 · Sarah asks about cats</button></form><form method="post" action="/demo/sarah-yes"><button>2 · Sarah says yes</button></form><form method="post" action="/demo/jill-pick"><button>3 · Jill picks Sarah</button></form><form method="post" action="/demo/replay"><button>4 · Replay foster week</button></form></section>` : ""}
<section class="stats"><div class="stat"><strong>${snapshot.sourceMentions} source dog mentions</strong>across five broadcasts</div><div class="stat"><strong>${snapshot.canonicalDogs} canonical unique dogs</strong>after re-blast dedupe</div><div class="stat"><strong>${snapshot.behavioralDataPresent} of ${snapshot.sourceMentions}</strong>Behavioral data present: ${snapshot.behavioralDataPresent} of ${snapshot.sourceMentions}</div></section>
<h2>Claim-ready dogs</h2><section class="list">${snapshot.claimable.map(dogRow).join("") || `<div class="empty">Run <code>npm run seed &amp;&amp; npm run ingest</code> to load the demo.</div>`}</section>
<h2>Blocked with reasons</h2><section class="list">${snapshot.blocked.map((row) => `<article class="dog blocked"><div class="dog-main"><h3>${escapeHtml(row.dog.name)}</h3><strong>Blocked</strong></div><p>${row.reasons.map(escapeHtml).join(" · ")}</p></article>`).join("")}</section>
<h2>Shelter status updates</h2><section class="list">${snapshot.placed.map((row) => `<article class="dog placed"><h3>${escapeHtml(row.dog.name)}</h3><p>Placed by shelter — removed from claim list.</p></article>`).join("")}</section>
${snapshot.dogCards.map(renderDogCard).join("")}
${snapshot.activity.length ? `<h2>Coordinator activity</h2><section class="dog">${snapshot.activity.slice(0, 12).map((message) => `<p style="${/red-flag page/i.test(message.body) ? "color:#a52f16;font-weight:800" : ""}">${escapeHtml(message.body)}</p>`).join("")}</section>` : ""}
</main></body></html>`;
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
  ],
});
