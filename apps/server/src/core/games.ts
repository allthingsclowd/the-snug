/**
 * Games in a group. After each move the server loops: dealer due → deal; a computer's turn → think from that seat's
 * view, then play; stop when a person must act. Each step becomes a frame per seat: what that seat may see.
 */
import { GAMES, IllegalMove, cryptoRng, gameById, gameName } from '@snug/engine';
import type { BotLevel, Game, Rng, Seat } from '@snug/engine';
import { banter, hearsBanter, keepsClean, tableTone, wordsFor } from '@snug/dealer';
import { dealerSays } from './chat.ts';
import { HttpError, badRequest, notFound } from './errors.ts';
import { DAY, FINISHED_LIFE, QUIET_LIVE, QUIET_SLOW, key } from './model.ts';
import type { GameRecord, GameSummary, GroupInfo, Member, Pace, Profile, Recent, SeatInfo, Settings } from './model.ts';
import { notifyGroup, requireMember, needWho } from './people.ts';
import type { Who } from './people.ts';
import type { Item, Ports } from './ports.ts';
import { Batch, body, retrying } from './repo.ts';

/** What one seat sees after one step. */
export interface Frame {
  seq: number;
  at: number;
  view: unknown;
  /** Plain words, from this seat's side: "You won the trick". */
  facts: string[];
  /** A dealer line, if this person's dial lets them hear one. */
  line: string | null;
}

const RECENT = 120;
/** Slow games: the first reminder comes this long after it became someone's go, moved out of their night-time. */
export const FIRST_NUDGE = 4 * 3_600_000;
const MAX_STEPS = 2_000;

interface Step {
  seq: number;
  at: number;
  state: unknown;
  events: unknown[];
}

const rng: Rng = cryptoRng();

// ---------- Running the table ----------

/** Lets the dealer and computer players act until a person must. Returns every step taken. */
function advance(game: Game, rec: GameRecord, now: number, first: Step[] = []): Step[] {
  const steps = [...first];
  let state = steps.at(-1)?.state ?? rec.state;
  let seq = steps.at(-1)?.seq ?? rec.seq;
  for (let i = 0; i < MAX_STEPS && !game.isOver(state); i++) {
    let result: { state: unknown; events: unknown[] };
    if (game.dealerDue(state)) {
      result = game.dealerActs(state, rng);
    } else {
      const seat = game.toAct(state)[0];
      if (seat === undefined) break;
      const info = rec.seats[seat]!;
      if (!info.bot && !info.minded) break;
      // A computer player is given that seat's view, never the state.
      const move = game.think(game.view(state, seat), info.bot ?? 'gentle', rng);
      result = game.play(state, seat, move);
    }
    state = result.state;
    steps.push({ seq: ++seq, at: now, state, events: result.events });
  }
  return steps;
}

function namesOf(rec: GameRecord): (seat: Seat) => string {
  return (seat) => rec.seats[seat]?.name ?? 'Someone';
}

function seatOf(rec: GameRecord, memberId: string): Seat | null {
  const i = rec.seats.findIndex((s) => s.memberId === memberId);
  return i < 0 ? null : i;
}

/** The dealer line for a batch of steps, chosen once for the whole table. */
function lineFor(game: Game, steps: Step[], group: GroupInfo, people: Profile[]): string | null {
  const events = steps.flatMap((s) => s.events);
  const last = steps.at(-1);
  if (!last) return null;
  const tone = tableTone({ group: group.tone, kids: group.kids || keepsClean(wordsFor(game.id), game.view(last.state, null)), people: people.map((p) => p.settings.tone) });
  for (const moment of wordsFor(game.id).moments?.(events, game.view(last.state, null)) ?? []) {
    const line = banter(moment, tone, rng);
    if (line) return line;
  }
  return null;
}

function framesFor(game: Game, rec: GameRecord, steps: Step[], seat: Seat | null, line: string | null, hears: boolean): Frame[] {
  const names = namesOf(rec);
  return steps.map((s, i) => ({
    seq: s.seq,
    at: s.at,
    view: game.view(s.state, seat),
    facts: s.events.map((e) => wordsFor(game.id).fact(e, seat, names)).filter((f): f is string => f !== null),
    line: hears && i === steps.length - 1 ? line : null,
  }));
}

