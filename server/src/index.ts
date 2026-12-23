import 'dotenv/config';
import { createServer } from 'http';
import { Server } from 'socket.io';
import type { Request, Response } from 'express';
import type { Session, SessionData } from 'express-session';
import type { IncomingMessage, ServerResponse } from 'http';
import type { NextFunction } from 'express';
import mongoose from 'mongoose';
import Conversation from './models/Conversation.js';

import { sessionMiddleware } from './config/session.js';

import app from './app.js';
import { connectDatabase } from './config/database.js';
import Message from './models/Message.js';
import { sendMessageSchema } from './validators/message.validator.js';
import User from './models/User.js';

const PORT = Number(process.env.PORT) || 4000;

const httpServer = createServer(app);


const io = new Server(httpServer, {
  cors: {
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  },
});

// Track connected sockets for each user
const onlineUsers = new Map<string, Set<string>>();

// 1. Share Express sessions with Socket.IO.
io.engine.use(
  (
    req: IncomingMessage,
    res: ServerResponse,
    next: (err?: Error) => void
  ) => {
    console.log('[1] Socket.IO HTTP request received');

    sessionMiddleware(
      req as Request,
      res as unknown as Response,
      (error) => {
        if (error) {
          console.log('[1] Session middleware error:', error.message);
        } else {
          console.log('[1] Session middleware completed');
        }

        next(error);
      }
    );
  }
);

