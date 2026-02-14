/**
 * HNSW (Hierarchical Navigable Small World) algorithm implementation
 * Based on the paper: https://arxiv.org/abs/1603.09320
 */

import type { Vector, VectorRecord, HNSWConfig, DistanceMetric, SearchResult } from '../types.js';
import { getDistanceFunction } from '../distance.js';

/** Default HNSW configuration */
const DEFAULT_CONFIG: Required<HNSWConfig> = {
  maxConnections: 16,
  maxConnections0: 32,
  efConstruction: 200,
  efSearch: 50,
  maxLevel: 16,
};

/** Node in the HNSW graph */
interface HNSWNode {
  id: string;
  vector: Vector;
  level: number;
  neighbors: Map<number, Set<string>>; // level -> neighbor IDs
}

/** Priority queue item */
interface QueueItem {
  id: string;
  distance: number;
}

/**
 * Simple min-heap priority queue
 */
class MinHeap {
  private heap: QueueItem[] = [];

  push(item: QueueItem): void {
    this.heap.push(item);
    this.bubbleUp(this.heap.length - 1);
  }

  pop(): QueueItem | undefined {
    if (this.heap.length === 0) return undefined;
    const item = this.heap[0];
    const last = this.heap.pop()!;
    if (this.heap.length > 0) {
      this.heap[0] = last;
      this.bubbleDown(0);
    }
    return item;
  }

  peek(): QueueItem | undefined {
    return this.heap[0];
  }

  get length(): number {
    return this.heap.length;
  }

  toArray(): QueueItem[] {
    return [...this.heap].sort((a, b) => a.distance - b.distance);
  }

  /** Get the maximum distance item (furthest) */
  max(): QueueItem | undefined {
    if (this.heap.length === 0) return undefined;
    let maxItem = this.heap[0];
    for (const item of this.heap) {
      if (item.distance > maxItem.distance) {
        maxItem = item;
      }
    }
    return maxItem;
  }

  /** Remove items beyond max size, keeping closest ones */
  trim(maxSize: number): void {
    if (this.heap.length <= maxSize) return;
    this.heap.sort((a, b) => a.distance - b.distance);
    this.heap = this.heap.slice(0, maxSize);
  }

  private bubbleUp(index: number): void {
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (this.heap[parent].distance <= this.heap[index].distance) break;
      [this.heap[parent], this.heap[index]] = [this.heap[index], this.heap[parent]];
      index = parent;
    }
  }

  private bubbleDown(index: number): void {
    const length = this.heap.length;
    while (true) {
      const left = 2 * index + 1;
      const right = 2 * index + 2;
      let smallest = index;

      if (left < length && this.heap[left].distance < this.heap[smallest].distance) {
        smallest = left;
      }
      if (right < length && this.heap[right].distance < this.heap[smallest].distance) {
        smallest = right;
      }
      if (smallest === index) break;

      [this.heap[smallest], this.heap[index]] = [this.heap[index], this.heap[smallest]];
      index = smallest;
    }
  }
}

/**
 * HNSW index for approximate nearest neighbor search
 */
export class HNSWIndex {
  private config: Required<HNSWConfig>;
  private distance: (a: Vector, b: Vector) => number;
  private nodes: Map<string, HNSWNode> = new Map();
  private entryPoint: string | null = null;
  private maxLevel: number = -1;
  private readonly mL: number;

