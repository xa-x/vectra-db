/**
 * Vectra - Cross-platform vector database
 */

import type {
  Vector,
  VectorRecord,
  SearchResult,
  QueryOptions,
  InsertOptions,
  VectraConfig,
  VectraExport,
  VectraStats,
  StorageAdapter,
  MetadataFilter,
  HNSWConfig,
} from './types.js';
import { validateVector } from './distance.js';
import { HNSWIndex } from './core/hnsw.js';
import { createStorage, detectBestStorage } from './storage/index.js';

const VERSION = '1.0.0';

export class Vectra {
  private config: Required<Omit<VectraConfig, 'hnsw'>> & { hnsw: Required<HNSWConfig> };
  private storage: StorageAdapter;
  private index: HNSWIndex;
  private initialized: boolean = false;

  constructor(config: VectraConfig) {
    if (!config.dimension || config.dimension < 1) {
      throw new Error('Dimension must be a positive integer');
    }

    // Set default configuration
    this.config = {
      dimension: config.dimension,
      metric: config.metric ?? 'cosine',
      storage: config.storage ?? detectBestStorage(),
      dbName: config.dbName ?? 'vectra',
      filePath: config.filePath ?? 'vectra.json',
      hnsw: {
        maxConnections: config.hnsw?.maxConnections ?? 16,
        maxConnections0: config.hnsw?.maxConnections0 ?? 32,
        efConstruction: config.hnsw?.efConstruction ?? 200,
        efSearch: config.hnsw?.efSearch ?? 50,
        maxLevel: config.hnsw?.maxLevel ?? 16,
      },
    };

    // Create storage adapter
    this.storage = createStorage(this.config.storage as any, {
      dbName: this.config.dbName,
      filePath: this.config.filePath,
    });

    // Create HNSW index
    this.index = new HNSWIndex(this.config.hnsw, this.config.metric);
  }