// 2. Authenticate every socket connection.
io.use((socket, next) => {
  console.log('[2] Socket authentication middleware reached');

  type SocketSessionRequest = typeof socket.request & {
    session?: Session & Partial<SessionData>;
  };

  const request = socket.request as SocketSessionRequest;

  if (!request.session?.userId) {
    console.log('[2] Rejected: No authenticated session');
    return next(new Error('Unauthorized'));
  }

  console.log('[2] Authenticated user:', request.session.userId);

  socket.data.userId = request.session.userId;

  next();
});
// 3. Accept authenticated connections.
io.on('connection', (socket) => {


  const userId = socket.data.userId as string;

  let userSockets = onlineUsers.get(userId);

  const wasOffline = !userSockets || userSockets.size === 0;

  if (!userSockets) {
    userSockets = new Set<string>();
    onlineUsers.set(userId, userSockets);
  }

  userSockets.add(socket.id);

  // Send the current online users to this newly connected socket
  socket.emit('online_users', Array.from(onlineUsers.keys()));

  // Notify other connected users if this user just came online
  if (wasOffline) {
    socket.broadcast.emit('user_status', {
      userId,
      isOnline: true,
    });
  }

  socket.on('join_conversation', async (conversationId: unknown) => {
    try {
      // 1. Validate conversation ID
      if (
        typeof conversationId !== 'string' ||
        !mongoose.isValidObjectId(conversationId)
      ) {
        socket.emit('socket_error', {
          message: 'Invalid conversation ID',
        });
        return;
      }

      // 2. Get authenticated user ID
      const userId = socket.data.userId;

      // 3. Verify conversation membership
      const conversation = await Conversation.findOne({
        _id: conversationId,
        participants: userId,
      });

      if (!conversation) {
        socket.emit('socket_error', {
          message: 'You are not a member of this conversation',
        });
        return;
      }

      // 4. Join the authorized room
      await socket.join(`conversation:${conversationId}`);

      // 5. Confirm successful room joining
      socket.emit('conversation_joined', {
        conversationId,
      });

      console.log(
        `User ${userId} joined conversation ${conversationId}`
      );

    } catch (error) {
      console.error('Join conversation error:', error);

      socket.emit('socket_error', {
        message: 'Unable to join conversation',
      });
    }
  });


  console.log(`Authenticated socket connected: ${socket.id}`);
  console.log(`Authenticated user: ${socket.data.userId}`);


  socket.on('send_message', async (payload: unknown) => {
    try {
      // 1. Validate incoming message data
      const result = sendMessageSchema.safeParse(payload);

      if (!result.success) {
        socket.emit('socket_error', {
          message: 'Invalid message data',
        });
        return;
      }

      const { conversationId, content } = result.data;

      // 2. Get the sender from the authenticated socket
      const userId = socket.data.userId;

      // 3. Check conversation membership
      const conversation = await Conversation.findOne({
        _id: conversationId,
        participants: userId,
      });

      if (!conversation) {
        socket.emit('socket_error', {
          message: 'You are not a member of this conversation',
        });
        return;
      }

      // 4. Save the message in MongoDB
      const message = await Message.create({
        conversation: conversationId,
        sender: userId,
        content,
        deliveredTo: [],
        readBy: [],
      });

      const sender = await User.findById(userId).select('name');

      // 5. Update conversation activity
      conversation.updatedAt = new Date();
      await conversation.save();

      // 6. Broadcast the saved message to the conversation room
      io.to(`conversation:${conversationId}`).emit('message_received', {
        id: message._id.toString(),
        conversationId: message.conversation.toString(),
        senderId: message.sender.toString(),
        senderName: sender?.name || 'Unknown User',
        content: message.content,
        deliveredTo: message.deliveredTo.map((id) => id.toString()),
        readBy: message.readBy.map((id) => id.toString()),
        createdAt: message.createdAt,
      });

      console.log(`Message sent in conversation ${conversationId}`);

    } catch (error) {
      console.error('Send message error:', error);

      socket.emit('socket_error', {
        message: 'Unable to send message',
      });
    }
  });

  socket.on('message_read', async (messageId: unknown) => {
    try {
      if (
        typeof messageId !== 'string' ||
        !mongoose.isValidObjectId(messageId)
      ) {
        return;
      }

      const userId = socket.data.userId;

      const message = await Message.findById(messageId);

      if (!message || message.sender.toString() === userId) {
        return;
      }

      const conversation = await Conversation.findOne({
        _id: message.conversation,
        participants: userId,
      });

      if (!conversation) {
        return;
      }

      await Message.updateOne(
        { _id: messageId },
        {
          $addToSet: {
            deliveredTo: userId,
            readBy: userId,
          },
        }
      );

      io.to(`conversation:${message.conversation}`).emit(
        'message_status_updated',
        {
          messageId,
          userId,
          status: 'read',
        }
      );
    } catch (error) {
      console.error('Message read error:', error);
    }
  });

  socket.on('delete_message', async (data: { messageId: string }) => {
    try {
      // 1. Validate message ID
      if (!mongoose.Types.ObjectId.isValid(data.messageId)) {
        socket.emit('delete_message_error', {
          message: 'Invalid message ID',
        });
        return;
      }

      // 2. Find the message
      const message = await Message.findById(data.messageId);

      if (!message) {
        socket.emit('delete_message_error', {
          message: 'Message not found',
        });
        return;
      }

      // 3. Only the original sender can delete
      if (message.sender.toString() !== userId) {
        socket.emit('delete_message_error', {
          message: 'You can only delete your own messages',
        });
        return;
      }

      // 4. Check conversation membership
      const conversation = await Conversation.findById(message.conversation);

      if (
        !conversation ||
        !conversation.participants.some(
          (participant) => participant.toString() === userId
        )
      ) {
        socket.emit('delete_message_error', {
          message: 'You are not allowed to delete this message',
        });
        return;
      }

      // 5. Soft delete the message
      message.deleted = true;
      message.deletedAt = new Date();
      message.content = 'This message was deleted';
      await message.save();

      // 6. Notify both participants
      io.to(`conversation:${message.conversation.toString()}`).emit(
        'message_deleted',
        {
          messageId: message._id.toString(),
          conversationId: message.conversation.toString(),
        }
      );
    } catch (error) {
      console.error('Delete message error:', error);

      socket.emit('delete_message_error', {
        message: 'Could not delete message',
      });
    }
  });

  socket.on(
    'edit_message',
    async (data: { messageId: string; content: string }) => {
      try {
        // Validate message ID
        if (!mongoose.Types.ObjectId.isValid(data.messageId)) {
          socket.emit('edit_message_error', {
            message: 'Invalid message ID',
          });
          return;
        }

        // Validate message content
        const content = data.content?.trim();

        if (!content || content.length > 5000) {
          socket.emit('edit_message_error', {
            message: 'Message must contain 1–5000 characters',
          });
          return;
        }

        // Find message
        const message = await Message.findById(data.messageId);

        if (!message) {
          socket.emit('edit_message_error', {
            message: 'Message not found',
          });
          return;
        }

        // Only sender can edit
        if (message.sender.toString() !== userId) {
          socket.emit('edit_message_error', {
            message: 'You can only edit your own messages',
          });
          return;
        }

        // Prevent editing deleted messages
        if (message.deleted) {
          socket.emit('edit_message_error', {
            message: 'Deleted messages cannot be edited',
          });
          return;
        }

        // Check conversation membership
        const conversation = await Conversation.findById(
          message.conversation
        );

        if (
          !conversation ||
          !conversation.participants.some(
            (participant) => participant.toString() === userId
          )
        ) {
          socket.emit('edit_message_error', {
            message: 'You are not allowed to edit this message',
          });
          return;
        }

        // Save changes
        message.content = content;
        message.edited = true;
        message.editedAt = new Date();

        await message.save();

        // Notify both participants
        io.to(`conversation:${message.conversation.toString()}`).emit(
          'message_edited',
          {
            messageId: message._id.toString(),
            conversationId: message.conversation.toString(),
            content: message.content,
            edited: true,
            editedAt: message.editedAt,
          }
        );
      } catch (error) {
        console.error('Edit message error:', error);

        socket.emit('edit_message_error', {
          message: 'Could not edit message',
        });
      }
    }
  );

  socket.on('message_delivered', async (messageId: unknown) => {
    try {
      if (
        typeof messageId !== 'string' ||
        !mongoose.isValidObjectId(messageId)
      ) {
        return;
      }

      const userId = socket.data.userId;

      const message = await Message.findById(messageId);

      if (!message || message.sender.toString() === userId) {
        return;
      }

      const conversation = await Conversation.findOne({
        _id: message.conversation,
        participants: userId,
      });

      if (!conversation) {
        return;
      }

      await Message.updateOne(
        { _id: messageId },
        { $addToSet: { deliveredTo: userId } }
      );

      io.to(`conversation:${message.conversation}`).emit(
        'message_status_updated',
        {
          messageId,
          userId,
          status: 'delivered',
        }
      );
    } catch (error) {
      console.error('Message delivery error:', error);
    }
  });


  socket.on('disconnect', () => {
    console.log(`Socket disconnected: ${socket.id}`);

    const userSockets = onlineUsers.get(userId);

    if (userSockets) {
      userSockets.delete(socket.id);

      // Only mark offline when the user's last connection closes
      if (userSockets.size === 0) {
        onlineUsers.delete(userId);

        io.emit('user_status', {
          userId,
          isOnline: false,
        });

        console.log(`User ${userId} is now offline`);
      }
    }
  });

  socket.on('typing', async (conversationId: unknown) => {
    try {
      if (
        typeof conversationId !== 'string' ||
        !mongoose.isValidObjectId(conversationId)
      ) {
        return;
      }

      const userId = socket.data.userId;

      const conversation = await Conversation.findOne({
        _id: conversationId,
        participants: userId,
      });

      if (!conversation) {
        return;
      }

      console.log('Typing event received from:', userId);
      console.log('Typing conversation:', conversationId);
      console.log('Socket rooms:', [...socket.rooms]);
      socket.to(`conversation:${conversationId}`).emit('user_typing', {
        conversationId,
        userId,
      });
    } catch (error) {
      console.error('Typing event error:', error);
    }
  });
});
async function startServer(): Promise<void> {
  try {
    await connectDatabase();

    httpServer.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();