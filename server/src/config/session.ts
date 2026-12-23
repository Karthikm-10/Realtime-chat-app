import session from 'express-session';
import MongoStore from 'connect-mongo';

const mongoUri = process.env.MONGODB_URI;
const sessionSecret = process.env.SESSION_SECRET;

if (!mongoUri || !sessionSecret) {
  throw new Error('Missing MongoDB URI or session secret');
}

export const sessionMiddleware = session({
  name: 'chat.sid',
  secret: sessionSecret,
  resave: false,
  saveUninitialized: false,

  store: MongoStore.create({
    mongoUrl: mongoUri,
    collectionName: 'sessions',
    ttl: 7 * 24 * 60 * 60,
  }),

  cookie: {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  },
});