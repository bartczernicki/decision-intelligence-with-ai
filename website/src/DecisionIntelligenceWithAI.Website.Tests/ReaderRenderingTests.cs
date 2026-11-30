using System.Text.Json;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using DecisionIntelligenceWithAI.Website.Shared;
using Xunit;

namespace DecisionIntelligenceWithAI.Website.Tests;

public sealed class ReaderRenderingTests
{
    [Fact]
    public async Task HomePreservesActualGroupNamesChapterOrderAndAuthorLinks()
    {
        var catalog = Catalog();
        // Repeated nonadjacent groups must not move chapters from their configured
        // order, and cannot create duplicate home-heading IDs.
        catalog.Chapters[2].Group = catalog.Chapters[0].Group;
        var document = await RenderReader(new() { Catalog = catalog });

        Assert.Equal(catalog.Title, document.QuerySelector("h1#book-title")?.TextContent);
        Assert.Contains("Authored by Bart Czernicki", document.QuerySelector(".author-row")!.TextContent);
        Assert.Equal(["Decision & Intelligence", "Workshop (Setup)", "Decision & Intelligence"],
            document.QuerySelectorAll(".chapter-nav .chapter-group span").Select(n => n.TextContent));
        Assert.DoesNotContain("chapter.Group", document.Body!.TextContent);
        Assert.Equal(catalog.Chapters.Select(ChapterUrl),
            document.QuerySelectorAll(".contents-link").Select(n => n.GetAttribute("href")));
        Assert.Equal(catalog.Chapters.Select(ChapterUrl),
            document.QuerySelectorAll(".chapter-nav .chapter-link:not([href='/index.html'])").Select(n => n.GetAttribute("href")));
        Assert.Equal("Version " + catalog.Version, document.QuerySelector(".book-version")?.TextContent);
        Assert.Equal("/Images/Logos/framework.png", document.QuerySelector(".chapter-group img")?.GetAttribute("src"));
        Assert.Null(document.QuerySelector("img.hero-image"));
        var cinematic = Assert.Single(document.QuerySelectorAll(".home-cinematic"));
        Assert.Equal("A thirty-second tour of Decision Intelligence", cinematic.GetAttribute("aria-label"));
        Assert.Equal("all", cinematic.GetAttribute("data-pagefind-ignore"));
        Assert.NotNull(cinematic.QuerySelector("[data-cinematic-host]"));
        const string openingQuestion = "What makes a decision worth trusting?";
        const string openingDetail = "A practical framework for tough choices with evidence and AI.";
        Assert.Equal(openingQuestion, cinematic.QuerySelector(".cinematic-question")?.TextContent);
        Assert.Equal(openingDetail, cinematic.QuerySelector(".cinematic-poster-note")?.TextContent);
        Assert.Equal(openingQuestion + " " + openingDetail, cinematic.QuerySelector(".cinematic-transcript > p")?.TextContent);
        Assert.Equal(5, cinematic.QuerySelectorAll(".cinematic-transcript ol li").Length);
        Assert.NotNull(cinematic.QuerySelector(".cinematic-transcript.cinematic-sr-only"));
        Assert.Equal([
            "Create decision reference points and uncover choices",
            "Acquire data, create information to understand the situation",
            "Arrive at a conclusion and proceed to action",
            "Articulate the decision reasoning and expected outcome",
            "Build justified confidence through evidence, review and feedback"
        ], cinematic.QuerySelectorAll(".cinematic-transcript .cinematic-stage-description").Select(node => node.TextContent));
        Assert.Equal([
            "Illustration: A person on an island sees a boat; the rower sees land.",
            "Illustration: Uncertainty decreases as more data and intelligence are gathered.",
            "Illustration: Intuition, decision rules, and quantitative methods shown as three approaches.",
            "Illustration: The Minto Pyramid connects a main message to supporting points and evidence.",
            "Illustration: A sailor adjusts toward a goal using evidence, review, and feedback."
        ], cinematic.QuerySelectorAll(".cinematic-transcript .cinematic-illustration-description").Select(node => node.TextContent));
        Assert.All(cinematic.QuerySelectorAll(".cinematic-stage-description, .cinematic-illustration-description"), node =>
            Assert.NotNull(node.Closest(".cinematic-transcript.cinematic-sr-only")));
        Assert.NotNull(cinematic.QuerySelector("#home-cinematic-instructions.cinematic-sr-only"));
        Assert.Empty(cinematic.QuerySelectorAll("button, details, summary, .cinematic-controls"));
        Assert.DoesNotContain("Read the animation overview", cinematic.TextContent);
        Assert.Contains("Doug Hubbard", cinematic.TextContent);
        Assert.Contains("Bart Czernicki", cinematic.TextContent);
        Assert.Equal(ChapterUrl(catalog.Chapters[0]), document.QuerySelector("a.primary-action")?.GetAttribute("href"));
        Assert.Equal("/index.html#chapters", document.QuerySelector("a.secondary-action")?.GetAttribute("href"));
        Assert.Equal("/index.html", Assert.Single(document.QuerySelectorAll(".chapter-link.active")).GetAttribute("href"));

        var socialLinks = document.QuerySelectorAll(".author-links a");
        Assert.Equal([
            "https://www.linkedin.com/in/bartczernicki/",
            "https://github.com/bartczernicki",
            "http://twitter.com/bartczernicki"
        ], socialLinks.Select(a => a.GetAttribute("href")));
        Assert.All(socialLinks, link =>
        {
            Assert.False(string.IsNullOrWhiteSpace(link.GetAttribute("aria-label")));
            Assert.Equal("_blank", link.GetAttribute("target"));
            Assert.Contains("noopener", link.GetAttribute("rel")!);
        });
        Assert.Equal("https://github.com/bartczernicki/decision-intelligence-with-ai",
            document.QuerySelector("a.source-link")?.GetAttribute("href"));
        AssertUniqueIds(document);
        Assert.NotNull(document.QuerySelector("pagefind-modal-trigger[button-text='Search the book']"));
        Assert.NotNull(document.QuerySelector("pagefind-modal"));
        Assert.Equal("Switch to dark mode", document.QuerySelector("[data-theme-toggle]")?.GetAttribute("aria-label"));
    }

