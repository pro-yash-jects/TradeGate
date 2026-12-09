import bcrypt from 'bcrypt';
import { User } from '../models/User.js';
import { Transaction } from '../models/Transaction.js';
import { AppError } from '../utils/AppError.js';
import { signAuthToken } from '../utils/jwt.js';
import { INITIAL_PAPER_CAPITAL, round2 } from '../utils/money.js';

export const signup = async (req, res) => {
  const { firstName, lastName, email, password } = req.body;
  const normalizedEmail = email.toLowerCase().trim();

  const existingUser = await User.findOne({ email: normalizedEmail });
  if (existingUser) {
    throw new AppError('An account with this email already exists', 409, 'EMAIL_EXISTS');
  }

  const hashedPwd = await bcrypt.hash(password, 10);
  const newUser = await User.create({
    firstName: firstName.trim(),
    lastName: lastName.trim(),
    email: normalizedEmail,
    password: hashedPwd,
    role: 'user',
    cashBalance: INITIAL_PAPER_CAPITAL,
    reservedCash: 0,
    initialCapital: INITIAL_PAPER_CAPITAL,
  });

  const token = signAuthToken(newUser);

  res.status(201).json({
    message: 'User created successfully',
    token,
    userData: newUser.toSafeProfile(),
  });
};

export const login = async (req, res) => {
  const { email, password } = req.body;
  const normalizedEmail = email.toLowerCase().trim();

  const user = await User.findOne({ email: normalizedEmail }).select('+password');
  if (!user) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  const isVerified = await bcrypt.compare(password, user.password);
  if (!isVerified) {
    throw new AppError('Invalid email or password', 401, 'INVALID_CREDENTIALS');
  }

  if (user.status === 'suspended') {
    throw new AppError('Account is suspended. Please contact an administrator.', 403, 'ACCOUNT_SUSPENDED');
  }

  const token = signAuthToken(user);
  res.status(200).json({
    message: 'Logged in successfully',
    token,
    userData: user.toSafeProfile(),
  });
};

export const getMe = async (req, res) => {
  res.status(200).json({
    user: req.userDoc.toSafeProfile(),
  });
};

export const getAllUsers = async (req, res) => {
  const [users, txCounts] = await Promise.all([
    User.find({})
      .select('firstName lastName email role status cashBalance reservedCash initialCapital watchList createdAt')
      .sort({ createdAt: -1 }),
    Transaction.aggregate([
      {
        $group: {
          _id: '$userId',
          totalOrders: { $sum: 1 },
          pendingOrders: {
            $sum: { $cond: [{ $eq: ['$status', 'pending'] }, 1, 0] },
          },
          approvedVolume: {
            $sum: { $cond: [{ $eq: ['$status', 'approved'] }, '$totalAmount', 0] },
          },
        },
      },
    ]),
  ]);

  const statsMap = new Map(txCounts.map((item) => [String(item._id), item]));

  const result = users.map((u) => {
    const stats = statsMap.get(String(u._id)) || {
      totalOrders: 0,
      pendingOrders: 0,
      approvedVolume: 0,
    };
    return {
      ...u.toSafeProfile(),
      totalOrders: stats.totalOrders,
      pendingOrders: stats.pendingOrders,
      approvedVolume: round2(stats.approvedVolume),
    };
  });

  res.status(200).json(result);
};

export const updateUserByAdmin = async (req, res) => {
  const { id } = req.params;
  const { role, status, grantCash } = req.body;

  if (String(id) === String(req.user.id)) {
    if (role && role !== 'admin') {
      throw new AppError('Administrators cannot demote their own role', 400, 'SELF_DEMOTION_FORBIDDEN');
    }
    if (status && status !== 'active') {
      throw new AppError('Administrators cannot suspend their own account', 400, 'SELF_SUSPENSION_FORBIDDEN');
    }
  }

  const setFields = {};
  if (role) setFields.role = role;
  if (status) setFields.status = status;

  const pipeline = [];
  if (Object.keys(setFields).length > 0) {
    pipeline.push({ $set: setFields });
  }
  if (grantCash && grantCash > 0) {
    const delta = round2(grantCash);
    pipeline.push({
      $set: {
        cashBalance: { $round: [{ $add: ['$cashBalance', delta] }, 2] },
        initialCapital: { $round: [{ $add: ['$initialCapital', delta] }, 2] },
      },
    });
  }

  if (pipeline.length === 0) {
    throw new AppError('No valid user updates supplied', 400, 'EMPTY_UPDATE');
  }

  const updated = await User.findByIdAndUpdate(id, pipeline, {
    returnDocument: 'after',
    runValidators: true,
    updatePipeline: true,
  });
  if (!updated) {
    throw new AppError('User not found', 404, 'USER_NOT_FOUND');
  }

  res.status(200).json({
    message: 'User updated successfully',
    user: updated.toSafeProfile(),
  });
};
