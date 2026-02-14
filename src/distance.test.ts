/**
 * Tests for distance metrics
 */

import { describe, it, expect } from 'vitest';
import {
  cosineDistance,
  euclideanDistance,
  dotProduct,
  normalizeVector,
  validateVector,
  getDistanceFunction,
} from './distance.js';

describe('cosineDistance', () => {
  it('should return 0 for identical vectors', () => {
    const v = [1, 2, 3];
    expect(cosineDistance(v, v)).toBeCloseTo(0, 10);
  });

  it('should return 2 for opposite vectors', () => {
    const v1 = [1, 0, 0];
    const v2 = [-1, 0, 0];
    expect(cosineDistance(v1, v2)).toBeCloseTo(2, 10);
  });

  it('should return 1 for orthogonal vectors', () => {
    const v1 = [1, 0, 0];
    const v2 = [0, 1, 0];
    expect(cosineDistance(v1, v2)).toBeCloseTo(1, 10);
  });

  it('should handle normalized vectors', () => {
    const v1 = normalizeVector([1, 2, 3]);
    const v2 = normalizeVector([2, 4, 6]);
    expect(cosineDistance(v1, v2)).toBeCloseTo(0, 10);
  });

  it('should throw on dimension mismatch', () => {
    expect(() => cosineDistance([1, 2], [1, 2, 3])).toThrow('dimension mismatch');
  });

  it('should return 1 for zero vectors', () => {
    expect(cosineDistance([0, 0, 0], [1, 2, 3])).toBe(1);
  });
});

describe('euclideanDistance', () => {
  it('should return 0 for identical vectors', () => {
    const v = [1, 2, 3];
    expect(euclideanDistance(v, v)).toBe(0);
  });

  it('should calculate correct distance', () => {
    const v1 = [0, 0, 0];
    const v2 = [1, 1, 1];
    expect(euclideanDistance(v1, v2)).toBeCloseTo(Math.sqrt(3), 10);
  });

  it('should throw on dimension mismatch', () => {
    expect(() => euclideanDistance([1, 2], [1, 2, 3])).toThrow('dimension mismatch');
  });
});

describe('dotProduct', () => {
  it('should calculate dot product correctly', () => {
    const v1 = [1, 2, 3];
    const v2 = [4, 5, 6];
    // Dot product = 1*4 + 2*5 + 3*6 = 32
    // Returns negative for sorting purposes
    expect(dotProduct(v1, v2)).toBe(-32);
  });

  it('should return 0 for orthogonal vectors', () => {
    const v1 = [1, 0, 0];
    const v2 = [0, 1, 0];
    expect(dotProduct(v1, v2)).toBeCloseTo(0, 10);
  });

  it('should throw on dimension mismatch', () => {
    expect(() => dotProduct([1, 2], [1, 2, 3])).toThrow('dimension mismatch');
  });
});

describe('normalizeVector', () => {
  it('should normalize to unit length', () => {
    const v = [3, 4];
    const normalized = normalizeVector(v);
    
    // Length should be 1
    const length = Math.sqrt(normalized.reduce((sum, x) => sum + x * x, 0));
    expect(length).toBeCloseTo(1, 10);
  });

  it('should preserve direction', () => {
    const v = [3, 4];
    const normalized = normalizeVector(v);
    
    // Should be [0.6, 0.8] (3/5, 4/5)
    expect(normalized[0]).toBeCloseTo(0.6, 10);
    expect(normalized[1]).toBeCloseTo(0.8, 10);
  });

  it('should handle zero vector', () => {
    const v = [0, 0, 0];
    const normalized = normalizeVector(v);
    expect(normalized).toEqual([0, 0, 0]);
  });

  it('should not modify original vector', () => {
    const v = [3, 4];
    const original = [...v];
    normalizeVector(v);
    expect(v).toEqual(original);
  });
});

describe('validateVector', () => {
  it('should pass for valid vector', () => {
    expect(() => validateVector([1, 2, 3], 3)).not.toThrow();
  });

  it('should throw on dimension mismatch', () => {
    expect(() => validateVector([1, 2], 3)).toThrow('dimension mismatch');
  });

  it('should throw for non-array', () => {
    expect(() => validateVector('not an array' as any, 3)).toThrow('must be an array');
  });

  it('should throw for non-numeric values', () => {
    expect(() => validateVector([1, 'two' as any, 3], 3)).toThrow('invalid value');
  });

  it('should throw for NaN', () => {
    expect(() => validateVector([1, NaN, 3], 3)).toThrow('invalid value');
  });

  it('should throw for Infinity', () => {
    expect(() => validateVector([1, Infinity, 3], 3)).toThrow('invalid value');
  });
});

describe('getDistanceFunction', () => {
  it('should return cosine function', () => {
    const fn = getDistanceFunction('cosine');
    expect(fn([1, 0], [1, 0])).toBeCloseTo(0, 10);
  });

  it('should return euclidean function', () => {
    const fn = getDistanceFunction('euclidean');
    expect(fn([0, 0], [3, 4])).toBe(5);
  });

  it('should return dot product function', () => {
    const fn = getDistanceFunction('dot');
    expect(fn([1, 2], [3, 4])).toBe(-11);
  });

  it('should throw for unknown metric', () => {
    expect(() => getDistanceFunction('unknown' as any)).toThrow('Unknown distance metric');
  });
});
