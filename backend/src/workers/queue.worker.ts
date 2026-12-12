import { prisma } from '../config/db';
import { getWhatsAppProvider } from '../providers/provider.factory';
import { outboundRateLimiter } from '../utils/rateLimiter';

export interface OutboundMessageRow {
  id: string;
  idempotency_key: string | null;
  contact_id: string;
  rendered_body: string;
  attempts: number;
  phone: string;
  opted_out: boolean;
}

const MAX_RETRIES = 3;
let queueTimer: ReturnType<typeof setInterval> | null = null;
let isProcessing = false;

/**
 * Claims a batch of ready outbound QUEUED messages using FOR UPDATE SKIP LOCKED
 * and sets a 30s visibility lease on next_retry_at so concurrent workers do not double-send.
 */
async function claimOutboundBatch(limit: number): Promise<OutboundMessageRow[]> {
  if (limit <= 0) return [];

  return prisma.$queryRaw<OutboundMessageRow[]>`
    WITH batch AS (
      SELECT m.id, m.contact_id
      FROM messages m
      WHERE m.direction = 'OUTBOUND'
        AND m.status = 'QUEUED'
        AND m.scheduled_for IS NULL
        AND (m.next_retry_at IS NULL OR m.next_retry_at <= NOW())
      ORDER BY m.created_at ASC
      LIMIT ${limit}
      FOR UPDATE OF m SKIP LOCKED
    )
    UPDATE messages m
    SET next_retry_at = NOW() + INTERVAL '30 seconds',
        updated_at = NOW()
    FROM batch
    JOIN contacts c ON c.id = batch.contact_id
    WHERE m.id = batch.id
    RETURNING
      m.id,
      m.idempotency_key,
      m.contact_id,
      m.rendered_body,
      m.attempts,
      c.phone,
      c.opted_out;
  `;
}

export async function dispatchSingleMessage(messageRow: OutboundMessageRow): Promise<void> {
  if (messageRow.opted_out) {
    await prisma.$executeRaw`
      UPDATE messages
      SET status = 'FAILED',
          next_retry_at = NULL,
          error_reason = 'CONTACT_OPTED_OUT',
          updated_at = NOW()
      WHERE id = ${messageRow.id}::uuid;
    `;
    return;
  }

  const provider = getWhatsAppProvider();
  const result = await provider.sendMessage({
    to: messageRow.phone,
    body: messageRow.rendered_body,
    idempotencyKey: messageRow.idempotency_key ?? messageRow.id,
  });

  if (result.status === 'SENT') {
    await prisma.$executeRaw`
      UPDATE messages
      SET status = 'SENT',
          provider_msg_id = ${result.providerMessageId},
          next_retry_at = NULL,
          error_reason = NULL,
          updated_at = NOW()
      WHERE id = ${messageRow.id}::uuid;
    `;
    return;
  }

  // Transient failure with remaining retry budget -> exponential backoff (2s -> 4s -> 8s)
  if (result.retryable && messageRow.attempts < MAX_RETRIES) {
    const nextAttempts = messageRow.attempts + 1;
    const backoffSeconds = Math.pow(2, nextAttempts);

    await prisma.$executeRaw`
      UPDATE messages
      SET attempts = ${nextAttempts},
          next_retry_at = NOW() + (${backoffSeconds} * INTERVAL '1 second'),
          error_reason = ${result.error ?? 'Transient provider failure'},
          updated_at = NOW()
      WHERE id = ${messageRow.id}::uuid;
    `;

    console.warn(
      `[QueueWorker] Message ${messageRow.id} transient failure (attempt ${nextAttempts}/${MAX_RETRIES}). Retrying in ${backoffSeconds}s.`
    );
    return;
  }

  // Permanent failure or max retries exhausted
  const finalAttempts = messageRow.attempts + 1;
  await prisma.$executeRaw`
    UPDATE messages
    SET status = 'FAILED',
        attempts = ${finalAttempts},
        next_retry_at = NULL,
        error_reason = ${result.error ?? 'Max retries exhausted'},
        updated_at = NOW()
    WHERE id = ${messageRow.id}::uuid;
  `;
}

export async function processOutboundBatch(): Promise<number> {
  const allowedTokens = outboundRateLimiter.tryConsume(5);
  if (allowedTokens <= 0) {
    return 0;
  }

  const batch = await claimOutboundBatch(allowedTokens);
  if (batch.length === 0) {
    return 0;
  }

  await Promise.allSettled(batch.map((row) => dispatchSingleMessage(row)));
  return batch.length;
}

export function startQueueWorker(intervalMs: number = 1500): void {
  if (queueTimer) return;

  console.log(`[QueueWorker] Started (polling every ${intervalMs}ms, max 5 msg/sec)`);

  queueTimer = setInterval(async () => {
    if (isProcessing) return;
    isProcessing = true;
    try {
      await processOutboundBatch();
    } catch (err) {
      console.error('[QueueWorker] Error processing outbound batch:', err);
    } finally {
      isProcessing = false;
    }
  }, intervalMs);
}

export function stopQueueWorker(): void {
  if (queueTimer) {
    clearInterval(queueTimer);
    queueTimer = null;
    console.log('[QueueWorker] Stopped');
  }
}
