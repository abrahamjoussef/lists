namespace SharedLists.Auth;

public interface IEmailSender
{
    bool Enabled { get; }
    Task SendAsync(string to, string subject, string text, string html);
}

/// <summary>Used until an email service is set up: "Forgot password" says it's not available.</summary>
public sealed class NoEmailSender : IEmailSender
{
    public bool Enabled => false;
    public Task SendAsync(string to, string subject, string text, string html) => throw new InvalidOperationException("Email is not set up");
}
