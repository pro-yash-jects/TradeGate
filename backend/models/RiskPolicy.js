import mongoose from 'mongoose';

const riskPolicySchema = new mongoose.Schema(
  {
    key: {
      type: String,
      unique: true,
      default: 'default',
    },
    autoApproveMaxNotional: {
      type: Number,
      default: 10000,
      min: 0,
    },
    maxSingleOrderNotional: {
      type: Number,
      default: 250000,
      min: 100,
    },
    maxOrderQuantity: {
      type: Number,
      default: 10000,
      min: 1,
    },
    gateAllOrders: {
      type: Boolean,
      default: false,
    },
    tradingHalted: {
      type: Boolean,
      default: false,
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

export const RiskPolicy = mongoose.model('RiskPolicy', riskPolicySchema);