    [Theory]
    [InlineData(0, null, "/chapters/2a-setup.html")]
    [InlineData(1, "/chapters/1a-introduction.html", "/chapters/10c-glossary.html")]
    [InlineData(2, "/chapters/2a-setup.html", "/index.html")]
    public async Task ChapterNavigationHasTheCorrectActiveItemAndBoundaryLinks(int index, string? previous, string next)
    {
        var catalog = Catalog();
        var page = new BookPage { Catalog = catalog, Chapter = catalog.Chapters[index] };
        var document = await RenderReader(page);

        Assert.Equal(ChapterUrl(page.Chapter), Assert.Single(document.QuerySelectorAll(".chapter-link.active")).GetAttribute("href"));
        Assert.Equal(page.Chapter.Title, document.QuerySelector(".chapter-header h1")?.TextContent);
        Assert.Equal("Chapter " + page.Chapter.Code.ToUpperInvariant(), document.QuerySelector(".eyebrow")?.TextContent);
        Assert.Equal(previous, document.QuerySelector("[data-prev-chapter]")?.GetAttribute("href"));
        Assert.Equal(next, document.QuerySelector("[data-next-chapter]")?.GetAttribute("href"));
        Assert.Equal(index == 0, document.QuerySelector(".pager-link.disabled") is not null);
        Assert.Equal(ChapterUrl(page.Chapter) + "#main-content", document.QuerySelector("a.skip-link")?.GetAttribute("href"));
        Assert.All(document.QuerySelectorAll("a[href]"), link => Assert.DoesNotMatch("^#", link.GetAttribute("href")!));
    }

