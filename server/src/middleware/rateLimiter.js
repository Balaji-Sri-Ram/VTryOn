import rateLimit from 'express-rate-limit';

export const tryonRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many try-on requests. Please wait a minute before trying again.',
  },
});
