# Resq Agent

Hackathon demo for Copper's Dream: shelter emails become a screened claim list, one approval starts personalized foster outreach, and the same conversation turns foster updates into a quote-backed dog card.

Built with Eve 0.44, AgentMail, Linq, TypeScript, and Node's built-in SQLite.

## Demo video

[Watch the Resq Agent demo](demo/demo.mov).

## Run the demo

```bash
npm install
npm run seed
npm run ingest
npm run dev
```

Open [http://127.0.0.1:2000/demo](http://127.0.0.1:2000/demo).

Use the on-screen actions in order: approve outreach, simulate Sarah's question, simulate her Saturday yes, let Jill pick Sarah, then replay the foster week. The replay can also be run with `npm run replay`.

The demo records messages locally by default. Set `DEMO_TRANSPORT=linq` only when you intend to send to the configured test phones. Provider secrets belong in `.env.local`; see `.env.example`.

## Verify

```bash
npm test
npm run build
```
