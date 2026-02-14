/**
 * IndexedDB storage adapter
 * Persistent storage for browser environments
 */

import type { StorageAdapter, VectorRecord } from '../types.js';

const DB_VERSION = 1;
const STORE_NAME = 'vectors';

export class IndexedDBStorage implements StorageAdapter {
  private dbName: string;
  private db: IDBDatabase | null = null;

  constructor(dbName: string = 'vectra-db') {
    this.dbName = dbName;
  }

  async init(): Promise<void> {
    return new Promise((resolve, reject) => {
      // Check if IndexedDB is available
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is not available in this environment'));
        return;
      }

      const request = indexedDB.open(this.dbName, DB_VERSION);

      request.onerror = () => {
        reject(new Error(`Failed to open IndexedDB: ${request.error?.message}`));
      };

      request.onsuccess = () => {
        this.db = request.result;
        resolve();
      };

      request.onupgradeneeded = (event) => {
        const db = (event.target as IDBOpenDBRequest).result;
        
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
    });
  }

  private getStore(mode: IDBTransactionMode = 'readonly'): IDBObjectStore {
    if (!this.db) {
      throw new Error('Database not initialized. Call init() first.');
    }
    const transaction = this.db.transaction(STORE_NAME, mode);
    return transaction.objectStore(STORE_NAME);
  }

  async get(id: string): Promise<VectorRecord | null> {
    return new Promise((resolve, reject) => {
      const store = this.getStore();
      const request = store.get(id);

      request.onsuccess = () => {
        resolve(request.result ?? null);
      };

      request.onerror = () => {
        reject(new Error(`Failed to get record: ${request.error?.message}`));
      };
    });
  }

  async getAll(): Promise<VectorRecord[]> {
    return new Promise((resolve, reject) => {
      const store = this.getStore();
      const request = store.getAll();

      request.onsuccess = () => {
        resolve(request.result ?? []);
      };

      request.onerror = () => {
        reject(new Error(`Failed to get all records: ${request.error?.message}`));
      };
    });
  }

  async getIds(): Promise<string[]> {
    return new Promise((resolve, reject) => {
      const store = this.getStore();
      const request = store.getAllKeys();

      request.onsuccess = () => {
        resolve(request.result as string[]);
      };

      request.onerror = () => {
        reject(new Error(`Failed to get IDs: ${request.error?.message}`));
      };
    });
  }

  async put(record: VectorRecord): Promise<void> {
    return new Promise((resolve, reject) => {
      const store = this.getStore('readwrite');
      const request = store.put(record);

      request.onsuccess = () => {
        resolve();
      };

      request.onerror = () => {
        reject(new Error(`Failed to put record: ${request.error?.message}`));
      };
    });
  }

  async delete(id: string): Promise<boolean> {
    return new Promise((resolve, reject) => {
      const store = this.getStore('readwrite');
      
      // Check if exists first
      const getRequest = store.get(id);
      
      getRequest.onsuccess = () => {
        if (!getRequest.result) {
          resolve(false);
          return;
        }

        const deleteRequest = this.getStore('readwrite').delete(id);
        
        deleteRequest.onsuccess = () => {
          resolve(true);
        };

        deleteRequest.onerror = () => {
          reject(new Error(`Failed to delete record: ${deleteRequest.error?.message}`));
        };
      };

      getRequest.onerror = () => {
        reject(new Error(`Failed to check record: ${getRequest.error?.message}`));
      };
    });
  }

  async clear(): Promise<void> {
    return new Promise((resolve, reject) => {
      const store = this.getStore('readwrite');
      const request = store.clear();

      request.onsuccess = () => {
        resolve();
      };

      request.onerror = () => {
        reject(new Error(`Failed to clear store: ${request.error?.message}`));
      };
    });
  }

  async count(): Promise<number> {
    return new Promise((resolve, reject) => {
      const store = this.getStore();
      const request = store.count();

      request.onsuccess = () => {
        resolve(request.result);
      };

      request.onerror = () => {
        reject(new Error(`Failed to count records: ${request.error?.message}`));
      };
    });
  }

  async close(): Promise<void> {
    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
