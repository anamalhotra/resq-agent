import { defineChannel, POST } from "eve/channels";

import {
  simulateJillPickSarah,
  simulateSarahQuestion,
  simulateSarahYes,
} from "../lib/demo-flow.ts";
import { runDemoReplay } from "../../scripts/replay.ts";

const backToDemo = () =>
  new Response(null, { status: 303, headers: { location: "/demo" } });

export default defineChannel({
  routes: [
    POST("/demo/sarah-question", async () => {
      await simulateSarahQuestion();
      return backToDemo();
    }),
    POST("/demo/sarah-yes", async () => {
      await simulateSarahYes();
      return backToDemo();
    }),
    POST("/demo/jill-pick", async () => {
      await simulateJillPickSarah();
      return backToDemo();
    }),
    POST("/demo/replay", async () => {
      await runDemoReplay();
      return backToDemo();
    }),
  ],
});
