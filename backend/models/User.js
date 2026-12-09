import mongoose from 'mongoose';
import { INITIAL_PAPER_CAPITAL, round2 } from '../utils/money.js';

const userSchema = new mongoose.Schema(
  {
    firstName: {
      type: String,
      required: true,
      trim: true,
    },
    lastName: {
      type: String,
      required: true,
      trim: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: {
      type: String,
      required: true,
      select: false,
    },
    role: {
      type: String,
      enum: ['user', 'admin'],
      default: 'user',
    },
    status: {
      type: String,
      enum: ['active', 'suspended'],
      default: 'active',
    },
    cashBalance: {
      type: Number,
      default: INITIAL_PAPER_CAPITAL,
      min: 0,
    },
    reservedCash: {
      type: Number,
      default: 0,
      min: 0,
    },
    initialCapital: {
      type: Number,
      default: INITIAL_PAPER_CAPITAL,
      min: 0,
    },
    watchList: {
      type: [String],
      default: [],
    },
  },
  {
    timestamps: true,
  }
);

userSchema.methods.toSafeProfile = function toSafeProfile() {
  return {
    id: this._id,
    _id: this._id,
    firstName: this.firstName,
    lastName: this.lastName,
    email: this.email,
    role: this.role,
    status: this.status,
    cashBalance: round2(this.cashBalance),
    reservedCash: round2(this.reservedCash),
    initialCapital: round2(this.initialCapital),
    watchList: this.watchList || [],
    createdAt: this.createdAt,
  };
};

export const User = mongoose.model('User', userSchema);
