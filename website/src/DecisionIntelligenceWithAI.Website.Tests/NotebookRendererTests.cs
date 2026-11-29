using System.Text.Json;
using AngleSharp.Html.Parser;
using DecisionIntelligenceWithAI.Website.Build;
using DecisionIntelligenceWithAI.Website.Shared;
using Xunit;

namespace DecisionIntelligenceWithAI.Website.Tests;

public sealed class NotebookRendererTests
{
    [Fact]
    public void RuntimeBootstrapIsRemovedWithoutLosingStaticSiblingOutputsOrSourceExamples()
    {
        using var notebook = new NotebookFixture([
            Markdown("setup", "## Setup\n\n```html\n<script>probeAddresses(['http://localhost:1234/'])</script>\n```"),
            Code("code", "Console.WriteLine(\"Decision\");", [
                Display(new Dictionary<string, object> { ["text/html"] = "<div id=\"dotnet-interactive-this-cell-marker\"><script>fetch('http://127.0.0.1:2048/discovery')</script></div>" }),
                Display(new Dictionary<string, object> { ["text/html"] = "<p>Installed packages</p><table><tr><td>Version 1.0</td></tr></table><img src=\"../Images/example.png\" alt=\"Example\">" }),
                new { output_type = "stream", name = "stdout", text = new[] { "Decision: proceed" } }
            ])
        ]);
        var result = NotebookRenderer.Render(notebook.Path);
        var html = ContentHtml(result.Nodes);
        var document = new HtmlParser().ParseDocument(html);

        Assert.Empty(document.QuerySelectorAll("script"));
        Assert.DoesNotContain("127.0.0.1:2048", html);
        Assert.DoesNotContain("dotnet-interactive-this-cell-marker", html);
        Assert.Contains("<script>probeAddresses(['http://localhost:1234/'])</script>", document.Body!.TextContent);
        Assert.Contains("Installed packages", document.Body.TextContent);
        Assert.Equal("Version 1.0", document.QuerySelector("td")!.TextContent);
        Assert.EndsWith("Images/example.png", document.QuerySelector("img")!.GetAttribute("src"));
        Assert.Contains("Decision: proceed", document.Body.TextContent);
        Assert.Single(result.Toc, entry => entry.Id == "Setup");
    }

    [Fact]
    public void BootstrapOnlyOutputLeavesNoEmptyOutputWrapper()
    {
        using var notebook = new NotebookFixture([
            Code("runtime", "// source stays", [Display(new Dictionary<string, object> {
                ["text/html"] = "<div id=\"dotnet-interactive-this-cell-only\"></div><script>fetch('http://127.0.0.1:2048/')</script>"
            })])
        ]);
        var html = ContentHtml(NotebookRenderer.Render(notebook.Path).Nodes);
        var document = new HtmlParser().ParseDocument(html);
        Assert.Empty(document.QuerySelectorAll(".output_wrapper"));
        Assert.Contains("source stays", document.Body!.TextContent);
    }

    [Fact]
    public void StaticRuntimeMarkerAndEscapedScriptsArePreserved()
    {
        using var notebook = new NotebookFixture([
            Code("static", "Console.WriteLine(\"dotnet-interactive-this-cell-example\");", [
                Display(new Dictionary<string, object> { ["text/plain"] = "dotnet-interactive-this-cell-example" })
            ])
        ]);
        var text = new HtmlParser().ParseDocument(ContentHtml(NotebookRenderer.Render(notebook.Path).Nodes)).Body!.TextContent;
        Assert.Equal(2, text.Split("dotnet-interactive-this-cell-example").Length - 1);
    }

    [Fact]
    public void CompilerWarningSuppressesTheWholeSavedOutputWrapper()
    {
        using var notebook = new NotebookFixture([
            Code("warning", "#r \"nuget: Example\"", [
                new { output_type = "stream", name = "stderr", text = "warning CS1701: assembly mismatch" },
                Display(new Dictionary<string, object> { ["text/html"] = "<p>Sibling warning output</p>" })
            ])
        ]);
        var document = new HtmlParser().ParseDocument(ContentHtml(NotebookRenderer.Render(notebook.Path).Nodes));
        Assert.Empty(document.QuerySelectorAll(".output_wrapper"));
        Assert.DoesNotContain("Sibling warning output", document.Body!.TextContent);
        Assert.Contains("nuget", document.Body.TextContent);
    }

