/** Who Am I? in plain words. A name is only said once its owner has guessed it, given up, or the game is over. */
import type { Seat, whoAmI as engine } from '@snug/engine';
import type { Names } from '../words.ts';
import type { Words } from '../games.ts';

const PLACES = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth'];
/** A full stop, unless what was typed already ends with something. */
const stopped = (text: string): string => (/[.!?…]$/.test(text) ? text : `${text}.`);

function fact(e: engine.Event, viewer: Seat | null, names: Names): string {
  const me = (seat: Seat) => seat === viewer;
  const Who = (seat: Seat) => (me(seat) ? 'You' : names(seat));
  const goes = (seat: Seat) => (me(seat) ? 'you go' : `${names(seat)} goes`);

  switch (e.t) {
    case 'start':
      return e.picks === 'dealer'
        ? `The dealer has stuck a name on every forehead. ${me(e.first) ? 'You go' : `${names(e.first)} goes`} first.`
        : `Everyone puts a name on the player to their left. ${me(e.first) ? 'You go' : `${names(e.first)} goes`} first.`;
    case 'named':
      return me(e.on)
        ? `${names(e.seat)} stuck a name on you. Everyone can see it but you.`
        : `${Who(e.seat)} stuck a name on ${names(e.on)}.`;
    case 'asked':
      return `${Who(e.seat)} asked: ${stopped(e.text)}`;
    case 'guessed':
      return `${Who(e.seat)} guessed: ${stopped(e.text)}`;
    case 'answered': {
      const by = e.by === 'dealer' ? 'The dealer' : Who(e.by);
      if (e.answer === 'not-sure') return `${by} ${e.by !== 'dealer' && me(e.by) ? 'weren’t' : 'wasn’t'} sure, so ${goes(e.seat)} again.`;
      if (e.answer === 'yes') return `${by} said yes, so ${goes(e.seat)} again.`;
      return e.kind === 'guess' ? `${by} said no, that’s not it.` : `${by} said no.`;
    }
    case 'got-it':
      return `Yes! ${Who(e.seat)} ${me(e.seat) ? 'are' : 'is'} ${e.name}, and ${me(e.seat) ? 'come' : 'comes'} ${PLACES[e.place]}.`;
    case 'gave-up':
      return `${Who(e.seat)} gave up. ${me(e.seat) ? 'You were' : `${names(e.seat)} was`} ${stopped(e.name)}`;
    case 'over': {
      const won = `${Who(e.winner)} won the game${me(e.winner) ? '!' : '.'}`;
      if (!e.last) return won;
      const was = `${me(e.last.seat) ? 'You were' : `${names(e.last.seat)} was`} ${stopped(e.last.name)}`;
      return e.last.seat === e.winner ? `Everyone else gave up, so ${me(e.winner) ? 'you' : names(e.winner)} won the game. ${was}` : `${won} ${was}`;
    }
  }
}

export const whoAmI: Words = {
  fact,
  moments: (events: engine.Event[]) => (events.some((e) => e.t === 'over') ? ['game-won'] : []),
  // Children's names, so children are likely to be playing.
  clean: (view: engine.View) => view.list === 'kids',
};
