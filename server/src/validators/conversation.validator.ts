import { z } from 'zod';

export const createConversationSchema = z.object({
  participantId: z.string().regex(
    /^[0-9a-fA-F]{24}$/,
    'Invalid participant ID'
  ),
});