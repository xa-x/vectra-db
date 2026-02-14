/**
 * File-based JSON storage adapter
 * Universal fallback - works in Node.js and can be adapted for browser
 */

import type { StorageAdapter, VectorRecord } from '../types.js';

export class FileStorage implements StorageAdapter {
  private filePath: string;
  private records: Map<string, VectorRecord> = new Map();
  private isLoaded: boolean = false;

  constructor(filePath: string = 'vectra-data.json') {
    this.filePath = filePath;
  }

  init(): void {
    this.loadFromFile();
  }

  private loadFromFile(): void {
    if (this.isLoaded) return;
    this.isLoaded = true;

    try {
      // Node.js environment
      if (typeof process !== 'undefined' && process.versions?.node) {
        const fs = require('fs');
        const path = require('path');
        
        const fullPath = path.resolve(this.filePath);
        
        if (fs.existsSync(fullPath)) {
          const data = fs.readFileSync(fullPath, 'utf-8');
          const parsed = JSON.parse(data);
          
          if (Array.isArray(parsed)) {
            // Simple array format
            for (const record of parsed) {
              this.records.set(record.id, record);
            }
          } else if (parsed.records && Array.isArray(parsed.records)) {
            // Structured format with metadata
            for (const record of parsed.records) {
              this.records.set(record.id, record);
            }
          }
        }
      }
      // Browser environment - check localStorage
      else if (typeof localStorage !== 'undefined') {
        const key = `vectra-${this.filePath}`;
        const data = localStorage.getItem(key);
        
        if (data) {
          const parsed = JSON.parse(data);
          if (Array.isArray(parsed)) {
            for (const record of parsed) {
              this.records.set(record.id, record);
            }
          }
        }
      }
    } catch (error) {
      // File doesn't exist or is invalid, start fresh
      console.debug('FileStorage: Starting with empty database');
    }
  }

  private saveToFile(): void {
    try {
      const data = Array.from(this.records.values());
      
      // Node.js environment
      if (typeof process !== 'undefined' && process.versions?.node) {
        const fs = require('fs');
        const path = require('path');
        
        const fullPath = path.resolve(this.filePath);
        const dir = path.dirname(fullPath);
        
        // Ensure directory exists
        if (!fs.existsSync(dir)) {
          fs.mkdirSync(dir, { recursive: true });
        }
        
        fs.writeFileSync(fullPath, JSON.stringify(data, null, 2));
      }
      // Browser environment - use localStorage
      else if (typeof localStorage !== 'undefined') {
        const key = `vectra-${this.filePath}`;
        localStorage.setItem(key, JSON.stringify(data));
      }
    } catch (error) {
      console.error('FileStorage: Failed to save:', error);
    }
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
    this.saveToFile();
  }

  delete(id: string): boolean {
    const result = this.records.delete(id);
    if (result) {
      this.saveToFile();
    }
    return result;
  }

  clear(): void {
    this.records.clear();
    this.saveToFile();
  }

  count(): number {
    return this.records.size;
  }

  /**
   * Export all data as JSON
   */
  export(): string {
    return JSON.stringify(Array.from(this.records.values()), null, 2);
  }

  /**
   * Import data from JSON
   */
  import(json: string): number {
    const data = JSON.parse(json);
    let count = 0;
    
    if (Array.isArray(data)) {
      for (const record of data) {
        if (record.id && Array.isArray(record.vector)) {
          this.records.set(record.id, record);
          count++;
        }
      }
      this.saveToFile();
    }
    
    return count;
  }
}
