import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { AppError } from '../../middlewares/error.middleware';

const E164_REGEX = /^\+[1-9]\d{7,14}$/;

const createContactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120),
  phone: z
    .string()
    .trim()
    .regex(E164_REGEX, 'Phone must be in E.164 format (e.g. +919876543210)'),
  pendingFee: z.coerce.number().min(0, 'Pending fee cannot be negative').default(0),
});

const updateContactSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(120).optional(),
  phone: z
    .string()
    .trim()
    .regex(E164_REGEX, 'Phone must be in E.164 format (e.g. +919876543210)')
    .optional(),
  pendingFee: z.coerce.number().min(0, 'Pending fee cannot be negative').optional(),
  optedOut: z.boolean().optional(),
});

export async function listContacts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const search = typeof req.query.search === 'string' ? req.query.search.trim() : '';

    const contacts = await prisma.contact.findMany({
      where: search
        ? {
            OR: [
              { name: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
            ],
          }
        : undefined,
      orderBy: { name: 'asc' },
    });

    res.json({ contacts });
  } catch (err) {
    next(err);
  }
}

export async function createContact(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, phone, pendingFee } = createContactSchema.parse(req.body);

    const existing = await prisma.contact.findUnique({ where: { phone } });
    if (existing) {
      throw new AppError(409, `Contact with phone ${phone} already exists`);
    }

    const contact = await prisma.contact.create({
      data: {
        name,
        phone,
        pendingFee,
      },
    });

    res.status(201).json({ contact });
  } catch (err) {
    next(err);
  }
}

export async function updateContact(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid contact ID').parse(req.params.id);
    const data = updateContactSchema.parse(req.body);

    if (data.phone) {
      const duplicate = await prisma.contact.findFirst({
        where: { phone: data.phone, NOT: { id } },
      });
      if (duplicate) {
        throw new AppError(409, `Another contact already uses phone ${data.phone}`);
      }
    }

    const contact = await prisma.contact.update({
      where: { id },
      data,
    });

    res.json({ contact });
  } catch (err) {
    next(err);
  }
}

export async function deleteContact(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid contact ID').parse(req.params.id);

    const existing = await prisma.contact.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'Contact not found');
    }

    await prisma.$transaction([
      prisma.message.deleteMany({ where: { contactId: id } }),
      prisma.contact.delete({ where: { id } }),
    ]);

    res.json({ message: 'Contact deleted successfully' });
  } catch (err) {
    next(err);
  }
}

export async function optInContact(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid contact ID').parse(req.params.id);

    const contact = await prisma.contact.update({
      where: { id },
      data: { optedOut: false },
    });

    res.json({ contact });
  } catch (err) {
    next(err);
  }
}
