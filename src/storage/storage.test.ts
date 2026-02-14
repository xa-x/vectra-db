/**
 * Tests for storage adapters
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { MemoryStorage } from '../storage/memory.js';
import { FileStorage } from '../storage/file.js';
import type { VectorRecord } from '../types.js';

describe('MemoryStorage', () => {
  let storage: MemoryStorage;

  beforeEach(() => {
    storage = new MemoryStorage();
    storage.init();
  });

  describe('put and get', () => {
    it('should store and retrieve a record', () => {
      const record: VectorRecord = {
        id: 'test-1',
        vector: [1, 2, 3],
        metadata: { name: 'test' },
      };

      storage.put(record);
      const retrieved = storage.get('test-1');

      expect(retrieved).toBeDefined();
      expect(retrieved?.id).toBe('test-1');
      expect(retrieved?.vector).toEqual([1, 2, 3]);
      expect(retrieved?.metadata).toEqual({ name: 'test' });
    });

    it('should return null for non-existent record', () => {
      expect(storage.get('nonexistent')).toBeNull();
    });

    it('should overwrite existing record', () => {
      storage.put({ id: 'test', vector: [1, 2, 3] });
      storage.put({ id: 'test', vector: [4, 5, 6] });

      const retrieved = storage.get('test');
      expect(retrieved?.vector).toEqual([4, 5, 6]);
    });
  });

  describe('getAll', () => {
    it('should return all records', () => {
      storage.put({ id: 'a', vector: [1] });
      storage.put({ id: 'b', vector: [2] });
      storage.put({ id: 'c', vector: [3] });

      const all = storage.getAll();
      expect(all.length).toBe(3);
    });

    it('should return empty array for empty storage', () => {
      expect(storage.getAll()).toEqual([]);
    });
  });

  describe('getIds', () => {
    it('should return all IDs', () => {
      storage.put({ id: 'a', vector: [1] });
      storage.put({ id: 'b', vector: [2] });

      const ids = storage.getIds();
      expect(ids).toContain('a');
      expect(ids).toContain('b');
    });
  });

  describe('delete', () => {
    it('should delete existing record', () => {
      storage.put({ id: 'test', vector: [1, 2, 3] });
      
      const result = storage.delete('test');
      
      expect(result).toBe(true);
      expect(storage.get('test')).toBeNull();
    });

    it('should return false for non-existent record', () => {
      expect(storage.delete('nonexistent')).toBe(false);
    });
  });

  describe('clear', () => {
    it('should clear all records', () => {
      storage.put({ id: 'a', vector: [1] });
      storage.put({ id: 'b', vector: [2] });
      
      storage.clear();
      
      expect(storage.count()).toBe(0);
    });
  });

  describe('count', () => {
    it('should return correct count', () => {
      expect(storage.count()).toBe(0);
      
      storage.put({ id: 'a', vector: [1] });
      expect(storage.count()).toBe(1);
      
      storage.put({ id: 'b', vector: [2] });
      expect(storage.count()).toBe(2);
      
      storage.delete('a');
      expect(storage.count()).toBe(1);
    });
  });
});

describe('FileStorage', () => {
  let storage: FileStorage;
  const testFile = '/tmp/vectra-test.json';

  beforeEach(() => {
    storage = new FileStorage(testFile);
    storage.init();
    storage.clear();
  });

  afterEach(() => {
    storage.clear();
  });

  describe('persistence', () => {
    it('should persist data across instances', () => {
      // Insert data
      storage.put({ id: 'persist-test', vector: [1, 2, 3], metadata: { key: 'value' } });

      // Create new instance
      const newStorage = new FileStorage(testFile);
      newStorage.init();

      const retrieved = newStorage.get('persist-test');
      expect(retrieved).toBeDefined();
      expect(retrieved?.vector).toEqual([1, 2, 3]);
      expect(retrieved?.metadata).toEqual({ key: 'value' });
    });
  });

  describe('export and import', () => {
    it('should export data as JSON', () => {
      storage.put({ id: 'a', vector: [1, 2] });
      storage.put({ id: 'b', vector: [3, 4] });

      const exported = storage.export();
      const parsed = JSON.parse(exported);

      expect(Array.isArray(parsed)).toBe(true);
      expect(parsed.length).toBe(2);
    });

    it('should import data from JSON', () => {
      const json = JSON.stringify([
        { id: 'import-1', vector: [1, 2, 3] },
        { id: 'import-2', vector: [4, 5, 6] },
      ]);

      const count = storage.import(json);

      expect(count).toBe(2);
      expect(storage.get('import-1')).toBeDefined();
      expect(storage.get('import-2')).toBeDefined();
    });
  });
});
