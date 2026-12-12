using backend.models;
using Microsoft.EntityFrameworkCore;

namespace backend.Data
{
    public class AppDbContext : DbContext
    {
        public AppDbContext(DbContextOptions<AppDbContext> options)
            : base(options)
        {
        }

        public DbSet<User> Users { get; set; }
        
        public DbSet<Conversation> Conversations { get; set; }

        public DbSet<Message> Messages { get; set; }

        public DbSet<Location> Locations { get; set; }

        public DbSet<CurrentLocation> CurrentLocations { get; set; }

        public DbSet<LocationHistory> LocationHistory { get; set; }

        protected override void OnModelCreating(ModelBuilder modelBuilder)
        {
            base.OnModelCreating(modelBuilder);


            modelBuilder.Entity<User>()
                .HasIndex(u => u.Email)
                .IsUnique();

                
            modelBuilder.Entity<User>()
                .Property(u => u.PasswordHash)
                .IsRequired();


            // У одного пользователя может быть только одна текущая позиция.
            modelBuilder.Entity<CurrentLocation>()
                .HasIndex(l => l.UserId)
                .IsUnique();

            // Индекс для быстрого получения истории пользователя.
            modelBuilder.Entity<LocationHistory>()
                .HasIndex(l => new { l.UserId, l.RecordedAt });

            // Связь текущей позиции с пользователем.
            modelBuilder.Entity<CurrentLocation>()
                .HasOne(l => l.User)
                .WithMany()
                .HasForeignKey(l => l.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            // Связь истории с пользователем.
            modelBuilder.Entity<LocationHistory>()
                .HasOne(l => l.User)
                .WithMany()
                .HasForeignKey(l => l.UserId)
                .OnDelete(DeleteBehavior.Cascade);

            // Диалог: уникальная пара пользователей.
            modelBuilder.Entity<Conversation>()
                .HasIndex(c => new { c.User1Id, c.User2Id })
                .IsUnique();

            modelBuilder.Entity<Conversation>()
                .ToTable(t => t.HasCheckConstraint(
                    "CK_Conversations_UserOrder",
                    "\"User1Id\" < \"User2Id\""));
                    
            // Связи диалога с пользователями.
            modelBuilder.Entity<Conversation>()
                .HasOne(c => c.User1)
                .WithMany()
                .HasForeignKey(c => c.User1Id)
                .OnDelete(DeleteBehavior.Cascade);

            modelBuilder.Entity<Conversation>()
                .HasOne(c => c.User2)
                .WithMany()
                .HasForeignKey(c => c.User2Id)
                .OnDelete(DeleteBehavior.Cascade);

            // Индекс для поиска диалогов пользователя.
            modelBuilder.Entity<Conversation>()
                .HasIndex(c => c.User2Id);

            // Сообщения диалога.
            modelBuilder.Entity<Message>()
                .HasOne(m => m.Conversation)
                .WithMany(c => c.Messages)
                .HasForeignKey(m => m.ConversationId)
                .OnDelete(DeleteBehavior.Cascade);

            // Отправитель сообщения.
            modelBuilder.Entity<Message>()
                .HasOne(m => m.Sender)
                .WithMany()
                .HasForeignKey(m => m.SenderId)
                .OnDelete(DeleteBehavior.Cascade);

            // Индекс для загрузки истории сообщений по времени.
            modelBuilder.Entity<Message>()
                .HasIndex(m => new { m.ConversationId, m.SentAt });

        // Ограничение длины сообщения.
        modelBuilder.Entity<Message>()
            .Property(m => m.Text)
            .HasMaxLength(4000)
            .IsRequired();
        }
    }
}
