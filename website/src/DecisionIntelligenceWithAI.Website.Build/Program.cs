namespace DecisionIntelligenceWithAI.Website.Build;

internal static class Program
{
    public static Task<int> Main(string[] args) => WebsiteCommand.RunAsync(args);
}
