import jwt from 'jsonwebtoken';
import { AppError } from './AppError.js';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new AppError('JWT_SECRET environment variable is required in production', 500, 'SERVER_MISCONFIGURED');
  }
  return 'tradegate-local-dev-jwt-secret';
}

export function signAuthToken(user) {
  return jwt.sign(
    { id: String(user._id), role: user.role },
    getJwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || '1d' }
  );
}

export function verifyAuthToken(token) {
  return jwt.verify(token, getJwtSecret());
}