    [Fact]
    public async Task StaticChapterContainsReadableNestedSectionsAndAccessibleFoldingControls()
    {
        var catalog = Catalog();
        var nodes = NestedNodes();
        var page = new BookPage
        {
            Catalog = catalog,
            Chapter = catalog.Chapters[0],
            Nodes = nodes,
            Toc = [new() { Level = 2, Id = "Parent-&-question?", Text = "Parent & question?" }, new() { Level = 3, Id = "Child", Text = "Child" }]
        };
        var document = await RenderReader(page);
        var parent = document.GetElementById("Parent-&-question?")!;
        var parentSection = parent.Closest(".notebook-section")!;
        var child = document.GetElementById("Child")!;
        var childSection = child.Closest(".notebook-section")!;

        Assert.Same(parentSection, childSection.ParentElement!.Closest(".notebook-section"));
        Assert.Equal("Parent & question?", parent.QuerySelector("em")?.TextContent);
        Assert.Equal("cell-id=authored", parent.Closest(".cell")?.Id);
        Assert.Equal("0", parent.Closest(".cell")?.GetAttribute("data-source-cell"));
        Assert.Equal("0", child.Closest(".cell")?.GetAttribute("data-source-cell"));
        Assert.Contains("Parent prose remains readable.", document.GetElementById("di-section-body-1")!.TextContent);
        Assert.Equal("Console.WriteLine(1);", document.GetElementById("source-code")?.TextContent);
        Assert.Equal("Preserved saved output.", document.GetElementById("saved-output")?.TextContent);
        Assert.Null(document.GetElementById("generated-heading")?.QuerySelector(".section-toggle"));
        Assert.Equal(3, document.QuerySelectorAll(".notebook-section").Length);
        Assert.All(document.QuerySelectorAll(".section-body"), body => Assert.False(body.HasAttribute("hidden")));

        AssertExpandedControls(parentSection, "di-section-body-1", "Collapse Parent & question?", "2 cells hidden");
        AssertExpandedControls(childSection, "di-section-body-2", "Collapse Child", "1 cell hidden");
        var emptySection = document.GetElementById("Empty")!.Closest(".notebook-section")!;
        Assert.Null(emptySection.QuerySelector(".section-toggle"));
        Assert.Null(emptySection.QuerySelector(".section-hidden-count"));
        Assert.False(emptySection.QuerySelector(".section-body")!.HasAttribute("hidden"));

        var copies = document.QuerySelectorAll(".section-copy");
        Assert.Equal(3, copies.Length);
        Assert.All(copies, button =>
        {
            Assert.Equal("Copy link", button.TextContent);
            Assert.Equal("all", button.GetAttribute("data-pagefind-ignore"));
            Assert.StartsWith("Copy link to ", button.GetAttribute("aria-label"));
        });
        Assert.Equal([
            "/chapters/1a-introduction.html#Parent-%26-question%3F",
            "/chapters/1a-introduction.html#Child"
        ], document.QuerySelectorAll(".chapter-toc a").Select(a => a.GetAttribute("href")));
        AssertUniqueIds(document);
    }

