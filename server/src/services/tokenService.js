import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';

export function generateRawToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

/**
 * Produces a 32-byte SHA-256 Uint8Array matching BINARY(32) in Section 4.3.2.
 */
export function sha256Bytes(raw) {
  return new Uint8Array(crypto.createHash('sha256').update(String(raw)).digest());
}

export function signSessionJwt(payload, expiresInSeconds) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: expiresInSeconds });
}

export function verifySessionJwt(token) {
  return jwt.verify(token, config.jwtSecret);
}
