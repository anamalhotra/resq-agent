import { defineAgent } from "eve";

export default defineAgent({
  model: "anthropic/claude-sonnet-5",
  description: "Matches canonical dogs to the seeded foster network with legible reasons.",
});
