using System.Text.Json;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using DecisionIntelligenceWithAI.Website.Build;
using Xunit;

namespace DecisionIntelligenceWithAI.Website.Tests;

public sealed class HighlightingTests
{
    [Fact]
    public void ActualRawStringExampleRetainsOriginalPygmentsTokenRuns()
    {
        var root = FindRoot();
        using var fixture = JsonDocument.Parse(File.ReadAllText(Path.Combine(root, "website/src/DecisionIntelligenceWithAI.Website.Tests/Fixtures/raw-string-highlighting.json")));
        var expected = fixture.RootElement.GetProperty("tokenRuns").EnumerateArray()
            .Select(token => (Css: token.GetProperty("css").GetString()!, Text: token.GetProperty("text").GetString()!)).ToArray();
        var source = fixture.RootElement.GetProperty("source").GetString()!;
        var notebook = Path.Combine(Path.GetTempPath(), "di-highlighting-" + Guid.NewGuid().ToString("N") + ".ipynb");
        try
        {
            File.WriteAllText(notebook, JsonSerializer.Serialize(new
            {
                cells = new[] { new { cell_type = "code", source, metadata = new { }, outputs = Array.Empty<object>() } },
                metadata = new { }, nbformat = 4, nbformat_minor = 5
            }));
            var result = NotebookRenderer.Render(notebook);
            var html = Assert.Single(result.Nodes).Html;
            var pre = new HtmlParser().ParseDocument(html).QuerySelector(".code_cell .input_area .highlight pre")!;
            var actual = new List<(string Css, string Text)>();
            foreach (var child in pre.ChildNodes)
            {
                var css = (child as IElement)?.ClassName ?? "";
                var text = child.TextContent;
                if (text.Length == 0) continue;
                if (actual.Count > 0 && actual[^1].Css == css) actual[^1] = (css, actual[^1].Text + text);
                else actual.Add((css, text));
            }
            Assert.Equal(expected, actual);
        }
        finally { File.Delete(notebook); }
    }

    private static string FindRoot()
    {
        for (var directory = new DirectoryInfo(AppContext.BaseDirectory); directory is not null; directory = directory.Parent)
            if (File.Exists(Path.Combine(directory.FullName, "website/src/build_website_config.json"))) return directory.FullName;
        throw new DirectoryNotFoundException("The highlighting fixture requires the website source checkout.");
    }
}
