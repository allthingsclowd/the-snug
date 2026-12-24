/** Typed messages, to the whole group or to one person in it. Not locked end to end yet: that comes in Stage 4. */
import { QUICK_REPLIES, cleanText } from '@snug/messages';
import type { Message, QuickReplyId } from '@snug/messages';
import { badRequest, notFound } from './errors.ts';
import { key } from './model.ts';
import type { GroupInfo } from './model.ts';
import { requireMember } from './people.ts';
import type { Who } from './people.ts';
import type { Ports } from './ports.ts';
import { Batch } from './repo.ts';

const PAGE = 50;

/** Sortable key: time first, so a query by prefix comes back in order. */
const msgKey = (at: number, id: string): string => `MSG#${String(at).padStart(15, '0')}#${id}`;

function threadOf(groupId: string, me: string, to: string | null): { pk: string; read: string } {
  return to === null
    ? { pk: key.group(groupId), read: `READ#group:${groupId}` }
    : { pk: key.pair(groupId, me, to), read: `READ#pair:${groupId}:${to}` };
}

export async function send(ports: Ports, who: Who | null, groupId: string, raw: unknown): Promise<Message> {
  const { group, me } = await requireMember(ports, who, groupId);
  const given = (raw && typeof raw === 'object' ? raw : {}) as { to?: unknown; text?: unknown; quick?: unknown };
  const to = given.to === undefined || given.to === null ? null : String(given.to);
  if (to !== null && !group.body.members.some((m) => m.memberId === to && m.status === 'active' && m.memberId !== me.memberId)) throw notFound();
  let text: string;
  let quick: QuickReplyId | undefined;
  if (given.quick !== undefined) {
    const reply = QUICK_REPLIES.find((q) => q.id === given.quick);
    if (!reply) throw badRequest('Unknown reply');
    text = reply.text;
    quick = reply.id;
  } else {
    const cleaned = cleanText(given.text);
    if (!cleaned.ok) throw badRequest(cleaned.reason);
    text = cleaned.text;
  }
  const message: Message = { id: ports.ids.id(), at: ports.clock.now(), from: me.memberId, to, text, ...(quick ? { quick } : {}) };
  const thread = threadOf(groupId, me.memberId, to);
  await new Batch().put(null, thread.pk, msgKey(message.at, message.id), message).commit(ports.store);
  deliver(ports, group.body, message);
  return message;
}

/** The dealer's own posts, such as results. Always marked as the dealer. */
export async function dealerSays(ports: Ports, group: GroupInfo, text: string): Promise<void> {
  const message: Message = { id: ports.ids.id(), at: ports.clock.now(), from: 'dealer', to: null, text, dealer: true };
  await new Batch().put(null, key.group(group.id), msgKey(message.at, message.id), message).commit(ports.store);
  deliver(ports, group, message);
}

function deliver(ports: Ports, group: GroupInfo, message: Message): void {
  for (const m of group.members) {
    if (m.status !== 'active') continue;
    if (message.to !== null && m.memberId !== message.to && m.memberId !== message.from) continue;
    ports.live.send(m.personId, { t: 'message', groupId: group.id, message });
  }
}

export async function history(ports: Ports, who: Who | null, groupId: string, withMember: string | null, before: string | null) {
  const { group, me } = await requireMember(ports, who, groupId);
  if (withMember !== null && !group.body.members.some((m) => m.memberId === withMember && m.memberId !== me.memberId)) throw notFound();
  const thread = threadOf(groupId, me.memberId, withMember);
  const opts = { limit: PAGE, reverse: true, ...(before && /^MSG#\d{15}#[\w-]+$/.test(before) ? { before } : {}) };
  const items = await ports.store.query<Message>(thread.pk, 'MSG#', opts);
  const messages = items.map((i) => i.body).reverse();
  return { messages, more: items.length === PAGE ? items[items.length - 1]!.sk : null };
}

export async function markRead(ports: Ports, who: Who | null, groupId: string, withMember: string | null) {
  const { group, me } = await requireMember(ports, who, groupId);
  if (withMember !== null && !group.body.members.some((m) => m.memberId === withMember && m.status === 'active' && m.memberId !== me.memberId)) throw notFound();
  const thread = threadOf(groupId, me.memberId, withMember);
  const item = await ports.store.get(key.person(me.personId), thread.read);
  await new Batch().put(item, key.person(me.personId), thread.read, { at: ports.clock.now() }).commit(ports.store).catch(() => undefined);
  return { ok: true };
}