    [Fact]
    public void RichestSavedMimeRepresentationIsRenderedOnceWithoutExecution()
    {
        using var notebook = new NotebookFixture([
            Code("rich", "throw new Exception(\"This code must never execute\");", [
                Display(new Dictionary<string, object> {
                    ["text/html"] = "<p id=\"rich-output\">HTML result</p>",
                    ["text/markdown"] = "**Markdown alternative**",
                    ["text/plain"] = "Plain alternative"
                }),
                Display(new Dictionary<string, object> { ["text/markdown"] = new[] { "### Saved heading\n", "**Saved Markdown**" } })
            ])
        ]);
        var result = NotebookRenderer.Render(notebook.Path);
        var document = new HtmlParser().ParseDocument(ContentHtml(result.Nodes));
        Assert.Single(document.QuerySelectorAll("#rich-output"));
        Assert.Contains("Saved Markdown", document.Body!.TextContent);
        Assert.DoesNotContain("Markdown alternative", document.Body.TextContent);
        Assert.DoesNotContain("Plain alternative", document.Body.TextContent);
        Assert.Empty(result.Toc);
        Assert.DoesNotContain(Flatten(result.Nodes), node => node.IsSection);
    }

    [Fact]
    public void AuthoredSectionsSplitCellsAndCountDistinctDescendantSourceCells()
    {
        using var notebook = new NotebookFixture([
            Markdown("parent-cell", "## Parent\n\nParent body.\n\n### Child\n\nChild body."),
            Code("output-cell", "Console.WriteLine(1);", [Display(new Dictionary<string, object> {
                ["text/html"] = "<h2 id=\"generated-heading\">Generated heading</h2><p>Saved output</p>"
            })]),
            Markdown("deep-cell", "#### Deep\n\nDeep body."),
            Markdown("peer-cell", "### Peer\n\nPeer body."),
            Markdown("next-cell", "## Next\n\nNext body."),
            Markdown("empty-cell", "## Empty")
        ]);
        var result = NotebookRenderer.Render(notebook.Path);
        var parent = Assert.Single(result.Nodes, n => n.HeadingId == "Parent");
        var child = Assert.Single(parent.Children, n => n.HeadingId == "Child");
        var deep = Assert.Single(child.Children, n => n.HeadingId == "Deep");
        var peer = Assert.Single(parent.Children, n => n.HeadingId == "Peer");
        var empty = Assert.Single(result.Nodes, n => n.HeadingId == "Empty");

        Assert.Equal(4, parent.HiddenCellCount);
        Assert.Equal(3, child.HiddenCellCount);
        Assert.Equal(1, deep.HiddenCellCount);
        Assert.Equal(1, peer.HiddenCellCount);
        Assert.Equal(0, empty.HiddenCellCount);
        Assert.DoesNotContain(Flatten(result.Nodes), n => n.HeadingId == "generated-heading");
        Assert.DoesNotContain(result.Toc, n => n.Id == "generated-heading");
        Assert.Equal(["Parent", "Child", "Deep", "Peer", "Next", "Empty"], result.Toc.Select(t => t.Id));
        var ids = Flatten(result.Nodes).Where(n => n.IsSection).Select(n => n.BodyId).ToArray();
        Assert.Equal(ids.Length, ids.Distinct().Count());
        Assert.All(ids, id => Assert.StartsWith("di-section-body-", id));
        Assert.Equal("cell-id=parent-cell", parent.CellId);
        Assert.Null(child.CellId);
        Assert.Contains("Saved output", ContentHtml(result.Nodes));
    }

