
using System.Security.Claims;
using backend.Data;
using backend.models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;

namespace backend.Hubs
{
    [Authorize]
    public class ChatHub : Hub
    {
        private readonly AppDbContext _context;

        public ChatHub(AppDbContext context)
        {
            _context = context;
        }

        private int GetCurrentUserId()
        {
            var value = Context.User?
                .FindFirst(ClaimTypes.NameIdentifier)?.Value;

            if (!int.TryParse(value, out var userId))
                throw new HubException("Не удалось определить пользователя.");

            return userId;
        }

        // Подключение к комнате конкретного диалога.
        public async Task JoinConversation(int conversationId)
        {
            var userId = GetCurrentUserId();

            var isMember = await _context.Conversations
                .AnyAsync(c =>
                    c.Id == conversationId &&
                    (c.User1Id == userId || c.User2Id == userId));

            if (!isMember)
                throw new HubException("Нет доступа к этому диалогу.");

            await Groups.AddToGroupAsync(
                Context.ConnectionId,
                GetGroupName(conversationId));
        }

        // Отправка сообщения.
        public async Task SendMessage(int conversationId, string text)
        {
            var userId = GetCurrentUserId();

            if (string.IsNullOrWhiteSpace(text))
                throw new HubException("Сообщение не может быть пустым.");

            text = text.Trim();

            if (text.Length > 4000)
                throw new HubException(
                    "Максимальная длина сообщения: 4000 символов.");

            var conversation = await _context.Conversations
                .FirstOrDefaultAsync(c =>
                    c.Id == conversationId &&
                    (c.User1Id == userId || c.User2Id == userId));

            if (conversation == null)
                throw new HubException("Диалог не найден.");

            var senderName = await _context.Users
                .Where(u => u.Id == userId)
                .Select(u => u.Name)
                .SingleAsync();

            var message = new Message
            {
                ConversationId = conversationId,
                SenderId = userId,
                Text = text,
                SentAt = DateTimeOffset.UtcNow
            };

            _context.Messages.Add(message);
            conversation.LastMessageAt = message.SentAt;

            await _context.SaveChangesAsync();

            var groupName = GetGroupName(conversationId);

            // Отправитель тоже должен получать сообщения комнаты.
            await Groups.AddToGroupAsync(
                Context.ConnectionId,
                groupName);

            await Clients.Group(groupName).SendAsync(
                "ReceiveMessage",
                new ChatMessageDto
                {
                    Id = message.Id,
                    ConversationId = conversationId,
                    SenderId = userId,
                    SenderName = senderName,
                    Text = message.Text,
                    SentAt = message.SentAt
                });
        }

        private static string GetGroupName(int conversationId)
        {
            return $"conversation_{conversationId}";
        }
    }

    public class ChatMessageDto
    {
        public long Id { get; set; }

        public int ConversationId { get; set; }

        public int SenderId { get; set; }

        public string SenderName { get; set; } = string.Empty;

        public string Text { get; set; } = string.Empty;

        public DateTimeOffset SentAt { get; set; }
    }
}