  /**
   * Initialize the database
   * Must be called before using if storage requires async init (IndexedDB)
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    await this.storage.init();
    
    // Load existing records into index
    const records = await this.storage.getAll();
    for (const record of records) {
      this.index.insert(record);
    }

    this.initialized = true;
  }

  /**
   * Insert a vector into the database
   */
  async insert(
    id: string,
    vector: Vector,
    metadata?: Record<string, unknown>,
    options: InsertOptions = {}
  ): Promise<void> {
    this.ensureInitialized();

    // Validate vector
    validateVector(vector, this.config.dimension);

    // Check if exists
    const existing = await this.storage.get(id);
    if (existing && !options.overwrite) {
      throw new Error(`Record with id "${id}" already exists. Use overwrite: true to replace.`);
    }

    const now = Date.now();
    const record: VectorRecord = {
      id,
      vector,
      metadata,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    // Store in storage
    await this.storage.put(record);

    // Update index
    this.index.insert(record);
  }

  /**
   * Insert multiple vectors
   */
  async insertBatch(
    items: Array<{
      id: string;
      vector: Vector;
      metadata?: Record<string, unknown>;
    }>,
    options: InsertOptions = {}
  ): Promise<void> {
    this.ensureInitialized();

    for (const item of items) {
      await this.insert(item.id, item.vector, item.metadata, options);
    }
  }

  /**
   * Update an existing vector
   */
  async update(
    id: string,
    updates: {
      vector?: Vector;
      metadata?: Record<string, unknown>;
    }
  ): Promise<boolean> {
    this.ensureInitialized();

    const existing = await this.storage.get(id);
    if (!existing) return false;

    if (updates.vector) {
      validateVector(updates.vector, this.config.dimension);
    }

    const record: VectorRecord = {
      ...existing,
      ...updates,
      updatedAt: Date.now(),
    };

    await this.storage.put(record);
    this.index.insert(record); // Re-index

    return true;
  }

  /**
   * Get a vector by ID
   */
  async get(id: string): Promise<VectorRecord | null> {
    this.ensureInitialized();
    return this.storage.get(id);
  }

  /**
   * Delete a vector by ID
   */
  async delete(id: string): Promise<boolean> {
    this.ensureInitialized();

    const result = await this.storage.delete(id);
    if (result) {
      this.index.delete(id);
    }
    return result;
  }

  /**
   * Delete multiple vectors by ID
   */
  async deleteBatch(ids: string[]): Promise<number> {
    this.ensureInitialized();

    let count = 0;
    for (const id of ids) {
      if (await this.delete(id)) {
        count++;
      }
    }
    return count;
  }

  /**
   * Search for similar vectors
   */
  async query(
    query: Vector,
    options: QueryOptions = {}
  ): Promise<SearchResult[]> {
    this.ensureInitialized();

    const { k = 10, filter, minScore, includeVector = false } = options;

    // Validate query vector
    validateVector(query, this.config.dimension);

    // Search index (get more results than needed to account for filtering)
    const searchK = filter ? Math.max(k, 50) * 2 : Math.max(k, 50);
    let results = this.index.search(query, searchK);

    // Fetch full records with metadata for filtering
    results = await Promise.all(
      results.map(async r => {
        const record = await this.storage.get(r.record.id);
        return record ? { record, score: r.score } : r;
      })
    );

    // Apply metadata filter
    if (filter) {
      results = results.filter(r => this.matchesFilter(r.record, filter));
    }

    // Apply min score filter
    if (minScore !== undefined) {
      // For cosine, score is distance (1 - similarity), so we want score <= (1 - minScore)
      results = results.filter(r => r.score <= (1 - minScore));
    }

    // Limit to k results
    results = results.slice(0, k);

    // Remove vectors if not requested
    if (!includeVector) {
      results = results.map(r => ({
        record: { 
          id: r.record.id, 
          vector: [],
          metadata: r.record.metadata 
        } as VectorRecord,
        score: r.score,
      }));
    }

    return results;
  }

  /**
   * Get all IDs
   */
  async getIds(): Promise<string[]> {
    this.ensureInitialized();
    return this.storage.getIds();
  }

  /**
   * Get count of vectors
   */
  async count(): Promise<number> {
    this.ensureInitialized();
    return this.storage.count();
  }

  /**
   * Clear all vectors
   */
  async clear(): Promise<void> {
    this.ensureInitialized();
    await this.storage.clear();
    this.index.clear();
  }

  /**
   * Get database statistics
   */
  async stats(): Promise<VectraStats> {
    this.ensureInitialized();

    return {
      count: await this.storage.count(),
      dimension: this.config.dimension,
      metric: this.config.metric,
      storageType: this.config.storage,
      dbName: this.config.dbName,
    };
  }

  /**
   * Export database to portable format
   */
  async export(): Promise<VectraExport> {
    this.ensureInitialized();

    const records = await this.storage.getAll();

    return {
      version: VERSION,
      dimension: this.config.dimension,
      metric: this.config.metric,
      hnsw: this.config.hnsw,
      records,
    };
  }

  /**
   * Import database from portable format
   */
  async import(data: VectraExport): Promise<number> {
    this.ensureInitialized();

    if (data.dimension !== this.config.dimension) {
      throw new Error(
        `Dimension mismatch: database is ${this.config.dimension}, import is ${data.dimension}`
      );
    }

    let count = 0;
    for (const record of data.records) {
      if (record.id && Array.isArray(record.vector)) {
        await this.storage.put(record);
        this.index.insert(record);
        count++;
      }
    }

    return count;
  }

  /**
   * Close the database
   */
  async close(): Promise<void> {
    if (this.storage.close) {
      await this.storage.close();
    }
    this.index.clear();
    this.initialized = false;
  }

  /**
   * Check if filter matches record
   */
  private matchesFilter(record: VectorRecord, filter: MetadataFilter): boolean {
    if (!record.metadata) return false;

    for (const [key, condition] of Object.entries(filter)) {
      const value = record.metadata[key];

      if (typeof condition === 'object' && condition !== null) {
        // Complex filter
        const c = condition as any;

        if (c.$eq !== undefined && value !== c.$eq) return false;
        if (c.$ne !== undefined && value === c.$ne) return false;
        if (c.$in !== undefined && !c.$in.includes(value)) return false;
        if (c.$nin !== undefined && c.$nin.includes(value)) return false;
        if (c.$gt !== undefined && (typeof value !== 'number' || value <= c.$gt)) return false;
        if (c.$lt !== undefined && (typeof value !== 'number' || value >= c.$lt)) return false;
        if (c.$gte !== undefined && (typeof value !== 'number' || value < c.$gte)) return false;
        if (c.$lte !== undefined && (typeof value !== 'number' || value > c.$lte)) return false;
      } else {
        // Simple equality filter
        if (value !== condition) return false;
      }
    }

    return true;
  }

  /**
   * Ensure database is initialized
   */
  private ensureInitialized(): void {
    if (!this.initialized) {
      // Auto-initialize for sync storage
      if (this.config.storage === 'memory' || this.config.storage === 'file' || this.config.storage === 'sqlite') {
        this.storage.init();
        
        // Load existing records into index
        const recordsResult = this.storage.getAll();
        const records = recordsResult instanceof Promise ? [] : recordsResult;
        for (const record of records) {
          this.index.insert(record);
        }
        
        this.initialized = true;
      } else {
        throw new Error('Database not initialized. Call init() first.');
      }
    }
  }
}

// Export types
export type {
  Vector,
  VectorRecord,
  SearchResult,
  QueryOptions,
  InsertOptions,
  VectraConfig,
  VectraExport,
  VectraStats,
  StorageAdapter,
  MetadataFilter,
  DistanceMetric,
  HNSWConfig,
} from './types.js';

// Export utilities
export { 
  cosineDistance, 
  euclideanDistance, 
  dotProduct, 
  normalizeVector 
} from './distance.js';

// Export storage adapters
export { 
  MemoryStorage, 
  IndexedDBStorage, 
  SQLiteStorage, 
  FileStorage,
  createStorage,
  detectBestStorage,
} from './storage/index.js';

// Export HNSW index
export { HNSWIndex } from './core/hnsw.js';
