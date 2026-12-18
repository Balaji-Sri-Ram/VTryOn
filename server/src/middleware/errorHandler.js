import multer from 'multer';
import { ZodError } from 'zod';

/**
 * Central Express error handler. Never leaks stack traces or API keys.
 */
export function errorHandler(err, _req, res, _next) {
  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ error: 'Image must be smaller than 10 MB.' });
    }
    return res.status(400).json({ error: 'Invalid file upload.' });
  }

  if (err instanceof ZodError) {
    const firstIssue = err.issues[0];
    return res.status(400).json({
      error: firstIssue?.message || 'Invalid request parameters.',
    });
  }

  const statusCode = err.statusCode && Number.isInteger(err.statusCode) ? err.statusCode : 500;
  const safeMessage =
    (statusCode < 500 || err.expose) && err.message
      ? err.message
      : 'An unexpected server error occurred. Please try again.';

  return res.status(statusCode).json({ error: safeMessage });
}
