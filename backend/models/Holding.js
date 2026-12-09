import mongoose from 'mongoose';

const holdingSchema = new mongoose.Schema(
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
    },
    /** Available shares that can be sold immediately. */
    quantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    /** Shares currently locked in pending sell orders. */
    reservedQuantity: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    /** Weighted-average cost basis per owned share. */
    avgBuyPrice: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    /** Remaining cost basis for currently owned (available + reserved) shares. */
    totalCostBasis: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },
    /** Cumulative realized P&L across closed/trimmed lots for this symbol. */
    realizedPnl: {
      type: Number,
      required: true,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

holdingSchema.index({ userId: 1, symbol: 1 }, { unique: true });

export const Holding = mongoose.model('Holding', holdingSchema);
