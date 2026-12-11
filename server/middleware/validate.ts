import { NextFunction, Request, Response } from 'express';
import { ZodError, ZodTypeAny } from 'zod';

export interface ValidationIssue {
  path: string;
  message: string;
}

function formatZodIssues(error: ZodError): ValidationIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.length > 0 ? issue.path.join('.') : 'body',
    message: issue.message,
  }));
}

export function validateBody<T extends ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      const issues = formatZodIssues(parsed.error);
      const firstMessage = issues[0]?.message || 'Invalid request payload.';
      res.status(400).json({
        success: false,
        message: firstMessage,
        issues,
      });
      return;
    }
    req.body = parsed.data;
    next();
  };
}

export function validateParams<T extends ZodTypeAny>(schema: T) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req.params);
    if (!parsed.success) {
      const issues = formatZodIssues(parsed.error);
      res.status(400).json({
        success: false,
        message: issues[0]?.message || 'Invalid route parameters.',
        issues,
      });
      return;
    }
    next();
  };
}
