
import { Router } from 'express';
import { requireAuth } from '../middleware/auth.middleware.js';
import User from '../models/User.js';

const router = Router();

router.get('/search', requireAuth, async (req, res) => {
  try {
    const query = String(req.query.q || '').trim();

    if (query.length < 2) {
      return res.status(400).json({
        success: false,
        message: 'Search query must contain at least 2 characters',
      });
    }

    if (query.length > 50) {
      return res.status(400).json({
        success: false,
        message: 'Search query is too long',
      });
    }

    // Escape special regex characters in user input.
    const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

    const users = await User.find({
      _id: { $ne: req.session.userId },
      $or: [
        { name: { $regex: escapedQuery, $options: 'i' } },
        { email: { $regex: escapedQuery, $options: 'i' } },
      ],
    })
      .select('name email')
      .limit(10);

    return res.status(200).json({
      success: true,
      count: users.length,
      users: users.map((user) => ({
        id: user._id,
        name: user.name,
        email: user.email,
      })),
    });
  } catch (error) {
    console.error('User search error:', error);

    return res.status(500).json({
      success: false,
      message: 'Something went wrong',
    });
  }
});

export default router;
