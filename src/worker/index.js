import { Worker } from "bullmq";
import { logger } from "../lib/logger.js";
import { QUEUE_NAMES } from "../lib/queue.js";
import { getBullMQConnection } from "../lib/redis.js";

/**
 * Standalone BullMQ worker process entrypoint.
 * Run locally with: npm run worker
 * Deploy as a separate long-running service in staging/production.
 */
function startWorkers() {
  const connection = getBullMQConnection();

  const resumeWorker = new Worker(
    QUEUE_NAMES.RESUME_PARSING,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, "Processing resume parsing job");
      // TODO: plug in src/features/resumes job handler
      return { processed: true };
    },
    { connection },
  );

  resumeWorker.on("failed", (job, err) => {
    logger.error({ jobId: job?.id, err }, "Resume parsing job failed");
  });

  logger.info("HireMind AI BullMQ workers started");

  const shutdown = async () => {
    logger.info("Shutting down BullMQ workers...");
    await resumeWorker.close();
    await connection.quit();
    process.exit(0);
  };

  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

startWorkers();
