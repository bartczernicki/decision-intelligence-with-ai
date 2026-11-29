using System.Diagnostics;
using System.Net;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Xml.Linq;
using AngleSharp.Html.Parser;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Web;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using DecisionIntelligenceWithAI.Website.Shared;

namespace DecisionIntelligenceWithAI.Website.Build;

public static class WebsiteCommand
{
    private const string GeneratorName = "DecisionIntelligenceWithAI.Website.Build";
    private const string LegacyGeneratorName = "Website.Build";
    public static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public static async Task<int> RunAsync(string[] args)
    {
        try
        {
            var root = FindRepository();
            var command = args.FirstOrDefault() ?? "build";
            var output = Path.GetFullPath(Option(args, "--output") ?? Path.Combine(root, "website", "dist"));
            switch (command)
            {
                case "build": await BuildAsync(root, output); break;
                case "verify": Validate(output); break;
                case "serve": await ServeAsync(output, int.Parse(Option(args, "--port") ?? "8765")); break;
                default: throw new ArgumentException("Commands: build [--output path], verify [--output path], serve [--output path] [--port 8765]");
            }
            return 0;
        }
        catch (Exception error)
        {
            Console.Error.WriteLine(error.Message);
            return 1;
        }
    }

    public static string FindRepository()
    {
        foreach (var start in new[] { Environment.CurrentDirectory, AppContext.BaseDirectory })
            for (var directory = new DirectoryInfo(start); directory is not null; directory = directory.Parent)
                if (File.Exists(Path.Combine(directory.FullName, "website", "src", "build_website_config.json")))
                    return directory.FullName;
        throw new DirectoryNotFoundException("Run from this repository or its website directory.");
    }

    private static string? Option(string[] args, string name)
    {
        var index = Array.IndexOf(args, name);
        if (index < 0) return null;
        if (index + 1 == args.Length) throw new ArgumentException($"Missing value after {name}.");
        return args[index + 1];
    }

    public static async Task BuildAsync(string root, string output)
    {
        output = ValidateOutputDirectory(root, output);
        var catalog = NotebookConfig.Load(root);
        var source = Path.Combine(root, "website", "src");
        var work = Path.Combine(source, "DecisionIntelligenceWithAI.Website.Build", "obj", "static-site");
        var publish = Path.Combine(work, "client");
        var stage = Path.Combine(work, "export");
        if (Directory.Exists(work)) Directory.Delete(work, true);
        Directory.CreateDirectory(work);
        await RunProcess(source, "dotnet", ["publish", Path.Combine(source, "DecisionIntelligenceWithAI.Website.Client", "DecisionIntelligenceWithAI.Website.Client.csproj"), "-c", "Release", "-o", publish, "--nologo", "--disable-build-servers", "-p:UseSharedCompilation=false"]);
        CopyDirectory(Path.Combine(publish, "wwwroot"), stage);
        CopyDirectory(Path.Combine(root, "Images"), Path.Combine(stage, "Images"));
        var shell = await File.ReadAllTextAsync(Path.Combine(stage, "index.html"));
        // The SDK compressed the template before the static page export. Those
        // template copies must never be served instead of the finished pages.
        foreach (var stale in Directory.EnumerateFiles(stage, "*.html.*", SearchOption.AllDirectories).Where(f => f.EndsWith(".br") || f.EndsWith(".gz"))) File.Delete(stale);
        if (!shell.Contains("<!--book-reader-->") || !shell.Contains("<!--book-head-->"))
            throw new InvalidOperationException("Published Blazor shell is missing the static export markers.");

        Directory.CreateDirectory(Path.Combine(stage, "content"));
        Directory.CreateDirectory(Path.Combine(stage, "chapters"));
        var services = new ServiceCollection().AddLogging().BuildServiceProvider();
        await using var renderer = new HtmlRenderer(services, services.GetRequiredService<ILoggerFactory>());
        await WritePage(new BookPage { Catalog = catalog }, "index.html");
        foreach (var chapter in catalog.Chapters)
        {
            var content = NotebookRenderer.Render(Path.Combine(root, "Notebooks", chapter.Notebook));
            await WritePage(new BookPage { Catalog = catalog, Chapter = chapter, Nodes = content.Nodes, Toc = content.Toc }, "chapters/" + chapter.File);
        }

        WriteSeo(stage, catalog);
        // Index real pages only. The compatibility redirect is emitted afterwards.
        await RunProcess(root, "npx", ["--yes", "pagefind@1.5.2", "--site", stage]);
        WriteLegacyRedirect(stage, catalog);
        await File.WriteAllTextAsync(Path.Combine(stage, "build-info.json"), JsonSerializer.Serialize(new
        {
            framework = "net11.0", generator = GeneratorName, catalog.Version,
            chapters = catalog.Chapters.Count, search = "pagefind@1.5.2"
        }, JsonOptions));
        Validate(stage);

        if (Directory.Exists(output)) Directory.Delete(output, true);
        CopyDirectory(stage, output);
        Console.WriteLine($"Built {catalog.Version}: {catalog.Chapters.Count} chapters, standalone Blazor WebAssembly, static HTML and Pagefind in {output}");

        async Task WritePage(BookPage page, string relativePath)
        {
            var html = await renderer.Dispatcher.InvokeAsync(async () =>
            {
                var result = await renderer.RenderComponentAsync<Reader>(ParameterView.FromDictionary(new Dictionary<string, object?> { ["Page"] = page }));
                return result.ToHtmlString();
            });
            var document = shell.Replace("<!--book-head-->", PageHead(page)).Replace("<!--book-reader-->", html)
                .Replace("<body>", $"<body data-page=\"{E(page.Chapter?.File ?? "index.html")}\">");
            // Published script/import-map references are copied verbatim from the SDK shell.
            await File.WriteAllTextAsync(Path.Combine(stage, relativePath), document, new UTF8Encoding(false));
            var stem = page.Chapter is null ? "index" : Path.GetFileNameWithoutExtension(page.Chapter.File);
            await File.WriteAllTextAsync(Path.Combine(stage, "content", stem + ".json"), JsonSerializer.Serialize(page, JsonOptions));
        }
    }

