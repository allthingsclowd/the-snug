import { describe, expect, it } from 'vitest';
import { gameById, seededRng } from '@snug/engine';
import { keepsClean, wordsFor } from '../src/index.ts';

describe('minding its language', () => {
  const at = (id: string, options = {}) => {
    const game = gameById(id);
    return keepsClean(wordsFor(id), game.view(game.start({ players: 3, options }, seededRng(1)).state, null));
  };
  it('happens in children’s games, and with children’s names in Who Am I?', () => {
    expect([at('go-fish'), at('old-maid'), at('who-am-i', { list: 'kids' })]).toEqual([true, true, true]);
    expect([at('twenty-five'), at('who-am-i')]).toEqual([false, false]);
  });
});
