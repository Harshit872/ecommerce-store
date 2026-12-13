import mongoose from 'mongoose';

const InventoryLockSchema = new mongoose.Schema(
  {
    sessionId: {
      type: String,
      required: true,
      index: true,
    },
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
      required: true,
      index: true,
    },
    sku: {
      type: String,
      required: true,
      index: true,
    },
    quantity: {
      type: Number,
      required: true,
      min: 1,
    },
    expiresAt: {
      type: Date,
      required: true,
      index: true,
    },
  },
  { timestamps: true }
);

InventoryLockSchema.index({ productId: 1, sku: 1, expiresAt: 1 });

export default mongoose.models.InventoryLock ||
  mongoose.model('InventoryLock', InventoryLockSchema);
