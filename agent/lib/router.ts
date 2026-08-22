import { getDefaultStore, type DemoStore } from "./db.ts";
import { sendText as defaultSendText, type SendText } from "./linq.ts";
import type { Foster, Placement, Thread } from "./types.ts";

export interface InboundText {
  from: string;
  body: string;
  chatId?: string;
}

export interface RouteContext {
  messageId: number;
  message: InboundText;
  foster: Foster | null;
  thread: Thread | null;
  placement: Placement | null;
}

export interface RouteHandlers {
  handleJill(context: RouteContext): Promise<unknown>;
  handleFosterLoop(context: RouteContext): Promise<unknown>;
  handleOutreach(context: RouteContext): Promise<unknown>;
}

export type InboundRoute = "jill" | "foster_loop" | "outreach" | "unknown";

export interface RouterDependencies {
  store?: DemoStore;
  jillPhone?: string;
  sendText?: SendText;
  handlers?: RouteHandlers;
}

const passItOnReply =
  "Hi — I'm the AI coordinator. I work with Jill at Copper's Dream, and I'll pass your message on to her.";

function normalizePhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  return digits ? `+${digits}` : phone.trim();
}

export const stubRouteHandlers: RouteHandlers = {
  async handleJill({ message }) {
    console.info("Jill handler stub", { from: message.from });
  },
  async handleFosterLoop({ foster, message }) {
    console.info("Foster-loop handler stub", { foster: foster?.key, from: message.from });
  },
  async handleOutreach({ foster, message }) {
    console.info("Outreach handler stub", { foster: foster?.key, from: message.from });
  },
};

export async function routeInbound(
  inbound: InboundText,
  dependencies: RouterDependencies = {},
): Promise<{ route: InboundRoute; messageId: number }> {
  const store = dependencies.store ?? getDefaultStore();
  const handlers = dependencies.handlers ?? stubRouteHandlers;
  const sendText = dependencies.sendText ?? defaultSendText;
  const from = normalizePhone(inbound.from);
  const jillPhone = dependencies.jillPhone ?? process.env.JILL_PHONE;
  const foster = store.getFosterByPhone(from);
  const placement = foster ? store.getActivePlacement(foster.id) : null;
  const outreachThread = foster ? store.getOpenOutreachThread(foster.id) : null;
  const thread = placement
    ? store.getThreadById(placement.threadId)
    : outreachThread;
  const message = { ...inbound, from };
  const messageId = store.recordMessage({
    threadId: thread?.id,
    fosterId: foster?.id,
    channel: "linq",
    direction: "inbound",
    fromAddress: from,
    body: inbound.body,
    providerMessageId: inbound.chatId,
    status: "received",
  });
  const context: RouteContext = { messageId, message, foster, thread, placement };

  if (jillPhone && from === normalizePhone(jillPhone)) {
    await handlers.handleJill(context);
    return { route: "jill", messageId };
  }

  if (foster && placement) {
    await handlers.handleFosterLoop(context);
    return { route: "foster_loop", messageId };
  }

  if (foster && outreachThread) {
    await handlers.handleOutreach(context);
    return { route: "outreach", messageId };
  }

  await sendText(from, passItOnReply, `unknown:${messageId}`);
  return { route: "unknown", messageId };
}