function summaryOf(game: Game, rec: GameRecord, lastStep: Step | null): GameSummary {
  const over = game.isOver(rec.state);
  const view = game.view(rec.state, null) as { winner: number | null; sides: Seat[][] };
  const names = namesOf(rec);
  const lastFact = lastStep
    ? [...lastStep.events].reverse().map((e) => wordsFor(game.id).fact(e, null, names)).find((f) => f !== null) ?? null
    : null;
  const winners = over && view.winner !== null ? (view.sides[view.winner] ?? []).map(names) : [];
  return {
    id: rec.id, gameId: rec.gameId, name: game.name, pace: rec.pace,
    seats: rec.seats.map((s) => ({ memberId: s.memberId, name: s.name, bot: s.bot !== null })),
    turn: game.toAct(rec.state).map((seat) => rec.seats[seat]).filter((s) => s && !s.bot && !s.minded && s.memberId).map((s) => s!.memberId!),
    over,
    // A game with a loser and no winner, such as Old Maid, ends on what the dealer said last.
    result: winners.length ? `${joinNames(winners)} won` : over ? lastFact?.replace(/\.$/, '') ?? null : null,
    last: lastFact,
    updatedAt: rec.updatedAt,
  };
}

const joinNames = (names: string[]): string =>
  names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;

async function peopleAt(ports: Ports, group: GroupInfo, rec: GameRecord): Promise<Map<string, { member: Member; profile: Profile }>> {
  const out = new Map<string, { member: Member; profile: Profile }>();
  for (const s of rec.seats) {
    const member = s.memberId ? group.members.find((m) => m.memberId === s.memberId) : undefined;
    if (!member) continue;
    const profile = await body<Profile>(ports.store, key.person(member.personId), 'PROFILE');
    if (profile) out.set(member.memberId, { member, profile });
  }
  return out;
}

/** Saves the game and its summary together, then sends each person their frames. Throws Clash if beaten to it. */
async function commit(ports: Ports, item: Item<GameRecord> | null, summaryItem: Item<GameSummary> | null, game: Game, rec: GameRecord, steps: Step[], group: GroupInfo) {
  const last = steps.at(-1) ?? null;
  const prevTurn = rec.seq;
  const next: GameRecord = { ...rec };
  if (last) {
    next.state = last.state;
    next.seq = last.seq;
    next.updatedAt = last.at;
  }
  const people = await peopleAt(ports, group, next);
  const line = steps.length ? lineFor(game, steps, group, [...people.values()].map((p) => p.profile)) : null;
  const added: Recent[] = steps.map((s, i) => ({ seq: s.seq, at: s.at, events: s.events, line: i === steps.length - 1 ? line : null }));
  next.recent = [...rec.recent, ...added].slice(-RECENT);
  const turnNow = game.toAct(next.state);
  const turnBefore = game.toAct(rec.state);
  if (turnNow.join() !== turnBefore.join() || next.seq !== prevTurn) next.turnSince = next.updatedAt;
  const summary = summaryOf(game, next, last);
  const expires = summary.over ? next.updatedAt + FINISHED_LIFE : null;

  await new Batch()
    .put(item, key.game(rec.id), 'STATE', next, expires)
    .put(summaryItem, key.group(group.id), `GAME#${rec.id}`, summary, expires)
    .commit(ports.store);

  if (steps.length) {
    for (const [memberId, { member, profile }] of people) {
      const seat = seatOf(next, memberId);
      ports.live.send(member.personId, { t: 'frames', gameId: rec.id, groupId: group.id, frames: framesFor(game, next, steps, seat, line, hearsBanter(profile.settings.dial)) });
    }
    notifyGroup(ports, group, group.id);
  }
  if (summary.over && !game.isOver(rec.state) && summary.result) await dealerSays(ports, group, `${gameName(game, group.kids)}: ${summary.result}.`);
  await planNudges(ports, game, next, group, people);
  return { next, line, people };
}

// ---------- Routes ----------

