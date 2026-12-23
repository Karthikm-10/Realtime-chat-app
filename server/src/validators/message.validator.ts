
import { z } from 'zod';

export const sendMessageSchema = z.object({
  conversationId: z
    .string()
    .regex(/^[0-9a-fA-F]{24}$/, 'Invalid conversation ID'),

  content: z
    .string()
    .trim()
    .min(1, 'Message cannot be empty')
    .max(5000, 'Message is too long'),
});
