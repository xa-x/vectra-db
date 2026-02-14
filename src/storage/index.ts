/**
 * Storage adapters for Vectra
 */

export { MemoryStorage } from './memory.js';
export { IndexedDBStorage } from './indexeddb.js';
export { SQLiteStorage } from './sqlite.js';
export { FileStorage } from './file.js';

import type { StorageAdapter } from '../types.js';
import { MemoryStorage } from './memory.js';
import { IndexedDBStorage } from './indexeddb.js';
import { SQLiteStorage } from './sqlite.js';
import { FileStorage } from './file.js';

export type StorageType = 'memory' | 'indexeddb' | 'sqlite' | 'file';

/**
 * Create storage adapter by type
 */
export function createStorage(
  type: StorageType,
  options: {
    dbName?: string;
    filePath?: string;
  } = {}
): StorageAdapter {
  switch (type) {
    case 'memory':
      return new MemoryStorage();
    case 'indexeddb':
      return new IndexedDBStorage(options.dbName);
    case 'sqlite':
      return new SQLiteStorage(options.filePath || options.dbName);
    case 'file':
      return new FileStorage(options.filePath || `${options.dbName || 'vectra'}.json`);
    default:
      throw new Error(`Unknown storage type: ${type}`);
  }
}

/**
 * Detect best storage for current environment
 */
export function detectBestStorage(): StorageType {
  // Node.js environment
  if (typeof process !== 'undefined' && process.versions?.node) {
    return 'sqlite'; // SQLite for Node.js with JSON fallback
  }
  
  // Browser environment
  if (typeof indexedDB !== 'undefined') {
    return 'indexeddb';
  }
  
  // Fallback
  return 'memory';
}
