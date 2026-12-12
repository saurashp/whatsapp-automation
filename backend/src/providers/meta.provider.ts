import {
  NormalizedWebhookEvent,
  SendPayload,
  SendResult,
  WhatsAppProvider,
} from './whatsapp.interface';

interface MetaErrorResponse {
  error?: {
    message?: string;
    code?: number;
    error_subcode?: number;
  };
}

interface MetaSuccessResponse {
  messages?: Array<{ id?: string }>;
}

interface MetaWebhookPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          id?: string;
          from?: string;
          timestamp?: string;
          type?: string;
          text?: { body?: string };
        }>;
        statuses?: Array<{
          id?: string;
          status?: string;
          timestamp?: string;
          errors?: Array<{ code?: number; title?: string; message?: string }>;
        }>;
      };
    }>;
  }>;
}

export class MetaWhatsAppProvider implements WhatsAppProvider {
  readonly name = 'meta' as const;

  private get phoneNumberId(): string {
    return process.env.META_PHONE_NUMBER_ID || '';
  }

  private get accessToken(): string {
    return process.env.META_ACCESS_TOKEN || '';
  }

  async sendMessage(payload: SendPayload): Promise<SendResult> {
    if (!this.phoneNumberId || !this.accessToken) {
      return {
        providerMessageId: '',
        status: 'FAILED',
        retryable: false,
        error: 'META_CONFIG_ERROR: Missing META_PHONE_NUMBER_ID or META_ACCESS_TOKEN',
      };
    }

    const url = `https://graph.facebook.com/v21.0/${this.phoneNumberId}/messages`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          messaging_product: 'whatsapp',
          recipient_type: 'individual',
          to: payload.to.replace(/^\+/, ''),
          type: 'text',
          text: {
            preview_url: false,
            body: payload.body,
          },
        }),
      });

      if (!response.ok) {
        const errData = (await response.json().catch(() => ({}))) as MetaErrorResponse;
        const metaCode = errData.error?.code;
        const errMessage =
          errData.error?.message || `Meta API HTTP ${response.status}`;

        // 429 or 5xx are transient and retryable; 400 / 131026 (invalid recipient) are permanent
        const isTransient = response.status === 429 || response.status >= 500;
        const isPermanentRecipientError =
          response.status === 400 || metaCode === 131026;

        return {
          providerMessageId: '',
          status: 'FAILED',
          retryable: isTransient && !isPermanentRecipientError,
          error: metaCode ? `META_${metaCode}: ${errMessage}` : errMessage,
        };
      }

      const data = (await response.json()) as MetaSuccessResponse;
      const providerMessageId = data.messages?.[0]?.id || '';

      return {
        providerMessageId,
        status: 'SENT',
      };
    } catch (err) {
      // Network errors / timeouts are transient
      return {
        providerMessageId: '',
        status: 'FAILED',
        retryable: true,
        error:
          err instanceof Error
            ? `NETWORK_ERROR: ${err.message}`
            : 'NETWORK_ERROR: Failed to reach Meta Graph API',
      };
    }
  }

  parseWebhook(rawBody: unknown): NormalizedWebhookEvent[] {
    if (!rawBody || typeof rawBody !== 'object') {
      return [];
    }

    const payload = rawBody as MetaWebhookPayload;
    const events: NormalizedWebhookEvent[] = [];

    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const value = change.value;
        if (!value) continue;

        for (const msg of value.messages ?? []) {
          if (msg.from && msg.text?.body !== undefined) {
            const normalizedPhone = msg.from.startsWith('+')
              ? msg.from
              : `+${msg.from}`;

            events.push({
              type: 'INBOUND_MESSAGE',
              from: normalizedPhone,
              text: msg.text.body,
              providerMessageId: msg.id,
              timestamp: msg.timestamp,
            });
          }
        }

        for (const st of value.statuses ?? []) {
          if (!st.id || !st.status) continue;

          const statusMap: Record<string, 'SENT' | 'DELIVERED' | 'FAILED'> = {
            sent: 'SENT',
            delivered: 'DELIVERED',
            failed: 'FAILED',
          };

          const mappedStatus = statusMap[st.status.toLowerCase()];
          if (!mappedStatus) continue;

          const firstError = st.errors?.[0];
          events.push({
            type: 'STATUS_UPDATE',
            providerMessageId: st.id,
            status: mappedStatus,
            error: firstError
              ? `${firstError.code ?? 'ERR'}: ${firstError.message || firstError.title || 'Delivery failed'}`
              : undefined,
            timestamp: st.timestamp,
          });
        }
      }
    }

    return events;
  }
}
