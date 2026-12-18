import { isYoucamConfigured } from '../config/env.js';

export function getHealth(_req, res) {
  res.json({
    ok: true,
    youcamConfigured: isYoucamConfigured(),
  });
}