    [Fact]
    public async Task CollapsedParentKeepsNestedCollapseStateWithoutRemovingPrintableContent()
    {
        var state = new ReaderState();
        state.Collapsed.UnionWith(["di-section-body-1", "di-section-body-2"]);
        var document = await RenderComponent<NotebookNodes>(new Dictionary<string, object?> { [nameof(NotebookNodes.Nodes)] = NestedNodes(), [nameof(NotebookNodes.State)] = state });
        foreach (var bodyId in new[] { "di-section-body-1", "di-section-body-2" })
        {
            var body = document.GetElementById(bodyId)!;
            var section = body.Closest(".notebook-section")!;
            Assert.True(body.HasAttribute("hidden"));
            Assert.Equal("false", Own(section, ".section-toggle")?.GetAttribute("aria-expanded"));
            Assert.Equal("false", Own(section, ".section-hidden-count")?.GetAttribute("aria-expanded"));
            Assert.False(Own(section, ".section-hidden-count")!.HasAttribute("hidden"));
        }
        Assert.Equal("Preserved saved output.", document.GetElementById("saved-output")?.TextContent);

        state.Collapsed.Remove("di-section-body-1");
        document = await RenderComponent<NotebookNodes>(new Dictionary<string, object?> { [nameof(NotebookNodes.Nodes)] = NestedNodes(), [nameof(NotebookNodes.State)] = state });
        Assert.False(document.GetElementById("di-section-body-1")!.HasAttribute("hidden"));
        Assert.True(document.GetElementById("di-section-body-2")!.HasAttribute("hidden"));
    }

    [Fact]
    public async Task HeadingLevelsPreserveAnchorsAndOnlyOfferCopyLinksForTocLevels()
    {
        var nodes = Enumerable.Range(1, 6).Select(level => new BookNode
        {
            Level = level, HeadingId = "level-" + level, HeadingHtml = "Level " + level,
            HeadingText = "Level " + level, BodyId = "body-" + level
        }).ToList();
        var document = await RenderComponent<NotebookNodes>(new Dictionary<string, object?> { [nameof(NotebookNodes.Nodes)] = nodes, [nameof(NotebookNodes.State)] = new ReaderState() });
        foreach (var level in Enumerable.Range(1, 6))
        {
            var heading = document.GetElementById("level-" + level)!;
            Assert.Equal("H" + level, heading.TagName);
            Assert.Equal(level is >= 2 and <= 4, heading.QuerySelector(".section-copy") is not null);
            Assert.Null(heading.QuerySelector(".section-toggle"));
        }
        AssertUniqueIds(document);
    }

    [Fact]
    public void BrowserJsonContextRetainsNestedContentAndSpecialHeadingIds()
    {
        var catalog = Catalog();
        var original = new BookPage { Catalog = catalog, Chapter = catalog.Chapters[0], Nodes = NestedNodes(), Toc = [new() { Level = 2, Id = "Parent-&-question?", Text = "Parent & question?" }] };
        // Production exporter uses web defaults; the WASM source-generated
        // reader must consume that payload without losing rich HTML or children.
        var json = JsonSerializer.Serialize(original, new JsonSerializerOptions(JsonSerializerDefaults.Web));
        var restored = JsonSerializer.Deserialize(json, BookJsonContext.Default.BookPage)!;
        Assert.False(restored.IsHome);
        Assert.Equal(original.Catalog.Version, restored.Catalog.Version);
        Assert.Equal(original.Chapter.File, restored.Chapter!.File);
        Assert.Equal("Parent-&-question?", restored.Nodes[0].HeadingId);
        Assert.Equal(original.Nodes[0].HeadingHtml, restored.Nodes[0].HeadingHtml);
        Assert.Equal("Child", restored.Nodes[0].Children.Single(n => n.IsSection).HeadingId);
        Assert.Equal(original.Toc[0].Id, restored.Toc[0].Id);
    }

    private static void AssertExpandedControls(IElement section, string bodyId, string label, string countText)
    {
        var toggle = Own(section, ".section-toggle")!;
        var count = Own(section, ".section-hidden-count")!;
        Assert.Equal(bodyId, toggle.GetAttribute("aria-controls"));
        Assert.Equal(bodyId, count.GetAttribute("aria-controls"));
        Assert.Equal("true", toggle.GetAttribute("aria-expanded"));
        Assert.Equal("true", count.GetAttribute("aria-expanded"));
        Assert.Equal(label, toggle.GetAttribute("aria-label"));
        Assert.Equal(countText, count.TextContent);
        Assert.True(count.HasAttribute("hidden"));
        Assert.Equal("all", toggle.GetAttribute("data-pagefind-ignore"));
        Assert.Equal("all", count.GetAttribute("data-pagefind-ignore"));
        Assert.Null(section.QuerySelector(".section-body")!.GetAttribute("data-pagefind-ignore"));
    }

