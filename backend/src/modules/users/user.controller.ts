import bcrypt from 'bcryptjs';
import { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../../config/db';
import { AppError } from '../../middlewares/error.middleware';

const createUserSchema = z.object({
  name: z.string().trim().min(1, 'Name is required').max(100),
  email: z.string().trim().email('Valid email is required').max(255),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  role: z.enum(['OWNER', 'STAFF']).default('STAFF'),
});

const updateRoleSchema = z.object({
  role: z.enum(['OWNER', 'STAFF']),
});

export async function listUsers(
  _req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const users = await prisma.user.findMany({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });
    res.json({ users });
  } catch (err) {
    next(err);
  }
}

export async function createUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { name, email, password, role } = createUserSchema.parse(req.body);
    const normalizedEmail = email.toLowerCase();

    const existing = await prisma.user.findUnique({
      where: { email: normalizedEmail },
    });
    if (existing) {
      throw new AppError(409, `User with email ${normalizedEmail} already exists`);
    }

    const passwordHash = await bcrypt.hash(password, 10);

    const user = await prisma.user.create({
      data: {
        name,
        email: normalizedEmail,
        passwordHash,
        role,
      },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    res.status(201).json({ user });
  } catch (err) {
    next(err);
  }
}

export async function updateUserRole(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid user ID').parse(req.params.id);
    const { role } = updateRoleSchema.parse(req.body);

    if (req.user?.userId === id && role !== 'OWNER') {
      throw new AppError(400, 'You cannot remove your own OWNER role');
    }

    const user = await prisma.user.update({
      where: { id },
      data: { role },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        createdAt: true,
      },
    });

    res.json({ user });
  } catch (err) {
    next(err);
  }
}

export async function deleteUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const id = z.string().uuid('Invalid user ID').parse(req.params.id);

    if (req.user?.userId === id) {
      throw new AppError(400, 'You cannot revoke your own active account');
    }

    const existing = await prisma.user.findUnique({ where: { id } });
    if (!existing) {
      throw new AppError(404, 'User not found');
    }

    await prisma.$transaction([
      prisma.template.updateMany({
        where: { createdBy: id },
        data: { createdBy: null },
      }),
      prisma.user.delete({ where: { id } }),
    ]);

    res.json({ message: 'User access revoked successfully' });
  } catch (err) {
    next(err);
  }
}
