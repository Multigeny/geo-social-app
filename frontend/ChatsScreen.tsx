import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import {
  HubConnection,
  HubConnectionState,
} from '@microsoft/signalr';

import {
  ChatMessage,
  createChatConnection,
  joinConversation,
  sendChatMessage,
  startChatConnection,
} from './ChatService';

import { SafeAreaView } from 'react-native-safe-area-context';

type Props = {
  apiUrl: string;
  token: string;
  userId: number;
  onClose: () => void;
};

type Conversation = {
  id: number;
  otherUserId: number;
  otherUserName: string;
  createdAt: string;
  lastMessageText: string | null;
  lastMessageAt: string | null;
};

export default function ChatsScreen({
  apiUrl,
  token,
  userId,
  onClose,
}: Props) {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [selectedConversation, setSelectedConversation] =
    useState<Conversation | null>(null);

  const [newUserId, setNewUserId] = useState('');
  const [messageText, setMessageText] = useState('');
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const connectionRef = useRef<HubConnection | null>(null);
  const selectedConversationRef = useRef<number | null>(null);

  const normalizedUrl = apiUrl.replace(/\/+$/, '');

  const loadConversations = useCallback(async () => {
    try {
      const response = await fetch(
        `${normalizedUrl}/api/conversations`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Ошибка загрузки диалогов: ${response.status}`);
      }

      const data: Conversation[] = await response.json();
        setConversations(data);
        setError('');
      } catch (e) {
        console.error(e);
        setError('Не удалось загрузить список диалогов.');
      } finally {
        setLoading(false);
      }
  }, [normalizedUrl, token]);

  const loadMessages = useCallback(async (conversationId: number) => {
    try {
      const response = await fetch(
        `${normalizedUrl}/api/conversations/${conversationId}/messages`,
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        },
      );

      if (!response.ok) {
        throw new Error(`Ошибка загрузки сообщений: ${response.status}`);
      }

      const data: ChatMessage[] = await response.json();

      if (selectedConversationRef.current === conversationId) {
        setMessages(data);
      }
    } catch (e) {
      console.error(e);
      setError('Не удалось загрузить историю сообщений.');
    }
  }, [normalizedUrl, token]);

  useEffect(() => {
    let active = true;

    const connection = createChatConnection(normalizedUrl, token);
    connectionRef.current = connection;

    connection.on('ReceiveMessage', (message: ChatMessage) => {
      if (!active) {
        return;
      }

      if (message.conversationId === selectedConversationRef.current) {
        setMessages(previous => {
          if (previous.some(item => item.id === message.id)) {
            return previous;
          }

          return [...previous, message];
        });
      }

      loadConversations();
    });

    connection.onreconnected(async () => {
      const conversationId = selectedConversationRef.current;

      if (conversationId !== null) {
        try {
          await joinConversation(connection, conversationId);
        } catch (e) {
          console.error('Ошибка повторного входа в диалог:', e);
        }
      }
    });

    const initialize = async () => {
      try {
        try {
          await startChatConnection(connection);
          console.log('SignalR connected:', connection.state);
        } catch (error) {
          console.error('SignalR connection failed:', error);
          throw error;
        }
        
        if (active) {
          await loadConversations();
        }
      } catch (e) {
        console.error('Ошибка подключения SignalR:', e);

        if (active) {
          setError('Не удалось подключиться к чату.');
          setLoading(false);
        }
      }
    };

    initialize();

    return () => {
      active = false;
      selectedConversationRef.current = null;
      connectionRef.current = null;

      connection.off('ReceiveMessage');
      connection.stop().catch(console.error);
    };
  }, [normalizedUrl, token, loadConversations]);

  const openConversation = async (conversation: Conversation) => {
    selectedConversationRef.current = conversation.id;
    setSelectedConversation(conversation);
    setMessages([]);
    setError('');

    await loadMessages(conversation.id);

    const connection = connectionRef.current;

    if (connection?.state === HubConnectionState.Connected) {
      try {
        await joinConversation(connection, conversation.id);
      } catch (e) {
        console.error('Ошибка входа в диалог:', e);
        setError('Не удалось подключиться к диалогу.');
      }
    }
  };

  const createConversation = async () => {
    const otherUserId = Number(newUserId);

    if (
      !Number.isInteger(otherUserId) ||
      otherUserId <= 0 ||
      otherUserId === userId
    ) {
      setError('Введите корректный ID другого пользователя.');
      return;
    }

    try {
      setError('');

      const response = await fetch(
        `${normalizedUrl}/api/conversations`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ otherUserId }),
        },
      );

      if (!response.ok) {
        const responseText = await response.text();

        throw new Error(
          `Ошибка создания диалога (${response.status}): ${responseText}`,
        );
      }

      const result = await response.json();

      setNewUserId('');
      await loadConversations();

      const conversation: Conversation = {
        id: result.id,
        otherUserId,
        otherUserName: `Пользователь ${otherUserId}`,
        createdAt: result.createdAt,
        lastMessageText: null,
        lastMessageAt: null,
      };

      await openConversation(conversation);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Не удалось создать диалог.',
      );
    }
  };

  const handleSendMessage = async () => {
    const text = messageText.trim();
    const conversation = selectedConversation;
    const connection = connectionRef.current;

    if (!text || !conversation || sending) {
      return;
    }

    if (connection?.state !== HubConnectionState.Connected) {
      setError('Нет подключения к чату. Подождите переподключения.');
      return;
    }

    try {
      setSending(true);
      setError('');

      await sendChatMessage(connection, conversation.id, text);
      setMessageText('');
    } catch (e) {
      console.error('Ошибка отправки сообщения:', e);
      setError('Не удалось отправить сообщение.');
    } finally {
      setSending(false);
    }
  };

  const formatTime = (value: string) => {
    return new Date(value).toLocaleString();
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
      <View style={styles.header}>
        {selectedConversation ? (
          <Pressable
            onPress={() => {
              selectedConversationRef.current = null;
              setSelectedConversation(null);
              setMessages([]);
              setError('');
            }}
          >
            <Text style={styles.headerAction}>Назад</Text>
          </Pressable>
        ) : (
          <Text style={styles.headerTitle}>Сообщения</Text>
        )}

        <Pressable onPress={onClose}>
          <Text style={styles.headerAction}>Закрыть</Text>
        </Pressable>
      </View>

      {!!error && <Text style={styles.error}>{error}</Text>}

      {selectedConversation ? (
        <>
          <Text style={styles.chatTitle}>
            {selectedConversation.otherUserName}
          </Text>

          <FlatList
            style={styles.messageList}
            data={messages}
            keyExtractor={item => String(item.id)}
            renderItem={({ item }) => {
              const isMine = item.senderId === userId;

              return (
                <View
                  style={[
                    styles.messageBubble,
                    isMine ? styles.myMessage : styles.theirMessage,
                  ]}
                >
                  {!isMine && (
                    <Text style={styles.senderName}>
                      {item.senderName}
                    </Text>
                  )}

                  <Text style={styles.messageText}>{item.text}</Text>

                  <Text style={styles.messageTime}>
                    {formatTime(item.sentAt)}
                  </Text>
                </View>
              );
            }}
            ListEmptyComponent={
              <Text style={styles.emptyText}>
                Сообщений пока нет.
              </Text>
            }
          />

          <View style={styles.inputRow}>
            <TextInput
              style={styles.messageInput}
              value={messageText}
              onChangeText={setMessageText}
              placeholder="Введите сообщение..."
              multiline
              maxLength={4000}
            />

            <Pressable
              style={styles.sendButton}
              onPress={handleSendMessage}
              disabled={sending || !messageText.trim()}
            >
              <Text style={styles.sendButtonText}>
                {sending ? '...' : 'Отправить'}
              </Text>
            </Pressable>
          </View>
        </>
      ) : (
        <>
          <View style={styles.newChatRow}>
            <TextInput
              style={styles.userIdInput}
              value={newUserId}
              onChangeText={setNewUserId}
              placeholder="ID пользователя"
              keyboardType="number-pad"
            />

            <Pressable
              style={styles.createButton}
              onPress={createConversation}
            >
              <Text style={styles.sendButtonText}>Новый диалог</Text>
            </Pressable>
          </View>

          {loading ? (
            <ActivityIndicator style={styles.loader} size="large" />
          ) : (
            <FlatList
              data={conversations}
              keyExtractor={item => String(item.id)}
              renderItem={({ item }) => (
                <Pressable
                  style={styles.conversationItem}
                  onPress={() => openConversation(item)}
                >
                  <Text style={styles.conversationName}>
                    {item.otherUserName}
                  </Text>

                  <Text style={styles.lastMessage} numberOfLines={1}>
                    {item.lastMessageText || 'Нет сообщений'}
                  </Text>

                  {item.lastMessageAt && (
                    <Text style={styles.messageTime}>
                      {formatTime(item.lastMessageAt)}
                    </Text>
                  )}
                </Pressable>
              )}
              ListEmptyComponent={
                <Text style={styles.emptyText}>
                  Диалогов пока нет.
                </Text>
              }
            />
          )}
        </>
      )}
    </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({

  safeArea: {
  flex: 1,
  backgroundColor: '#FFFFFF',
  },

  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  header: {
    minHeight: 52,
    paddingHorizontal: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  headerAction: {
    color: '#2563EB',
    fontSize: 15,
    fontWeight: '600',
  },
  error: {
    color: '#DC2626',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  chatTitle: {
    padding: 12,
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    textAlign: 'center',
  },
  messageList: {
    flex: 1,
    paddingHorizontal: 12,
  },
  messageBubble: {
    maxWidth: '85%',
    padding: 10,
    marginVertical: 5,
    borderRadius: 12,
  },
  myMessage: {
    alignSelf: 'flex-end',
    backgroundColor: '#DBEAFE',
  },
  theirMessage: {
    alignSelf: 'flex-start',
    backgroundColor: '#F1F5F9',
  },
  senderName: {
    fontSize: 12,
    fontWeight: '700',
    color: '#475569',
    marginBottom: 4,
  },
  messageText: {
    fontSize: 15,
    color: '#0F172A',
  },
  messageTime: {
    marginTop: 5,
    fontSize: 10,
    color: '#64748B',
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    padding: 10,
    borderTopWidth: 1,
    borderTopColor: '#E2E8F0',
    gap: 8,
  },
  messageInput: {
    flex: 1,
    maxHeight: 100,
    minHeight: 42,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    color: '#0F172A',
  },
  sendButton: {
    backgroundColor: '#2563EB',
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
  },
  sendButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  newChatRow: {
    flexDirection: 'row',
    padding: 12,
    gap: 8,
  },
  userIdInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    color: '#0F172A',
  },
  createButton: {
    backgroundColor: '#2563EB',
    justifyContent: 'center',
    paddingHorizontal: 12,
    borderRadius: 10,
  },
  conversationItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#E2E8F0',
  },
  conversationName: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
  },
  lastMessage: {
    marginTop: 5,
    color: '#64748B',
    fontSize: 14,
  },
  emptyText: {
    padding: 24,
    textAlign: 'center',
    color: '#64748B',
  },
  loader: {
    marginTop: 30,
  },
});