    // Validate before publishing or deleting staging. Only the established dist
    // directory may be replaced without a generated-output ownership marker.
    public static string ValidateOutputDirectory(string root, string output)
    {
        root = NormalizeDirectoryPath(root);
        output = NormalizeDirectoryPath(output);
        var comparison = OperatingSystem.IsWindows() || OperatingSystem.IsMacOS() ? StringComparison.OrdinalIgnoreCase : StringComparison.Ordinal;
        var defaultOutput = Path.Combine(root, "website", "dist");
        var artifacts = Path.Combine(root, "website", "artifacts");
        var work = Path.Combine(root, "website", "src", "DecisionIntelligenceWithAI.Website.Build", "obj", "static-site");
        if (Within(output, work) || Within(work, output))
            throw new ArgumentException("The output must not overlap the build staging directory.");
        var isDefault = string.Equals(output, defaultOutput, comparison);
        if (Within(root, output) || (Within(output, root) && !isDefault && !Within(output, artifacts)))
            throw new ArgumentException("Repository output must be website/dist or a directory within website/artifacts; authored paths are protected.");
        if (File.Exists(output)) throw new ArgumentException("The output path must be a directory.");
        if (!isDefault && Directory.Exists(output) && Directory.EnumerateFileSystemEntries(output).Any())
        {
            var owned = false;
            var marker = Path.Combine(output, "build-info.json");
            if (File.Exists(marker))
            {
                try
                {
                    using var document = JsonDocument.Parse(File.ReadAllText(marker));
                    owned = document.RootElement.ValueKind == JsonValueKind.Object
                        && document.RootElement.TryGetProperty("generator", out var generator)
                        && generator.ValueKind == JsonValueKind.String
                        && generator.GetString() is GeneratorName or LegacyGeneratorName;
                }
                catch (JsonException) { }
            }
            if (!owned) throw new ArgumentException($"A nonempty custom output must contain build-info.json identifying generator {GeneratorName}.");
        }
        return output;

        bool Within(string path, string directory) => string.Equals(path, directory, comparison)
            || path.StartsWith(Path.EndsInDirectorySeparator(directory) ? directory : directory + Path.DirectorySeparatorChar, comparison);
    }

    private static string NormalizeDirectoryPath(string path, int linkDepth = 0)
    {
        if (linkDepth > 64) throw new ArgumentException("The output path contains too many symbolic links.");
        var fullPath = Path.GetFullPath(path);
        var current = Path.GetPathRoot(fullPath)!;
        foreach (var part in fullPath[current.Length..].Split(Path.DirectorySeparatorChar, StringSplitOptions.RemoveEmptyEntries))
        {
            current = Path.Combine(current, part);
            var directory = new DirectoryInfo(current);
            if (directory.Exists && directory.LinkTarget is not null)
            {
                var target = directory.ResolveLinkTarget(true);
                // Resolve parent links in the target too: ResolveLinkTarget
                // resolves the link itself but can retain a /var (etc.) alias.
                if (target is not null) current = NormalizeDirectoryPath(target.FullName, linkDepth + 1);
            }
        }
        return Path.TrimEndingDirectorySeparator(current);
    }

