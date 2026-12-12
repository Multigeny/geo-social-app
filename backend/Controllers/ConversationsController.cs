
using System.Security.Claims;
using backend.Data;
using backend.models;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace backend.Controllers
{
    [Route("api/conversations")]
    [ApiController]
    [Authorize]
    public class ConversationsController : ControllerBase
    {
        private readonly AppDbContext _context;

        public ConversationsController(AppDbContext context)
        {
            _context = context;
        }

        private int? GetCurrentUserId()
        {
            var value = User.FindFirstValue(ClaimTypes.NameIdentifier);

            return int.TryParse(value, out var userId)
                ? userId
                : null;
        }

        // GET: api/conversations
        [HttpGet]
        public async Task<IActionResult> GetConversations()
        {
            var userId = GetCurrentUserId();

            if (userId == null)
                return Unauthorized();

            var conversations = await _context.Conversations
                .Where(c => c.User1Id == userId || c.User2Id == userId)
                .Select(c => new ConversationListResponse
                {
                    Id = c.Id,

                    OtherUserId = c.User1Id == userId
                        ? c.User2Id
                        : c.User1Id,

                    OtherUserName = c.User1Id == userId
                        ? c.User2!.Name
                        : c.User1!.Name,

                    CreatedAt = c.CreatedAt,

                    LastMessageText = c.Messages
                        .OrderByDescending(m => m.Id)
                        .Select(m => m.Text)
                        .FirstOrDefault(),

                    LastMessageAt = c.Messages
                        .OrderByDescending(m => m.Id)
                        .Select(m => (DateTimeOffset?)m.SentAt)
                        .FirstOrDefault()
                })
                .OrderByDescending(c => c.LastMessageAt ?? c.CreatedAt)
                .ToListAsync();

            return Ok(conversations);
        }

        // POST: api/conversations
        [HttpPost]
        public async Task<IActionResult> CreateConversation(CreateConversationRequest request)
        {
            var currentUserId = GetCurrentUserId();

            if (currentUserId == null)
                return Unauthorized();

            if (request.OtherUserId <= 0 ||
                request.OtherUserId == currentUserId)
            {
                return BadRequest(new
                {
                    error = "Некорректный ID собеседника."
                });
            }

            var otherUserExists = await _context.Users
                .AnyAsync(u => u.Id == request.OtherUserId);

            if (!otherUserExists)
                return NotFound(new { error = "Пользователь не найден." });

            var user1Id = Math.Min(currentUserId.Value, request.OtherUserId);
            var user2Id = Math.Max(currentUserId.Value, request.OtherUserId);

            var conversation = await _context.Conversations
                .FirstOrDefaultAsync(c =>
                    c.User1Id == user1Id &&
                    c.User2Id == user2Id);

            if (conversation == null)
            {
                conversation = new Conversation
                {
                    User1Id = user1Id,
                    User2Id = user2Id,
                    CreatedAt = DateTimeOffset.UtcNow
                };

                _context.Conversations.Add(conversation);
                await _context.SaveChangesAsync();
            }

            return Ok(new
            {
                conversation.Id,
                conversation.User1Id,
                conversation.User2Id,
                conversation.CreatedAt
            });
        }

        // GET: api/conversations/id/messages
        [HttpGet("{id:int}/messages")]
        public async Task<IActionResult> GetMessages(
            int id,
            [FromQuery] long? beforeMessageId = null,
            [FromQuery] int limit = 50)
        {
            var userId = GetCurrentUserId();

            if (userId == null)
                return Unauthorized();

            var isMember = await _context.Conversations
                .AnyAsync(c =>
                    c.Id == id &&
                    (c.User1Id == userId || c.User2Id == userId));

            if (!isMember)
                return NotFound(new
                {
                    error = "Диалог не найден."
                });

            limit = Math.Clamp(limit, 1, 100);

            var query = _context.Messages
                .Where(m => m.ConversationId == id);

            if (beforeMessageId.HasValue)
            {
                query = query.Where(m => m.Id < beforeMessageId.Value);
            }

            var messages = await query
                .OrderByDescending(m => m.Id)
                .Take(limit)
                .Select(m => new MessageResponse
                {
                    Id = m.Id,
                    SenderId = m.SenderId,
                    SenderName = m.Sender!.Name,
                    Text = m.Text,
                    SentAt = m.SentAt
                })
                .ToListAsync();

            messages.Reverse();

            return Ok(messages);
        }
    }

    public class CreateConversationRequest
    {
        public int OtherUserId { get; set; }
    }

    public class ConversationListResponse
    {
        public int Id { get; set; }

        public int OtherUserId { get; set; }

        public string OtherUserName { get; set; } = string.Empty;

        public DateTimeOffset CreatedAt { get; set; }

        public string? LastMessageText { get; set; }

        public DateTimeOffset? LastMessageAt { get; set; }
    }

    public class MessageResponse
    {
        public long Id { get; set; }

        public int SenderId { get; set; }

        public string SenderName { get; set; } = string.Empty;

        public string Text { get; set; } = string.Empty;

        public DateTimeOffset SentAt { get; set; }
    }
}
