import { MsgDirection, MsgStatus, Prisma } from '@prisma/client';
import { prisma } from '../../config/db';
import { AppError } from '../../middlewares/error.middleware';
import { renderTemplate } from '../../utils/templateParser';

const E164_REGEX = /^\+[1-9]\d{7,14}$/;

export interface QueueSingleMessageInput {
  contactId?: string;
  phone?: string;
  templateId?: string;
  variables?: Record<string, string | number | undefined | null>;
  rawBody?: string;
  scheduledFor?: string | Date | null;
  idempotencyKey?: string;
}

export interface BulkRecipientInput {
  contactId?: string;
  phone?: string;
  variables?: Record<string, string | number | undefined | null>;
  idempotencyKey?: string;
}

export interface QueueBulkMessagesInput {
  templateId: string;
  scheduledFor?: string | Date | null;
  recipients: BulkRecipientInput[];
}

export interface MessageLogFilters {
  page?: number;
  limit?: number;
  status?: MsgStatus;
  direction?: MsgDirection;
  search?: string;
}

function parseScheduledFor(scheduledFor?: string | Date | null): Date | null {
  if (!scheduledFor) return null;
  const date = scheduledFor instanceof Date ? scheduledFor : new Date(scheduledFor);
  if (Number.isNaN(date.getTime())) {
    throw new AppError(400, 'Invalid scheduledFor timestamp');
  }
  if (date.getTime() <= Date.now()) {
    throw new AppError(400, 'scheduledFor must be a future timestamp');
  }
  return date;
}

export async function queueSingleMessage(input: QueueSingleMessageInput) {
  const scheduledDate = parseScheduledFor(input.scheduledFor);

  // Resolve contact by ID or E.164 phone
  let contact = null;
  if (input.contactId) {
    contact = await prisma.contact.findUnique({ where: { id: input.contactId } });
  } else if (input.phone) {
    const trimmedPhone = input.phone.trim();
    if (!E164_REGEX.test(trimmedPhone)) {
      throw new AppError(400, `Invalid E.164 phone number: ${trimmedPhone}`);
    }
    contact = await prisma.contact.findUnique({ where: { phone: trimmedPhone } });
  } else {
    throw new AppError(400, 'Either contactId or phone is required');
  }

  if (!contact) {
    throw new AppError(404, 'Contact not found');
  }

  // Render message body from template or rawBody (for system auto-replies)
  let renderedBody: string;
  let templateId: string | null = null;

  if (input.templateId) {
    const template = await prisma.template.findUnique({
      where: { id: input.templateId },
    });
    if (!template) {
      throw new AppError(404, 'Template not found');
    }
    templateId = template.id;
    renderedBody = renderTemplate(template.body, input.variables ?? {});
  } else if (input.rawBody && input.rawBody.trim().length > 0) {
    renderedBody = input.rawBody.trim();
  } else {
    throw new AppError(400, 'Either templateId or non-empty rawBody is required');
  }

  // Opt-out enforcement: log FAILED with CONTACT_OPTED_OUT and do not queue
  if (contact.optedOut) {
    const blockedMsg = await prisma.message.create({
      data: {
        contactId: contact.id,
        templateId,
        direction: 'OUTBOUND',
        renderedBody,
        status: 'FAILED',
        errorReason: 'CONTACT_OPTED_OUT',
      },
    });
    return {
      queued: false,
      deduplicated: false,
      reason: 'CONTACT_OPTED_OUT' as const,
      message: blockedMsg,
    };
  }

  // Idempotency check 1: explicit idempotencyKey
  if (input.idempotencyKey) {
    const existingByKey = await prisma.message.findUnique({
      where: { idempotencyKey: input.idempotencyKey },
    });
    if (existingByKey) {
      return {
        queued: false,
        deduplicated: true,
        reason: 'DUPLICATE_IDEMPOTENCY_KEY' as const,
        message: existingByKey,
      };
    }
  }

  // Idempotency check 2: identical (contactId, templateId, renderedBody) within 60s
  const sixtySecondsAgo = new Date(Date.now() - 60_000);
  const recentDuplicate = await prisma.message.findFirst({
    where: {
      contactId: contact.id,
      templateId,
      renderedBody,
      direction: 'OUTBOUND',
      createdAt: { gte: sixtySecondsAgo },
    },
    orderBy: { createdAt: 'desc' },
  });

  if (recentDuplicate) {
    return {
      queued: false,
      deduplicated: true,
      reason: 'DUPLICATE_WITHIN_60S' as const,
      message: recentDuplicate,
    };
  }

  const created = await prisma.message.create({
    data: {
      idempotencyKey: input.idempotencyKey ?? null,
      contactId: contact.id,
      templateId,
      direction: 'OUTBOUND',
      renderedBody,
      status: 'QUEUED',
      scheduledFor: scheduledDate,
    },
  });

  return {
    queued: true,
    deduplicated: false,
    message: created,
  };
}

