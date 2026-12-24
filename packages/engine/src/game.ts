import type { Rng } from './rng.ts';

/** A place at the table, counted clockwise from 0. "Left" is the next seat up. */
export type Seat = number;

/** One house rule, as a group sees it on the settings page. */
export interface OptionDef {
  id: string;
  label: string;
  help?: string;
  choices: { value: string; label: string }[];
  default: string;
  /** Hide or refuse a choice that makes no sense for this many players. */
  allowed?: (value: string, players: number) => boolean;
}
export type Options = Record<string, string>;

export interface Step<State, Event> {
  state: State;
  /** What everyone at the table saw happen. Never anything only one player knows. */
  events: Event[];
}

/** What every game provides. Everything is a pure function of its arguments, and state is plain JSON. */
export interface Game<State = any, Offer = any, Move = any, View = any, Event = any> {
  id: string;
  name: string;
  /** What to call it where children may be reading, when `name` won't do. */
  cleanName?: string;
  /** One line for the "new game" page. */
  blurb: string;
  players: { min: number; max: number; best: number };
  options: OptionDef[];
  /** Goes up when a change would alter games already in progress. Saved with each game. */
  rulesVersion: number;

  start(setup: { players: number; options: Options }, rng: Rng): Step<State, Event>;
  /** Seats that must act before anything else can happen. Empty when the dealer is about to deal, or it's over. */
  toAct(state: State): Seat[];
  /** The legal moves for one seat. Most offers are moves as they stand; a few are templates, such as "throw away five". */
  moves(state: State, seat: Seat): Offer[];
  /** Plays a move. Throws `IllegalMove` if `moves` wouldn't allow it. */
  play(state: State, seat: Seat, move: unknown): Step<State, Event>;
  /** True when the dealer has something to do, such as dealing the next hand. */
  dealerDue(state: State): boolean;
  dealerActs(state: State, rng: Rng): Step<State, Event>;
  /** Everything this seat may see, and nothing else. `null` is someone watching with no cards. */
  view(state: State, seat: Seat | null): View;
  isOver(state: State): boolean;
  /** Chooses a move for a computer player from its own view alone. */
  think(view: View, level: BotLevel, rng: Rng): Move;
}

export type BotLevel = 'gentle' | 'sharp';

export class IllegalMove extends Error {
  override name = 'IllegalMove';
}

/** Fills in defaults and refuses anything the game doesn't list. */
export function readOptions(game: Pick<Game, 'options' | 'name'>, given: Options | undefined, players: number): Options {
  const out: Options = {};
  for (const def of game.options) {
    const value = given?.[def.id] ?? def.default;
    const known = def.choices.some((c) => c.value === value);
    out[def.id] = known && (def.allowed?.(value, players) ?? true) ? value : def.default;
  }
  return out;
}
