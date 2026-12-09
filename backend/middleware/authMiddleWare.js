import { User } from '../models/User.js';
import { AppError } from '../utils/AppError.js';
import { verifyAuthToken } from '../utils/jwt.js';

export const authenticate = async (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError('Authentication required', 401, 'AUTH_TOKEN_MISSING'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError('Authentication required', 401, 'AUTH_TOKEN_MISSING'));
  }

  let decoded;
  try {
    decoded = verifyAuthToken(token);
  } catch (err) {
    const message = err.name === 'TokenExpiredError'
      ? 'Session expired. Please sign in again.'
      : 'Invalid authentication token';
    return next(new AppError(message, 401, 'AUTH_TOKEN_INVALID'));
  }

  const user = await User.findById(decoded.id).select('_id firstName lastName email role status cashBalance reservedCash initialCapital watchList');
  if (!user) {
    return next(new AppError('Account no longer exists', 401, 'AUTH_USER_NOT_FOUND'));
  }

  if (user.status === 'suspended') {
    return next(new AppError('Account is suspended. Contact TradeGate support.', 403, 'ACCOUNT_SUSPENDED'));
  }

  req.user = {
    id: String(user._id),
    role: String(user.role || 'user').toLowerCase(),
    status: user.status,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
  };
  req.userDoc = user;
  next();
};

export const authorizeAdmin = (req, res, next) => {
  if (!req.user || req.user.role !== 'admin') {
    return next(new AppError('Admin authorization required', 403, 'FORBIDDEN'));
  }
  next();
};
