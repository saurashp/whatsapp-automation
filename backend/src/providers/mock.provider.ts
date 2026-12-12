import crypto from 'crypto';
import {
  NormalizedWebhookEvent,
  SendPayload,
  SendResult,
  WhatsAppProvider,
} from './whatsapp.interface';

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class MockWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'mock' as const;

  async sendMessage(payload: SendPayload): Promise<SendResult> {
    // Simulate realistic 200-500ms network latency
    const latencyMs = 200 + Math.floor(Math.random() * 301);
    await sleep(latencyMs);

    // Trigger simulated transient failures (~10% random or when phone ends in 999)
    const forceTransientFailure = payload.to.trim().endsWith('999');
    const randomTransientFailure = Math.random() < 0.1;

    if (forceTransientFailure || randomTransientFailure) {
      const code = Math.random() < 0.5 ? 429 : 503;
      return {
        providerMessageId: '',
        status: 'FAILED',
        retryable: true,
        error:
          code === 429
            ? 'MOCK_429: Simulated rate limit exceeded'
            : 'MOCK_503: Simulated upstream service unavailable',
      };
    }

    const providerMessageId = `wamid_mock_${crypto.randomBytes(8).toString('hex')}`;
    return {
      providerMessageId,
      status: 'SENT',
    };
  }

  parseWebhook(rawBody: unknown): NormalizedWebhookEvent[] {
    if (!rawBody || typeof rawBody !== 'object') {
      return [];
    }

    const body = rawBody as Record<string, unknown>;
    const events: NormalizedWebhookEvent[] = [];

    // Simulator inbound message format: { from, text }
    if (typeof body.from === 'string' && typeof body.text === 'string') {
      events.push({
        type: 'INBOUND_MESSAGE',
        from: body.from.trim(),
        text: body.text,
        providerMessageId:
          typeof body.messageId === 'string'
            ? body.messageId
            : `wamid_mock_in_${crypto.randomBytes(6).toString('hex')}`,
        timestamp: new Date().toISOString(),
      });
      return events;
    }

    // Simulator status update format: { messageId, status, error? }
    const rawMsgId =
      typeof body.messageId === 'string'
        ? body.messageId
        : typeof body.providerMessageId === 'string'
          ? body.providerMessageId
          : null;

    if (rawMsgId && typeof body.status === 'string') {
      const normalizedStatus = body.status.toUpperCase();
      if (
        normalizedStatus === 'SENT' ||
        normalizedStatus === 'DELIVERED' ||
        normalizedStatus === 'FAILED'
      ) {
        events.push({
          type: 'STATUS_UPDATE',
          providerMessageId: rawMsgId,
          status: normalizedStatus,
          error: typeof body.error === 'string' ? body.error : undefined,
          timestamp: new Date().toISOString(),
        });
      }
    }

    return events;
  }
}
