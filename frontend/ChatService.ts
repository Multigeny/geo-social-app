import {
  HubConnection,
  HubConnectionBuilder,
  LogLevel,
} from '@microsoft/signalr';

export type ChatMessage = {
  id: number;
  conversationId: number;
  senderId: number;
  senderName: string;
  text: string;
  sentAt: string;
};

export function createChatConnection(apiUrl: string, token: string): HubConnection 
{
  const normalizedUrl = apiUrl.replace(/\/+$/, '');

  return new HubConnectionBuilder()
    .withUrl(`${normalizedUrl}/hubs/chat`, {
      accessTokenFactory: () => token,
    })
    .withAutomaticReconnect()
    .configureLogging(LogLevel.Information)
    .build();
}

export async function startChatConnection(
  connection: HubConnection,
): Promise<void> {
  if (connection.state === 'Disconnected') {
    await connection.start();
  }
}

export async function joinConversation(
  connection: HubConnection,
  conversationId: number,
): Promise<void> {
  await connection.invoke('JoinConversation', conversationId);
}

export async function sendChatMessage(
  connection: HubConnection,
  conversationId: number,
  text: string,
): Promise<void> {
  await connection.invoke(
    'SendMessage',
    conversationId,
    text,
  );
}