export async function queueBulkMessages(input: QueueBulkMessagesInput) {
  const scheduledDate = parseScheduledFor(input.scheduledFor);

  const template = await prisma.template.findUnique({
    where: { id: input.templateId },
  });
  if (!template) {
    throw new AppError(404, 'Template not found');
  }

  let queuedCount = 0;
  let skippedOptOutCount = 0;
  let deduplicatedCount = 0;
  const invalidRows: Array<{
    index: number;
    contactId?: string;
    phone?: string;
    reason: string;
  }> = [];

  for (let i = 0; i < input.recipients.length; i++) {
    const recipient = input.recipients[i];
    try {
      const result = await queueSingleMessage({
        contactId: recipient.contactId,
        phone: recipient.phone,
        templateId: template.id,
        variables: recipient.variables,
        scheduledFor: scheduledDate,
        idempotencyKey: recipient.idempotencyKey,
      });

      if (result.queued) {
        queuedCount++;
      } else if (result.reason === 'CONTACT_OPTED_OUT') {
        skippedOptOutCount++;
      } else if (result.deduplicated) {
        deduplicatedCount++;
      }
    } catch (err) {
      invalidRows.push({
        index: i,
        contactId: recipient.contactId,
        phone: recipient.phone,
        reason: err instanceof Error ? err.message : 'Validation failed',
      });
    }
  }

  return {
    queuedCount,
    skippedOptOutCount,
    deduplicatedCount,
    invalidRows,
  };
}

export async function cancelScheduledMessage(messageId: string) {
  const updated = await prisma.message.updateMany({
    where: {
      id: messageId,
      status: 'QUEUED',
      scheduledFor: { gt: new Date() },
    },
    data: {
      status: 'CANCELLED',
    },
  });

  if (updated.count === 0) {
    const existing = await prisma.message.findUnique({ where: { id: messageId } });
    if (!existing) {
      throw new AppError(404, 'Message not found');
    }
    throw new AppError(
      400,
      'Only future QUEUED scheduled messages can be cancelled'
    );
  }

  return prisma.message.findUnique({ where: { id: messageId } });
}

export async function getMessageLogs(filters: MessageLogFilters) {
  const page = Math.max(1, filters.page ?? 1);
  const limit = Math.min(100, Math.max(1, filters.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.MessageWhereInput = {};

  if (filters.status) {
    where.status = filters.status;
  }
  if (filters.direction) {
    where.direction = filters.direction;
  }
  if (filters.search && filters.search.trim().length > 0) {
    const q = filters.search.trim();
    where.OR = [
      { renderedBody: { contains: q, mode: 'insensitive' } },
      { contact: { name: { contains: q, mode: 'insensitive' } } },
      { contact: { phone: { contains: q, mode: 'insensitive' } } },
    ];
  }

  const [messages, total] = await Promise.all([
    prisma.message.findMany({
      where,
      skip,
      take: limit,
      orderBy: { createdAt: 'desc' },
      include: {
        contact: {
          select: { id: true, name: true, phone: true, optedOut: true },
        },
        template: {
          select: { id: true, name: true },
        },
      },
    }),
    prisma.message.count({ where }),
  ]);

  return {
    messages,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit) || 1,
    },
  };
}
