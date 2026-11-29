namespace DecisionIntelligenceWithAI.Website.Shared;

public sealed class ReaderState
{
    public HashSet<string> Collapsed { get; } = [];
    public HashSet<string> Copied { get; } = [];
    public Func<BookNode, bool, Task> SetExpanded { get; set; } = (_, _) => Task.CompletedTask;
    public Func<BookNode, Task> CopyLink { get; set; } = _ => Task.CompletedTask;
    public bool IsExpanded(BookNode node) => !Collapsed.Contains(node.BodyId);
}
