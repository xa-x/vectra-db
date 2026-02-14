/**
 * Integration tests for Vectra main class
 */

import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { Vectra } from './index.js';
import type { Vector } from './types.js';

// Helper to generate random vectors
function randomVector(dimension: number): Vector {
  return Array.from({ length: dimension }, () => Math.random() * 2 - 1);
}

// Helper to generate deterministic vectors
function deterministicVector(seed: number, dimension: number = 128): Vector {
  const vector: number[] = [];
  let s = seed;
  for (let i = 0; i < dimension; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    vector.push((s / 1073741824) - 1);
  }
  return vector;
}

describe('Vectra', () => {
  describe('constructor', () => {
    it('should create instance with minimal config', () => {
      const db = new Vectra({ dimension: 128 });
      expect(db).toBeDefined();
    });

    it('should throw without dimension', () => {
      expect(() => new Vectra({} as any)).toThrow('Dimension must be');
    });

    it('should throw with invalid dimension', () => {
      expect(() => new Vectra({ dimension: 0 })).toThrow('Dimension must be');
      expect(() => new Vectra({ dimension: -1 })).toThrow('Dimension must be');
    });

    it('should accept all config options', () => {
      const db = new Vectra({
        dimension: 256,
        metric: 'euclidean',
        storage: 'memory',
        dbName: 'test-db',
        hnsw: {
          maxConnections: 24,
          efConstruction: 300,
          efSearch: 100,
        },
      });
      expect(db).toBeDefined();
    });
  });

  describe('basic operations', () => {
    let db: Vectra;

    beforeEach(() => {
      db = new Vectra({ dimension: 128, storage: 'memory' });
    });

    afterEach(async () => {
      await db.close();
    });

    describe('insert', () => {
      it('should insert a vector', async () => {
        await db.insert('test-1', randomVector(128));
        
        const count = await db.count();
        expect(count).toBe(1);
      });

      it('should insert with metadata', async () => {
        await db.insert('test-1', randomVector(128), { name: 'test', tags: ['a', 'b'] });
        
        const record = await db.get('test-1');
        expect(record?.metadata).toEqual({ name: 'test', tags: ['a', 'b'] });
      });

      it('should throw on duplicate without overwrite', async () => {
        await db.insert('test', randomVector(128));
        
        await expect(db.insert('test', randomVector(128))).rejects.toThrow('already exists');
      });

      it('should overwrite with overwrite option', async () => {
        const v1 = randomVector(128);
        const v2 = randomVector(128);
        
        await db.insert('test', v1);
        await db.insert('test', v2, undefined, { overwrite: true });
        
        const record = await db.get('test');
        expect(record?.vector).toEqual(v2);
      });

      it('should validate vector dimension', async () => {
        await expect(db.insert('test', [1, 2, 3])).rejects.toThrow('dimension mismatch');
      });
    });

    describe('insertBatch', () => {
      it('should insert multiple vectors', async () => {
        await db.insertBatch([
          { id: 'a', vector: randomVector(128) },
          { id: 'b', vector: randomVector(128) },
          { id: 'c', vector: randomVector(128) },
        ]);

        expect(await db.count()).toBe(3);
      });
    });

    describe('get', () => {
      it('should retrieve inserted vector', async () => {
        const vector = randomVector(128);
        await db.insert('test', vector, { name: 'test' });

        const record = await db.get('test');

        expect(record).toBeDefined();
        expect(record?.id).toBe('test');
        expect(record?.vector).toEqual(vector);
        expect(record?.metadata).toEqual({ name: 'test' });
      });

      it('should return null for non-existent', async () => {
        const record = await db.get('nonexistent');
        expect(record).toBeNull();
      });
    });

    describe('delete', () => {
      it('should delete existing vector', async () => {
        await db.insert('test', randomVector(128));
        
        const result = await db.delete('test');
        
        expect(result).toBe(true);
        expect(await db.get('test')).toBeNull();
      });

      it('should return false for non-existent', async () => {
        const result = await db.delete('nonexistent');
        expect(result).toBe(false);
      });
    });

    describe('deleteBatch', () => {
      it('should delete multiple vectors', async () => {
        await db.insertBatch([
          { id: 'a', vector: randomVector(128) },
          { id: 'b', vector: randomVector(128) },
          { id: 'c', vector: randomVector(128) },
        ]);

        const count = await db.deleteBatch(['a', 'b']);
        
        expect(count).toBe(2);
        expect(await db.count()).toBe(1);
      });
    });

    describe('update', () => {
      it('should update vector', async () => {
        await db.insert('test', randomVector(128));
        
        const newVector = randomVector(128);
        const result = await db.update('test', { vector: newVector });
        
        expect(result).toBe(true);
        const record = await db.get('test');
        expect(record?.vector).toEqual(newVector);
      });

      it('should update metadata', async () => {
        await db.insert('test', randomVector(128), { old: 'data' });
        
        const result = await db.update('test', { metadata: { new: 'data' } });
        
        expect(result).toBe(true);
        const record = await db.get('test');
        expect(record?.metadata).toEqual({ new: 'data' });
      });

      it('should return false for non-existent', async () => {
        const result = await db.update('nonexistent', { vector: randomVector(128) });
        expect(result).toBe(false);
      });
    });

    describe('query', () => {
      beforeEach(async () => {
        // Insert 100 deterministic vectors
        for (let i = 0; i < 100; i++) {
          await db.insert(`vec-${i}`, deterministicVector(i, 128), { index: i });
        }
      });

      it('should return k results', async () => {
        const query = deterministicVector(50, 128);
        const results = await db.query(query, { k: 10 });
        
        expect(results.length).toBe(10);
      });

      it('should return most similar first', async () => {
        const query = deterministicVector(42, 128);
        const results = await db.query(query, { k: 1 });
        
        expect(results[0].record.id).toBe('vec-42');
        expect(results[0].score).toBeCloseTo(0, 5);
      });

      it('should include vector when requested', async () => {
        const query = deterministicVector(0, 128);
        const results = await db.query(query, { k: 1, includeVector: true });
        
        expect(results[0].record.vector).toBeDefined();
        expect(results[0].record.vector.length).toBe(128);
      });

      it('should filter by metadata', async () => {
        const query = deterministicVector(0, 128);
        const results = await db.query(query, { 
          k: 100, 
          filter: { index: { $gt: 50 } } 
        });
        
        expect(results.length).toBeGreaterThan(0);
        for (const r of results) {
          expect((r.record.metadata as any).index).toBeGreaterThan(50);
        }
      });

      it('should filter by simple equality', async () => {
        const query = deterministicVector(10, 128);
        const results = await db.query(query, { 
          k: 10, 
          filter: { index: 10 } 
        });
        
        expect(results.length).toBe(1);
        expect(results[0].record.id).toBe('vec-10');
      });

      it('should validate query dimension', async () => {
        await expect(db.query([1, 2, 3])).rejects.toThrow('dimension mismatch');
      });
    });

    describe('clear', () => {
      it('should clear all vectors', async () => {
        await db.insertBatch([
          { id: 'a', vector: randomVector(128) },
          { id: 'b', vector: randomVector(128) },
        ]);

        await db.clear();
        
        expect(await db.count()).toBe(0);
      });
    });

    describe('getIds', () => {
      it('should return all IDs', async () => {
        await db.insertBatch([
          { id: 'a', vector: randomVector(128) },
          { id: 'b', vector: randomVector(128) },
        ]);

        const ids = await db.getIds();
        
        expect(ids).toContain('a');
        expect(ids).toContain('b');
      });
    });

    describe('stats', () => {
      it('should return correct stats', async () => {
        await db.insert('test', randomVector(128));
        
        const stats = await db.stats();
        
        expect(stats.count).toBe(1);
        expect(stats.dimension).toBe(128);
        expect(stats.metric).toBe('cosine');
        expect(stats.storageType).toBe('memory');
      });
    });

    describe('export and import', () => {
      it('should export and import data', async () => {
        // Insert some data
        for (let i = 0; i < 10; i++) {
          await db.insert(`vec-${i}`, deterministicVector(i, 128));
        }

        // Export
        const exported = await db.export();
        
        expect(exported.version).toBe('1.0.0');
        expect(exported.dimension).toBe(128);
        expect(exported.metric).toBe('cosine');
        expect(exported.records.length).toBe(10);

        // Clear and import
        await db.clear();
        const count = await db.import(exported);
        
        expect(count).toBe(10);
        expect(await db.count()).toBe(10);
      });

      it('should reject dimension mismatch on import', async () => {
        const exported = {
          version: '1.0.0',
          dimension: 256,
          metric: 'cosine' as const,
          hnsw: { maxConnections: 16, maxConnections0: 32, efConstruction: 200, efSearch: 50, maxLevel: 16 },
          records: [],
        };

        await expect(db.import(exported)).rejects.toThrow('Dimension mismatch');
      });
    });
  });

  describe('different metrics', () => {
    it('should work with euclidean distance', async () => {
      const db = new Vectra({ dimension: 3, metric: 'euclidean', storage: 'memory' });
      
      await db.insert('a', [0, 0, 0]);
      await db.insert('b', [1, 0, 0]);
      await db.insert('c', [5, 5, 5]);

      const results = await db.query([0, 0, 0], { k: 3 });
      
      expect(results[0].record.id).toBe('a');
      expect(results[1].record.id).toBe('b');
      expect(results[2].record.id).toBe('c');

      await db.close();
    });

    it('should work with dot product', async () => {
      const db = new Vectra({ dimension: 3, metric: 'dot', storage: 'memory' });
      
      await db.insert('a', [1, 0, 0]);
      await db.insert('b', [0.5, 0.5, 0]);
      await db.insert('c', [0, 1, 0]);

      const results = await db.query([1, 0, 0], { k: 3 });
      
      expect(results[0].record.id).toBe('a');

      await db.close();
    });
  });

  describe('performance', () => {
    it('should handle large dataset efficiently', async () => {
      const db = new Vectra({ 
        dimension: 256, 
        storage: 'memory',
        hnsw: { efConstruction: 100, efSearch: 50 }
      });

      const start = performance.now();
      
      // Insert 1000 vectors
      for (let i = 0; i < 1000; i++) {
        await db.insert(`vec-${i}`, randomVector(256), { index: i });
      }
      
      const insertTime = performance.now() - start;
      console.log(`Insert 1000 vectors (256d): ${insertTime.toFixed(2)}ms`);

      // Search
      const searchStart = performance.now();
      const results = await db.query(randomVector(256), { k: 10 });
      const searchTime = performance.now() - searchStart;
      
      console.log(`Search: ${searchTime.toFixed(2)}ms`);

      expect(results.length).toBe(10);
      expect(searchTime).toBeLessThan(100); // Should be fast

      await db.close();
    });
  });
});
