import { prisma } from '../config/db';

interface PromotedRow {
  id: string;
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let isPolling = false;

/**
 * Finds due scheduled messages (status = 'QUEUED' AND scheduled_for <= NOW()),
 * locks them with FOR UPDATE SKIP LOCKED so multiple instances never double-pick,
 * and clears scheduled_for to mark them ready for immediate queue dispatch.
 */
export async function promoteDueScheduledMessages(): Promise<number> {
  const promoted = await prisma.$queryRaw<PromotedRow[]>`
    WITH due AS (
      SELECT id
      FROM messages
      WHERE status = 'QUEUED'
        AND scheduled_for IS NOT NULL
        AND scheduled_for <= NOW()
      ORDER BY scheduled_for ASC
      LIMIT 50
      FOR UPDATE SKIP LOCKED
    )
    UPDATE messages m
    SET scheduled_for = NULL,
        updated_at = NOW()
    FROM due
    WHERE m.id = due.id
    RETURNING m.id;
  `;

  if (promoted.length > 0) {
    console.log(`[Scheduler] Promoted ${promoted.length} scheduled message(s) for dispatch.`);
  }

  return promoted.length;
}

export function startSchedulerWorker(intervalMs: number = 10_000): void {
  if (schedulerTimer) return;

  console.log(`[Scheduler] Started (polling every ${intervalMs / 1000}s)`);

  schedulerTimer = setInterval(async () => {
    if (isPolling) return;
    isPolling = true;
    try {
      await promoteDueScheduledMessages();
    } catch (err) {
      console.error('[Scheduler] Error promoting scheduled messages:', err);
    } finally {
      isPolling = false;
    }
  }, intervalMs);
}

export function stopSchedulerWorker(): void {
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
    console.log('[Scheduler] Stopped');
  }
}