export async function startGame(ports: Ports, who: Who | null, groupId: string, raw: unknown) {
  const { group, me } = await requireMember(ports, who, groupId);
  const given = (raw && typeof raw === 'object' ? raw : {}) as { gameId?: unknown; seats?: unknown; pace?: unknown };
  const game = GAMES.find((g) => g.id === given.gameId);
  if (!game) throw badRequest('Pick a game');
  const pace: Pace = given.pace === 'slow' ? 'slow' : 'live';
  if (!Array.isArray(given.seats)) throw badRequest('Pick who is playing');
  const seen = new Set<string>();
  const now = ports.clock.now();
  const seats: SeatInfo[] = given.seats.map((s: unknown, i: number) => {
    if (s === 'gentle' || s === 'sharp') return { memberId: null, bot: s as BotLevel, name: `Computer ${i + 1}`, minded: false, lastActed: now };
    const m = group.body.members.find((x) => x.memberId === s && x.status === 'active');
    if (!m || seen.has(m.memberId)) throw badRequest('Pick each person once');
    seen.add(m.memberId);
    return { memberId: m.memberId, bot: null, name: m.name, minded: false, lastActed: now };
  });
  if (!seen.has(me.memberId) && seats.every((s) => s.bot)) throw badRequest('Pick at least one person');
  // People play people. The computer fills in only for someone playing on their own.
  if (seen.size >= 2 && seats.some((s) => s.bot)) throw badRequest('Computer players are for one person on their own');
  if (seats.length < game.players.min || seats.length > game.players.max) {
    throw badRequest(`${gameName(game, group.body.kids)} needs ${game.players.min} to ${game.players.max} players`);
  }
  renameComputers(seats);
  const id = ports.ids.id();
  const startStep = game.start({ players: seats.length, options: group.body.houseRules[game.id] ?? {} }, rng);
  const rec: GameRecord = {
    id, groupId, gameId: game.id, rulesVersion: game.rulesVersion, pace, seats, seq: 0, state: startStep.state, recent: [],
    createdAt: now, updatedAt: now, turnSince: now,
  };
  const steps = advance(game, rec, now, [{ seq: 1, at: now, state: startStep.state, events: startStep.events }]);
  await commit(ports, null, null, game, rec, steps, group.body);
  return { id };
}

/** Computers get friendly names that don't clash with anyone at the table. */
const COMPUTER_NAMES = ['Biddy', 'Seamus', 'Nora', 'Tadhg', 'Peig', 'Fionn', 'Maeve', 'Cormac', 'Brid', 'Oisin'];
function renameComputers(seats: SeatInfo[]): void {
  const taken = new Set(seats.filter((s) => !s.bot).map((s) => s.name.toLowerCase()));
  const free = COMPUTER_NAMES.filter((n) => !taken.has(n.toLowerCase()));
  let k = 0;
  for (const s of seats) if (s.bot) s.name = `${free[k++ % free.length]} (computer)`;
}

async function loadGame(ports: Ports, who: Who | null, gameId: string) {
  // First, so a stranger can't tell a real game from a made-up one.
  needWho(who);
  if (!/^[\w-]{1,64}$/.test(gameId)) throw notFound();
  const item = await ports.store.get<GameRecord>(key.game(gameId), 'STATE');
  if (!item) throw notFound();
  // Not in the group: the game doesn't exist.
  const { group, me } = await requireMember(ports, who, item.body.groupId);
  const summaryItem = await ports.store.get<GameSummary>(key.group(group.body.id), `GAME#${gameId}`);
  return { item, rec: item.body, group: group.body, me, game: gameById(item.body.gameId), summaryItem };
}

/** The table as one person sees it now, with what happened since they last looked. */
export async function getGame(ports: Ports, who: Who | null, gameId: string, since: number | null) {
  const { rec, me, game, group } = await loadGame(ports, who, gameId);
  return tableFor(ports, game, rec, group, me, since);
}

async function tableFor(ports: Ports, game: Game, rec: GameRecord, group: GroupInfo, me: Member, since: number | null) {
  const seat = seatOf(rec, me.memberId);
  const names = namesOf(rec);
  const profile = await body<Profile>(ports.store, key.person(me.personId), 'PROFILE');
  const hears = profile ? hearsBanter(profile.settings.dial) : false;
  const recent = rec.recent
    .filter((r) => since === null || r.seq > since)
    .map((r) => ({
      seq: r.seq,
      at: r.at,
      facts: r.events.map((e) => wordsFor(game.id).fact(e, seat, names)).filter((f): f is string => f !== null),
      line: hears ? r.line : null,
    }))
    .filter((r) => r.facts.length || r.line);
  const now = ports.clock.now();
  const quietFor = now - rec.turnSince;
  const waitingOn = game.toAct(rec.state).filter((s) => !rec.seats[s]!.bot && !rec.seats[s]!.minded);
  return {
    id: rec.id, groupId: group.id, gameId: rec.gameId, name: gameName(game, group.kids), pace: rec.pace, seq: rec.seq,
    you: seat,
    seats: rec.seats.map((s, i) => ({
      name: s.name, bot: s.bot !== null, minded: s.minded, memberId: s.memberId,
      // Others may ask the computer to mind this hand once the person has been quiet long enough.
      canMind: i !== seat && !s.bot && !s.minded && waitingOn.includes(i) && quietFor >= (rec.pace === 'live' ? QUIET_LIVE : QUIET_SLOW),
    })),
    view: game.view(rec.state, seat),
    recent,
    over: game.isOver(rec.state),
  };
}

