/** Small helpers over the Store port. */
import { Clash } from './errors.ts';
import type { Delete, Item, Put, Store } from './ports.ts';

export async function body<T>(store: Store, pk: string, sk: string): Promise<T | null> {
  return (await store.get<T>(pk, sk))?.body ?? null;
}

/** A batch of writes being gathered: each put remembers the version it read. */
export class Batch {
  readonly puts: Put[] = [];
  readonly deletes: Delete[] = [];
  put<T>(item: Pick<Item<T>, 'pk' | 'sk' | 'version'> | null, pk: string, sk: string, value: T, expiresAt: number | null = null): this {
    this.puts.push({ pk, sk, body: value, expect: item?.version ?? 0, expiresAt });
    return this;
  }
  remove(item: Pick<Item, 'pk' | 'sk' | 'version'>): this {
    this.deletes.push({ pk: item.pk, sk: item.sk, expect: item.version });
    return this;
  }
  async commit(store: Store): Promise<void> {
    if (!(await store.write(this.puts, this.deletes))) throw new Clash();
  }
}

/** Runs `work` until it commits without a clash. `work` must re-read everything it relies on. */
export async function retrying<T>(work: () => Promise<T>, tries = 8): Promise<T> {
  for (let i = 1; ; i++) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof Clash) || i >= tries) throw error;
    }
  }
}
