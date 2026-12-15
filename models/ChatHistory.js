import mongoose from 'mongoose';

const ChatMessageSchema = new mongoose.Schema(
  {
    id: {
      type: String,
      required: true,
      trim: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    products: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    disambiguation: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    actions: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    addedItems: {
      type: [mongoose.Schema.Types.Mixed],
      default: [],
    },
    disambiguationAdded: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const ChatHistorySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
      index: true,
    },
    messages: {
      type: [ChatMessageSchema],
      default: [],
    },
  },
  { timestamps: true }
);

export default mongoose.models.ChatHistory ||
  mongoose.model('ChatHistory', ChatHistorySchema);
