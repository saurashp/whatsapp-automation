import { NextFunction, Request, Response } from 'express';
import { prisma } from '../../config/db';
import { env } from '../../config/env';
import { getWhatsAppProvider } from '../../providers/provider.factory';
import { queueSingleMessage } from '../messages/message.service';

export function verifyMetaWebhook(req: Request, res: Response): void {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];

  if (mode === 'subscribe' && token === env.META_VERIFY_TOKEN) {
    res.status(200).send(challenge);
    return;
  }

  res.status(403).json({ error: 'Webhook verification failed' });
}

export async function processInboundMessage(
  fromPhone: string,
  text: string,
  providerMessageId?: string
): Promise<{
  action: 'STOP_OPT_OUT' | 'FEES_AUTO_REPLY' | 'LOGGED_ONLY';
  contactId: string;
}> {
  const normalizedPhone = fromPhone.trim().startsWith('+')
    ? fromPhone.trim()
    : `+${fromPhone.trim()}`;

  // Ensure contact exists so inbound messages from new numbers are still logged
  let contact = await prisma.contact.findUnique({
    where: { phone: normalizedPhone },
  });

  if (!contact) {
    contact = await prisma.contact.create({
      data: {
        name: normalizedPhone,
        phone: normalizedPhone,
      },
    });
  }

  // Log inbound message
  await prisma.message.create({
    data: {
      contactId: contact.id,
      direction: 'INBOUND',
      renderedBody: text,
      status: 'DELIVERED',
      providerMsgId: providerMessageId ?? null,
    },
  });

  const normalizedCommand = text.trim().toUpperCase();

  if (normalizedCommand === 'STOP') {
    await prisma.$transaction([
      prisma.contact.update({
        where: { id: contact.id },
        data: { optedOut: true },
      }),
      prisma.message.updateMany({
        where: {
          contactId: contact.id,
          direction: 'OUTBOUND',
          status: 'QUEUED',
        },
        data: {
          status: 'CANCELLED',
          errorReason: 'CONTACT_OPTED_OUT_VIA_STOP',
        },
      }),
    ]);

    return { action: 'STOP_OPT_OUT', contactId: contact.id };
  }

  if (normalizedCommand === 'FEES') {
    const pendingFee = Number(contact.pendingFee);
    const replyText =
      pendingFee > 0
        ? `Your pending fee balance is ₹${pendingFee.toFixed(2)}.`
        : 'You have no pending fees.';

    await queueSingleMessage({
      contactId: contact.id,
      rawBody: replyText,
    });

    return { action: 'FEES_AUTO_REPLY', contactId: contact.id };
  }

  return { action: 'LOGGED_ONLY', contactId: contact.id };
}

export async function processStatusUpdate(
  providerMsgId: string,
  newStatus: 'SENT' | 'DELIVERED' | 'FAILED',
  errorReason?: string
): Promise<number> {
  const result = await prisma.message.updateMany({
    where: {
      providerMsgId,
      direction: 'OUTBOUND',
    },
    data: {
      status: newStatus,
      ...(errorReason ? { errorReason } : {}),
    },
  });

  return result.count;
}

export async function handleIncomingWebhook(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const provider = getWhatsAppProvider();
    const events = provider.parseWebhook(req.body);

    const results = [];
    for (const event of events) {
      if (event.type === 'INBOUND_MESSAGE') {
        const outcome = await processInboundMessage(
          event.from,
          event.text,
          event.providerMessageId
        );
        results.push({ type: event.type, ...outcome });
      } else if (event.type === 'STATUS_UPDATE') {
        const updatedCount = await processStatusUpdate(
          event.providerMessageId,
          event.status,
          event.error
        );
        results.push({
          type: event.type,
          providerMessageId: event.providerMessageId,
          status: event.status,
          updatedCount,
        });
      }
    }

    res.status(200).json({ received: events.length, results });
  } catch (err) {
    next(err);
  }
}
