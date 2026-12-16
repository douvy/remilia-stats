import { Redis } from '@upstash/redis';
import { createClient } from 'redis';

// The subset of commands shared by Upstash, node-redis and the dev mock.
// Upstash returns parsed JSON from get(); node-redis returns the raw string.
export interface RedisClient {
  get(key: string): Promise<unknown>;
  set(key: string, value: string, options?: { ex: number }): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

// Handles both return styles of get()
export function parseStored<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T;
}

// The two client libraries name the hash commands differently: Upstash uses
// hgetall/hset, node-redis uses hGetAll/hSet.
type NodeRedisHashes = {
  hGetAll(key: string): Promise<Record<string, string>>;
  hSet(key: string, entries: Record<string, string>): Promise<unknown>;
};
type UpstashHashes = {
  hgetall(key: string): Promise<Record<string, unknown> | null>;
  hset(key: string, entries: Record<string, string>): Promise<unknown>;
};

// Told apart by method name. `instanceof Redis` is not reliable: the package
// ships separate ESM and CommonJS builds, each with its own class.
export function isNodeRedis(client: object): boolean {
  return typeof (client as Partial<NodeRedisHashes>).hGetAll === 'function';
}

export async function hashGetAll(client: RedisClient, key: string): Promise<Record<string, unknown>> {
  const all = isNodeRedis(client)
    ? await (client as unknown as NodeRedisHashes).hGetAll(key)
    : await (client as unknown as UpstashHashes).hgetall(key);
  return all ?? {};
}

export async function hashSet(client: RedisClient, key: string, entries: Record<string, string>): Promise<void> {
  if (Object.keys(entries).length === 0) return;
  if (isNodeRedis(client)) await (client as unknown as NodeRedisHashes).hSet(key, entries);
  else await (client as unknown as UpstashHashes).hset(key, entries);
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- two client libraries with different types
let redis: any = null;

export async function getRedisClient() {
  if (redis) {
    console.log('♻️  Reusing existing Redis connection');
    return redis;
  }

  try {
    const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';

    // Use Upstash Redis for remote connections
    if (redisUrl.includes('upstash.io')) {
      const url = process.env.UPSTASH_REDIS_REST_URL;
      const token = process.env.UPSTASH_REDIS_REST_TOKEN;

      if (!url || !token) {
        throw new Error('UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN required for Upstash');
      }

      redis = new Redis({ url, token });
      console.log('✅ Redis connected successfully (Upstash)');
      return redis;
    }

    // Use standard Redis client for local connections
    redis = createClient({ url: redisUrl });

    redis.on('error', (err: unknown) => {
      console.error('Redis Client Error:', err);
    });

    redis.on('connect', () => {
      console.log('✅ Redis connected successfully');
    });

    await redis.connect();
    return redis;

  } catch (error) {
    console.error('❌ Failed to connect to Redis:', error);
    console.log('💡 Make sure Redis is running locally or REDIS_URL is set');

    // Return a mock Redis client for development
    return {
      set: async (key: string, value: string) => {
        console.log(`Mock Redis SET: ${key} = ${value.substring(0, 100)}...`);
      },
      get: async (key: string) => {
        console.log(`Mock Redis GET: ${key}`);
        return null;
      },
      del: async (key: string) => {
        console.log(`Mock Redis DEL: ${key}`);
      }
    };
  }
}

export async function disconnectRedis() {
  if (redis) {
    try {
      if (redis.disconnect) await redis.disconnect();
      else if (redis.quit) await redis.quit();
    } catch {
      // Ignore disconnect errors
    }
    redis = null;
  }
}

export function resetRedisClient() {
  redis = null;
}