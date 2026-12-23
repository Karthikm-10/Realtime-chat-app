import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';


import { sessionMiddleware } from './config/session.js';
import authRoutes from './routes/auth.routes.js';
import conversationRoutes from './routes/conversation.routes.js';
import userRoutes from './routes/user.routes.js';


const app = express();

const mongoUri = process.env.MONGODB_URI;
const sessionSecret = process.env.SESSION_SECRET;

if (!mongoUri || !sessionSecret) {
  throw new Error('MONGODB_URI and SESSION_SECRET must be configured');
}

app.use(
  cors({
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
    credentials: true,
  })
);

app.use(express.json({ limit: '10kb' }));

app.use(sessionMiddleware);

app.get('/api/test-session', (req, res) => {
  res.json({
    sessionID: req.sessionID,
    userId: req.session.userId || null,
    cookieReceived: Boolean(req.headers.cookie),
  });
});



// Keep your existing routes below this point.
app.get('/api/test', (_req, res) => {
  res.json({ message: 'Express routing works!' });
});

app.use('/api/auth', authRoutes);
app.use('/api/conversations', conversationRoutes);
app.use('/api/users', userRoutes);

app.get('/api/health', (_req, res) => {
  const databaseConnected = mongoose.connection.readyState === 1;

  res.status(databaseConnected ? 200 : 503).json({
    success: databaseConnected,
    message: databaseConnected
      ? 'Server and database are healthy'
      : 'Database is not connected',
    database: databaseConnected ? 'connected' : 'disconnected',
  });
});

export default app;