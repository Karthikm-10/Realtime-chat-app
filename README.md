# Realtime Chat Application

A full-stack real-time messaging application built with React, TypeScript, Node.js, Express, MongoDB, and Socket.IO.

Users can register, log in, search for other users, start one-to-one conversations, and exchange messages in real time.

## Live Demo

**[Open Realtime Chat App](https://realtime-chat-app-plcu.onrender.com/)**

**GitHub Repository:** [Realtime-chat-app](https://github.com/Karthikm-10/Realtime-chat-app)

## Features

### Authentication and Security
- User registration and login
- Secure password hashing using Argon2
- HTTP-only cookie-based session authentication
- Persistent sessions stored in MongoDB
- Protected API routes and authenticated Socket.IO connections

### Real-Time Messaging
- One-to-one conversations
- Instant message delivery using Socket.IO
- Message history
- Online and offline status
- Typing indicators
- Message delivery and read receipts
- Unread message counters

### Message Management
- Edit sent messages
- Delete messages for everyone
- Message timestamps
- Date separators
- Conversation previews

### User Experience
- Search for users
- Responsive chat interface
- Mobile-friendly layout
- Loading and error states
- Conversation sidebar

## Tech Stack

| Category | Technologies |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS |
| Build Tool | Vite |
| Backend | Node.js, Express |
| Database | MongoDB Atlas, Mongoose |
| Real-Time Communication | Socket.IO |
| Authentication | Express Session, Argon2 |
| Validation | Zod |
| Deployment | Render |
| Version Control | Git, GitHub |

## Project Structure

```text
Realtime-chat-app/
│
├── client/
│   ├── src/
│   ├── public/
│   ├── package.json
│   └── vite.config.ts
│
├── server/
│   ├── src/
│   │   ├── config/
│   │   ├── models/
│   │   ├── routes/
│   │   └── index.ts
│   ├── package.json
│   └── .env
│
└── README.md
```

## Getting Started

### Prerequisites

- Node.js
- npm
- MongoDB Atlas account

### 1. Clone the repository

```bash
git clone https://github.com/Karthikm-10/Realtime-chat-app.git
cd Realtime-chat-app
```

### 2. Install dependencies

```bash
npm ci --prefix client
npm ci --prefix server
```

### 3. Configure environment variables

Create a `.env` file inside the `server` directory.

```env
PORT=4000
NODE_ENV=development
MONGODB_URI=your_mongodb_connection_string
SESSION_SECRET=your_random_session_secret
CLIENT_URL=http://localhost:5173
```

Replace the placeholder values with your own configuration.

### 4. Start the backend

```bash
npm run dev --prefix server
```

### 5. Start the frontend

Open another terminal from the project root:

```bash
npm run dev --prefix client
```

Open the local frontend URL:

`http://localhost:5173`

## Application Architecture

- React provides the user interface.
- Express handles authentication and REST API requests.
- MongoDB stores users, conversations, messages, and sessions.
- Socket.IO enables real-time communication.
- Express sessions authenticate both HTTP requests and Socket.IO connections.
- The deployed Express application serves the production React build.

## Security

- Passwords are hashed using Argon2.
- Authentication uses HTTP-only session cookies.
- Session data is stored in MongoDB.
- Zod validates incoming request and message data.
- Conversation membership is checked before accessing or modifying messages.
- Message sender identity is derived from the authenticated session.

## Deployment

The application is deployed on Render.

**Live URL:** https://realtime-chat-app-plcu.onrender.com/

## Future Improvements

- Group conversations
- Image and file sharing
- Message search
- Improved presence and typing event handling
- Automated backend and frontend tests

## Author

Developed as a full-stack web development project to learn and implement real-time communication, authentication, database management, and application deployment.