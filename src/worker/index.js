import { Worker } from "bullmq";
import { logger } from "../lib/logger.js";
import { QUEUE_NAMES } from "../lib/queue.js";
import { getBullMQConnection } from "../lib/redis.js";

/**
 * Connect the real resume parsing handler from src/features/resumes before
 * enabling the worker. Keeping this null prevents jobs from being consumed
 * and falsely reported as completed while the handler is unimplemented.
 *
 * @type {((job: import("bullmq").Job) => Promise<unknown>) | null}
 */
const resumeParsingHandler = null;

/**
 * Standalone BullMQ worker process entrypoint.
 * Run locally with: npm run worker
 * Deploy as a separate long-running service in staging/production.
 */
function startWorkers() {
  if (!resumeParsingHandler) {
    logger.warn(
      { queue: QUEUE_NAMES.RESUME_PARSING },
      "Resume parsing handler is not connected; worker remains disabled so queued jobs are not consumed.",
    );
    return;
  }

  const connection = getBullMQConnection();

  const resumeWorker = new Worker(
    QUEUE_NAMES.RESUME_PARSING,
    async (job) => {
      logger.info({ jobId: job.id, name: job.name }, "Processing resume parsing job");
      return resumeParsingHandler(job);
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