  constructor(
    config: HNSWConfig = {},
    metric: DistanceMetric = 'cosine'
  ) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    // Ensure maxConnections0 is set
    if (!config.maxConnections0) {
      this.config.maxConnections0 = this.config.maxConnections * 2;
    }
    this.distance = getDistanceFunction(metric);
    // Level multiplier for random level generation
    this.mL = 1 / Math.log(this.config.maxConnections);
  }

  /**
   * Insert a vector into the index
   */
  insert(record: VectorRecord): void {
    const { id, vector } = record;

    // If node already exists, remove it first
    if (this.nodes.has(id)) {
      this.delete(id);
    }

    const level = this.randomLevel();
    const node: HNSWNode = {
      id,
      vector,
      level,
      neighbors: new Map(),
    };

    // Initialize neighbor sets for each level
    for (let l = 0; l <= level; l++) {
      node.neighbors.set(l, new Set());
    }

    this.nodes.set(id, node);

    // First node - set as entry point
    if (this.entryPoint === null) {
      this.entryPoint = id;
      this.maxLevel = level;
      return;
    }

    // Find entry point for insertion
    let currentEntryPoint = this.entryPoint;

    // Greedy search from top level down to level + 1
    if (level < this.maxLevel) {
      for (let l = this.maxLevel; l > level; l--) {
        const result = this.searchLayer(vector, [currentEntryPoint], 1, l);
        if (result.length > 0) {
          currentEntryPoint = result[0].record.id;
        }
      }
    }

    // Insert at each level from level down to 0
    for (let l = Math.min(level, this.maxLevel); l >= 0; l--) {
      const ef = this.config.efConstruction;
      const results = this.searchLayer(vector, [currentEntryPoint], ef, l);
      
      const maxConn = l === 0 ? this.config.maxConnections0 : this.config.maxConnections;
      const neighbors = this.selectNeighbors(results, maxConn);

      // Add bidirectional connections
      for (const neighborId of neighbors) {
        node.neighbors.get(l)!.add(neighborId);
        this.connectNeighbor(neighborId, id, l, maxConn);
      }
    }

    // Update entry point if this node's level is higher
    if (level > this.maxLevel) {
      this.entryPoint = id;
      this.maxLevel = level;
    }
  }

  /**
   * Delete a vector from the index
   */
  delete(id: string): boolean {
    const node = this.nodes.get(id);
    if (!node) return false;

    // Remove connections from neighbors
    for (const [level, neighbors] of node.neighbors) {
      for (const neighborId of neighbors) {
        const neighbor = this.nodes.get(neighborId);
        if (neighbor) {
          neighbor.neighbors.get(level)?.delete(id);
        }
      }
    }

    this.nodes.delete(id);

    // Update entry point if needed
    if (this.entryPoint === id) {
      if (this.nodes.size === 0) {
        this.entryPoint = null;
        this.maxLevel = -1;
      } else {
        // Find new entry point with highest level
        let maxLevel = -1;
        let newEntryPoint: string | null = null;
        for (const [nodeId, node] of this.nodes) {
          if (node.level > maxLevel) {
            maxLevel = node.level;
            newEntryPoint = nodeId;
          }
        }
        this.entryPoint = newEntryPoint;
        this.maxLevel = maxLevel;
      }
    }

    return true;
  }

  /**
   * Search for k nearest neighbors
   */
  search(
    query: Vector,
    k: number,
    ef?: number
  ): SearchResult[] {
    if (this.entryPoint === null || this.nodes.size === 0) {
      return [];
    }

    const searchEf = ef ?? Math.max(k, this.config.efSearch);
    let currentEntryPoint = this.entryPoint;

    // Traverse from top level down to level 1
    for (let l = this.maxLevel; l > 0; l--) {
      const result = this.searchLayer(query, [currentEntryPoint], 1, l);
      if (result.length > 0) {
        currentEntryPoint = result[0].record.id;
      }
    }

    // Search at level 0 with ef candidates
    const results = this.searchLayer(query, [currentEntryPoint], searchEf, 0);

    // Return top k results
    return results.slice(0, k);
  }

  /**
   * Get node by ID
   */
  get(id: string): HNSWNode | undefined {
    return this.nodes.get(id);
  }

  /**
   * Get all node IDs
   */
  getIds(): string[] {
    return Array.from(this.nodes.keys());
  }

  /**
   * Get node count
   */
  get size(): number {
    return this.nodes.size;
  }

  /**
   * Clear the index
   */
  clear(): void {
    this.nodes.clear();
    this.entryPoint = null;
    this.maxLevel = -1;
  }

  /**
   * Search within a single layer
   */
  private searchLayer(
    query: Vector,
    entryPoints: string[],
    ef: number,
    level: number
  ): SearchResult[] {
    const visited = new Set<string>(entryPoints);
    const candidates = new MinHeap();
    const results = new MinHeap();

    for (const ep of entryPoints) {
      const node = this.nodes.get(ep);
      if (node) {
        const dist = this.distance(query, node.vector);
        candidates.push({ id: ep, distance: dist });
        results.push({ id: ep, distance: dist });
      }
    }

    while (candidates.length > 0) {
      const candidate = candidates.pop()!;
      const furthestResult = results.max();

      // If candidate is further than the furthest result, we're done
      if (furthestResult && candidate.distance > furthestResult.distance) {
        break;
      }

      const candidateNode = this.nodes.get(candidate.id);
      if (!candidateNode) continue;

      const neighbors = candidateNode.neighbors.get(level);
      if (!neighbors) continue;

      for (const neighborId of neighbors) {
        if (visited.has(neighborId)) continue;
        visited.add(neighborId);

        const neighborNode = this.nodes.get(neighborId);
        if (!neighborNode) continue;

        const dist = this.distance(query, neighborNode.vector);
        const furthest = results.max();

        if (results.length < ef || (furthest && dist < furthest.distance)) {
          candidates.push({ id: neighborId, distance: dist });
          results.push({ id: neighborId, distance: dist });

          if (results.length > ef) {
            results.trim(ef);
          }
        }
      }
    }

    return results.toArray().map(item => ({
      record: { id: item.id, vector: this.nodes.get(item.id)!.vector },
      score: item.distance,
    }));
  }

  /**
   * Select neighbors using simple heuristic
   */
  private selectNeighbors(candidates: SearchResult[], maxConn: number): string[] {
    return candidates
      .slice(0, maxConn)
      .map(c => c.record.id);
  }

  /**
   * Connect a neighbor bidirectionally with pruning
   */
  private connectNeighbor(
    nodeId: string,
    newNeighborId: string,
    level: number,
    maxConn: number
  ): void {
    const node = this.nodes.get(nodeId);
    if (!node) return;

    const neighbors = node.neighbors.get(level);
    if (!neighbors) return;

    neighbors.add(newNeighborId);

    // Prune if exceeds max connections
    if (neighbors.size > maxConn) {
      const nodeVector = node.vector;
      const candidates: SearchResult[] = [];

      for (const neighborId of neighbors) {
        const neighbor = this.nodes.get(neighborId);
        if (neighbor) {
          candidates.push({
            record: { id: neighborId, vector: neighbor.vector },
            score: this.distance(nodeVector, neighbor.vector),
          });
        }
      }

      // Keep closest neighbors
      candidates.sort((a, b) => a.score - b.score);
      const newNeighbors = new Set(
        candidates.slice(0, maxConn).map(c => c.record.id)
      );
      node.neighbors.set(level, newNeighbors);
    }
  }

  /**
   * Generate random level for new node
   */
  private randomLevel(): number {
    let level = 0;
    while (Math.random() < this.mL && level < this.config.maxLevel) {
      level++;
    }
    return level;
  }
}
