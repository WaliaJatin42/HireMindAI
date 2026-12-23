import Redis from "ioredis";
import { requireEnv } from "./env.js";

const globalForRedis = globalThis;

/**
 * Shared Redis client for caching and general key-value operations.
 * Lazily created so importing this module does not open a socket during build.
 */
export function getRedis() {
  if (!globalForRedis.redis) {
    globalForRedis.redis = new Redis(requireEnv("REDIS_URL"), {
      maxRetriesPerRequest: 3,
      enableReadyCheck: true,
      lazyConnect: true,
    });
  }
  return globalForRedis.redis;
}

/**
 * Dedicated Redis connection configuration required by BullMQ.
 */
export function getBullMQConnection() {
  return new Redis(requireEnv("REDIS_URL"), {
    maxRetriesPerRequest: null,
  });
}
