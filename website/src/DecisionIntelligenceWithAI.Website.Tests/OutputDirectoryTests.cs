using System.Text.Json;
using DecisionIntelligenceWithAI.Website.Build;
using Xunit;

namespace DecisionIntelligenceWithAI.Website.Tests;

public sealed class OutputDirectoryTests
{
    [Theory]
    [InlineData("Notebooks/generated")]
    [InlineData("Images/export")]
    [InlineData("website/src/DecisionIntelligenceWithAI.Website.Shared")]
    [InlineData("website/src/assets")]
    [InlineData(".git/hooks")]
    public void AuthoredDescendantsAreRejectedBeforeTheirFilesCanBeReplaced(string relative)
    {
        using var fixture = new Directories();
        var output = Path.Combine(fixture.Root, relative);
        Directory.CreateDirectory(output);
        var authored = Path.Combine(output, "keep.txt");
        File.WriteAllText(authored, "authored content");
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, output));
        Assert.Equal("authored content", File.ReadAllText(authored));
    }

    [Theory]
    [InlineData("")]
    [InlineData("export")]
    [InlineData("client")]
    [InlineData("../")]
    public void StagingAndOverlappingDirectoriesAreRejected(string relative)
    {
        using var fixture = new Directories();
        var staging = Path.Combine(fixture.Root, "website/src/DecisionIntelligenceWithAI.Website.Build/obj/static-site");
        var output = Path.Combine(staging, relative);
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, output));
    }

    [Fact]
    public void RepositoryAncestorsAndNormalizedSourceTraversalAreRejected()
    {
        using var fixture = new Directories();
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, fixture.Area));
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root,
            Path.Combine(fixture.Root, "website/artifacts/../../Notebooks")));
    }

    [Fact]
    public void UnmarkedNonemptyCustomDirectoryIsRetained()
    {
        using var fixture = new Directories();
        var output = Path.Combine(fixture.Area, "other-work");
        Directory.CreateDirectory(output);
        File.WriteAllText(Path.Combine(output, "keep.txt"), "unrelated work");
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, output));
        Assert.Equal("unrelated work", File.ReadAllText(Path.Combine(output, "keep.txt")));
        File.WriteAllText(Path.Combine(output, "build-info.json"), "{\"generator\":\"SomeOtherTool\"}");
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, output));
    }

    [Theory]
    [InlineData("Website.Build")]
    [InlineData("DecisionIntelligenceWithAI.Website.Build")]
    public void DefaultOutputAndOwnedCustomOutputsAreAccepted(string generator)
    {
        using var fixture = new Directories();
        var defaultOutput = Path.Combine(fixture.Root, "website/dist");
        Directory.CreateDirectory(defaultOutput);
        File.WriteAllText(Path.Combine(defaultOutput, "index.html"), "existing generated site");
        Assert.EndsWith(Path.Combine("website", "dist"), WebsiteCommand.ValidateOutputDirectory(fixture.Root, defaultOutput));
        foreach (var output in new[] { Path.Combine(fixture.Area, "owned-export"), Path.Combine(fixture.Root, "website/artifacts/review") })
        {
            Directory.CreateDirectory(output);
            File.WriteAllText(Path.Combine(output, "build-info.json"), JsonSerializer.Serialize(new { generator }));
            Assert.True(Path.IsPathFullyQualified(WebsiteCommand.ValidateOutputDirectory(fixture.Root, output)));
        }
        var empty = Path.Combine(fixture.Area, "empty-export");
        Directory.CreateDirectory(empty);
        Assert.EndsWith("empty-export", WebsiteCommand.ValidateOutputDirectory(fixture.Root, empty));
        var absent = Path.Combine(fixture.Root, "website/artifacts/new-export");
        Assert.EndsWith(Path.Combine("website", "artifacts", "new-export"), WebsiteCommand.ValidateOutputDirectory(fixture.Root, absent));
    }

    [Fact]
    public void SymlinkToAnAuthoredTreeCannotBypassProtection()
    {
        using var fixture = new Directories();
        var notebooks = Path.Combine(fixture.Root, "Notebooks");
        Directory.CreateDirectory(notebooks);
        var alias = Path.Combine(fixture.Area, "aliased-inputs");
        Directory.CreateSymbolicLink(alias, notebooks);
        Assert.Throws<ArgumentException>(() => WebsiteCommand.ValidateOutputDirectory(fixture.Root, Path.Combine(alias, "generated")));
    }

    private sealed class Directories : IDisposable
    {
        public string Area { get; } = Path.Combine(Path.GetTempPath(), "di-output-tests-" + Guid.NewGuid().ToString("N"));
        public string Root => Path.Combine(Area, "repository");
        public Directories() => Directory.CreateDirectory(Root);
        public void Dispose() => Directory.Delete(Area, true);
    }
}
