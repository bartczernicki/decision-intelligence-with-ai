using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml.Linq;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using DecisionIntelligenceWithAI.Website.Build;
using DecisionIntelligenceWithAI.Website.Shared;
using Xunit;

namespace DecisionIntelligenceWithAI.Website.Tests;

public sealed class PublishedSiteTests
{
    private static readonly string Root = FindRoot();
    private static readonly string Dist = Path.Combine(Root, "website", "dist");
    private static readonly HtmlParser Parser = new();
    private static readonly IReadOnlyDictionary<string, ChapterFigure[]> ChapterFigures = new Dictionary<string, ChapterFigure[]>(StringComparer.Ordinal)
    {
        ["1a"] = [new("framework-map", "Decision-Intelligence-Framework---Optimize-the-Quality-of-Important-Decisions", false)],
        ["1b"] = [new("six-thinking-hats", null, true)],
        ["1c"] = [new("evidence-cost", "Introducing-Gathering-Intelligence", true)],
        ["1d"] = [new("execution-methods", "Three-Forms-of-Decision-Execution-Compared", false)],
        ["1e"] = [new("intuition-storyboard", "Intuition---Scenario:-A-Firefighter's-Split-Second-Decision-Making", true)],
        ["1f"] = [new("oner-returns", "Using-the-One-Rule-(OneR)-Algorithm-to-Create-the-simplest-Decision-Rule", true)],
        ["1g"] =
        [
            new("perceptions-of-probability", "Quantifying-Uncertainty-(Working-with-Probabilities)", true),
            new("expected-value", "A-Probabilistic-Sports-Betting-Example", true)
        ],
        ["1h"] = [new("stakeholder-messages", "Audience-and-Stakeholder-Adaptation", true)],
        ["1i"] =
        [
            new("calibration-comparison", "Compare-Decision-Forecasts-at-70%25", false),
            new("probability-scores", "Calculating-the-Aggregate-Scores", false)
        ]
    };

    private sealed record ChapterFigure(string Id, string? SectionId, bool Interactive);

