import { Queue } from "bullmq";
import { getBullMQConnection } from "./redis.js";

export const QUEUE_NAMES = {
  RESUME_PARSING: "resume-parsing",
  EMBEDDINGS: "embeddings",
  NOTIFICATIONS: "notifications",
};

const queues = new Map();

/**
 * Returns a lazily-initialized BullMQ queue singleton.
 */
export function getQueue(name) {
  let queue = queues.get(name);
  if (!queue) {
    queue = new Queue(name, {
      connection: getBullMQConnection(),
      defaultJobOptions: {
        attempts: 3,
        backoff: {
          type: "exponential",
          delay: 1000,
        },
        removeOnComplete: { count: 100 },
        removeOnFail: { count: 500 },
      },
    });
    queues.set(name, queue);
  }
  return queue;
}
