/**
 * In-memory storage adapter
 * Fast but ephemeral - data lost on process exit
 */

import type { StorageAdapter, VectorRecord } from '../types.js';

export class MemoryStorage implements StorageAdapter {
  private records: Map<string, VectorRecord> = new Map();

  init(): void {
    // Nothing to initialize
  }

  get(id: string): VectorRecord | null {
    return this.records.get(id) ?? null;
  }

  getAll(): VectorRecord[] {
    return Array.from(this.records.values());
  }

  getIds(): string[] {
    return Array.from(this.records.keys());
  }

  put(record: VectorRecord): void {
    this.records.set(record.id, { ...record });
  }

  delete(id: string): boolean {
    return this.records.delete(id);
  }

  clear(): void {
    this.records.clear();
  }

  count(): number {
    return this.records.size;
  }
}