    public static string PageHead(BookPage page)
    {
        var catalog = page.Catalog;
        var title = page.Chapter?.Title ?? catalog.Title;
        var socialTitle = page.IsHome ? catalog.Title : title + " | Decision Intelligence";
        var description = page.Chapter?.Description ?? catalog.Description;
        var canonical = Absolute(catalog, page.IsHome ? "" : "chapters/" + page.Chapter!.File);
        var image = Absolute(catalog, "Images/DecisionIntelligenceFramework/DecisionIntelligence-Cover.png");
        var structured = new Dictionary<string, object?>
        {
            ["@context"] = "https://schema.org", ["@type"] = page.IsHome ? "WebSite" : "Article",
            [page.IsHome ? "name" : "headline"] = socialTitle, ["url"] = canonical,
            ["description"] = description, ["image"] = image,
            ["author"] = new Dictionary<string, string> { ["@type"] = "Person", ["name"] = "Bart Czernicki", ["url"] = "https://github.com/bartczernicki" }
        };
        if (!page.IsHome) structured["isPartOf"] = new Dictionary<string, object> { ["@type"] = "Book", ["name"] = catalog.Title, ["url"] = Absolute(catalog, "") };
        return $"""
            <title>{E(title)} | Decision Intelligence</title>
            <meta name="description" content="{E(description)}">
            <meta name="author" content="Bart Czernicki">
            <meta name="robots" content="index, follow">
            <meta name="book-version" content="{E(catalog.Version)}">
            <link rel="canonical" href="{E(canonical)}">
            <meta property="og:url" content="{E(canonical)}">
            <meta property="og:title" content="{E(socialTitle)}">
            <meta property="og:description" content="{E(description)}">
            <meta property="og:type" content="{(page.IsHome ? "website" : "article")}">
            <meta property="og:site_name" content="{E(catalog.Title)}">
            <meta property="og:image" content="{E(image)}">
            <meta name="twitter:card" content="summary_large_image">
            <meta name="twitter:title" content="{E(socialTitle)}">
            <meta name="twitter:description" content="{E(description)}">
            <meta name="twitter:image" content="{E(image)}">
            <script type="application/ld+json">{JsonSerializer.Serialize(structured, JsonOptions)}</script>
            """;
    }

    private static void WriteSeo(string directory, BookCatalog catalog)
    {
        if (string.IsNullOrWhiteSpace(catalog.SiteUrl)) return;
        XNamespace ns = "http://www.sitemaps.org/schemas/sitemap/0.9";
        var paths = new[] { "" }.Concat(catalog.Chapters.Select(c => "chapters/" + c.File));
        new XDocument(new XDeclaration("1.0", "UTF-8", null), new XElement(ns + "urlset", paths.Select(p => new XElement(ns + "url", new XElement(ns + "loc", Absolute(catalog, p)))))).Save(Path.Combine(directory, "sitemap.xml"));
        File.WriteAllText(Path.Combine(directory, "robots.txt"), $"User-agent: *\nAllow: /\n\nSitemap: {Absolute(catalog, "sitemap.xml")}\n");
    }

    private static void WriteLegacyRedirect(string directory, BookCatalog catalog)
    {
        const string target = "1k-applying-the-decision-intelligence-framework.html";
        if (!catalog.Chapters.Any(c => c.File == target)) return;
        File.WriteAllText(Path.Combine(directory, "chapters", "1i-applying-the-decision-intelligence-framework.html"), $$"""
            <!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
            <meta name="robots" content="noindex"><link rel="canonical" href="{{E(Absolute(catalog, "chapters/" + target))}}">
            <title>Applying the Decision Intelligence Framework has moved</title></head><body data-pagefind-ignore="all">
            <p>This chapter is now <a id="chapter-link" href="{{target}}">1k: Applying the Decision Intelligence Framework</a>.</p>
            <script>const target = new URL('{{target}}', location.href); target.search = location.search; target.hash = location.hash; document.getElementById('chapter-link').href = target.href; location.replace(target.href);</script>
            </body></html>
            """);
    }

