
import { useState, useEffect, useRef } from 'react';
import { socket } from './lib/socket';


interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  content: string;
  createdAt: string;
  deliveredTo: string[];
  readBy: string[];
  deleted: boolean;
  edited: boolean;
  editedAt?: string;
}

interface Conversation {
  _id: string;
  participants: {
    _id: string;
    name: string;
    email: string;
  }[];
  updatedAt: string;
  lastMessage: {
    content: string;
    sender: {
      _id: string;
      name: string;
    };
    createdAt: string;
  } | null;
  unreadCount: number;
}

interface CurrentUser {
  id: string;
  name: string;
  email: string;
}

function getDateLabel(dateString: string) {
  const date = new Date(dateString);
  const today = new Date();

  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);

  const isSameDay = (first: Date, second: Date) =>
    first.getDate() === second.getDate() &&
    first.getMonth() === second.getMonth() &&
    first.getFullYear() === second.getFullYear();

  if (isSameDay(date, today)) return 'Today';
  if (isSameDay(date, yesterday)) return 'Yesterday';

  return date.toLocaleDateString([], {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}


function App() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [name, setName] = useState('');
  const [messageText, setMessageText] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<Conversation | null>(null);
  const [currentUser, setCurrentUser] = useState<CurrentUser | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const selectedConversationRef = useRef<Conversation | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<{ id: string; name: string; email: string }[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [isStartingConversation, setIsStartingConversation] = useState(false);
  const [typingUser, setTypingUser] = useState<string | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [onlineUserIds, setOnlineUserIds] = useState<string[]>([]);
  const [isLoadingMessages, setIsLoadingMessages] = useState(false);
  const [messageError, setMessageError] = useState('');
  const [floatingDate, setFloatingDate] = useState('');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState('');
  const [menuPosition, setMenuPosition] = useState<{
    top: number;
    left: number;
  } | null>(null);
  useEffect(() => {
    selectedConversationRef.current = selectedConversation;
  }, [selectedConversation]);




  function getOtherParticipantName(conversation: Conversation) {
    return conversation.participants.find(
      (participant) => participant._id !== currentUser?.id
    )?.name || 'Unknown User';
  }

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({
      behavior: 'smooth',
    });
  }, [messages]);
  async function checkAuth() {
    try {
      const response = await fetch('/api/auth/me', {
        credentials: 'include',
      });

      if (!response.ok) {
        setCurrentUser(null);
        return;
      }

      const data = await response.json();

      setCurrentUser(data.user);
      await loadConversations();
      socket.connect();
    } catch (error) {
      console.error('Authentication check failed:', error);
      setCurrentUser(null);
    }
  }


  async function handleLogout() {
    try {
      const response = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });

      if (!response.ok) {
        alert('Logout failed');
        return;
      }

      socket.disconnect();

      // Clear authentication and chat data
      setCurrentUser(null);
      setConversations([]);
      setSelectedConversation(null);
      setMessages([]);
      setMessageText('');

      // Clear message actions
      setOpenMenuId(null);
      setEditingMessageId(null);
      setEditContent('');

      // Clear typing and presence
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      setTypingUser(null);
      setOnlineUserIds([]);

      // Clear search
      setSearchQuery('');
      setSearchResults([]);
      setIsSearching(false);

      // Clear loading and errors
      setIsLoadingMessages(false);
      setMessageError('');
      setFloatingDate('');
    } catch (error) {
      console.error('Logout error:', error);
    }
  }


  useEffect(() => {
    function onConnect() {
      console.log('Socket connected:', socket.id);
    }

    function onDisconnect(reason: string) {
      console.error('Socket disconnected:', reason);
    }

    function onConnectError(error: Error) {
      console.error('Socket connection failed:', error.message);
    }

    function onConversationJoined(data: unknown) {
      console.log('Successfully joined:', data);
    }


    function onMessageReceived(message: ChatMessage) {
      console.log('New message received:', message);

      // Ensure receipt arrays exist
      const newMessage = {
        ...message,
        deliveredTo: message.deliveredTo || [],
        readBy: message.readBy || [],
      };

      // If this message came from another user, acknowledge delivery
      if (message.senderId !== currentUser?.id) {
        socket.emit('message_delivered', message.id);
      }

      // Update the open chat only if this message belongs to it
      if (message.conversationId === selectedConversationRef.current?._id) {
        setMessages((previousMessages) => [
          ...previousMessages,
          newMessage,
        ]);

        // Mark the incoming message as read
        if (message.senderId !== currentUser?.id) {
          socket.emit('message_read', message.id);
        }
      }

      // Always update the conversation sidebar
      // Always update the conversation sidebar
      setConversations((previousConversations) => {
        const isIncomingMessage = message.senderId !== currentUser?.id;

        const isCurrentConversation =
          message.conversationId === selectedConversationRef.current?._id;

        const updatedConversations = previousConversations.map(
          (conversation) =>
            conversation._id === message.conversationId
              ? {
                ...conversation,
                updatedAt: message.createdAt,
                unreadCount:
                  isIncomingMessage && !isCurrentConversation
                    ? (conversation.unreadCount || 0) + 1
                    : conversation.unreadCount || 0,
                lastMessage: {
                  content: message.content,
                  sender: {
                    _id: message.senderId,
                    name: message.senderName,
                  },
                  createdAt: message.createdAt,
                },
              }
              : conversation
        );

        return updatedConversations.sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() -
            new Date(a.updatedAt).getTime()
        );
      });
    }



    function onSocketError(data: { message: string }) {
      console.error('Socket error:', data.message);
    }

    socket.on('connect', onConnect);
    socket.on('connect_error', onConnectError);
    socket.on('conversation_joined', onConversationJoined);
    socket.on('message_received', onMessageReceived);
    socket.on('socket_error', onSocketError);
    socket.on('disconnect', onDisconnect);
    socket.on('user_typing', onUserTyping);
    socket.on('online_users', (userIds: string[]) => {
      setOnlineUserIds(userIds);
    });
    socket.on('message_status_updated', onMessageStatusUpdated);

    socket.on(
      'user_status',
      (data: { userId: string; isOnline: boolean }) => {
        setOnlineUserIds((currentIds) => {
          if (data.isOnline) {
            return currentIds.includes(data.userId)
              ? currentIds
              : [...currentIds, data.userId];
          }

          return currentIds.filter((id) => id !== data.userId);
        });
      }
    );

    socket.on(
      'message_deleted',
      (data: { messageId: string; conversationId: string }) => {
        setMessages((currentMessages) =>
          currentMessages.map((message) =>
            message.id === data.messageId
              ? {
                ...message,
                content: 'This message was deleted',
                deleted: true,
              }
              : message
          )
        );

        setConversations((currentConversations) =>
          currentConversations.map((conversation) =>
            conversation._id === data.conversationId
              ? {
                ...conversation,
                lastMessage: conversation.lastMessage
                  ? {
                    ...conversation.lastMessage,
                    content: 'This message was deleted',
                  }
                  : null,
              }
              : conversation
          )
        );
      }
    );

    socket.on(
      'message_edited',
      (data: {
        messageId: string;
        conversationId: string;
        content: string;
        edited: boolean;
        editedAt: string;
      }) => {
        // Update the message in the chat
        setMessages((currentMessages) =>
          currentMessages.map((message) =>
            message.id === data.messageId
              ? {
                ...message,
                content: data.content,
                edited: true,
                editedAt: data.editedAt,
              }
              : message
          )
        );

        // Update the conversation preview
        setConversations((currentConversations) =>
          currentConversations.map((conversation) =>
            conversation._id === data.conversationId &&
              conversation.lastMessage
              ? {
                ...conversation,
                lastMessage: {
                  ...conversation.lastMessage,
                  content: data.content,
                },
              }
              : conversation
          )
        );
      }
    );


    function onUserTyping(data: {
      conversationId: string;
      userId: string;
    }) {
      console.log('Typing event received:', data);

      const conversation = selectedConversationRef.current;

      console.log('Currently selected conversation:', conversation?._id);

      if (!conversation || conversation._id !== data.conversationId) {
        console.log('Conversation does not match');
        return;
      }

      const user = conversation.participants.find(
        (participant) => participant._id === data.userId
      );

      console.log('Typing user:', user);

      if (user) {
        setTypingUser(user.name);

        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
        }

        typingTimeoutRef.current = setTimeout(() => {
          setTypingUser(null);
        }, 2000);
      }
    }

    function onMessageStatusUpdated(data: {
      messageId: string;
      userId: string;
      status: 'delivered' | 'read';
    }) {
      setMessages((currentMessages) =>
        currentMessages.map((message) => {
          if (message.id !== data.messageId) {
            return message;
          }

          return {
            ...message,
            deliveredTo:
              data.status === 'delivered' || data.status === 'read'
                ? Array.from(new Set([...message.deliveredTo, data.userId]))
                : message.deliveredTo,
            readBy:
              data.status === 'read'
                ? Array.from(new Set([...message.readBy, data.userId]))
                : message.readBy,
          };
        })
      );
    }

    checkAuth();

    return () => {
      socket.off('connect', onConnect);
      socket.off('connect_error', onConnectError);
      socket.off('conversation_joined', onConversationJoined);
      socket.off('message_received', onMessageReceived);
      socket.off('socket_error', onSocketError);
      socket.off('disconnect', onDisconnect);
      socket.off('user_typing', onUserTyping);
      socket.off('online_users');
      socket.off('user_status');
      socket.off('message_status_updated', onMessageStatusUpdated);
      socket.off('message_deleted');
      socket.off('message_edited');
    };
  }, []);


  useEffect(() => {

    setTypingUser(null);

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }

    if (!selectedConversation) {
      setMessages([]);
      return;
    }

    // Load messages only for the currently selected conversation
    loadMessages(selectedConversation._id);
  }, [selectedConversation]);



  useEffect(() => {
    function joinAllConversations() {
      conversations.forEach((conversation) => {
        socket.emit('join_conversation', conversation._id);
      });
    }

    // Join existing conversations if already connected
    if (socket.connected) {
      joinAllConversations();
    }

    // Join all conversations whenever the socket connects
    socket.on('connect', joinAllConversations);

    return () => {
      socket.off('connect', joinAllConversations);
    };
  }, [conversations]);


  function handleSendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!messageText.trim() || !selectedConversation) {
      return;
    }

    socket.emit('send_message', {
      conversationId: selectedConversation._id,
      content: messageText.trim(),
    });

    setMessageText('');
  }
  async function loadConversations() {
    try {
      const response = await fetch('/api/conversations', {
        credentials: 'include',
      });

      const data = await response.json();

      if (!response.ok) {
        console.error('Failed to load conversations:', data.message);
        return;
      }

      setConversations(data.conversations);

      setSelectedConversation(null);
      console.log('Loaded conversations:', data.conversations);
    } catch (error) {
      console.error('Error loading conversations:', error);
    }
  }


  async function loadMessages(conversationId: string) {
    setIsLoadingMessages(true);
    setMessageError('');

    try {
      const response = await fetch(
        `/api/conversations/${conversationId}/messages`,
        {
          credentials: 'include',
        }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error('Failed to load messages:', data.message);
        setMessageError('Failed to load messages. Please try again.');
        return;
      }

      const loadedMessages: ChatMessage[] = data.messages.map((message: {
        _id: string;
        conversation: string;
        sender: {
          _id: string;
          name: string;
        };
        content: string;
        createdAt: string;
        deliveredTo: string[];
        readBy: string[];
        deleted: boolean;
        edited: boolean;
        editedAt?: string;
      }) => ({
        id: message._id,
        conversationId: message.conversation,
        senderId: message.sender._id,
        senderName: message.sender.name,
        content: message.content,
        createdAt: message.createdAt,
        deliveredTo: message.deliveredTo || [],
        readBy: message.readBy || [],
        deleted: message.deleted ?? false,
        edited: message.edited ?? false,
        editedAt: message.editedAt,
      }));

      setMessages(loadedMessages);

      // Reset unread count for the conversation being opened
      setConversations((previousConversations) =>
        previousConversations.map((conversation) =>
          conversation._id === conversationId
            ? { ...conversation, unreadCount: 0 }
            : conversation
        )
      );

      // Mark previously unread incoming messages as read
      if (currentUser?.id) {
        loadedMessages.forEach((message) => {
          if (
            message.senderId !== currentUser.id &&
            !message.readBy.includes(currentUser.id)
          ) {
            socket.emit('message_read', message.id);
          }
        });
      }
    } catch (error) {
      console.error('Error loading messages:', error);
      setMessageError('Something went wrong. Please try again.');
    } finally {
      setIsLoadingMessages(false);
    }
  }



  async function handleLogin(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const response = await fetch('/api/auth/login', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || 'Login failed');
        return;
      }

      alert('Login successful!');
      console.log('Logged-in user:', data.user);
      const meResponse = await fetch('/api/auth/me', {
        credentials: 'include',
      });

      const meData = await meResponse.json();

      if (!meResponse.ok) {
        alert('Unable to retrieve your user information');
        return;
      }

      setCurrentUser(meData.user);
      await loadConversations();
      socket.connect();



    } catch (error) {
      console.error('Login error:', error);
      alert('Something went wrong. Please try again.');
    }
  }


  async function handleRegister(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    try {
      const response = await fetch('/api/auth/register', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          name,
          email,
          password,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        alert(data.message || 'Registration failed');
        return;
      }

      alert('Account created successfully! Please sign in.');

      setIsRegistering(false);
      setName('');
      setEmail('');
      setPassword('');
    } catch (error) {
      console.error('Registration error:', error);
      alert('Something went wrong. Please try again.');
    }
  }



  async function searchUsers(query: string) {
    if (query.trim().length < 2) {
      setSearchResults([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);

    try {
      const response = await fetch(
        `/api/users/search?q=${encodeURIComponent(query)}`,
        { credentials: 'include' }
      );

      const data = await response.json();

      if (!response.ok) {
        console.error('User search failed:', data.message);
        setSearchResults([]);
        return;
      }

      setSearchResults(data.users);
    } catch (error) {
      console.error('Error searching users:', error);
    } finally {
      setIsSearching(false);
    }
  }




  async function startConversation(otherUserId: string) {

    if (isStartingConversation) return;

    setIsStartingConversation(true);

    try {
      const response = await fetch('/api/conversations', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        credentials: 'include',
        body: JSON.stringify({
          participantId: otherUserId,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        console.error('Failed to start conversation:', data.message);
        return;
      }

      const conversationId = data.conversation._id;

      // Refresh the conversation list.
      const listResponse = await fetch('/api/conversations', {
        credentials: 'include',
      });

      const listData = await listResponse.json();

      if (!listResponse.ok) {
        console.error('Failed to refresh conversations:', listData.message);
        return;
      }

      setConversations(listData.conversations);

      // Select the conversation corresponding to the clicked user.
      const selected = listData.conversations.find(
        (conversation: Conversation) => conversation._id === conversationId
      );

      if (selected) {
        setSelectedConversation(selected);
      }

      // Clear search.
      setSearchQuery('');
      setSearchResults([]);

    } catch (error) {
      console.error('Error starting conversation:', error);
    } finally {
      setIsStartingConversation(false);
    }
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      searchUsers(searchQuery);
    }, 400);

    return () => {
      clearTimeout(timer);
    };
  }, [searchQuery]);


  function getMessageStatus(message: ChatMessage) {
    if (!currentUser || !selectedConversation) return null;

    // Only show receipts on messages sent by you
    if (message.senderId !== currentUser.id) return null;

    const recipientId = selectedConversation.participants.find(
      (p) => p._id !== currentUser.id
    )?._id;

    if (!recipientId) return null;

    if (message.readBy.includes(recipientId)) {
      return 'read';
    }

    if (message.deliveredTo.includes(recipientId)) {
      return 'delivered';
    }

    return 'sent';
  }



  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 p-0 md:p-4">

      {!currentUser ? (
        <div className="w-full max-w-md rounded-xl bg-white p-8 shadow-lg">
          <h1 className="mb-2 text-2xl font-bold text-gray-800">
            {isRegistering ? 'Create Account' : 'Welcome Back'}
          </h1>

          <p className="mb-6 text-gray-500">
            {isRegistering
              ? 'Create an account to start chatting'
              : 'Sign in to your chat account'}
          </p>

          <form
            onSubmit={isRegistering ? handleRegister : handleLogin}
            className="space-y-4"
          >
            {isRegistering && (
              <div>
                <label className="mb-1 block text-sm font-medium">
                  Name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="Enter your name"
                  required
                  className="w-full rounded-lg border border-gray-300 p-3"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-medium">
                Email
              </label>
              <input
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="Enter your email"
                required
                className="w-full rounded-lg border border-gray-300 p-3"
              />
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium">
                Password
              </label>
              <input
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Enter your password"
                required
                minLength={8}
                maxLength={128}
                className="w-full rounded-lg border border-gray-300 p-3"
              />
            </div>

            <button
              type="submit"
              className="w-full rounded-lg bg-blue-600 p-3 font-semibold text-white hover:bg-blue-700"
            >
              {isRegistering ? 'Create Account' : 'Sign In'}
            </button>
          </form>

          <p className="mt-5 text-center text-sm text-gray-600">
            {isRegistering
              ? 'Already have an account?'
              : "Don't have an account?"}

            <button
              type="button"
              onClick={() => {
                setIsRegistering(!isRegistering);
                setName('');
                setPassword('');
              }}
              className="ml-1 font-semibold text-blue-600 hover:underline"
            >
              {isRegistering ? 'Sign In' : 'Register'}
            </button>
          </p>
        </div>
      ) : (
        // Keep your existing authenticated chat UI here


        // CHAT SCREEN
        <div className="flex h-[100dvh] md:h-[80vh] w-full max-w-none md:max-w-5xl overflow-hidden rounded-none md:rounded-xl bg-white shadow-lg">
          {/* LEFT: Conversation Sidebar */}
          <div
            className={`${selectedConversation ? 'hidden md:block' : 'block'
              } w-full md:w-1/3 shrink-0 overflow-y-auto border-r border-gray-200 bg-gray-50 p-4`}
          >         <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-gray-800">
                Conversations
              </h2>

              <button
                onClick={handleLogout}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700"
              >
                Logout
              </button>
            </div>


            <div className="space-y-4">
              {/* User search */}
              <div className="p-3">
                <input
                  type="text"
                  placeholder="Search users by name or email..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                  }} className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
                {searchQuery.trim().length >= 2 && (
                  <div className="mt-2 space-y-1">
                    {isSearching && (
                      <p className="p-3 text-sm text-blue-500">
                        Searching...
                      </p>
                    )}
                    {!isSearching && searchResults.length > 0 ? (searchResults.map((user) => (
                      <button
                        key={user.id}
                        onClick={() => startConversation(user.id)}
                        disabled={isStartingConversation}
                        className="w-full rounded-lg border border-gray-100 p-3 text-left transition hover:bg-blue-50 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <p className="font-semibold text-gray-800">
                          {user.name}
                        </p>
                        <p className="text-sm text-gray-500">
                          {user.email}
                        </p>
                      </button>
                    ))
                    ) : (!isSearching && searchResults.length === 0 && (
                      <p className="p-3 text-sm text-gray-500">
                        No users found.
                      </p>
                    ))}
                  </div>
                )}
              </div>

              {/* Existing conversations */}
              <div className="space-y-2">
                {conversations.map((conversation) => (
                  <button
                    key={conversation._id}
                    onClick={() => {
                      setSelectedConversation(conversation);

                      setConversations((previousConversations) =>
                        previousConversations.map((item) =>
                          item._id === conversation._id
                            ? { ...item, unreadCount: 0 }
                            : item
                        )
                      );
                    }} className={`w-full border-b border-gray-100 p-4 text-left transition hover:bg-gray-100 ${selectedConversation?._id === conversation._id
                      ? 'bg-blue-50'
                      : 'bg-white'
                      }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <p className="truncate font-semibold text-gray-800">
                        <span className="flex items-center gap-2">
                          <span
                            className={`h-2.5 w-2.5 rounded-full ${onlineUserIds.includes(
                              conversation.participants.find(
                                (p) => p._id !== currentUser?.id
                              )?._id || ''
                            )
                              ? 'bg-green-500'
                              : 'bg-gray-400'
                              }`}
                          />

                          {getOtherParticipantName(conversation)}
                        </span>                      </p>

                      <div className="flex shrink-0 items-center gap-2">
                        {conversation.lastMessage && (
                          <span className="text-xs text-gray-400">
                            {new Date(
                              conversation.lastMessage.createdAt
                            ).toLocaleTimeString([], {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        )}

                        {conversation.unreadCount > 0 && (
                          <span className="flex h-5 min-w-5 items-center justify-center rounded-full bg-green-500 px-1.5 text-xs font-semibold text-white">
                            {conversation.unreadCount}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="mt-1 truncate text-sm text-gray-500">
                      {conversation.lastMessage
                        ? `${String(conversation.lastMessage.sender._id) === String(currentUser?.id)
                          ? 'You'
                          : conversation.lastMessage.sender.name
                        }: ${conversation.lastMessage.content}`
                        : 'No messages yet'}
                    </p>
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* RIGHT: Main Chat Area */}
          <div
            className={`${selectedConversation ? 'flex' : 'hidden md:flex'
              } min-w-0 flex-1 flex-col p-4 md:p-8`}
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">            <div className="flex items-center gap-3">

              {selectedConversation && (
                <button
                  onClick={() => setSelectedConversation(null)}
                  className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-100"
                >
                  ← Back
                </button>
              )}
              <h1 className="text-2xl font-bold text-gray-800">
                {selectedConversation
                  ? getOtherParticipantName(selectedConversation)
                  : 'Select a conversation'}
              </h1>
            </div>

              {/* <button
                onClick={handleLogout}
                className="shrink-0 rounded-lg bg-red-600 px-3 py-2 text-sm text-white hover:bg-red-700 md:px-4 md:text-base"            >
                Logout
              </button> */}
            </div>

            {selectedConversation ? (
              <>
                <div className="mb-4 border-b border-gray-200 pb-3">
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold">
                      {getOtherParticipantName(selectedConversation)}
                    </h2>

                    <span
                      className={`h-2.5 w-2.5 rounded-full ${onlineUserIds.includes(
                        selectedConversation.participants.find(
                          (p) => p._id !== currentUser.id
                        )?._id || ''
                      )
                        ? 'bg-green-500'
                        : 'bg-gray-400'
                        }`}
                    />
                  </div>

                  <p className="text-sm text-gray-500">
                    {onlineUserIds.includes(
                      selectedConversation.participants.find(
                        (p) => p._id !== currentUser.id
                      )?._id || ''
                    )
                      ? 'Online'
                      : 'Offline'}
                  </p>
                </div>

                <div
                  className="relative flex-1 space-y-3 overflow-y-auto"
                  onScroll={(event) => {
                    const container = event.currentTarget;
                    const messageElements =
                      container.querySelectorAll<HTMLElement>('[data-message-date]');

                    let activeDate = '';

                    messageElements.forEach((element) => {
                      if (element.offsetTop <= container.scrollTop + 100) {
                        activeDate = element.dataset.messageDate || '';
                      }
                    });

                    if (activeDate) {
                      setFloatingDate(activeDate);
                    }
                  }}
                  onClick={() => {
                    setOpenMenuId(null);
                    setMenuPosition(null);
                  }}
                >  {floatingDate && (
                  <div className="sticky top-2 z-20 flex justify-center pointer-events-none">
                    <span className="rounded-full bg-gray-700/90 px-3 py-1 text-xs font-medium text-white shadow">
                      {floatingDate}
                    </span>
                  </div>
                )} {isLoadingMessages ? (
                  <div className="flex h-full items-center justify-center">
                    <div className="flex flex-col items-center gap-3">
                      <div className="h-8 w-8 animate-spin rounded-full border-4 border-blue-500 border-t-transparent"></div>
                      <p className="text-sm text-gray-500">
                        Loading messages...
                      </p>
                    </div>
                  </div>
                ) : messageError ? (
                  <div className="flex h-full flex-col items-center justify-center gap-3">
                    <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
                      <span className="text-2xl">⚠️</span>
                    </div>

                    <p className="text-sm text-red-600">
                      {messageError}
                    </p>

                    <button
                      onClick={() => {
                        if (selectedConversation) {
                          loadMessages(selectedConversation._id);
                        }
                      }}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm text-white hover:bg-blue-700"
                    >
                      Try again
                    </button>
                  </div>
                ) :
                  messages.length === 0 ? (
                    <div className="flex h-full items-center justify-center">
                      <p className="rounded-lg bg-gray-100 px-5 py-3 text-sm text-gray-500">
                        No messages yet. Say hello! 👋
                      </p>
                    </div>
                  ) : (
                    messages.map((message) => {
                      // const currentDate = getDateLabel(message.createdAt);

                      // const previousDate =
                      //   index > 0
                      //     ? getDateLabel(messages[index - 1].createdAt)
                      //     : null;


                      return (
                        <div
                          key={message.id}
                          data-message-date={getDateLabel(message.createdAt)}
                        >
                          {/* Date separator */}
                          {/* {showDateSeparator && (
                          <div className="my-4 flex justify-center">
                            <span className="rounded-full bg-gray-200 px-4 py-1 text-xs font-semibold text-gray-600 shadow-sm">
                              {currentDate}
                            </span>
                          </div>
                        )} */}

                          {/* Message bubble */}
                          <div
                            className={`w-fit max-w-[85%] rounded-2xl px-3 py-2 ${message.senderId === currentUser.id
                              ? 'ml-auto bg-blue-100'
                              : 'mr-auto bg-gray-100'
                              }`}
                          >


                            {editingMessageId === message.id ? (
                              <div className="space-y-2">
                                <textarea
                                  value={editContent}
                                  onChange={(e) => setEditContent(e.target.value)}
                                  className="w-full rounded-lg border border-gray-300 p-2 text-sm outline-none focus:border-blue-500"
                                  rows={2}
                                  autoFocus
                                />

                                <div className="flex justify-end gap-2">
                                  <button
                                    onClick={() => {
                                      setEditingMessageId(null);
                                      setEditContent('');
                                    }}
                                    className="text-xs text-gray-500"
                                  >
                                    Cancel
                                  </button>

                                  <button
                                    onClick={() => {
                                      if (!editContent.trim()) return;

                                      socket.emit('edit_message', {
                                        messageId: message.id,
                                        content: editContent.trim(),
                                      });

                                      setEditingMessageId(null);
                                      setEditContent('');
                                    }}
                                    className="rounded bg-blue-600 px-3 py-1 text-xs text-white"
                                  >
                                    Save
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className={message.deleted ? 'italic text-gray-500' : ''}>
                                {message.deleted ? 'This message was deleted' : message.content}
                              </p>

                            )}{message.edited && !message.deleted && (
                              <span className="ml-2 text-[10px] italic text-gray-400">
                                Edited
                              </span>
                            )}
                            {message.senderId === currentUser.id && !message.deleted && (
                              <div className="relative mt-1 flex justify-end">
                                <button
                                  onClick={(event) => {

                                    event.stopPropagation();

                                    if (openMenuId === message.id) {
                                      setOpenMenuId(null);
                                      setMenuPosition(null);
                                      return;
                                    }

                                    const rect = event.currentTarget.getBoundingClientRect();

                                    const menuHeight = 85;
                                    const menuWidth = 128;

                                    const opensUp = window.innerHeight - rect.bottom < menuHeight + 10;

                                    const top = opensUp
                                      ? rect.top - menuHeight
                                      : rect.bottom + 5;

                                    const left = Math.max(8, rect.right - menuWidth);

                                    setMenuPosition({ top, left });
                                    setOpenMenuId(message.id);
                                  }}
                                  className="rounded-full px-2 text-gray-500 hover:bg-gray-200"
                                >
                                  ⋮
                                </button>

                                {openMenuId === message.id && menuPosition && (
                                  <div
                                    className="fixed z-[100] w-32 rounded-lg border border-gray-200 bg-white py-1 shadow-xl"
                                    style={{
                                      top: menuPosition.top,
                                      left: menuPosition.left,
                                    }} onClick={(event) => event.stopPropagation()}
                                  >
                                    <button
                                      onClick={() => {
                                        setEditingMessageId(message.id);
                                        setEditContent(message.content);
                                        setOpenMenuId(null);
                                        setMenuPosition(null);
                                      }}
                                      className="w-full px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-100"
                                    >
                                      Edit
                                    </button>
                                    <button
                                      onClick={() => {
                                        const confirmed = window.confirm(
                                          'Delete this message for everyone?'
                                        );

                                        if (confirmed) {
                                          socket.emit('delete_message', {
                                            messageId: message.id,
                                          });
                                        }

                                        setOpenMenuId(null);
                                        setMenuPosition(null);
                                      }}
                                      className="w-full px-3 py-2 text-left text-sm text-red-600 hover:bg-gray-100"
                                    >
                                      Delete
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}

                            <div className="mt-1 flex items-center justify-end gap-2">
                              <p className="text-xs text-gray-500">
                                {new Date(message.createdAt).toLocaleTimeString([], {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })}
                              </p>

                              {message.senderId === currentUser.id && (
                                <span
                                  className={`text-xs font-semibold ${getMessageStatus(message) === 'read'
                                    ? 'text-blue-500'
                                    : 'text-gray-500'
                                    }`}
                                >
                                  {getMessageStatus(message) === 'sent' && '✓'}
                                  {getMessageStatus(message) === 'delivered' && '✓✓'}
                                  {getMessageStatus(message) === 'read' && '✓✓'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })
                  )
                  }


                  {/* Typing indicator */}
                  {typingUser && (
                    <p className="px-3 text-sm italic text-gray-500">
                      {typingUser} is typing...
                    </p>
                  )}

                  <div ref={messagesEndRef} />
                </div>


                <form
                  onSubmit={handleSendMessage}
                  className="mt-6 flex gap-2"
                >

                  <input
                    type="text"
                    value={messageText}
                    onChange={(event) => {
                      const value = event.target.value;
                      setMessageText(value);

                      if (selectedConversation) {
                        socket.emit('typing', selectedConversation._id);
                      }
                    }}
                    placeholder="Type a message..."
                    className="flex-1 rounded-lg border border-gray-300 px-4 py-2"
                  />


                  <button
                    type="submit"
                    className="rounded-lg bg-blue-600 px-4 py-2 text-white hover:bg-blue-700"
                  >
                    Send
                  </button>
                </form>
              </>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center text-center">
                <div className="mb-4 flex h-20 w-20 items-center justify-center rounded-full bg-blue-100">
                  <span className="text-4xl">💬</span>
                </div>

                <h2 className="text-xl font-bold text-gray-800">
                  Welcome to Chat App!
                </h2>

                <p className="mt-2 max-w-sm text-sm text-gray-500">
                  Select a conversation from the sidebar or search for someone
                  to start a new conversation.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );


}

export default App;
