import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { GameRecord, ReviewRecord } from './types';

interface Schema extends DBSchema {
  games: { key: string; value: GameRecord; indexes: { fingerprint: string; openedAt: number } };
  reviews: { key: string; value: ReviewRecord };
}

const NAME = 'chess-review-studio';
const VERSION = 1;

export type AddResult = { record: GameRecord; isNew: boolean };

/** The personal library, kept in this browser's IndexedDB. */
export class Library {
  private readonly database: Promise<IDBPDatabase<Schema>>;

  constructor(name = NAME) {
    this.database = openDB<Schema>(name, VERSION, {
      upgrade(db) {
        const games = db.createObjectStore('games', { keyPath: 'id' });
        games.createIndex('fingerprint', 'fingerprint', { unique: true });
        games.createIndex('openedAt', 'openedAt');
        db.createObjectStore('reviews', { keyPath: 'gameId' });
      },
      // Another tab wants a newer version of the database: step aside instead of blocking it.
      blocking(_current, _blocked, event) {
        (event.target as IDBDatabase | null)?.close();
      },
    });
  }

  /** All games, most recently opened first. */
  async list(): Promise<GameRecord[]> {
    const games = await (await this.database).getAllFromIndex('games', 'openedAt');
    return games.reverse();
  }

  async get(id: string): Promise<GameRecord | undefined> {
    return (await this.database).get('games', id);
  }

  /** Adds games in one transaction. A game that is already there is returned as it is. */
  async addAll(records: readonly GameRecord[]): Promise<AddResult[]> {
    const transaction = (await this.database).transaction('games', 'readwrite');
    const index = transaction.store.index('fingerprint');
    const results: AddResult[] = [];
    for (const record of records) {
      const existing = await index.get(record.fingerprint);
      if (existing) {
        results.push({ record: existing, isNew: false });
      } else {
        await transaction.store.add(record);
        results.push({ record, isNew: true });
      }
    }
    await transaction.done;
    return results;
  }

  /** Changes a stored game. Returns null when it has been deleted in the meantime. */
  async update(id: string, change: Partial<Omit<GameRecord, 'id'>>): Promise<GameRecord | null> {
    const transaction = (await this.database).transaction('games', 'readwrite');
    const current = await transaction.store.get(id);
    if (!current) {
      await transaction.done;
      return null;
    }
    const next: GameRecord = { ...current, ...change };
    // Editing a game can make it identical to another one. The fingerprint must stay unique, so it keeps its own.
    const twin = await transaction.store.index('fingerprint').get(next.fingerprint);
    if (twin && twin.id !== id) next.fingerprint = `${next.fingerprint}#${id}`;
    await transaction.store.put(next);
    await transaction.done;
    return next;
  }

  async remove(ids: readonly string[]): Promise<void> {
    const transaction = (await this.database).transaction(['games', 'reviews'], 'readwrite');
    await Promise.all(ids.flatMap((id) => [transaction.objectStore('games').delete(id), transaction.objectStore('reviews').delete(id)]));
    await transaction.done;
  }

  async review(gameId: string): Promise<ReviewRecord | undefined> {
    return (await this.database).get('reviews', gameId);
  }

  /** Saves evidence, but not for a game that no longer exists. */
  async saveReview(record: ReviewRecord): Promise<void> {
    const transaction = (await this.database).transaction(['games', 'reviews'], 'readwrite');
    if (await transaction.objectStore('games').getKey(record.gameId)) await transaction.objectStore('reviews').put(record);
    await transaction.done;
  }

  async close(): Promise<void> {
    (await this.database).close();
  }
}
