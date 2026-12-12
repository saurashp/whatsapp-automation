export interface SendPayload {
  to: string;
  body: string;
  idempotencyKey: string;
}

export interface SendResult {
  providerMessageId: string;
  status: 'SENT' | 'FAILED';
  retryable?: boolean;
  error?: string;
}

export type NormalizedWebhookEvent =
  | {
      type: 'INBOUND_MESSAGE';
      from: string;
      text: string;
      providerMessageId?: string;
      timestamp?: string;
    }
  | {
      type: 'STATUS_UPDATE';
      providerMessageId: string;
      status: 'SENT' | 'DELIVERED' | 'FAILED';
      error?: string;
      timestamp?: string;
    };

export interface WhatsAppProvider {
  readonly name: 'mock' | 'meta';
  sendMessage(payload: SendPayload): Promise<SendResult>;
  parseWebhook(rawBody: unknown): NormalizedWebhookEvent[];
}
