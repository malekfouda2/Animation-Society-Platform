/**
 * Background worker: expiry reminders and email retries. It reuses the API's services and keeps its
 * state in MongoDB, so a restart loses nothing and a repeat run sends nothing twice.
 *
 *   npm run worker -w @as/api
 *   npm run worker -w @as/api -- --once
 */
import { EnvValidationError, loadEnv } from "./config/env.js";
import { connectDatabase } from "./db/mongo.js";
import { createSecretBox } from "./features/auth/secrets.js";
import { createMailer, localInboxTransport } from "./features/email/email.service.js";
import { createMediaService } from "./features/media/media.service.js";
import { createCardRenderer } from "./features/members/card.renderer.js";
import { createMembersService, type MembersService } from "./features/members/members.service.js";
import { createLogger } from "./logger.js";
import { resolve } from "node:path";

const TICK_MS = 15 * 60_000;
const LEASE_MS = 10 * 60_000;
const LEASE = "membership-jobs";

/** One pass. Skipped when another worker holds the lease. */
export async function runJobs(members: MembersService): Promise<{ ran: boolean; reminders: number; retried: number; failed: number }> {
  if (!(await members.acquireLease(LEASE, LEASE_MS))) return { ran: false, reminders: 0, retried: 0, failed: 0 };
  try {
    const reminders = await members.sendExpiryReminders();
    const { retried, failed } = await members.retryEmails();
    return { ran: true, reminders, retried, failed };
  } finally {
    await members.releaseLease(LEASE);
  }
}

async function main(): Promise<void> {
  let env;
  try {
    env = loadEnv();
  } catch (err) {
    if (err instanceof EnvValidationError) {
      process.stderr.write(`${err.message}\n`);
      process.exit(1);
    }
    throw err;
  }
  const logger = createLogger(env.LOG_LEVEL);
  if (env.EMAIL_MODE !== "mock") {
    logger.fatal({ emailMode: env.EMAIL_MODE }, "no email adapter is implemented for this EMAIL_MODE yet");
    process.exit(1);
  }
  const database = await connectDatabase(env.MONGODB_URI);
  const members = createMembersService({
    mailer: createMailer(localInboxTransport),
    publicOrigin: env.PUBLIC_ORIGIN,
    box: createSecretBox(env.MFA_ENCRYPTION_KEY),
    photos: createMediaService({ dir: resolve(env.MEDIA_DIR) }),
    renderCard: createCardRenderer({ chromePath: env.CARD_CHROME_PATH }),
  });
  const tick = async () => {
    try {
      logger.info(await runJobs(members), "worker pass finished");
    } catch (err) {
      logger.error({ err }, "worker pass failed; will retry on the next tick");
    }
  };
  if (process.argv.includes("--once")) {
    await tick();
    await database.disconnect();
    return;
  }
  await tick();
  const timer = setInterval(() => { void tick(); }, TICK_MS);
  const stop = () => {
    clearInterval(timer);
    void database.disconnect().finally(() => process.exit(0));
  };
  process.on("SIGTERM", stop);
  process.on("SIGINT", stop);
}

if (process.argv[1] && /worker\.(ts|js)$/.test(process.argv[1])) void main();
