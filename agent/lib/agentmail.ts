import { AgentMailClient } from "agentmail";

export interface JillSummary {
  subject: string;
  text: string;
  idempotencyKey?: string;
}

interface AgentMailSummaryOptions {
  env?: Record<string, string | undefined>;
  client?: Pick<AgentMailClient, "inboxes">;
}

export function createJillSummarySender(options: AgentMailSummaryOptions = {}) {
  const env = options.env ?? process.env;

  return async (summary: JillSummary) => {
    const apiKey = env.AGENTMAIL_API_KEY;
    const inboxId = env.AGENTMAIL_INBOX_ID;
    const jillEmail = env.JILL_EMAIL;
    const missing = [
      !apiKey && "AGENTMAIL_API_KEY",
      !inboxId && "AGENTMAIL_INBOX_ID",
      !jillEmail && "JILL_EMAIL",
    ].filter(Boolean);
    if (missing.length) {
      throw new Error(`Missing AgentMail configuration: ${missing.join(", ")}`);
    }

    const client = options.client ?? new AgentMailClient({ apiKey });
    const idempotencyKey = summary.idempotencyKey?.replace(/[^A-Za-z0-9._~-]/g, "-");
    return client.inboxes.messages.send(
      inboxId!,
      { to: [jillEmail!], subject: summary.subject, text: summary.text },
      idempotencyKey ? { idempotencyKey } : undefined,
    );
  };
}

export const sendJillSummary = (summary: JillSummary) => createJillSummarySender()(summary);
