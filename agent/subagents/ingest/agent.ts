import { defineAgent } from "eve";

export default defineAgent({
  model: "anthropic/claude-sonnet-5",
  description: "Extracts shelter broadcast emails into the shared Dog contract.",
});
