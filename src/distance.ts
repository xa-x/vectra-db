/**
 * Distance metric implementations
 */

import type { Vector, DistanceMetric } from './types.js';

/**
 * Calculate cosine distance between two vectors
 * Returns 0 for identical vectors, 2 for opposite vectors
 */
export function cosineDistance(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }

  if (normA === 0 || normB === 0) {
    return 1; // Maximum distance for zero vectors
  }

  const similarity = dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
  
  // Clamp to [-1, 1] to handle floating point errors
  const clampedSimilarity = Math.max(-1, Math.min(1, similarity));
  
  // Convert similarity to distance: distance = 1 - similarity
  return 1 - clampedSimilarity;
}

/**
 * Calculate euclidean distance between two vectors
 */
export function euclideanDistance(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = a[i] - b[i];
    sum += diff * diff;
  }

  return Math.sqrt(sum);
}

/**
 * Calculate dot product (negative, since higher = more similar)
 * Returns negative dot product so lower scores = more similar
 */
export function dotProduct(a: Vector, b: Vector): number {
  if (a.length !== b.length) {
    throw new Error(`Vector dimension mismatch: ${a.length} vs ${b.length}`);
  }

  let product = 0;
  for (let i = 0; i < a.length; i++) {
    product += a[i] * b[i];
  }

  // Return negative so sorting ascending gives most similar first
  return -product;
}

/**
 * Get distance function by metric name
 */
export function getDistanceFunction(metric: DistanceMetric): (a: Vector, b: Vector) => number {
  switch (metric) {
    case 'cosine':
      return cosineDistance;
    case 'euclidean':
      return euclideanDistance;
    case 'dot':
      return dotProduct;
    default:
      throw new Error(`Unknown distance metric: ${metric}`);
  }
}

/**
 * Normalize a vector to unit length
 */
export function normalizeVector(vector: Vector): Vector {
  let norm = 0;
  for (let i = 0; i < vector.length; i++) {
    norm += vector[i] * vector[i];
  }
  norm = Math.sqrt(norm);

  if (norm === 0) {
    return vector.slice(); // Return copy of zero vector
  }

  return vector.map(v => v / norm);
}

/**
 * Validate vector dimensions
 */
export function validateVector(vector: Vector, expectedDimension: number): void {
  if (!Array.isArray(vector)) {
    throw new Error('Vector must be an array');
  }
  if (vector.length !== expectedDimension) {
    throw new Error(`Vector dimension mismatch: expected ${expectedDimension}, got ${vector.length}`);
  }
  for (let i = 0; i < vector.length; i++) {
    if (typeof vector[i] !== 'number' || !Number.isFinite(vector[i])) {
      throw new Error(`Vector contains invalid value at index ${i}: ${vector[i]}`);
    }
  }
}