export async function move(ports: Ports, who: Who | null, gameId: string, raw: unknown) {
  const given = (raw && typeof raw === 'object' ? raw : {}) as { seq?: unknown; move?: unknown };
  return retrying(async () => {
    // Membership first: someone outside the group learns nothing, not even that the request was malformed.
    const { item, rec, me, game, group, summaryItem } = await loadGame(ports, who, gameId);
    if (typeof given.seq !== 'number') throw badRequest('Missing step number');
    const seat = seatOf(rec, me.memberId);
    if (seat === null) throw new HttpError(409, 'You aren’t playing in this game');
    // A double tap, or a tap on an old screen: change nothing and send the table as it is now.
    if (given.seq !== rec.seq) return { stale: true, frames: [] as Frame[], table: await tableFor(ports, game, rec, group, me, given.seq as number) };
    if (rec.seats[seat]!.minded) throw new HttpError(409, 'The computer is minding your hand. Take it back first.');
    if (!game.toAct(rec.state).includes(seat)) throw new HttpError(409, 'It isn’t your go');
    let first;
    try {
      first = game.play(rec.state, seat, given.move);
    } catch (error) {
      if (error instanceof IllegalMove) throw badRequest('That move isn’t allowed just now');
      throw error;
    }
    const now = ports.clock.now();
    const seats = rec.seats.map((s, i) => (i === seat ? { ...s, lastActed: now } : s));
    const r2 = { ...rec, seats };
    const steps = advance(game, r2, now, [{ seq: rec.seq + 1, at: now, state: first.state, events: first.events }]);
    const { next, line, people } = await commit(ports, item, summaryItem, game, r2, steps, group);
    const profile = people.get(me.memberId)?.profile;
    return { stale: false, frames: framesFor(game, next, steps, seat, line, profile ? hearsBanter(profile.settings.dial) : false) };
  });
}

/**
 * Ask the computer to mind a hand: your own at any time, or, if you're at the table too, someone else's once they've
 * been quiet a while.
 */
export async function mind(ports: Ports, who: Who | null, gameId: string, raw: unknown) {
  const target = (raw as { seat?: unknown } | null)?.seat;
  return retrying(async () => {
    const { item, rec, me, game, group, summaryItem } = await loadGame(ports, who, gameId);
    if (typeof target !== 'number' || !rec.seats[target]) throw badRequest('Which hand?');
    const info = rec.seats[target];
    if (info.bot || info.minded) return { ok: true };
    if (info.memberId !== me.memberId) {
      if (seatOf(rec, me.memberId) === null) throw new HttpError(409, 'Only someone playing in this game can do that');
      const quiet = ports.clock.now() - rec.turnSince >= (rec.pace === 'live' ? QUIET_LIVE : QUIET_SLOW);
      if (!game.toAct(rec.state).includes(target) || !quiet) throw new HttpError(409, 'They may still be thinking. Give them a little longer.');
    }
    const r2 = { ...rec, seats: rec.seats.map((s, i) => (i === target ? { ...s, minded: true } : s)) };
    const steps = advance(game, r2, ports.clock.now());
    await commit(ports, item, summaryItem, game, r2, steps, group);
    return { ok: true };
  });
}

export async function takeBack(ports: Ports, who: Who | null, gameId: string) {
  return retrying(async () => {
    const { item, rec, me, game, group, summaryItem } = await loadGame(ports, who, gameId);
    const seat = seatOf(rec, me.memberId);
    if (seat === null) throw new HttpError(409, 'You aren’t playing in this game');
    const r2 = { ...rec, seats: rec.seats.map((s, i) => (i === seat ? { ...s, minded: false } : s)) };
    await commit(ports, item, summaryItem, game, r2, [], group);
    notifyGroup(ports, group, group.id);
    return { ok: true };
  });
}

/** Leave a game: a computer takes the seat for good. */
export async function leave(ports: Ports, who: Who | null, gameId: string) {
  const { me } = await loadGame(ports, who, gameId);
  await handToComputer(ports, gameId, me.memberId);
  return { ok: true };
}

