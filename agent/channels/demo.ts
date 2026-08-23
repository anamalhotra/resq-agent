import { defineChannel, GET, POST } from "eve/channels";

import { getDefaultStore } from "../lib/db.ts";
import {
  approveAndStartDemoRound,
  replayMaisie,
  simulateJillPickSarah,
  simulateSarahQuestion,
  simulateSarahYes,
  type ReplayEntry,
} from "../lib/demo-flow.ts";
import bundledReplay from "../../data/replay-maisie.json" with { type: "json" };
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
  return `<article class="dog-card ${row.dog.urgency === "deadline" ? "urgent" : ""}">
    <div class="dog-main">
      <div><h3>${escapeHtml(row.dog.name)}</h3><p class="dog-details">${escapeHtml(details)}</p></div>
      ${row.dog.deadline ? `<span class="deadline-badge">Due ${escapeHtml(row.dog.deadline)}</span>` : `<span class="score">${row.score}<small>match</small></span>`}
    </div>
    <p class="reasons">${row.reasons.map(escapeHtml).join(" · ")}</p>
    <p class="fosters"><strong>Targeted fosters:</strong> ${row.eligibleFosters.map(escapeHtml).join(", ")}</p>
  </article>`;
}

function renderDogCard(card: DogCard) {
  return `<section class="evidence-card"><div class="dog-main evidence-heading"><div><p class="eyebrow">Placed with ${escapeHtml(card.foster.name)}</p><h2>${escapeHtml(card.dog.name)}'s dog card</h2><p class="section-note">A living profile, built only from foster observations.</p></div><span class="verified-badge">Quote-backed</span></div>
    <section class="evidence-grid">${card.traits.map((trait) => `<details class="trait"><summary><span>${escapeHtml(trait.key.replaceAll("_", " "))}</span><small>${escapeHtml(trait.confidence)}</small></summary>${trait.observations.map((observation) => `<blockquote><span>“${escapeHtml(observation.quote)}”</span><cite>Foster check-in · ${escapeHtml(observation.observedAt.slice(0, 10))}</cite></blockquote>`).join("")}</details>`).join("")}</section>
    <div class="evidence-footer"><p><strong>Still unknown</strong><span>${card.unknowns.map((key) => escapeHtml(key.replaceAll("_", " "))).join(", ") || "None"}</span></p>
    ${card.marketableMoments.length ? `<p class="moment"><strong>Moment worth sharing</strong><span>“${escapeHtml(card.marketableMoments[0].quote)}”</span></p>` : ""}</div>
  </section>`;
}

