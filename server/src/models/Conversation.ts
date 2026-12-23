import mongoose, { Schema } from 'mongoose';

export interface IConversation {
  participants: mongoose.Types.ObjectId[];
  createdAt?: Date;
  updatedAt?: Date;
}

const conversationSchema = new Schema<IConversation>(
  {
    participants: {
      type: [Schema.Types.ObjectId],
      ref: 'User',
      required: true,
      validate: {
        validator: (participants: mongoose.Types.ObjectId[]) =>
          participants.length === 2 &&
          participants[0].toString() !== participants[1].toString(),
        message: 'A conversation must have exactly two different participants',
      },
    },
  },
  { timestamps: true }
);

// Prevent duplicate one-to-one conversations with the same participant pair.
conversationSchema.index({ participants: 1 });

const Conversation = mongoose.model<IConversation>(
  'Conversation',
  conversationSchema
);

export default Conversation;