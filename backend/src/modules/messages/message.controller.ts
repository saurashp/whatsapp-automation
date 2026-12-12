import { MsgDirection, MsgStatus } from '@prisma/client';
import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import {
  cancelScheduledMessage,
  getMessageLogs,
  queueBulkMessages,
  queueSingleMessage,
} from './message.service';

const recipientSchema = z.object({
  contactId: z.string().uuid().optional(),
  phone: z.string().trim().optional(),
  variables: z.record(z.union([z.string(), z.number()])).optional(),
  idempotencyKey: z.string().max(128).optional(),
});

const sendMessageSchema = z.union([
  z.object({
    mode: z.literal('bulk'),
    templateId: z.string().uuid('Valid templateId is required'),
    scheduledFor: z.string().datetime().nullable().optional(),
    recipients: z.array(recipientSchema).min(1, 'At least one recipient is required'),
  }),
  z.object({
    mode: z.literal('single').optional(),
    contactId: z.string().uuid().optional(),
    phone: z.string().trim().optional(),
    templateId: z.string().uuid('Valid templateId is required'),
    variables: z.record(z.union([z.string(), z.number()])).optional(),
    scheduledFor: z.string().datetime().nullable().optional(),
    idempotencyKey: z.string().max(128).optional(),
  }),
]);

const listMessagesQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  status: z.nativeEnum(MsgStatus).optional(),
  direction: z.nativeEnum(MsgDirection).optional(),
  search: z.string().optional(),
});

export async function sendMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const parsed = sendMessageSchema.parse(req.body);

    if ('mode' in parsed && parsed.mode === 'bulk') {
      const summary = await queueBulkMessages({
        templateId: parsed.templateId,
        scheduledFor: parsed.scheduledFor ?? null,
        recipients: parsed.recipients,
      });
      res.status(202).json(summary);
      return;
    }

    const result = await queueSingleMessage({
      contactId: parsed.contactId,
      phone: parsed.phone,
      templateId: parsed.templateId,
      variables: parsed.variables,
      scheduledFor: parsed.scheduledFor ?? null,
      idempotencyKey: parsed.idempotencyKey,
    });

    if (result.reason === 'CONTACT_OPTED_OUT') {
      res.status(422).json(result);
      return;
    }

    res.status(result.deduplicated ? 200 : 202).json(result);
  } catch (err) {
    next(err);
  }
}

export async function cancelMessage(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid message ID').parse(req.params.id);
    const message = await cancelScheduledMessage(id);
    res.json({ message });
  } catch (err) {
    next(err);
  }
}

export async function listMessages(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const filters = listMessagesQuerySchema.parse(req.query);
    const result = await getMessageLogs(filters);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
