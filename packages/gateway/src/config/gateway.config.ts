/**
 * Gateway Configuration Types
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

export interface WebSocketConfig {
  /** WebSocket server port */
  port?: number;
  /** Maximum connections per gateway */
  maxConnections?: number;
  /** Heartbeat interval in milliseconds */
  heartbeatInterval?: number;
  /** Heartbeat timeout in milliseconds */
  heartbeatTimeout?: number;
  /** Idle connection timeout (after auth, before joining room) in milliseconds */
  idleConnectionTimeout?: number;
}

export interface RateLimitConfig {
  /** New connections per second */
  connections?: number;
  /** Messages per connection per second */
  messages?: number;
  /** Message burst limit */
  burst?: number;
  /** Global messages per second */
  global?: number;
}

export interface AdminConfig {
  /** Admin API port */
  port?: number;
  /** Enable admin API */
  enabled?: boolean;
}

export interface GatewayConfig {
  /** Gateway unique identifier (auto-generated if not provided) */
  id?: string;
  /** Redis configuration */
  redis: RedisConfig | string;
  /** WebSocket server port (shorthand for ws.port) */
  port?: number;
  /** WebSocket configuration */
  ws?: WebSocketConfig;
  /** Rate limiting configuration */
  rateLimit?: RateLimitConfig;
  /** Admin API configuration */
  admin?: AdminConfig;
}

/**
 * Normalize Redis config from string or object
 */
export function normalizeRedisConfig(config: RedisConfig | string): RedisConfig {
  if (typeof config === 'string') {
    // Parse redis://[:password@]host:port[/db]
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
export const DEFAULT_WS_CONFIG: Required<WebSocketConfig> = {
  port: 27100,
  maxConnections: 10000,
  heartbeatInterval: 30000,
  heartbeatTimeout: 90000,
  idleConnectionTimeout: 60000,
};

export const DEFAULT_RATE_LIMIT_CONFIG: Required<RateLimitConfig> = {
  connections: 100,
  messages: 50,
  burst: 100,
  global: 50000,
};

export const DEFAULT_ADMIN_CONFIG: Required<AdminConfig> = {
  port: 27200,
  enabled: true,
};