    private static IElement? Own(IElement section, string selector) => section.QuerySelectorAll(selector).FirstOrDefault(node => node.Closest(".notebook-section") == section);
    private static void AssertUniqueIds(IDocument document)
    {
        var ids = document.QuerySelectorAll("[id]").Select(element => element.Id).ToArray();
        Assert.Equal(ids.Length, ids.Distinct(StringComparer.Ordinal).Count());
    }
    private static string ChapterUrl(ChapterInfo chapter) => "/chapters/" + chapter.File;
    private static BookCatalog Catalog() => new()
    {
        Version = "0.7-test",
        Groups = [new() { Name = "Decision & Intelligence", Logo = "Logos/framework.png" }, new() { Name = "Workshop (Setup)", Logo = "Logos/workshop.png" }, new() { Name = "Appendix", Logo = "Logos/appendix.png" }],
        Chapters = [
            new() { Code = "1a", Group = "Decision & Intelligence", Title = "Introduction", File = "1a-introduction.html" },
            new() { Code = "2a", Group = "Workshop (Setup)", Title = "Setup", File = "2a-setup.html" },
            new() { Code = "10c", Group = "Appendix", Title = "Glossary", File = "10c-glossary.html" }
        ]
    };

    private static List<BookNode> NestedNodes() => [
        new()
        {
            Level = 2, HeadingId = "Parent-&-question?", HeadingText = "Parent & question?",
            HeadingHtml = "<em>Parent &amp; question?</em><a class=\"anchor-link\" href=\"/chapters/1a-introduction.html#Parent-%26-question%3F\">¶</a>",
            DividerHtml = "<p class=\"section-break\" aria-hidden=\"true\" data-pagefind-ignore=\"all\">• · •</p>",
            BodyId = "di-section-body-1", CellId = "cell-id=authored", SourceCell = 0, HiddenCellCount = 2,
            Children = [
                new() { Html = "<div class=\"cell text_cell\" data-source-cell=\"0\"><p>Parent prose remains readable.</p></div>", SourceCell = 0 },
                new()
                {
                    Level = 3, HeadingId = "Child", HeadingText = "Child", HeadingHtml = "Child", BodyId = "di-section-body-2", SourceCell = 0, HiddenCellCount = 1,
                    Children = [new() { Html = "<div class=\"cell code_cell\" id=\"cell-id=code\" data-source-cell=\"1\"><pre id=\"source-code\">Console.WriteLine(1);</pre><div class=\"output_wrapper\"><h2 id=\"generated-heading\">Generated output</h2><p id=\"saved-output\">Preserved saved output.</p></div></div>", SourceCell = 1 }]
                }
            ]
        },
        new() { Level = 2, HeadingId = "Empty", HeadingText = "Empty", HeadingHtml = "Empty", BodyId = "di-section-body-3", SourceCell = 2, CellId = "cell-id=empty" }
    ];

    private static Task<IDocument> RenderReader(BookPage page) => RenderComponent<Reader>(new Dictionary<string, object?> { [nameof(Reader.Page)] = page });

    private static async Task<IDocument> RenderComponent<T>(Dictionary<string, object?> parameters) where T : IComponent
    {
        await using var services = new ServiceCollection().AddLogging().BuildServiceProvider();
        await using var renderer = new HtmlRenderer(services, services.GetRequiredService<ILoggerFactory>());
        var html = await renderer.Dispatcher.InvokeAsync(async () =>
        {
            var result = await renderer.RenderComponentAsync<T>(ParameterView.FromDictionary(parameters));
            return result.ToHtmlString();
        });
        return new HtmlParser().ParseDocument(html);
    }
}
