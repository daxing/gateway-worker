/**
 * Worker Configuration Types
 */

export interface RedisConfig {
  /** Redis URL (e.g., redis://localhost:6379 or redis://:password@host:port) */
  url?: string;
  /** Redis host */
  host?: string;
  /** Redis port */
  port?: number;
  /** Redis password */
  password?: string;
  /** Redis database index */
  db?: number;
}

export interface CircuitBreakerConfig {
  /** Number of failures before opening circuit */
  failureThreshold?: number;
  /** Number of successes to close circuit */
  successThreshold?: number;
  /** Time to wait before trying again (ms) */
  openTimeout?: number;
  /** Maximum pending requests */
  maxPendingRequests?: number;
}

export interface PersistenceConfig {
  /** Enable persistence */
  enabled?: boolean;
  /** Snapshot interval in milliseconds */
  snapshotInterval?: number;
  /** Event flush interval in milliseconds */
  eventFlushInterval?: number;
  /** Snapshot TTL in seconds */
  snapshotTTL?: number;
  /** Event TTL in seconds */
  eventTTL?: number;
}

export interface AdminConfig {
  /** Admin API port */
  port?: number;
  /** Enable admin API */
  enabled?: boolean;
}

/**
 * Authentication result from custom auth handler
 */
export interface AuthResult {
  /** Whether authentication is valid */
  valid: boolean;
  /** User ID (required if valid is true) */
  userId?: string;
  /** Error message (if valid is false) */
  error?: string;
  /** Additional user data to attach to the session */
  userData?: Record<string, unknown>;
}

/**
 * Custom authentication handler function
 * Developers can provide their own authentication logic
 */
export type AuthHandler = (token: string) => Promise<AuthResult> | AuthResult;

export interface WorkerConfig {
  /** Worker unique identifier (auto-generated if not provided) */
  id?: string;
  /** Redis configuration */
  redis: RedisConfig | string;
  /** Maximum number of rooms this worker can handle */
  maxRooms?: number;
  /** Room types to register */
  rooms?: Record<string, new (...args: any[]) => any>;
  /** Circuit breaker configuration */
  circuitBreaker?: CircuitBreakerConfig;
  /** Admin API configuration */
  admin?: AdminConfig;
  /** Persistence configuration */
  persistence?: PersistenceConfig;
  /** 
   * Custom authentication handler
   * If not provided, uses default pass-through authentication (token = userId)
   * 
   * @example
   * ```typescript
   * auth: async (token) => {
   *   const user = await myAuthService.verify(token);
   *   return user ? { valid: true, userId: user.id } : { valid: false, error: 'INVALID_TOKEN' };
   * }
   * ```
   */
  auth?: AuthHandler;
}

/**
 * Normalize Redis config from string or object
 */
export function normalizeRedisConfig(config: RedisConfig | string): RedisConfig {
  if (typeof config === 'string') {
    const url = new URL(config);
    return {
      host: url.hostname,
      port: parseInt(url.port) || 6379,
      password: url.password || undefined,
      db: url.pathname ? parseInt(url.pathname.slice(1)) : 0,
    };
  }
  return config;
}

/**
 * Default configurations
 */
export const DEFAULT_CIRCUIT_BREAKER_CONFIG: Required<CircuitBreakerConfig> = {
  failureThreshold: 10,
  successThreshold: 5,
  openTimeout: 30000,
  maxPendingRequests: 1000,
};

export const DEFAULT_ADMIN_CONFIG: Required<AdminConfig> = {
  port: 27300,
  enabled: true,
};