    [Fact]
    public void EveryBaselinePageAndAnchorIsPreservedWithItsMetadata()
    {
        using var baseline = JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "website/verification/baseline-manifest.json")));
        foreach (var page in baseline.RootElement.GetProperty("pages").EnumerateArray())
        {
            var relative = page.GetProperty("file").GetString()!;
            var file = Path.Combine(Dist, relative);
            Assert.True(File.Exists(file), $"Missing baseline page: {relative}");
            var document = Parser.ParseDocument(File.ReadAllText(file));
            Assert.Equal(WebUtility.HtmlDecode(page.GetProperty("title").GetString()), document.Title);
            Assert.Equal(WebUtility.HtmlDecode(page.GetProperty("canonical").GetString()), document.QuerySelector("link[rel=canonical]")?.GetAttribute("href"));
            if (page.TryGetProperty("description", out var description))
                Assert.Equal(WebUtility.HtmlDecode(description.GetString()), document.QuerySelector("meta[name=description]")?.GetAttribute("content"));
            var ids = document.QuerySelectorAll("[id]").Select(e => e.Id).ToHashSet(StringComparer.Ordinal);
            foreach (var id in page.GetProperty("ids").EnumerateArray())
                Assert.True(ids.Contains(WebUtility.HtmlDecode(id.GetString()!)), $"Lost anchor {relative}#{id.GetString()}");
        }
    }

    [Fact]
    public void ConfiguredChaptersHaveReadableStaticBodiesAndSharedBrowserContent()
    {
        var catalog = NotebookConfig.Load(Root);
        using var config = JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "website/src/build_website_config.json")));
        Assert.Equal(config.RootElement.GetProperty("book_version").GetString(), catalog.Version);
        Assert.Equal(config.RootElement.GetProperty("site_url").GetString()!.TrimEnd('/'), catalog.SiteUrl.TrimEnd('/'));
        var selected = config.RootElement.GetProperty("notebooks").EnumerateArray()
            .Where(n => n.GetProperty("include_in_build").GetBoolean()).Select(n => n.GetProperty("file").GetString()).ToArray();
        Assert.Equal(selected, catalog.Chapters.Select(c => c.Notebook));
        Assert.Equal(config.RootElement.GetProperty("chapter_groups").GetArrayLength(), catalog.Groups.Count);

        foreach (var chapter in catalog.Chapters)
        {
            var document = Parser.ParseDocument(File.ReadAllText(Path.Combine(Dist, "chapters", chapter.File)));
            var content = document.QuerySelector("#app .notebook-content");
            Assert.NotNull(content);
            Assert.False(string.IsNullOrWhiteSpace(content.TextContent), $"Blank static content: {chapter.File}");
            Assert.NotNull(document.QuerySelector("a.chapter-link.active"));
            var payloadPath = Path.Combine(Dist, "content", Path.GetFileNameWithoutExtension(chapter.File) + ".json");
            Assert.True(File.Exists(payloadPath), $"Missing browser content: {payloadPath}");
            using var payload = JsonDocument.Parse(File.ReadAllText(payloadPath));
            Assert.Equal(chapter.File, payload.RootElement.GetProperty("chapter").GetProperty("file").GetString());

            var rendered = NotebookRenderer.Render(Path.Combine(Root, "Notebooks", chapter.Notebook));
            var expectedSections = NotebookRendererTests.Flatten(rendered.Nodes).Where(n => n.IsSection).Select(n => n.HeadingId).ToArray();
            var actualSections = content.QuerySelectorAll(".notebook-section").Select(s =>
                s.QuerySelector("h1,h2,h3,h4,h5,h6")?.Id).ToArray();
            Assert.Equal(expectedSections, actualSections);
            var tocLinks = document.QuerySelectorAll(".chapter-toc a");
            Assert.Equal(rendered.Toc.Count, tocLinks.Length);
            for (var index = 0; index < rendered.Toc.Count; index++)
            {
                var href = tocLinks[index].GetAttribute("href")!;
                var fragment = href[(href.IndexOf('#') + 1)..];
                var expectedId = rendered.Toc[index].Id;
                Assert.True(fragment == expectedId || Uri.UnescapeDataString(fragment) == expectedId,
                    $"TOC target mismatch in {chapter.File}: {href} -> {expectedId}");
            }
            Assert.All(content.QuerySelectorAll(".section-body"), body => Assert.False(body.HasAttribute("hidden")));
            Assert.NotNull(document.QuerySelector("script[type='application/ld+json']"));
            Assert.NotNull(document.QuerySelector("meta[property='og:title']"));
            Assert.NotNull(document.QuerySelector("meta[name='twitter:card']"));
        }
        Assert.True(File.Exists(Path.Combine(Dist, "content", "index.json")));
    }

    [Fact]
    public void NotebookFiguresKeepTheirPlacementAndFallbackInBothPublishedRepresentations()
    {
        var catalog = NotebookConfig.Load(Root);
        Assert.All(ChapterFigures.Keys, code => Assert.Contains(catalog.Chapters, chapter => chapter.Code == code));
        foreach (var chapter in catalog.Chapters)
        {
            var expected = ChapterFigures.GetValueOrDefault(chapter.Code) ?? [];
            var document = Parser.ParseDocument(File.ReadAllText(Path.Combine(Dist, "chapters", chapter.File)));
            var figures = document.QuerySelectorAll("[data-book-figure]").ToArray();
            Assert.Equal(expected.Select(figure => figure.Id), figures.Select(figure => figure.GetAttribute("data-book-figure")));

            var payloadPath = Path.Combine(Dist, "content", Path.GetFileNameWithoutExtension(chapter.File) + ".json");
            var page = JsonSerializer.Deserialize(File.ReadAllText(payloadPath), BookJsonContext.Default.BookPage);
            Assert.NotNull(page);
            var payloadFigures = NotebookRendererTests.Flatten(page.Nodes)
                .Where(node => node.Html.Contains("data-book-figure=", StringComparison.Ordinal))
                .SelectMany(node => Parser.ParseDocument(node.Html).QuerySelectorAll("[data-book-figure]")
                    .Select(figure => (Node: node, Figure: figure))).ToArray();
            Assert.Equal(expected.Select(figure => figure.Id),
                payloadFigures.Select(entry => entry.Figure.GetAttribute("data-book-figure")));

            if (expected.Length == 0) continue;
            using var notebook = JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "Notebooks", chapter.Notebook)));
            var cells = notebook.RootElement.GetProperty("cells");
            for (var index = 0; index < figures.Length; index++)
            {
                var spec = expected[index];
                var figure = figures[index];
                Assert.Equal("figure", figure.LocalName);
                Assert.True(figure.ClassList.Contains("book-figure"));
                Assert.False(figure.HasAttribute("hidden"));
                if (spec.SectionId is not null)
                {
                    var section = figure.Closest(".notebook-section");
                    Assert.Equal(spec.SectionId, section?.QuerySelector("h1[id],h2[id],h3[id],h4[id],h5[id],h6[id]")?.Id);
                }
                var caption = Assert.Single(figure.QuerySelectorAll("figcaption"));
                Assert.False(string.IsNullOrWhiteSpace(caption.TextContent));
                Assert.Null(caption.Closest("[data-pagefind-ignore]"));

                var fallback = Assert.Single(figure.QuerySelectorAll(".book-figure-fallback"));
                Assert.False(fallback.HasAttribute("hidden"));
                string? asset = null;
                if (spec.Id == "six-thinking-hats")
                {
                    var frames = fallback.QuerySelectorAll("dl > div[data-hat]");
                    Assert.Equal(new[] { "white", "red", "black", "yellow", "green", "blue" },
                        frames.Select(frame => frame.GetAttribute("data-hat")));
                    Assert.Equal(new[] { "White Hat", "Red Hat", "Black Hat", "Yellow Hat", "Green Hat", "Blue Hat" },
                        frames.Select(frame => frame.QuerySelector("dt")?.TextContent));
                    Assert.All(frames, frame =>
                    {
                        Assert.False(string.IsNullOrWhiteSpace(frame.QuerySelector("dd > strong")?.TextContent));
                        Assert.False(string.IsNullOrWhiteSpace(frame.QuerySelector("dd > p")?.TextContent));
                    });
                }
                else
                {
                    asset = $"Images/BookFigures/{spec.Id}.svg";
                    var image = Assert.Single(fallback.QuerySelectorAll("img"));
                    Assert.Equal("/" + asset, image.GetAttribute("src"));
                    Assert.False(string.IsNullOrWhiteSpace(image.GetAttribute("alt")));
                    var svg = XDocument.Load(Path.Combine(Dist, asset));
                    Assert.Equal(XName.Get("svg", "http://www.w3.org/2000/svg"), svg.Root?.Name);
                    Assert.NotNull(svg.Root?.Attribute("viewBox"));
                }

                var container = figure.QuerySelector(".book-figure-interactive");
                if (spec.Interactive)
                {
                    Assert.NotNull(container);
                    Assert.True(container.HasAttribute("hidden"));
                    Assert.Equal("all", container.GetAttribute("data-pagefind-ignore"));
                }
                else Assert.Null(container);

                var (node, payloadFigure) = payloadFigures[index];
                Assert.Equal(figure.OuterHtml, payloadFigure.OuterHtml);
                if (spec.Id == "perceptions-of-probability")
                {
                    foreach (var representation in new[] { figure, payloadFigure })
                    {
                        Assert.Equal("p", representation.PreviousElementSibling?.LocalName);
                        Assert.StartsWith("Sherman Kent encountered this problem", representation.PreviousElementSibling?.TextContent);
                        Assert.Equal("p", representation.NextElementSibling?.LocalName);
                        Assert.StartsWith("For quantitative decision-making", representation.NextElementSibling?.TextContent);
                    }
                }
                Assert.Equal(node.SourceCell.ToString(), figure.Closest("[data-source-cell]")?.GetAttribute("data-source-cell"));
                var cell = cells[node.SourceCell];
                Assert.Equal("markdown", cell.GetProperty("cell_type").GetString());
                var source = cell.GetProperty("source");
                var markdown = source.ValueKind == JsonValueKind.Array
                    ? string.Concat(source.EnumerateArray().Select(line => line.GetString()))
                    : source.GetString();
                Assert.Contains($"data-book-figure=\"{spec.Id}\"", markdown);
                if (asset is not null) Assert.Contains("../" + asset, markdown);
                if (spec.Id == "six-thinking-hats")
                {
                    Assert.StartsWith("<figure ", markdown?.Trim());
                    Assert.EndsWith("</figure>", markdown?.Trim());
                }
            }
        }
    }

    [Fact]
    public void AllLocalHtmlReferencesResolveIncludingFragments()
    {
        var failures = new List<string>();
        var documentCache = new Dictionary<string, IDocument>(StringComparer.Ordinal);
        foreach (var file in Directory.EnumerateFiles(Dist, "*.html", SearchOption.AllDirectories))
        {
            var relative = Path.GetRelativePath(Dist, file).Replace(Path.DirectorySeparatorChar, '/');
            var document = Parser.ParseDocument(File.ReadAllText(file));
            var pageUri = new Uri("https://book.test/" + relative);
            // The exported shell declares root base so retained notebook refs
            // must be normalized to root or valid chapter-relative paths.
            var baseHref = document.QuerySelector("base[href]")?.GetAttribute("href");
            var baseUri = baseHref is null ? pageUri : new Uri(pageUri, baseHref);
            foreach (var element in document.QuerySelectorAll("[href], [src]"))
            {
                var reference = element.GetAttribute("href") ?? element.GetAttribute("src")!;
                if (string.IsNullOrWhiteSpace(reference) || !Uri.TryCreate(baseUri, reference, out var uri) || uri.Host != "book.test") continue;
                var decodedPath = Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/');
                var target = Path.Combine(Dist, decodedPath.Length == 0 ? "index.html" : decodedPath);
                if (Directory.Exists(target)) target = Path.Combine(target, "index.html");
                if (!File.Exists(target))
                {
                    failures.Add($"{relative} -> {reference}");
                    continue;
                }
                if (uri.Fragment.Length <= 1 || !target.EndsWith(".html", StringComparison.OrdinalIgnoreCase)) continue;
                var rawId = uri.Fragment[1..];
                var id = Uri.UnescapeDataString(rawId);
                if (!documentCache.TryGetValue(target, out var targetDocument))
                {
                    targetDocument = Parser.ParseDocument(File.ReadAllText(target));
                    documentCache.Add(target, targetDocument);
                }
                if (targetDocument.GetElementById(id) is null && targetDocument.GetElementById(rawId) is null)
                    failures.Add($"{relative} -> missing anchor {reference}");
            }
        }
        Assert.True(failures.Count == 0, string.Join(Environment.NewLine, failures));
    }

    [Fact]
    public void PublishedOutputContainsWasmSearchSeoAndOriginalDownloads()
    {
        var catalog = NotebookConfig.Load(Root);
        var home = Parser.ParseDocument(File.ReadAllText(Path.Combine(Dist, "index.html")));
        Assert.Equal("/", home.QuerySelector("base")?.GetAttribute("href"));
        Assert.Contains(home.QuerySelectorAll("script[src]"), script => script.GetAttribute("src")!.Contains("blazor.webassembly", StringComparison.Ordinal));
        Assert.NotEmpty(Directory.GetFiles(Path.Combine(Dist, "_framework"), "*.wasm"));
        Assert.True(File.Exists(Path.Combine(Dist, "pagefind", "pagefind.js")));
        Assert.True(File.Exists(Path.Combine(Dist, "pagefind", "pagefind-entry.json")));
        Assert.NotEmpty(Directory.GetFiles(Path.Combine(Dist, "pagefind"), "*.pf_fragment", SearchOption.AllDirectories));
        Assert.NotNull(home.QuerySelector("pagefind-modal"));
        var sitemap = XDocument.Load(Path.Combine(Dist, "sitemap.xml"));
        XNamespace ns = "http://www.sitemaps.org/schemas/sitemap/0.9";
        Assert.Equal(catalog.Chapters.Count + 1, sitemap.Descendants(ns + "loc").Count());
        Assert.Contains(catalog.SiteUrl + "/sitemap.xml", File.ReadAllText(Path.Combine(Dist, "robots.txt")));

        foreach (var image in Directory.EnumerateFiles(Path.Combine(Root, "Images"), "*", SearchOption.AllDirectories).Where(f => Path.GetFileName(f) != ".DS_Store"))
        {
            var target = Path.Combine(Dist, "Images", Path.GetRelativePath(Path.Combine(Root, "Images"), image));
            Assert.True(File.Exists(target), $"Missing original asset: {target}");
            Assert.Equal(new FileInfo(image).Length, new FileInfo(target).Length);
        }
    }

    [Fact]
    public void LegacyRedirectRetainsQueryAndFragmentAndIsExcludedFromSearch()
    {
        var html = File.ReadAllText(Path.Combine(Dist, "chapters", "1i-applying-the-decision-intelligence-framework.html"));
        var document = Parser.ParseDocument(html);
        Assert.Equal("noindex", document.QuerySelector("meta[name=robots]")?.GetAttribute("content"));
        Assert.Contains("1k-applying-the-decision-intelligence-framework.html", html);
        Assert.Contains("location.search", html);
        Assert.Contains("location.hash", html);
        Assert.Contains("location.replace", html);
        Assert.NotNull(document.QuerySelector("[data-pagefind-ignore='all']"));
    }

    [Fact]
    public void ExportedChapterTextAndOriginalContentIdsStillMatchTheCapturedBaseline()
    {
        using var report = JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "website/verification/renderer-parity.json")));
        using var manifest = JsonDocument.Parse(File.ReadAllText(Path.Combine(Root, "website/verification/baseline-manifest.json")));
        var baselinePages = manifest.RootElement.GetProperty("pages").EnumerateArray()
            .ToDictionary(page => page.GetProperty("file").GetString()!, page => page.Clone(), StringComparer.Ordinal);
        var catalog = NotebookConfig.Load(Root);
        var chapters = report.RootElement.GetProperty("chapters").EnumerateArray().ToArray();
        Assert.Equal(catalog.Chapters.Count, chapters.Length);
        foreach (var chapter in chapters)
        {
            var relative = chapter.GetProperty("file").GetString()!;
            var document = Parser.ParseDocument(File.ReadAllText(Path.Combine(Dist, relative)));
            var content = document.QuerySelector(".notebook-content");
            Assert.NotNull(content);
            var actualIds = content.QuerySelectorAll("[id]").Select(element => element.Id!)
                .Where(id => !id.StartsWith("di-section-body-", StringComparison.Ordinal)).Order(StringComparer.Ordinal).ToArray();
            foreach (var control in content.QuerySelectorAll(".prompt, .section-toggle, .section-hidden-count, .section-copy").ToArray()) control.Remove();
            var code = Path.GetFileName(relative).Split('-', 2)[0];
            var figures = ChapterFigures.GetValueOrDefault(code) ?? [];
            // The authored figure additions are verified separately. Keep the
            // original text hash and anchor baseline strict for everything else.
            foreach (var figure in figures)
                content.QuerySelector($"figure.book-figure[data-book-figure='{figure.Id}']")?.Remove();
            var text = string.Concat(content.TextContent.Where(character => !char.IsWhiteSpace(character)));
            var hash = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(text))).ToLowerInvariant();
            Assert.True(hash == chapter.GetProperty("baselineVisibleTextSha256").GetString(),
                $"Published notebook text changed: {relative}; actual SHA-256 {hash}");

            var originalIds = baselinePages[relative].GetProperty("ids").EnumerateArray()
                .Select(id => WebUtility.HtmlDecode(id.GetString()!)).Where(id => id != "main-content").Order(StringComparer.Ordinal).ToArray();
            Assert.Equal(originalIds, actualIds);
            Assert.Equal(chapter.GetProperty("baselineIdCount").GetInt32(), actualIds.Distinct(StringComparer.Ordinal).Count());
        }
    }

    [Fact]
    public void ReadingAllConfiguredNotebooksLeavesEveryAuthoredInputUnchanged()
    {
        var configPath = Path.Combine(Root, "website/src/build_website_config.json");
        var catalog = NotebookConfig.Load(Root);
        var inputs = catalog.Chapters.Select(chapter => Path.Combine(Root, "Notebooks", chapter.Notebook))
            .Append(configPath).ToArray();
        var before = inputs.ToDictionary(path => path, path => SHA256.HashData(File.ReadAllBytes(path)), StringComparer.Ordinal);
        foreach (var chapter in catalog.Chapters)
            NotebookRenderer.Render(Path.Combine(Root, "Notebooks", chapter.Notebook));
        foreach (var path in inputs)
            Assert.True(before[path].SequenceEqual(SHA256.HashData(File.ReadAllBytes(path))), $"Authored input was rewritten: {path}");
    }

    [Fact]
    public void WebsiteBuildAndDeployDoNotInvokePythonOrJupyter()
    {
        var commandSource = File.ReadAllText(Path.Combine(Root, "website/src/DecisionIntelligenceWithAI.Website.Build/WebsiteCommand.cs"));
        var launchedCommands = Regex.Matches(commandSource, "RunProcess\\([^,]+,\\s*\"([^\"]+)\"")
            .Select(match => match.Groups[1].Value).ToArray();
        Assert.NotEmpty(launchedCommands);
        Assert.All(launchedCommands, command => Assert.Contains(command, new[] { "dotnet", "npx" }));
        var deploy = File.ReadAllText(Path.Combine(Root, "website/src/deploy_website.sh"));
        Assert.DoesNotMatch(@"(?mi)^\s*(?:exec\s+)?(?:python(?:3)?|jupyter|nbconvert)\b", deploy);
        Assert.Contains("dotnet run --project DecisionIntelligenceWithAI.Website.Build", deploy);
        foreach (var project in Directory.EnumerateFiles(Path.Combine(Root, "website/src"), "*.csproj", SearchOption.AllDirectories))
            Assert.DoesNotMatch(@"(?i)<Exec\b[^>]*\bCommand\s*=\s*[""'][^""']*\b(?:python(?:3)?|jupyter|nbconvert)\b", File.ReadAllText(project));
    }

    private static string FindRoot()
    {
        for (var current = new DirectoryInfo(AppContext.BaseDirectory); current is not null; current = current.Parent)
            if (File.Exists(Path.Combine(current.FullName, "website", "src", "build_website_config.json"))) return current.FullName;
        throw new DirectoryNotFoundException("Run tests from a checkout containing website/src/build_website_config.json.");
    }
}