    [Fact]
    public void OriginalNbconvertHeadingIdsRetainCasePunctuationAndInlineText()
    {
        using var notebook = new NotebookFixture([
            Markdown("anchors", "## What is a Quality Decision?\n\n### Step 1 - Initialize Configuration Builder & Build the AI Orchestration\n\n#### A **bold** heading")
        ]);
        var result = NotebookRenderer.Render(notebook.Path);
        Assert.Equal([
            "What-is-a-Quality-Decision?",
            "Step-1---Initialize-Configuration-Builder-&-Build-the-AI-Orchestration",
            "A-bold-heading"
        ], result.Toc.Select(t => t.Id));
    }

    [Fact]
    public void CaseStudiesAndAuthoredImagePropertiesSurviveConversion()
    {
        using var notebook = new NotebookFixture([
            Markdown("case", "> 📰 A case study\n>\n> Evidence matters.\n\n<img src=\"../Images/example.png\" alt=\"Example diagram\" width=\"420\">")
        ]);
        var document = new HtmlParser().ParseDocument(ContentHtml(NotebookRenderer.Render(notebook.Path).Nodes));
        Assert.NotNull(document.QuerySelector("blockquote.case-study-callout"));
        var image = document.QuerySelector("img")!;
        Assert.Equal("Example diagram", image.GetAttribute("alt"));
        Assert.Equal("420", image.GetAttribute("width"));
        Assert.Equal("lazy", image.GetAttribute("loading"));
    }

    [Fact]
    public void DollarMathCompatibilityRetainsNbconvertCurrencyAndEmphasisBehavior()
    {
        using var notebook = new NotebookFixture([
            Markdown("currency", "Lunch costs $25. For a billionaire, **a $250,000 luxury car might cost $1 billion!!**"),
            Markdown("emphasis", "A **$59.3k** cost and **$128.1k** cost"),
            Markdown("table", "| First | Second |\n| --- | --- |\n| $150 | $1,500 |")
        ]);
        var document = new HtmlParser().ParseDocument(ContentHtml(NotebookRenderer.Render(notebook.Path).Nodes));
        // nbconvert treats the first dollar pair as one literal math token,
        // crossing the emphasis opener and leaving these asterisks visible.
        Assert.Contains("Lunch costs $25. For a billionaire, **a $250,000 luxury car might cost $1 billion!!**", document.Body!.TextContent);
        Assert.Equal(["$59.3k", "$128.1k"], document.QuerySelectorAll("strong").Select(e => e.TextContent));
        Assert.Equal(["$150", "$1,500"], document.QuerySelectorAll("td").Select(e => e.TextContent.Trim()));
    }

    internal static IEnumerable<BookNode> Flatten(IEnumerable<BookNode> nodes) =>
        nodes.SelectMany(node => new[] { node }.Concat(Flatten(node.Children)));

    private static string ContentHtml(IEnumerable<BookNode> nodes) => string.Concat(nodes.Select(node =>
        node.IsSection
            ? node.DividerHtml + $"<h{node.Level} id=\"{System.Net.WebUtility.HtmlEncode(node.HeadingId)}\">{node.HeadingHtml}</h{node.Level}>" + ContentHtml(node.Children)
            : node.Html));

    private static object Markdown(string id, object source) => new { id, cell_type = "markdown", metadata = new { }, source };
    private static object Code(string id, object source, object[] outputs) => new { id, cell_type = "code", metadata = new { }, source, execution_count = 1, outputs };
    private static object Display(Dictionary<string, object> data) => new { output_type = "display_data", metadata = new { }, data };

    private sealed class NotebookFixture : IDisposable
    {
        public string Path { get; } = System.IO.Path.Combine(System.IO.Path.GetTempPath(), "di-notebook-test-" + Guid.NewGuid().ToString("N") + ".ipynb");
        public NotebookFixture(object[] cells) => File.WriteAllText(Path, JsonSerializer.Serialize(new {
            cells,
            metadata = new { kernelspec = new { name = ".net-csharp", language = "C#", display_name = ".NET (C#)" } },
            nbformat = 4,
            nbformat_minor = 5
        }));
        public void Dispose() => File.Delete(Path);
    }
}
