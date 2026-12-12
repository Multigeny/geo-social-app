
namespace backend.models
{
    public class Conversation
    {
        public int Id { get; set; }

        public int User1Id { get; set; }

        public int User2Id { get; set; }

        public DateTimeOffset CreatedAt { get; set; }
            = DateTimeOffset.UtcNow;

        public DateTimeOffset? LastMessageAt { get; set; }

        public User? User1 { get; set; }

        public User? User2 { get; set; }

        public ICollection<Message> Messages { get; set; }
            = new List<Message>();
    }
}