async function handToComputer(ports: Ports, gameId: string, memberId: string) {
  await retrying(async () => {
    const item = await ports.store.get<GameRecord>(key.game(gameId), 'STATE');
    if (!item) return;
    const rec = item.body;
    const seat = seatOf(rec, memberId);
    const game = gameById(rec.gameId);
    if (seat === null || game.isOver(rec.state)) return;
    const group = await body<GroupInfo>(ports.store, key.group(rec.groupId), 'INFO');
    if (!group) return;
    const summaryItem = await ports.store.get<GameSummary>(key.group(rec.groupId), `GAME#${gameId}`);
    const seats = rec.seats.map((s, i) => (i === seat ? { ...s, memberId: null, bot: 'gentle' as const, name: `${s.name}’s hand (computer)` } : s));
    const r2 = { ...rec, seats };
    await commit(ports, item, summaryItem, game, r2, advance(game, r2, ports.clock.now()), group);
  });
}

/** Someone was taken out of a group: the computer plays their seats in its unfinished games. */
export async function removedFromGroup(ports: Ports, groupId: string, memberId: string) {
  const games = await ports.store.query<GameSummary>(key.group(groupId), 'GAME#');
  for (const g of games) if (!g.body.over && g.body.seats.some((s) => s.memberId === memberId)) await handToComputer(ports, g.body.id, memberId);
}

// ---------- Reminders ----------

/** In a slow game, remind whoever's go it is, never during their night-time. Live games need no reminders. */
async function planNudges(ports: Ports, game: Game, rec: GameRecord, group: GroupInfo, people: Map<string, { member: Member; profile: Profile }>) {
  if (rec.pace !== 'slow' || game.isOver(rec.state)) return;
  for (const seat of game.toAct(rec.state)) {
    const s = rec.seats[seat]!;
    const p = s.memberId ? people.get(s.memberId) : undefined;
    if (!p || s.bot || s.minded || p.profile.settings.dial === 'quiet') continue;
    // One reminder per seat, so two people whose go it is each get theirs, at their own morning.
    await ports.reminders.at(`nudge:${rec.id}:${rec.seq}:${seat}:1`, nextAwake(rec.turnSince + FIRST_NUDGE, p.profile.settings));
  }
  void group;
}

/** Called when a reminder falls due: `nudge:<game>:<seq>:<seat>:<count>`. Does nothing if the game has moved on since. */
export async function wake(ports: Ports, reminderKey: string) {
  const [kind, gameId, seqText, seatText, countText] = reminderKey.split(':');
  const seat = Number(seatText);
  if (kind !== 'nudge' || !gameId || !Number.isInteger(seat)) return;
  const item = await ports.store.get<GameRecord>(key.game(gameId), 'STATE');
  if (!item || item.body.seq !== Number(seqText)) return;
  const rec = item.body;
  const game = gameById(rec.gameId);
  if (game.isOver(rec.state)) return;
  const group = await body<GroupInfo>(ports.store, key.group(rec.groupId), 'INFO');
  if (!group) return;
  const count = Number(countText) || 1;
  if (!game.toAct(rec.state).includes(seat)) return;
  const s = rec.seats[seat]!;
  const member = group.members.find((m) => m.memberId === s.memberId && m.status === 'active');
  if (!member || s.bot || s.minded) return;
  const profile = await body<Profile>(ports.store, key.person(member.personId), 'PROFILE');
  if (!profile || profile.settings.dial === 'quiet') return;
  ports.live.send(member.personId, { t: 'nudge', groupId: group.id, gameId, text: `Your go in ${gameName(game, group.kids)}, in ${group.name}.` });
  // One more the next day, then leave them be. Nobody forfeits.
  if (count < 2) await ports.reminders.at(`nudge:${gameId}:${rec.seq}:${seat}:${count + 1}`, nextAwake(ports.clock.now() + DAY, profile.settings));
}

/** The local hour of `time` in a time zone. */
export function localHour(time: number, timeZone: string): number {
  const hour = new Intl.DateTimeFormat('en-GB', { timeZone, hour: 'numeric', hourCycle: 'h23' }).format(time);
  return Number(hour);
}

export function isNight(time: number, s: Pick<Settings, 'timeZone' | 'quietFrom' | 'quietUntil'>): boolean {
  const h = localHour(time, s.timeZone);
  return s.quietFrom > s.quietUntil ? h >= s.quietFrom || h < s.quietUntil : h >= s.quietFrom && h < s.quietUntil;
}

/** The first moment at or after `time` that isn't in this person's night-time. */
export function nextAwake(time: number, s: Pick<Settings, 'timeZone' | 'quietFrom' | 'quietUntil'>): number {
  if (!isNight(time, s)) return time;
  const HOUR = 3_600_000;
  let t = Math.ceil(time / HOUR) * HOUR;
  for (let i = 0; i < 48 && isNight(t, s); i++) t += HOUR;
  return t;
}
