/**
 * SQLite storage adapter
 * Persistent storage for Node.js environments
 * 
 * Note: Requires better-sqlite3 or similar sync SQLite library
 * Falls back to a simple JSON file if SQLite is not available
 */

import type { StorageAdapter, VectorRecord } from '../types.js';

// Dynamic import for better-sqlite3
type Database = {
  prepare: (sql: string) => Statement;
  exec: (sql: string) => void;
  close: () => void;
};

type Statement = {
  run: (...params: unknown[]) => { changes: number };
  get: (...params: unknown[]) => VectorRecord | undefined;
  all: (...params: unknown[]) => VectorRecord[];
};

export class SQLiteStorage implements StorageAdapter {
  private filePath: string;
  private db: Database | null = null;
  private fallbackToJson: boolean = false;
  private jsonRecords: Map<string, VectorRecord> = new Map();

  constructor(filePath: string = 'vectra.db') {
    this.filePath = filePath;
  }

  init(): void {
    try {
      // Try to load better-sqlite3
      const Database = this.loadSQLite();
      if (Database) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        this.db = new (Database as any)(this.filePath);
        this.createTable();
      } else {
        this.fallbackToJson = true;
        this.loadFromJson();
      }
    } catch (error) {
      // Fallback to JSON storage
      this.fallbackToJson = true;
      this.loadFromJson();
    }
  }

  private loadSQLite(): unknown | null {
    try {
      // Dynamic require for better-sqlite3
      // @ts-ignore
      return require('better-sqlite3');
    } catch {
      return null;
    }
  }

  private createTable(): void {
    if (!this.db) return;
    
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vectors (
        id TEXT PRIMARY KEY,
        vector TEXT NOT NULL,
        metadata TEXT,
        createdAt INTEGER,
        updatedAt INTEGER
      )
    `);
    
    // Create index for faster lookups
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS idx_vectors_id ON vectors(id)
    `);
  }

  private loadFromJson(): void {
    // This is a fallback - load from JSON file
    try {
      const fs = require('fs');
      const jsonPath = this.filePath.replace(/\.db$/, '.json');
      
      if (fs.existsSync(jsonPath)) {
        const data = JSON.parse(fs.readFileSync(jsonPath, 'utf-8'));
        for (const record of data) {
          this.jsonRecords.set(record.id, record);
        }
      }
    } catch {
      // File doesn't exist or is invalid, start fresh
    }
  }

  private saveToJson(): void {
    if (!this.fallbackToJson) return;
    
    try {
      const fs = require('fs');
      const jsonPath = this.filePath.replace(/\.db$/, '.json');
      const data = Array.from(this.jsonRecords.values());
      fs.writeFileSync(jsonPath, JSON.stringify(data, null, 2));
    } catch (error) {
      console.error('Failed to save to JSON:', error);
    }
  }

  get(id: string): VectorRecord | null {
    if (this.fallbackToJson) {
      return this.jsonRecords.get(id) ?? null;
    }

    if (!this.db) return null;

    const stmt = this.db.prepare('SELECT * FROM vectors WHERE id = ?');
    const row = stmt.get(id) as any;
    
    if (!row) return null;
    
    return {
      id: row.id,
      vector: JSON.parse(row.vector),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  getAll(): VectorRecord[] {
    if (this.fallbackToJson) {
      return Array.from(this.jsonRecords.values());
    }

    if (!this.db) return [];

    const stmt = this.db.prepare('SELECT * FROM vectors');
    const rows = stmt.all() as any[];
    
    return rows.map(row => ({
      id: row.id,
      vector: JSON.parse(row.vector),
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  getIds(): string[] {
    if (this.fallbackToJson) {
      return Array.from(this.jsonRecords.keys());
    }

    if (!this.db) return [];

    const stmt = this.db.prepare('SELECT id FROM vectors');
    const rows = stmt.all() as any[];
    
    return rows.map(row => row.id);
  }

  put(record: VectorRecord): void {
    if (this.fallbackToJson) {
      this.jsonRecords.set(record.id, { ...record });
      this.saveToJson();
      return;
    }

    if (!this.db) return;

    const stmt = this.db.prepare(`
      INSERT OR REPLACE INTO vectors (id, vector, metadata, createdAt, updatedAt)
      VALUES (?, ?, ?, ?, ?)
    `);

    stmt.run(
      record.id,
      JSON.stringify(record.vector),
      record.metadata ? JSON.stringify(record.metadata) : null,
      record.createdAt ?? Date.now(),
      record.updatedAt ?? Date.now()
    );
  }

  delete(id: string): boolean {
    if (this.fallbackToJson) {
      const result = this.jsonRecords.delete(id);
      if (result) this.saveToJson();
      return result;
    }

    if (!this.db) return false;

    const stmt = this.db.prepare('DELETE FROM vectors WHERE id = ?');
    const result = stmt.run(id);
    return result.changes > 0;
  }

  clear(): void {
    if (this.fallbackToJson) {
      this.jsonRecords.clear();
      this.saveToJson();
      return;
    }

    if (!this.db) return;

    this.db.exec('DELETE FROM vectors');
  }

  count(): number {
    if (this.fallbackToJson) {
      return this.jsonRecords.size;
    }

    if (!this.db) return 0;

    const stmt = this.db.prepare('SELECT COUNT(*) as count FROM vectors');
    const result = stmt.get() as any;
    return result?.count ?? 0;
  }

  close(): void {
    if (this.fallbackToJson) {
      this.saveToJson();
      return;
    }

    if (this.db) {
      this.db.close();
      this.db = null;
    }
  }
}
