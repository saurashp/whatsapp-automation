import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { AppError } from '../../middlewares/error.middleware';
import { extractVariables } from '../../utils/templateParser';

const createTemplateSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Template name is required')
    .max(100, 'Template name must be at most 100 characters'),
  body: z.string().trim().min(1, 'Template body cannot be empty'),
});

export async function listTemplates(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const templates = await prisma.template.findMany({
      orderBy: { createdAt: 'desc' },
      include: {
        creator: {
          select: { id: true, name: true, email: true },
        },
      },
    });
    res.json({ templates });
  } catch (err) {
    next(err);
  }
}

export async function createTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, body } = createTemplateSchema.parse(req.body);

    const existing = await prisma.template.findUnique({ where: { name } });
    if (existing) {
      throw new AppError(409, `Template with name "${name}" already exists`);
    }

    const variables = extractVariables(body);

    const template = await prisma.template.create({
      data: {
        name,
        body,
        variables,
        createdBy: req.user?.userId ?? null,
      },
    });

    res.status(201).json({ template });
  } catch (err) {
    next(err);
  }
}

export async function deleteTemplate(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid template ID').parse(req.params.id);

    await prisma.template.delete({
      where: { id },
    });

    res.json({ message: 'Template deleted successfully' });
  } catch (err) {
    next(err);
  }
}
