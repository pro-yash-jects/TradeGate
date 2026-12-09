import mongoose from 'mongoose';

const transactionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    symbol: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    type: {
      type: String,
      enum: ['buy', 'sell'],
      required: true,
    },
    orderType: {
      type: String,
      enum: ['market', 'limit'],
      default: 'market',
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    limitPrice: {
      type: Number,
      default: null,
      min: 0.01,
    },
    price: {
      type: Number,
      required: true,
      min: 0.01,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'cancelled'],
      default: 'pending',
      index: true,
    },
    gateReason: {
      type: String,
      default: '',
    },
    pendingKind: {
      type: String,
      enum: ['none', 'compliance', 'limit'],
      default: 'none',
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    reviewNote: {
      type: String,
      default: '',
    },
    executedAt: {
      type: Date,
      default: null,
    },
    realizedPnl: {
      type: Number,
      default: null,
    },
    clientOrderId: {
      type: String,
      default: undefined,
    },
  },
  {
    timestamps: true,
  }
);

transactionSchema.index({ userId: 1, createdAt: -1 });
transactionSchema.index(
  { userId: 1, clientOrderId: 1 },
  {
    unique: true,
    partialFilterExpression: { clientOrderId: { $type: 'string' } },
  }
);

export const Transaction = mongoose.model('Transaction', transactionSchema);
