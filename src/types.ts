/**
 * Core types for Vectra vector database
 */

/** Vector as array of numbers */
export type Vector = number[];

/** Distance metric options */
export type DistanceMetric = 'cosine' | 'euclidean' | 'dot';

/** Vector record stored in the database */
export interface VectorRecord {
  /** Unique identifier */
  id: string;
  /** The vector embedding */
  vector: Vector;
  /** Optional metadata for filtering */
  metadata?: Record<string, unknown>;
  /** Timestamp when inserted */
  createdAt?: number;
  /** Timestamp when last updated */
  updatedAt?: number;
}

/** Search result item */
export interface SearchResult {
  /** The vector record */
  record: VectorRecord;
  /** Distance/similarity score (lower is more similar for cosine/euclidean) */
  score: number;
}

/** Query options */
export interface QueryOptions {
  /** Number of results to return (default: 10) */
  k?: number;
  /** Filter by metadata */
  filter?: MetadataFilter;
  /** Minimum similarity threshold (0-1 for cosine) */
  minScore?: number;
  /** Include vector in results (default: false for performance) */
  includeVector?: boolean;
}

/** Metadata filter - simple key-value matching */
export type MetadataFilter = Record<string, unknown | { $eq?: unknown; $ne?: unknown; $in?: unknown[]; $nin?: unknown[]; $gt?: number; $lt?: number; $gte?: number; $lte?: number }>;

/** Insert options */
export interface InsertOptions {
  /** Overwrite if ID exists (default: false) */
  overwrite?: boolean;
}

/** Database configuration */
export interface VectraConfig {
  /** Vector dimensions (required) */
  dimension: number;
  /** Distance metric (default: 'cosine') */
  metric?: DistanceMetric;
  /** Storage backend (default: 'memory') */
  storage?: 'memory' | 'indexeddb' | 'sqlite' | 'file';
  /** Database name/collection name */
  dbName?: string;
  /** File path for file-based storage */
  filePath?: string;
  /** HNSW algorithm parameters */
  hnsw?: HNSWConfig;
}

/** HNSW algorithm configuration */
export interface HNSWConfig {
  /** Max connections per node (M) - default: 16 */
  maxConnections?: number;
  /** Max connections for layer 0 (M0) - default: 2 * M */
  maxConnections0?: number;
  /** Search candidates (efConstruction) - default: 200 */
  efConstruction?: number;
  /** Search candidates (efSearch) - default: 50 */
  efSearch?: number;
  /** Max layers - default: calculated from size */
  maxLevel?: number;
}

/** Storage adapter interface */
export interface StorageAdapter {
  /** Initialize storage */
  init(): Promise<void> | void;
  /** Get record by ID */
  get(id: string): Promise<VectorRecord | null> | VectorRecord | null;
  /** Get all records */
  getAll(): Promise<VectorRecord[]> | VectorRecord[];
  /** Get all IDs */
  getIds(): Promise<string[]> | string[];
  /** Insert or update record */
  put(record: VectorRecord): Promise<void> | void;
  /** Delete record */
  delete(id: string): Promise<boolean> | boolean;
  /** Clear all records */
  clear(): Promise<void> | void;
  /** Get count */
  count(): Promise<number> | number;
  /** Close/cleanup */
  close?(): Promise<void> | void;
}

/** Export format for portable data */
export interface VectraExport {
  version: string;
  dimension: number;
  metric: DistanceMetric;
  hnsw: Required<HNSWConfig>;
  records: VectorRecord[];
  /** HNSW graph structure */
  graph?: HNSWGraphExport;
}

/** HNSW graph export format */
export interface HNSWGraphExport {
  entryPoint: string | null;
  maxLevel: number;
  nodes: Map<string, { level: number; neighbors: Map<number, string[]> }>;
}

/** Statistics about the database */
export interface VectraStats {
  count: number;
  dimension: number;
  metric: DistanceMetric;
  storageType: string;
  dbName: string;
}
