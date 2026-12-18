import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

export const env = {
  PORT: Number(process.env.PORT) || 5000,
  CLIENT_ORIGIN: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  YOUCAM_API_KEY: process.env.YOUCAM_API_KEY || '',
  YOUCAM_BASE_URL: 'https://yce-api-01.makeupar.com',
};

/**
 * Returns true if a non-placeholder YouCam API key is configured.
 */
export function isYoucamConfigured() {
  const key = env.YOUCAM_API_KEY.trim();
  return key.length > 0 && key !== 'your_youcam_api_key_here';
}
