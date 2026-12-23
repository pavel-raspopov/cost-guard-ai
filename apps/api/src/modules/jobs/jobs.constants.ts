import type { JobsOptions } from 'bullmq';

export const USAGE_SYNC_QUEUE = 'usage-sync';
export const USAGE_SYNC_FANOUT_JOB = 'fan-out';
export const USAGE_SYNC_CONNECTION_JOB = 'sync-connection';
export const USAGE_SYNC_SCHEDULER_ID = 'usage-sync-cron';
export const USAGE_SYNC_LOCK_TTL_MS = 60_000;
export const USAGE_SYNC_STARTUP_TIMEOUT_MS = 5_000;

export const USAGE_SYNC_JOB_OPTIONS: JobsOptions = {
  attempts: 4,
  backoff: { type: 'exponential', delay: 5_000 },
  removeOnComplete: { count: 100 },
  removeOnFail: { count: 500 },
};
