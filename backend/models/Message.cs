
namespace backend.models
{
    public class Message
    {
        public long Id { get; set; }

        public int ConversationId { get; set; }

        public int SenderId { get; set; }

        public string Text { get; set; } = string.Empty;

        public DateTimeOffset SentAt { get; set; }
            = DateTimeOffset.UtcNow;

        public Conversation? Conversation { get; set; }

        public User? Sender { get; set; }
    }
}