    public static void Validate(string directory)
    {
        if (!File.Exists(Path.Combine(directory, "index.html"))) throw new FileNotFoundException("Build the website before verification.");
        var parser = new HtmlParser();
        var errors = new List<string>();
        foreach (var file in Directory.EnumerateFiles(directory, "*.html", SearchOption.AllDirectories))
        {
            var document = parser.ParseDocument(File.ReadAllText(file));
            var relative = Path.GetRelativePath(directory, file).Replace('\\', '/');
            foreach (var node in document.QuerySelectorAll("[href], [src]"))
                foreach (var attribute in new[] { "href", "src" })
                {
                    var reference = node.GetAttribute(attribute);
                    if (string.IsNullOrEmpty(reference) || reference.StartsWith('#') || reference.StartsWith("//")) continue;
                    if (Uri.TryCreate(reference, UriKind.Absolute, out var absolute) && absolute.Scheme != "file") continue;
                    var uri = new Uri(new Uri("http://static.local/" + (document.QuerySelector("base") is null ? relative : "")), reference);
                    var target = Path.Combine(directory, Uri.UnescapeDataString(uri.AbsolutePath).TrimStart('/'));
                    if (!File.Exists(target) && !Directory.Exists(target)) errors.Add($"{relative} -> {reference}");
                }
        }
        if (errors.Count != 0) throw new InvalidOperationException("Missing local links:\n" + string.Join('\n', errors.Distinct()));
        Console.WriteLine($"Static files and local links verified in {directory}");
    }

    public static async Task ServeAsync(string directory, int port)
    {
        if (!Directory.Exists(directory)) throw new DirectoryNotFoundException("Build the website before previewing.");
        using var server = new HttpListener();
        server.Prefixes.Add($"http://127.0.0.1:{port}/");
        server.Start();
        Console.WriteLine($"Local: http://127.0.0.1:{port}/ (plain static hosting; no SPA fallback)");
        while (server.IsListening)
        {
            var context = await server.GetContextAsync();
            _ = Respond(context);
        }
        async Task Respond(HttpListenerContext context)
        {
            try
            {
                var requested = Uri.UnescapeDataString(context.Request.Url!.AbsolutePath).TrimStart('/');
                if (requested.Length == 0) requested = "index.html";
                var file = Path.GetFullPath(Path.Combine(directory, requested));
                if (!file.StartsWith(Path.GetFullPath(directory).TrimEnd(Path.DirectorySeparatorChar) + Path.DirectorySeparatorChar, StringComparison.Ordinal) || !File.Exists(file))
                { context.Response.StatusCode = 404; return; }
                context.Response.ContentType = Path.GetExtension(file).ToLowerInvariant() switch
                {
                    ".html" => "text/html; charset=utf-8", ".js" or ".mjs" => "text/javascript; charset=utf-8",
                    ".css" => "text/css; charset=utf-8", ".json" or ".map" => "application/json",
                    ".wasm" => "application/wasm", ".svg" => "image/svg+xml", ".png" => "image/png",
                    ".jpg" or ".jpeg" => "image/jpeg", ".webp" => "image/webp", ".gif" => "image/gif",
                    ".xml" => "application/xml", ".txt" => "text/plain; charset=utf-8", ".woff2" => "font/woff2",
                    ".pptx" => "application/vnd.openxmlformats-officedocument.presentationml.presentation", _ => "application/octet-stream"
                };
                context.Response.Headers["Cache-Control"] = "no-cache";
                context.Response.ContentLength64 = new FileInfo(file).Length;
                if (context.Request.HttpMethod != "HEAD")
                { await using var stream = File.OpenRead(file); await stream.CopyToAsync(context.Response.OutputStream); }
            }
            catch (Exception error) { Console.Error.WriteLine($"Static request failed: {error.Message}"); }
            finally { context.Response.Close(); }
        }
    }

    private static async Task RunProcess(string directory, string command, string[] arguments)
    {
        var info = new ProcessStartInfo(command) { WorkingDirectory = directory, UseShellExecute = false };
        foreach (var argument in arguments) info.ArgumentList.Add(argument);
        using var process = Process.Start(info) ?? throw new InvalidOperationException($"Cannot start {command}.");
        await process.WaitForExitAsync();
        if (process.ExitCode != 0) throw new InvalidOperationException($"{command} failed with exit code {process.ExitCode}.");
    }

    private static void CopyDirectory(string source, string destination)
    {
        Directory.CreateDirectory(destination);
        foreach (var file in Directory.EnumerateFiles(source))
            if (Path.GetFileName(file) != ".DS_Store") File.Copy(file, Path.Combine(destination, Path.GetFileName(file)), true);
        foreach (var child in Directory.EnumerateDirectories(source)) CopyDirectory(child, Path.Combine(destination, Path.GetFileName(child)));
    }

    private static string E(string value) => HtmlEncoder.Default.Encode(value);
    private static string Absolute(BookCatalog catalog, string path) => catalog.SiteUrl.TrimEnd('/') + "/" + path.TrimStart('/');
}
