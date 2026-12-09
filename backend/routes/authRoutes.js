import express from 'express';
import { z } from 'zod';
import {
  getAllUsers,
  getMe,
  login,
  signup,
  updateUserByAdmin,
} from '../controller/authController.js';
import { authenticate, authorizeAdmin } from '../middleware/authMiddleWare.js';
import { validate } from '../middleware/validate.js';

const router = express.Router();

const objectIdSchema = z.object({
  id: z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid user ID'),
});

const signupSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  lastName: z.string().trim().min(1, 'Last name is required').max(60),
  email: z.string().trim().email('Please provide a valid email address'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password is too long'),
});

const loginSchema = z.object({
  email: z.string().trim().email('Please provide a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

const adminUpdateUserSchema = z.object({
  role: z.enum(['user', 'admin']).optional(),
  status: z.enum(['active', 'suspended']).optional(),
  grantCash: z.coerce.number().positive().max(1_000_000).optional(),
});

router.post('/signup', validate({ body: signupSchema }), signup);
router.post('/login', validate({ body: loginSchema }), login);
router.get('/me', authenticate, getMe);
router.get('/users', authenticate, authorizeAdmin, getAllUsers);
router.patch(
  '/users/:id',
  authenticate,
  authorizeAdmin,
  validate({ params: objectIdSchema, body: adminUpdateUserSchema }),
  updateUserByAdmin
);

export default router;
