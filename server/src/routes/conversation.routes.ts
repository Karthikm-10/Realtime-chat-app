import { Router } from 'express';
import mongoose from 'mongoose';

import Conversation from '../models/Conversation.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.middleware.js';
import { createConversationSchema } from '../validators/conversation.validator.js';
import Message from '../models/Message.js';

const router = Router();

router.post('/', requireAuth, async (req, res) => {
  try {
    const result = createConversationSchema.safeParse(req.body);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: result.error.flatten().fieldErrors,
      });
    }

    const currentUserId = req.session.userId!;
    const { participantId } = result.data;

    if (currentUserId === participantId) {
      return res.status(400).json({
        success: false,
        message: 'You cannot start a conversation with yourself',
      });
    }

    if (!mongoose.isValidObjectId(currentUserId)) {
      return res.status(401).json({
        success: false,
        message: 'Invalid authenticated user',
      });
    }

    const participant = await User.findById(participantId);

    if (!participant) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    // Find an existing conversation with exactly these two participants.
    let conversation = await Conversation.findOne({
      participants: {
        $all: [currentUserId, participantId],
        $size: 2,
      },
    });

    if (!conversation) {
      conversation = await Conversation.create({
        participants: [currentUserId, participantId],
      });
    }

    return res.status(200).json({
      success: true,
      message: 'Conversation ready',
      conversation,
    });
  } catch (error) {
    console.error('Create conversation error:', error);

    return res.status(500).json({
      success: false,
      message: 'Something went wrong',
    });
  }
});


router.get('/', requireAuth, async (req, res) => {
  try {
    const currentUserId = req.session.userId!;

    const conversations = await Conversation.find({
      participants: currentUserId,
    })
      .populate('participants', 'name email')
      .sort({ updatedAt: -1 });

    const conversationsWithLastMessage = await Promise.all(
      conversations.map(async (conversation) => {
        const [lastMessage, unreadCount] = await Promise.all([
          Message.findOne({
            conversation: conversation._id,
          })
            .populate('sender', 'name')
            .sort({ createdAt: -1 }),

          Message.countDocuments({
            conversation: conversation._id,
            sender: { $ne: currentUserId },
            readBy: {
              $exists: true,
              $nin: [currentUserId],
            },
          }),
        ]);

        return {
          ...conversation.toObject(),
          lastMessage,
          unreadCount,
        };
      })
    );

    return res.status(200).json({
      success: true,
      count: conversationsWithLastMessage.length,
      conversations: conversationsWithLastMessage,
    });
  } catch (error) {
    console.error('Get conversations error:', error);

    return res.status(500).json({
      success: false,
      message: 'Something went wrong',
    });
  }
});


router.get('/:conversationId/messages', requireAuth, async (req, res) => {
  try {
    const { conversationId } = req.params;

    if (!mongoose.isValidObjectId(conversationId)) {
      return res.status(400).json({
        success: false,
        message: 'Invalid conversation ID',
      });
    }

    const currentUserId = req.session.userId!;

    // Check that the logged-in user belongs to this conversation.
    const conversation = await Conversation.findOne({
      _id: conversationId,
      participants: currentUserId,
    });

    if (!conversation) {
      return res.status(404).json({
        success: false,
        message: 'Conversation not found',
      });
    }

    const page = Math.max(1, Number(req.query.page) || 1);
    const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));
    const skip = (page - 1) * limit;

    const [messages, totalMessages] = await Promise.all([
      Message.find({ conversation: conversationId })
        .populate('sender', 'name email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),

      Message.countDocuments({ conversation: conversationId }),
    ]);

    return res.status(200).json({
      success: true,
      messages: messages.reverse().map((message) => {
        const messageObject = message.toObject();

        return {
          ...messageObject,
          deliveredTo: messageObject.deliveredTo?.map((id) => id.toString()) || [],
          readBy: messageObject.readBy?.map((id) => id.toString()) || [],
        };
      }), pagination: {
        currentPage: page,
        totalPages: Math.ceil(totalMessages / limit),
        totalMessages,
        hasMore: skip + messages.length < totalMessages,
      },
    });
  } catch (error) {
    console.error('Get messages error:', error);

    return res.status(500).json({
      success: false,
      message: 'Something went wrong',
    });
  }
});

export default router;