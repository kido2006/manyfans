import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(serverRoot, '..');

dotenv.config({ path: path.join(repoRoot, '.env') });
dotenv.config({ path: path.join(serverRoot, '.env') });

export const config = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number(process.env.PORT || 4000),
  clientUrl: process.env.CLIENT_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || 'manyfans-dev-secret-change-in-production',
  sessionTtlHours: Number(process.env.SESSION_TTL_HOURS || 72),
  sqlitePath: process.env.SQLITE_PATH
    ? path.resolve(serverRoot, process.env.SQLITE_PATH)
    : path.join(serverRoot, 'data', 'manyfans.sqlite'),
  uploadsDir: path.join(serverRoot, 'uploads'),
  clientDistDir: path.join(repoRoot, 'client', 'dist'),
  schemaDir: path.join(serverRoot, 'db'),
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.MAIL_FROM || 'ManyFans Store <no-reply@manyfans.vn>',
  },
  paymentWebhookSecret: process.env.PAYMENT_WEBHOOK_SECRET || 'manyfans-demo-webhook-secret',
  enableDevSandbox: process.env.ENABLE_DEV_SANDBOX !== 'false',
};