export function renderDemoPage(snapshot: DemoPageSnapshot) {
  const isApproved = snapshot.pendingMatches === 0 && snapshot.approvedMatches > 0;
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="refresh" content="3">
<title>Resq Agent demo</title><style>
:root{color-scheme:light;font-family:ui-rounded,"Avenir Next",Avenir,"Segoe UI",system-ui,sans-serif;background:#f3efe5;color:#193127;--ink:#193127;--muted:#64736b;--paper:#fffdf8;--forest:#174b3b;--forest-dark:#10372c;--mint:#dcebe2;--line:#d9d4c7;--deadline:#d36a3c;--deadline-soft:#fff0e6;--danger:#a22c2c;--danger-soft:#fff0ed}*{box-sizing:border-box}body{margin:0;background:linear-gradient(90deg,transparent 0,transparent calc(50% - 1px),rgba(23,75,59,.025) 50%,transparent calc(50% + 1px)),#f3efe5}button,input,select,textarea{font:inherit}main{max-width:1180px;margin:auto;padding:26px 24px 72px}.masthead{display:flex;align-items:center;justify-content:space-between;padding-bottom:18px;border-bottom:1px solid rgba(25,49,39,.16)}.brand{display:flex;align-items:center;gap:11px;font-size:14px;font-weight:850;letter-spacing:.01em}.brand-mark{display:grid;place-items:center;width:32px;height:32px;border-radius:10px;background:var(--forest);color:white;box-shadow:0 1px 1px rgba(9,32,25,.18),0 5px 12px rgba(9,32,25,.14)}.brand-mark svg{width:18px;height:18px}.rescue-name{color:var(--muted);font-weight:650}.live{display:flex;align-items:center;gap:7px;color:#466156;font-size:12px;font-weight:750}.live::before{content:"";width:7px;height:7px;border-radius:50%;background:#4e9b70;box-shadow:0 0 0 3px rgba(78,155,112,.14)}.hero{display:grid;grid-template-columns:minmax(0,1.45fr) minmax(290px,.55fr);gap:28px;align-items:end;padding:48px 0 28px}.eyebrow{margin:0;color:#547065;font-weight:800;text-transform:uppercase;letter-spacing:.14em;font-size:11px}h1{max-width:760px;font-family:Georgia,"Times New Roman",serif;font-size:clamp(42px,6vw,72px);font-weight:600;letter-spacing:-.04em;line-height:.92;margin:11px 0 15px}h1 em{color:var(--forest);font-style:normal}.lede{max-width:640px;margin:0;color:var(--muted);font-size:17px;line-height:1.55}.approval-box{display:flex;justify-content:flex-end;align-items:center}.approval-box form{width:100%;max-width:330px}.primary-button,button{width:100%;border:0;border-radius:13px;background:var(--forest);color:#fff;font-size:15px;font-weight:850;line-height:1.15;padding:15px 18px;cursor:pointer;box-shadow:0 1px 1px rgba(8,31,24,.25),0 7px 16px rgba(13,55,42,.16);transition-property:background-color,box-shadow,transform;transition-duration:140ms;transition-timing-function:ease-out}.primary-button:hover,button:hover{background:var(--forest-dark);box-shadow:0 1px 1px rgba(8,31,24,.24),0 9px 20px rgba(13,55,42,.2)}.primary-button:active,button:active{transform:scale(.96)}button:focus-visible,summary:focus-visible{outline:3px solid rgba(211,106,60,.34);outline-offset:3px}.approved{display:flex;align-items:center;gap:9px;width:100%;max-width:330px;border:1px solid #b9d7c6;border-radius:14px;background:#edf7f0;color:var(--forest);padding:14px 16px;font-weight:850;box-shadow:0 1px 1px rgba(8,31,24,.06)}.approved::before{content:"✓";display:grid;place-items:center;width:24px;height:24px;border-radius:8px;background:var(--forest);color:#fff;font-size:13px}.demo-controls{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin:0 0 22px;padding:8px;border:1px solid rgba(25,49,39,.13);border-radius:20px;background:rgba(255,253,248,.66)}.demo-controls button{min-height:46px;border:1px solid rgba(25,49,39,.13);border-radius:12px;background:var(--paper);color:var(--ink);font-size:13px;padding:10px 12px;box-shadow:0 1px 2px rgba(25,49,39,.07);transition-property:background-color,border-color,transform;transition-duration:140ms}.demo-controls button:hover{background:#f6f2e9;border-color:rgba(25,49,39,.25);box-shadow:0 1px 2px rgba(25,49,39,.07)}.stats{display:grid;grid-template-columns:1.35fr .65fr .65fr;gap:12px;margin:0 0 42px}.stat{min-height:132px;background:var(--paper);border:1px solid rgba(25,49,39,.11);border-radius:18px;padding:18px;box-shadow:0 1px 2px rgba(25,49,39,.05),0 10px 24px rgba(25,49,39,.045)}.stat strong{display:block;margin-bottom:5px;font-family:Georgia,"Times New Roman",serif;font-size:32px;font-weight:600;letter-spacing:-.025em;line-height:1}.stat span{color:var(--muted);font-size:13px;line-height:1.35}.stat.behavior{position:relative;overflow:hidden;display:grid;grid-template-columns:auto 1fr;gap:18px;align-items:center;background:var(--forest);color:#fff;border:0;border-radius:24px;padding:22px;box-shadow:0 2px 3px rgba(7,31,24,.16),0 16px 32px rgba(7,31,24,.15)}.stat.behavior::after{content:"";position:absolute;right:-22px;bottom:-44px;width:135px;height:135px;border:22px solid rgba(255,255,255,.055);border-radius:50%}.stat.behavior strong{font-family:ui-rounded,"Avenir Next",Avenir,"Segoe UI",system-ui;font-size:clamp(44px,6vw,68px);font-weight:850;letter-spacing:-.06em}.stat.behavior span{max-width:180px;color:#d9e7df;font-size:14px}.stat.behavior span b{display:block;margin-bottom:3px;color:#fff;font-size:16px}.section-heading{display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin:0 0 13px;padding-top:8px}.section-heading h2,.evidence-heading h2{margin:0;font-family:Georgia,"Times New Roman",serif;font-size:29px;font-weight:600;letter-spacing:-.025em}.count{color:var(--muted);font-size:12px;font-weight:750;text-transform:uppercase;letter-spacing:.08em}.list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:38px}.dog-card,.empty,.status-card,.activity,.evidence-card{background:var(--paper);border:1px solid rgba(25,49,39,.13);border-radius:18px;box-shadow:0 1px 2px rgba(25,49,39,.04),0 7px 18px rgba(25,49,39,.035)}.dog-card{position:relative;min-width:0;padding:17px 18px 16px;overflow:hidden}.dog-card.urgent{border-color:rgba(211,106,60,.38);background:linear-gradient(90deg,var(--deadline-soft),var(--paper) 42%)}.dog-card.urgent::before{content:"";position:absolute;inset:0 auto 0 0;width:4px;background:var(--deadline)}.dog-main{display:flex;justify-content:space-between;gap:14px;align-items:flex-start}.dog-card h3,.status-card h3{margin:0;font-size:21px;line-height:1.1;letter-spacing:-.015em}.dog-details{margin:5px 0 0;color:var(--muted);font-size:13px}.deadline-badge{flex:0 0 auto;border:1px solid rgba(211,106,60,.25);border-radius:9px;background:#fff9f3;color:#9b451f;padding:7px 9px;font-size:11px;font-weight:850;text-transform:uppercase;letter-spacing:.035em}.score{display:grid;place-items:center;min-width:44px;color:var(--forest);font-size:19px;font-weight:900;line-height:1}.score small{margin-top:4px;color:var(--muted);font-size:8px;font-weight:800;text-transform:uppercase;letter-spacing:.09em}.reasons{min-height:38px;margin:13px 0 11px;color:#43594f;font-size:13px;line-height:1.45}.fosters{margin:0;padding-top:11px;border-top:1px solid rgba(25,49,39,.11);color:var(--muted);font-size:12px}.fosters strong{color:var(--ink)}.empty{grid-column:1/-1;padding:22px;color:var(--muted)}.empty code{color:var(--forest);font-weight:750}.status-card{padding:16px 18px}.status-card .dog-main{align-items:center}.status-card p{margin:8px 0 0;color:var(--muted);font-size:13px;line-height:1.45}.status-card.blocked{background:var(--danger-soft);border-color:rgba(162,44,44,.2)}.status-card.blocked .status-label{color:var(--danger)}.status-card.placed{opacity:.68}.status-label{font-size:11px;font-weight:850;text-transform:uppercase;letter-spacing:.07em}.evidence-card{margin:44px 0 38px;padding:22px;border-radius:26px;box-shadow:0 2px 3px rgba(25,49,39,.06),0 16px 32px rgba(25,49,39,.07)}.evidence-heading{align-items:center;margin-bottom:18px}.section-note{margin:7px 0 0;color:var(--muted);font-size:13px}.verified-badge{flex:0 0 auto;border:1px solid #b9d7c6;border-radius:10px;background:#edf7f0;color:var(--forest);padding:8px 10px;font-size:11px;font-weight:850;text-transform:uppercase;letter-spacing:.045em}.evidence-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.trait{border:1px solid rgba(25,49,39,.13);border-radius:14px;background:#f9f6ee;overflow:hidden}.trait summary{display:flex;justify-content:space-between;gap:12px;padding:12px 13px;cursor:pointer;list-style:none;font-size:13px;font-weight:800;text-transform:capitalize;transition-property:background-color,color;transition-duration:120ms}.trait summary::-webkit-details-marker{display:none}.trait summary::before{content:"+";color:var(--forest);font-size:16px;line-height:.9}.trait[open] summary::before{content:"−"}.trait summary:hover{background:#f0ece2}.trait summary small{color:var(--muted);font-size:10px;text-transform:uppercase;letter-spacing:.06em}.trait blockquote{margin:0 12px 12px;padding:12px;border-left:3px solid #91b5a0;border-radius:0 9px 9px 0;background:var(--paper);color:#354c42;font-family:Georgia,"Times New Roman",serif;font-size:14px;line-height:1.45}.trait cite{display:block;margin-top:7px;color:var(--muted);font-family:ui-rounded,"Avenir Next",Avenir,"Segoe UI",system-ui;font-size:10px;font-style:normal;text-transform:uppercase;letter-spacing:.04em}.evidence-footer{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px;margin-top:9px}.evidence-footer p{display:flex;flex-direction:column;gap:5px;margin:0;border:1px solid rgba(25,49,39,.11);border-radius:12px;padding:12px 13px;color:var(--muted);font-size:12px}.evidence-footer strong{color:var(--ink);font-size:10px;text-transform:uppercase;letter-spacing:.07em}.evidence-footer .moment{background:#fff7e7}.activity{padding:4px 18px}.activity p{margin:0;padding:13px 0;border-bottom:1px solid rgba(25,49,39,.1);color:#43594f;font-size:13px;line-height:1.45}.activity p:last-child{border-bottom:0}.activity .red-flag{color:var(--danger);font-weight:850}.footer{display:flex;justify-content:space-between;gap:16px;margin-top:42px;padding-top:17px;border-top:1px solid rgba(25,49,39,.16);color:var(--muted);font-size:11px}.footer strong{color:var(--forest)}@media(max-width:760px){main{padding:18px 16px 48px}.masthead{padding-bottom:14px}.rescue-name{display:none}.hero{grid-template-columns:1fr;gap:22px;padding:35px 0 24px}.approval-box{justify-content:flex-start}.approval-box form,.approved{max-width:none}h1{font-size:44px}.stats{grid-template-columns:1fr 1fr}.stat.behavior{grid-column:1/-1;min-height:126px}.demo-controls{grid-template-columns:1fr 1fr}.list,.evidence-grid,.evidence-footer{grid-template-columns:1fr}.evidence-card{padding:16px;border-radius:24px}.evidence-heading{align-items:flex-start}.verified-badge{font-size:9px}.footer{flex-direction:column;gap:4px}}@media(max-width:420px){.stats{grid-template-columns:1fr}.stat.behavior{grid-column:auto}.demo-controls{grid-template-columns:1fr}.dog-main{gap:9px}.section-heading{align-items:flex-end}.live{font-size:10px}}@media(prefers-reduced-motion:reduce){button,.trait summary{transition-duration:0ms}button:active{transform:none}}
:root{--blocked:#866331;--blocked-soft:#f8f0e2}body{background:#f3efe5}.dog-card.urgent{background:var(--deadline-soft)}.status-card.blocked{background:var(--blocked-soft);border-color:rgba(134,99,49,.22)}.status-card.blocked .status-label{color:var(--blocked)}
</style></head><body><main>
<header class="masthead"><div class="brand"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 11V8.5a4 4 0 0 1 8 0V11"/><path d="M5.5 10.5c-2 1-2 4 .2 5.2 1.5.9 2.8 2.1 3.7 3.5.6.9 1.5 1.3 2.6 1.3s2-.4 2.6-1.3c.9-1.4 2.2-2.6 3.7-3.5 2.2-1.2 2.2-4.2.2-5.2"/></svg></span><span>Resq Agent</span><span class="rescue-name">for Copper's Dream</span></div><div class="live">Coordinator workspace</div></header>
<section class="hero"><div><p class="eyebrow">Today’s intake · five shelter broadcasts</p><h1>Every urgent dog,<br><em>one clear decision.</em></h1><p class="lede">Resq turns duplicate shelter emails into a claim-ready list, then learns what makes each dog adoptable from real foster check-ins.</p></div><div class="approval-box">
${isApproved ? `<div class="approved">Approved · outreach started</div>` : `<form method="post" action="/approve"><button class="primary-button" type="submit">Approve &amp; text 3 fosters</button></form>`}</div></section>
${isApproved ? `<section class="demo-controls" aria-label="Guided demo controls"><form method="post" action="/demo/sarah-question"><button>1 · Sarah asks about cats</button></form><form method="post" action="/demo/sarah-yes"><button>2 · Sarah says yes</button></form><form method="post" action="/demo/jill-pick"><button>3 · Jill picks Sarah</button></form><form method="post" action="/demo/replay"><button>4 · Replay foster week</button></form></section>` : ""}
<section class="stats" aria-label="Intake summary"><div class="stat behavior" aria-label="Behavioral data present: ${snapshot.behavioralDataPresent} of ${snapshot.sourceMentions}"><strong>${snapshot.behavioralDataPresent}/${snapshot.sourceMentions}</strong><span><b>Behavior data received</b>The blind spot Resq closes during foster care.</span></div><div class="stat" aria-label="${snapshot.sourceMentions} source dog mentions"><strong>${snapshot.sourceMentions}</strong><span>source dog mentions<br>across five broadcasts</span></div><div class="stat"><strong>${snapshot.canonicalDogs}</strong><span>unique dogs<br>after re-blast dedupe</span></div></section>
<div class="section-heading"><h2>Claim-ready dogs</h2><span class="count">${snapshot.claimable.length} ready to review</span></div><section class="list">${snapshot.claimable.map(dogRow).join("") || `<div class="empty">Run <code>npm run seed &amp;&amp; npm run ingest</code> to load the demo.</div>`}</section>
<div class="section-heading"><h2>Blocked with reasons</h2><span class="count">Human review protected</span></div><section class="list">${snapshot.blocked.map((row) => `<article class="status-card blocked"><div class="dog-main"><h3>${escapeHtml(row.dog.name)}</h3><strong class="status-label">Blocked</strong></div><p>${row.reasons.map(escapeHtml).join(" · ")}</p></article>`).join("")}</section>
<div class="section-heading"><h2>Shelter status updates</h2><span class="count">Automatically reconciled</span></div><section class="list">${snapshot.placed.map((row) => `<article class="status-card placed"><h3>${escapeHtml(row.dog.name)}</h3><p>Placed by shelter — removed from claim list.</p></article>`).join("")}</section>
${snapshot.dogCards.map(renderDogCard).join("")}
${snapshot.activity.length ? `<div class="section-heading"><h2>Coordinator activity</h2><span class="count">Latest 12 events</span></div><section class="activity">${snapshot.activity.slice(0, 12).map((message) => `<p class="${/red-flag page/i.test(message.body) ? "red-flag" : ""}">${escapeHtml(message.body)}</p>`).join("")}</section>` : ""}
<footer class="footer"><span><strong>Resq Agent</strong> · Rescue coordination without the spreadsheet scramble.</span><span>Live demo · refreshes every 3 seconds</span></footer>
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
