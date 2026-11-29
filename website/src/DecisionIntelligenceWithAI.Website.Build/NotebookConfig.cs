using System.Text.Json;
using System.Text.RegularExpressions;
using DecisionIntelligenceWithAI.Website.Shared;

namespace DecisionIntelligenceWithAI.Website.Build;

public static class NotebookConfig
{
    private static readonly Dictionary<string, string> Descriptions = new(StringComparer.Ordinal)
    {
        ["1a - Decision Intelligence - Introducing the Decision Intelligence Framework.ipynb"] = "A readable introduction to decisions, decision quality, and the Decision Intelligence Framework.",
        ["1b - Decision Intelligence - Decision Framing.ipynb"] = "How to shape the decision problem before evaluating options or recommendations.",
        ["1c - Decision Intelligence - Gathering Intelligence.ipynb"] = "Reducing uncertainty with data, evidence, historical context, and generative AI support.",
        ["1d - Decision Intelligence - Decision Execution.ipynb"] = "The bridge between choosing and acting, including forms of execution and accountability.",
        ["1e - Decision Intelligence - Decision Execution with Intuition.ipynb"] = "When intuition helps, when it fails, and how it fits into systematic decision work.",
        ["1f - Decision Intelligence - Decision Execution with Decision Rules.ipynb"] = "Reusable rules, heuristics, and domain-specific patterns for consistent decisions.",
        ["1g - Decision Intelligence - Decision Execution with Quantitative Methods.ipynb"] = "Using probability, measurement, and simulation to make better quantitative choices.",
        ["1h - Decision Intelligence - Decision Communication.ipynb"] = "Communicating decisions so people understand the conclusion, rationale, and action.",
        ["1i - Decision Intelligence - Decision Assurance.ipynb"] = "Building justified confidence through decision readiness, execution integrity, and outcome validation and learning.",
        ["1j - Decision Intelligence - Enterprise Decision Intelligence.ipynb"] = "How enterprise decision systems support decision readiness, execution integrity, and outcome validation and learning at scale.",
        ["1k - Decision Intelligence - Applying the Decision Intelligence Framework.ipynb"] = "An end-to-end example that brings all five framework components together, including Decision Assurance."
    };

    public static BookCatalog Load(string repoRoot)
    {
        var path = Path.Combine(repoRoot, "website", "src", "build_website_config.json");
        using var document = JsonDocument.Parse(File.ReadAllText(path));
        var config = document.RootElement;
        var catalog = new BookCatalog
        {
            Version = RequiredString(config, "book_version"),
            SiteUrl = config.TryGetProperty("site_url", out var siteUrl) ? siteUrl.GetString()?.Trim().TrimEnd('/') ?? "" : ""
        };

        var groupNames = new HashSet<string>(StringComparer.Ordinal);
        if (config.TryGetProperty("chapter_groups", out var groups))
        {
            foreach (var entry in groups.EnumerateArray())
            {
                var name = RequiredString(entry, "name");
                var logo = RequiredString(entry, "logo");
                if (!groupNames.Add(name)) throw new InvalidDataException($"Duplicate chapter group in config: {name}");
                if (!File.Exists(Path.Combine(repoRoot, "Images", logo)))
                    throw new FileNotFoundException($"Configured chapter group logo does not exist: {logo}");
                catalog.Groups.Add(new BookGroup { Name = name, Logo = logo });
            }
        }

        var seen = new HashSet<string>(StringComparer.Ordinal);
        foreach (var entry in config.GetProperty("notebooks").EnumerateArray())
        {
            var file = RequiredString(entry, "file");
            if (!seen.Add(file)) throw new InvalidDataException($"Duplicate notebook in config: {file}");
            if (!File.Exists(Path.Combine(repoRoot, "Notebooks", file)))
                throw new FileNotFoundException($"Configured notebook does not exist: {file}");
            if (!entry.GetProperty("include_in_build").GetBoolean()) continue;
            var parts = Path.GetFileNameWithoutExtension(file).Split(" - ", StringSplitOptions.None).Select(x => x.Trim()).ToArray();
            if (parts.Length < 3) throw new InvalidDataException($"Notebook filename must include a code, group, and title: {file}");
            var title = parts[^1];
            catalog.Chapters.Add(new ChapterInfo
            {
                Code = parts[0], Group = parts[1], Notebook = file, Title = title,
                File = Slugify(parts[0] + " " + title) + ".html",
                Description = Descriptions.GetValueOrDefault(file, $"Static reading edition generated from the {title} notebook.")
            });
        }
        if (catalog.Chapters.Count == 0) throw new InvalidDataException("At least one notebook must have include_in_build set to true.");
        return catalog;
    }

    internal static string Slugify(string value) => Regex.Replace(value.ToLowerInvariant().Replace("&", " and "), "[^a-z0-9]+", "-").Trim('-');

    private static string RequiredString(JsonElement element, string name)
    {
        var value = element.GetProperty(name).GetString();
        return !string.IsNullOrWhiteSpace(value) ? value : throw new InvalidDataException($"Configuration property {name} must be a nonempty string.");
    }
}
