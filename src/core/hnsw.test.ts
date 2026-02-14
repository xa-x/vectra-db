/**
 * Tests for HNSW index
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { HNSWIndex } from '../core/hnsw.js';
import type { VectorRecord } from '../types.js';

// Helper to generate random vectors
function randomVector(dimension: number): number[] {
  return Array.from({ length: dimension }, () => Math.random() * 2 - 1);
}

// Helper to generate deterministic vectors for testing
function deterministicVector(seed: number, dimension: number = 128): number[] {
  const vector: number[] = [];
  let s = seed;
  for (let i = 0; i < dimension; i++) {
    s = (s * 1103515245 + 12345) % 2147483648;
    vector.push((s / 1073741824) - 1);
  }
  return vector;
}

describe('HNSWIndex', () => {
  let index: HNSWIndex;

  beforeEach(() => {
    index = new HNSWIndex({ maxConnections: 16, efConstruction: 100, efSearch: 50 });
  });

  describe('insert', () => {
    it('should insert a single vector', () => {
      const record: VectorRecord = {
        id: 'test-1',
        vector: [1, 2, 3],
      };
      
      index.insert(record);
      
      expect(index.size).toBe(1);
      expect(index.get('test-1')).toBeDefined();
    });

    it('should insert multiple vectors', () => {
      for (let i = 0; i < 100; i++) {
        index.insert({
          id: `vec-${i}`,
          vector: randomVector(128),
        });
      }
      
      expect(index.size).toBe(100);
    });

    it('should update existing vector on re-insert', () => {
      index.insert({ id: 'test', vector: [1, 0, 0] });
      expect(index.size).toBe(1);
      
      index.insert({ id: 'test', vector: [0, 1, 0] });
      expect(index.size).toBe(1);
      
      const node = index.get('test');
      expect(node?.vector).toEqual([0, 1, 0]);
    });
  });

  describe('delete', () => {
    it('should delete an existing vector', () => {
      index.insert({ id: 'test', vector: [1, 2, 3] });
      expect(index.size).toBe(1);
      
      const result = index.delete('test');
      
      expect(result).toBe(true);
      expect(index.size).toBe(0);
    });

    it('should return false for non-existent vector', () => {
      const result = index.delete('nonexistent');
      expect(result).toBe(false);
    });

    it('should handle deletion of entry point', () => {
      index.insert({ id: 'a', vector: [1, 0, 0] });
      index.insert({ id: 'b', vector: [0, 1, 0] });
      
      index.delete('a');
      
      expect(index.size).toBe(1);
      expect(index.get('b')).toBeDefined();
    });
  });

  describe('search', () => {
    beforeEach(() => {
      // Insert 100 deterministic vectors
      for (let i = 0; i < 100; i++) {
        index.insert({
          id: `vec-${i}`,
          vector: deterministicVector(i, 64),
        });
      }
    });

    it('should return k results', () => {
      const query = deterministicVector(0, 64);
      const results = index.search(query, 10);
      
      expect(results.length).toBe(10);
    });

    it('should return most similar vector first', () => {
      const query = deterministicVector(42, 64);
      const results = index.search(query, 1);
      
      expect(results[0].record.id).toBe('vec-42');
      expect(results[0].score).toBeCloseTo(0, 5);
    });

    it('should return empty array for empty index', () => {
      index.clear();
      const results = index.search([1, 2, 3], 10);
      expect(results).toEqual([]);
    });

    it('should handle k larger than index size', () => {
      index.clear();
      index.insert({ id: 'only', vector: [1, 0, 0] });
      
      const results = index.search([1, 0, 0], 100);
      expect(results.length).toBe(1);
    });
  });

  describe('clear', () => {
    it('should clear all vectors', () => {
      for (let i = 0; i < 50; i++) {
        index.insert({ id: `vec-${i}`, vector: randomVector(32) });
      }
      
      index.clear();
      
      expect(index.size).toBe(0);
      expect(index.getIds()).toEqual([]);
    });
  });

  describe('getIds', () => {
    it('should return all IDs', () => {
      index.insert({ id: 'a', vector: [1, 0] });
      index.insert({ id: 'b', vector: [0, 1] });
      index.insert({ id: 'c', vector: [1, 1] });
      
      const ids = index.getIds();
      
      expect(ids).toContain('a');
      expect(ids).toContain('b');
      expect(ids).toContain('c');
    });
  });

  describe('performance', () => {
    it('should handle 1000 vectors efficiently', () => {
      const start = performance.now();
      
      // Insert 1000 vectors
      for (let i = 0; i < 1000; i++) {
        index.insert({
          id: `vec-${i}`,
          vector: randomVector(128),
        });
      }
      
      const insertTime = performance.now() - start;
      console.log(`Insert 1000 vectors: ${insertTime.toFixed(2)}ms`);
      
      // Search
      const searchStart = performance.now();
      const results = index.search(randomVector(128), 10);
      const searchTime = performance.now() - searchStart;
      
      console.log(`Search: ${searchTime.toFixed(2)}ms`);
      
      expect(results.length).toBe(10);
      expect(insertTime).toBeLessThan(5000); // Should be under 5 seconds
      expect(searchTime).toBeLessThan(100); // Search should be under 100ms
    });
  });

  describe('different metrics', () => {
    it('should work with euclidean distance', () => {
      const euclideanIndex = new HNSWIndex({}, 'euclidean');
      
      euclideanIndex.insert({ id: 'a', vector: [0, 0] });
      euclideanIndex.insert({ id: 'b', vector: [1, 1] });
      euclideanIndex.insert({ id: 'c', vector: [10, 10] });
      
      const results = euclideanIndex.search([0, 0], 2);
      
      expect(results[0].record.id).toBe('a');
      expect(results[1].record.id).toBe('b');
    });

    it('should work with dot product', () => {
      const dotIndex = new HNSWIndex({}, 'dot');
      
      dotIndex.insert({ id: 'a', vector: [1, 0] });
      dotIndex.insert({ id: 'b', vector: [0.5, 0.5] });
      dotIndex.insert({ id: 'c', vector: [0, 1] });
      
      const results = dotIndex.search([1, 0], 2);
      
      expect(results[0].record.id).toBe('a');
    });
  });
});
