import { NextFunction, Request, Response } from 'express';

export function requireRole(...allowedRoles: Array<'OWNER' | 'STAFF'>) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized: Authentication required' });
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: `Forbidden: Requires ${allowedRoles.join(' or ')} role`,
      });
      return;
    }

    next();
  };
}
