using System.Net;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using AngleSharp.Dom;
using AngleSharp.Html.Parser;
using Markdig;
using Markdig.Helpers;
using Markdig.Parsers;
using Markdig.Syntax.Inlines;
using DecisionIntelligenceWithAI.Website.Shared;

namespace DecisionIntelligenceWithAI.Website.Build;

public sealed record NotebookRenderResult(List<BookNode> Nodes, List<TocEntry> Toc);

/// <summary>Renders the saved reading edition of a notebook; never starts a kernel or evaluates code.</summary>
public static class NotebookRenderer
{
    private static readonly MarkdownPipeline Pipeline = CreatePipeline();
    private static readonly Regex Whitespace = new(@"\s+", RegexOptions.Compiled);
    private static readonly Regex Ansi = new(@"\x1B\[[0-?]*[ -/]*[@-~]", RegexOptions.Compiled);
    private const string HeadingSelector = "h1,h2,h3,h4,h5,h6";

    private static MarkdownPipeline CreatePipeline()
    {
        var builder = new MarkdownPipelineBuilder().UsePipeTables().UseEmphasisExtras().UseAutoLinks().UseTaskLists();
        builder.InlineParsers.Insert(0, new NotebookMathParser());
        return builder.Build();
    }

    // nbconvert gives dollar-delimited math precedence over emphasis. Currency
    // prose can therefore span a Markdown emphasis delimiter; matching that
    // token boundary preserves the original reading edition without editing it.
    private sealed class NotebookMathParser : InlineParser
    {
        public NotebookMathParser() => OpeningCharacters = ['$'];

        public override bool Match(InlineProcessor processor, ref StringSlice slice)
        {
            var start = slice.Start;
            var text = slice.Text;
            if (start > 0 && text[start - 1] is '$' or '\\') return false;
            var block = start < slice.End && text[start + 1] == '$';
            // Mistune parses emphasis recursively and table cells separately.
            // Markdig resolves those delimiters later, so respect their lexical
            // boundaries here rather than swallowing a closing emphasis/cell.
            var prefixStart = start - 1;
            while (prefixStart >= 0 && text[prefixStart] is not ('\n' or '|')) prefixStart--;
            var prefix = text[(prefixStart + 1)..start];
            var insideStrong = Regex.Matches(prefix, @"(?<!\\)\*\*").Count % 2 == 1;
            for (var end = start + 2; end <= slice.End; end++)
            {
                if (text[end] is '|' or '\n') return false;
                if (insideStrong && end < slice.End && text[end] == '*' && text[end + 1] == '*') return false;
                if (text[end] != '$' || text[end - 1] == '\\') continue;
                if (block)
                {
                    if (end == slice.End || text[end + 1] != '$') continue;
                    end++;
                }
                else if (text[end - 1] == '$') continue;
                processor.Inline = new LiteralInline(text[start..(end + 1)]);
                slice.Start = end + 1;
                return true;
            }
            return false;
        }
    }

    public static NotebookRenderResult Render(string notebookPath)
    {
        using var document = JsonDocument.Parse(File.ReadAllText(notebookPath));
        var root = document.RootElement;
        var fragments = new List<BookNode>();
        var toc = new List<TocEntry>();
        var allIds = new HashSet<string>(StringComparer.Ordinal);
        var nameParts = Path.GetFileNameWithoutExtension(notebookPath).Split(" - ", StringSplitOptions.None);
        var chapterPath = nameParts.Length >= 3 ? "/chapters/" + NotebookConfig.Slugify(nameParts[0] + " " + nameParts[^1]) + ".html" : null;
        var ordinal = 0;
        foreach (var cell in root.GetProperty("cells").EnumerateArray())
        {
            var source = ReadText(cell.GetProperty("source"));
            var cellId = cell.TryGetProperty("id", out var id) && !string.IsNullOrEmpty(id.GetString()) ? "cell-id=" + id.GetString() : null;
            if (cellId is not null) allIds.Add(cellId);
            var cellType = cell.GetProperty("cell_type").GetString();
            if (cellType == "markdown")
            {
                var body = ParseBody(Markdown.ToHtml(source, Pipeline));
                AddHeadingAnchors(body);
                Normalize(body, chapterPath);
                foreach (var heading in body.QuerySelectorAll("h2[id],h3[id],h4[id]"))
                {
                    toc.Add(new TocEntry { Level = heading.LocalName[1] - '0', Id = heading.Id ?? "", Text = HeadingText(heading) });
                }
                foreach (var element in body.QuerySelectorAll("[id]")) allIds.Add(element.Id ?? "");
                fragments.AddRange(SplitMarkdown(body, ordinal, cellId));
            }
            else if (cellType == "code")
            {
                var outputs = RenderOutputs(cell);
                var html = $"<div class=\"cell border-box-sizing code_cell rendered\"{IdAttribute(cellId)} data-source-cell=\"{ordinal}\"><div class=\"input\"><div class=\"inner_cell\"><div class=\"input_area\"><div class=\"highlight hl-csharp\"><pre>{HighlightCSharp(source)}</pre></div></div></div></div>{outputs}</div>";
                var body = ParseBody(html);
                Normalize(body, chapterPath);
                foreach (var element in body.QuerySelectorAll("[id]")) allIds.Add(element.Id ?? "");
                fragments.Add(new BookNode { Html = body.InnerHtml, SourceCell = ordinal });
            }
            else if (cellType == "raw" && IsRawHtml(cell))
            {
                var body = ParseBody(source);
                Normalize(body, chapterPath);
                foreach (var element in body.QuerySelectorAll("[id]")) allIds.Add(element.Id ?? "");
                fragments.Add(new BookNode { Html = TextCell(body.InnerHtml, ordinal, cellId), SourceCell = ordinal });
            }
            ordinal++;
        }

        var nodes = new List<BookNode>();
        var stack = new Stack<BookNode>();
        var nextBodyId = 1;
        foreach (var node in fragments)
        {
            if (node.IsSection)
            {
                while (stack.Count > 0 && stack.Peek().Level >= node.Level) stack.Pop();
                while (allIds.Contains("di-section-body-" + nextBodyId)) nextBodyId++;
                node.BodyId = "di-section-body-" + nextBodyId++;
                allIds.Add(node.BodyId);
            }
            (stack.Count > 0 ? stack.Peek().Children : nodes).Add(node);
            if (node.IsSection) stack.Push(node);
        }
        foreach (var node in nodes) CountCells(node);
        return new NotebookRenderResult(nodes, toc);
    }

    private static HashSet<int> CountCells(BookNode node)
    {
        var bodyCells = new HashSet<int>();
        foreach (var child in node.Children) bodyCells.UnionWith(CountCells(child));
        node.HiddenCellCount = bodyCells.Count;
        if (node.SourceCell >= 0) bodyCells.Add(node.SourceCell);
        return bodyCells;
    }

    private static IEnumerable<BookNode> SplitMarkdown(IElement body, int ordinal, string? cellId)
    {
        var nodes = body.ChildNodes.ToList();
        var fragments = new List<BookNode>();
        var cursor = 0;
        foreach (var heading in body.Children.Where(x => IsHeading(x)).ToArray())
        {
            var index = nodes.IndexOf(heading);
            var previous = heading.PreviousElementSibling;
            var start = previous?.ClassList.Contains("section-break") == true ? nodes.IndexOf(previous) : index;
            AddLeaf(nodes.Skip(cursor).Take(start - cursor));
            fragments.Add(new BookNode
            {
                Level = heading.LocalName[1] - '0', HeadingId = heading.Id ?? "", HeadingHtml = heading.InnerHtml,
                HeadingText = HeadingText(heading), DividerHtml = start < index ? previous!.OuterHtml : "",
                CellId = cellId, SourceCell = ordinal
            });
            cellId = null;
            cursor = index + 1;
        }
        AddLeaf(nodes.Skip(cursor));
        // Preserve an empty notebook cell and its ID, even if it has no rendered children.
        if (fragments.Count == 0)
            fragments.Add(new BookNode { Html = TextCell(body.InnerHtml, ordinal, cellId), SourceCell = ordinal });
        return fragments;

        void AddLeaf(IEnumerable<INode> children)
        {
            var items = children.ToArray();
            if (!items.Any(x => x.NodeType != NodeType.Text || !string.IsNullOrWhiteSpace(x.TextContent))) return;
            var html = string.Concat(items.Select(NodeHtml));
            fragments.Add(new BookNode { Html = TextCell(html, ordinal, cellId), SourceCell = ordinal });
            cellId = null;
        }
    }

    private static string TextCell(string html, int ordinal, string? cellId) => $"<div class=\"cell border-box-sizing text_cell rendered\"{IdAttribute(cellId)} data-source-cell=\"{ordinal}\"><div class=\"inner_cell\"><div class=\"text_cell_render border-box-sizing rendered_html\">{html}</div></div></div>";
    private static string IdAttribute(string? id) => id is null ? "" : " id=\"" + Encode(id) + "\"";
    private static string NodeHtml(INode node) => node is IElement element ? element.OuterHtml : node.NodeType == NodeType.Text ? Encode(node.TextContent) : node.NodeType == NodeType.Comment ? "<!--" + node.TextContent + "-->" : "";
    private static bool IsHeading(IElement node) => node.LocalName.Length == 2 && node.LocalName[0] == 'h' && node.LocalName[1] is >= '1' and <= '6';

    private static void AddHeadingAnchors(IElement body)
    {
        foreach (var heading in body.QuerySelectorAll(HeadingSelector))
        {
            // nbconvert uses the visible inline text, retains case/punctuation, and
            // URL-quotes only characters outside the fragment-safe character set.
            if (string.IsNullOrEmpty(heading.Id)) heading.Id = NbconvertHeadingId(heading.TextContent);
            if (heading.QuerySelector("a.anchor-link") is not null) continue;
            var link = heading.Owner!.CreateElement("a");
            link.ClassName = "anchor-link";
            link.SetAttribute("href", "#" + heading.Id);
            link.TextContent = "¶";
            heading.AppendChild(link);
        }
    }

    private static string HeadingText(IElement heading)
    {
        var clone = (IElement)heading.Clone();
        foreach (var link in clone.QuerySelectorAll(".anchor-link")) link.Remove();
        return Whitespace.Replace(clone.TextContent, " ").Trim(' ', '¶');
    }

    internal static string NbconvertHeadingId(string text)
    {
        const string safe = "-._~?/:@!$&'()*+,;=";
        var result = new StringBuilder();
        foreach (var value in Encoding.UTF8.GetBytes(text.Replace(' ', '-')))
        {
            if (value is >= (byte)'a' and <= (byte)'z' or >= (byte)'A' and <= (byte)'Z' or >= (byte)'0' and <= (byte)'9' || safe.Contains((char)value)) result.Append((char)value);
            else result.Append('%').Append(value.ToString("X2"));
        }
        return result.ToString();
    }

    private static string RenderOutputs(JsonElement cell)
    {
        if (!cell.TryGetProperty("outputs", out var outputs)) return "";
        var rendered = new StringBuilder();
        foreach (var output in outputs.EnumerateArray())
        {
            var type = output.TryGetProperty("output_type", out var outputType) ? outputType.GetString() : "";
            string html;
            if (type == "stream")
            {
                var stream = output.TryGetProperty("text", out var streamText) ? ReadText(streamText) : "";
                html = "<div class=\"output_subarea output_stream output_text\"><pre>" + Encode(Ansi.Replace(stream, "")) + "</pre></div>";
            }
            else if (type == "error")
            {
                var traceback = output.TryGetProperty("traceback", out var trace) ? string.Join("\n", trace.EnumerateArray().Select(x => x.GetString())) : (output.TryGetProperty("evalue", out var error) ? error.GetString() : "");
                html = "<div class=\"output_subarea output_text output_error\"><pre>" + Encode(Ansi.Replace(traceback ?? "", "")) + "</pre></div>";
            }
            else if (output.TryGetProperty("data", out var data)) html = RenderMimeBundle(data);
            else continue;
            // A .NET Interactive bootstrap must not survive as an inert script or
            // cause its saved static siblings to disappear.
            if (html.Contains("dotnet-interactive-this-cell-", StringComparison.Ordinal) && Regex.IsMatch(html, "<script\\b", RegexOptions.IgnoreCase)) continue;
            if (!string.IsNullOrEmpty(html)) rendered.Append("<div class=\"output_area\">").Append(html).Append("</div>");
        }
        if (rendered.Length == 0 || rendered.ToString().Contains("warning CS1701:", StringComparison.Ordinal)) return "";
        return "<div class=\"output_wrapper\"><div class=\"output\">" + rendered + "</div></div>";
    }

    private static string RenderMimeBundle(JsonElement data)
    {
        if (data.TryGetProperty("text/html", out var html)) return "<div class=\"output_subarea output_html rendered_html\">" + ReadText(html) + "</div>";
        if (data.TryGetProperty("text/markdown", out var markdown))
        {
            var body = ParseBody(Markdown.ToHtml(ReadText(markdown), Pipeline));
            AddHeadingAnchors(body);
            return "<div class=\"output_subarea output_markdown rendered_html\">" + body.InnerHtml + "</div>";
        }
        if (data.TryGetProperty("image/svg+xml", out var svg)) return "<div class=\"output_subarea output_svg\">" + ReadText(svg) + "</div>";
        foreach (var mime in new[] { "image/png", "image/jpeg", "image/gif" })
        {
            if (data.TryGetProperty(mime, out var image)) return "<div class=\"output_subarea output_png\"><img alt=\"\" src=\"data:" + mime + ";base64," + ReadText(image).Replace("\n", "") + "\"></div>";
        }
        if (data.TryGetProperty("text/plain", out var text)) return "<div class=\"output_subarea output_text\"><pre>" + Encode(Ansi.Replace(ReadText(text), "")) + "</pre></div>";
        return "";
    }

    private static bool IsRawHtml(JsonElement cell) => cell.TryGetProperty("metadata", out var metadata) && metadata.TryGetProperty("raw_mimetype", out var mime) && mime.GetString() == "text/html";
    private static string ReadText(JsonElement value) => value.ValueKind == JsonValueKind.Array ? string.Concat(value.EnumerateArray().Select(x => x.GetString())) : value.GetString() ?? "";
    private static IElement ParseBody(string html) => new HtmlParser().ParseDocument("<!doctype html><html><body>" + html + "</body></html>").Body!;
    private static string Encode(string? value) => WebUtility.HtmlEncode(value ?? "");

    private static void Normalize(IElement body, string? chapterPath)
    {
        foreach (var image in body.QuerySelectorAll("img"))
        {
            if (!image.HasAttribute("loading")) image.SetAttribute("loading", "lazy");
            if (!image.HasAttribute("alt") || image.GetAttribute("alt") == "No description has been provided for this image") image.SetAttribute("alt", "");
        }
        foreach (var quote in body.QuerySelectorAll("blockquote"))
        {
            if (quote.FirstElementChild?.LocalName == "p" && quote.FirstElementChild.TextContent.TrimStart().StartsWith("📰", StringComparison.Ordinal)) quote.ClassList.Add("case-study-callout");
        }
        foreach (var element in body.QuerySelectorAll("[src],[href]"))
        {
            foreach (var attribute in new[] { "src", "href" })
            {
                var value = element.GetAttribute(attribute);
                if (string.IsNullOrEmpty(value)) continue;
                if (attribute == "href" && value.StartsWith('#') && chapterPath is not null)
                {
                    element.SetAttribute(attribute, chapterPath + value);
                    continue;
                }
                if (value.StartsWith('#') || value.StartsWith('/') || Uri.TryCreate(value, UriKind.Absolute, out _)) continue;
                var normalized = value;
                var clean = normalized;
                while (clean.StartsWith("../", StringComparison.Ordinal) || clean.StartsWith("./", StringComparison.Ordinal)) clean = clean[(clean.StartsWith("../", StringComparison.Ordinal) ? 3 : 2)..];
                if (clean.StartsWith("Images/", StringComparison.Ordinal)) normalized = "/" + clean;
                else
                {
                    var suffixAt = clean.IndexOfAny(['#', '?']);
                    var file = suffixAt >= 0 ? clean[..suffixAt] : clean;
                    var suffix = suffixAt >= 0 ? clean[suffixAt..] : "";
                    if (file.EndsWith(".ipynb", StringComparison.OrdinalIgnoreCase))
                    {
                        var name = Uri.UnescapeDataString(Path.GetFileNameWithoutExtension(file));
                        var parts = name.Split(" - ", StringSplitOptions.None);
                        if (parts.Length >= 3) normalized = "/chapters/" + NotebookConfig.Slugify(parts[0] + " " + parts[^1]) + ".html" + suffix;
                    }
                }
                if (normalized != value) element.SetAttribute(attribute, normalized);
            }
        }
    }

    // Ordered rules and historical raw-string behavior follow the Pygments
    // 2.20 CSharpLexer (https://pygments.org/), ported to .NET for reading parity.
    // Copyright (c) 2006-2022 by the respective authors (see Pygments AUTHORS).
    // All rights reserved.
    // Redistribution and use in source and binary forms, with or without
    // modification, are permitted provided that the following conditions are met:
    // * Redistributions of source code must retain the above copyright notice,
    //   this list of conditions and the following disclaimer.
    // * Redistributions in binary form must reproduce the above copyright
    //   notice, this list of conditions and the following disclaimer in the
    //   documentation and/or other materials provided with the distribution.
    // THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
    // AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
    // IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE
    // ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT OWNER OR CONTRIBUTORS BE
    // LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR
    // CONSEQUENTIAL DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF
    // SUBSTITUTE GOODS OR SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS
    // INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN
    // CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE)
    // ARISING IN ANY WAY OUT OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE
    // POSSIBILITY OF SUCH DAMAGE.
    private const string CSharpIdentifier = @"@?[_\p{Lu}\p{Ll}\p{Lt}\p{Lm}\p{Nl}][\p{Lu}\p{Ll}\p{Lt}\p{Lm}\p{Nl}\p{Nd}\p{Pc}\p{Cf}\p{Mn}\p{Mc}]*";
    private sealed record HighlightRule(Regex Pattern, string[] Css, string? Next = null);
    private static HighlightRule Rule(string pattern, string css, string? next = null) => Rule(pattern, [css], next);
    private static HighlightRule Rule(string pattern, string[] css, string? next = null) => new(new Regex(@"\G(?:" + pattern + ")", RegexOptions.Compiled | RegexOptions.Multiline | RegexOptions.Singleline | RegexOptions.CultureInvariant), css, next);
    private static readonly HighlightRule[] CSharpRules =
    [
        Rule(@"([0-9]+\.[0-9]+([eE][+-]?[0-9]+)?[fFdDmM]?)|(\.[0-9]+([eE][+-]?[0-9]+)?[fFdDmM]?)|([0-9]+([eE][+-]?[0-9]+)[fFdDmM]?)|([0-9]+[fFdDmM])", "mf"),
        Rule(@"0[xX][0-9a-fA-F]+(([uU][lL]?)|[lL][uU]?)?", "mh"),
        Rule(@"0[bB][01]+(([uU][lL]?)|[lL][uU]?)?", "mb"),
        Rule(@"[0-9]+(([uU][lL]?)|[lL][uU]?)?", "mi"),
        Rule(@"^([ \t]*)((?:" + CSharpIdentifier + @"(?:\[\])?\s+)+?)(" + CSharpIdentifier + @")(\s*)(\()", ["w", "@root", "nf", "w", "p"]),
        Rule(@"^(\s*)(\[.*?\])", ["w", "na"]),
        Rule(@"[^\S\n]+", "w"),
        Rule(@"(\\)(\n)", ["", "w"]),
        Rule(@"//.*?\n", "c1"),
        Rule(@"/[*].*?[*]/", "cm"),
        Rule(@"\n", "w"),
        Rule(string.Join('|', new[] { ">>>=", ">>=", "<<=", "<=", ">=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "??=", "=>", "??", "?.", "!=", "==", "&&", "||", ">>>", ">>", "<<", "++", "--", "+", "-", "*", "/", "%", "&", "|", "^", "<", ">", "?", "!", "~", "=" }.Select(Regex.Escape)), "o"),
        Rule(@"=~|!=|==|<<|>>|[-+/*%=<>&^|]", "o"),
        Rule(@"[()\[\];:,.{}]", "p"),
        Rule("@\"(\"\"|[^\"])*\"", "s"),
        Rule("\\$?\"(\\\\\\\\|\\\\[^\\\\]|[^\"\\\\\\n])*[\"\\n]", "s"),
        Rule(@"'\\.'|'[^\\]'", "sc"),
        Rule(@"[0-9]+(\.[0-9]*)?([eE][+-][0-9]+)?[flFLdD]?|0[xX][0-9a-fA-F]+[Ll]?", "m"),
        Rule(@"(#)([ \t]*)(if|endif|else|elif|define|undef|line|error|warning|region|endregion|pragma)\b(.*?)(\n)", ["cp", "w", "cp", "cp", "w"]),
        Rule(@"\b(extern)(\s+)(alias)\b", ["k", "w", "k"]),
        Rule(@"(?:abstract|as|async|await|base|break|by|case|catch|checked|const|continue|default|delegate|do|else|enum|event|explicit|extern|false|finally|fixed|for|foreach|goto|if|implicit|in|interface|internal|is|let|lock|new|null|on|operator|out|override|params|private|protected|public|readonly|ref|return|sealed|sizeof|stackalloc|static|switch|this|throw|true|try|typeof|unchecked|unsafe|virtual|void|while|get|set|partial|yield|add|remove|value|alias|ascending|descending|from|group|into|orderby|select|thenby|where|join|equals|record|allows|and|init|managed|nameof|nint|not|notnull|nuint|or|scoped|unmanaged|when|with)\b", "k"),
        Rule(@"(file)(\s+)(record|class|abstract|enum|new|sealed|static)\b", ["k", "w", "k"]),
        Rule(@"(global)(::)", ["k", "p"]),
        Rule(@"(?:bool|byte|char|decimal|double|dynamic|float|int|long|object|sbyte|short|string|uint|ulong|ushort|var)\b\??", "kt"),
        Rule(@"(class|struct)(\s+)", ["k", "w"], "class"),
        Rule(@"(namespace|using)(\s+)", ["k", "w"], "namespace"),
        Rule(CSharpIdentifier, "n")
    ];
    private static readonly HighlightRule[] ClassRules = [Rule(CSharpIdentifier, "nc", "root")];
    private static readonly HighlightRule[] NamespaceRules = [Rule(@"(?=\()", "", "root"), Rule(@"(?:" + CSharpIdentifier + @"|\.)+", "nn", "root")];

    private static string HighlightCSharp(string source)
    {
        source = source.TrimStart('\uFEFF').Replace("\r\n", "\n").Replace('\r', '\n').Trim('\n') + "\n";
        var tokens = new List<(string Css, string Text)>();
        Tokenize(source, tokens);
        var result = new StringBuilder();
        foreach (var (css, text) in tokens)
        {
            var lines = text.Split('\n');
            for (var i = 0; i < lines.Length; i++)
            {
                if (i > 0) result.Append('\n');
                if (lines[i].Length == 0) continue;
                if (css.Length == 0) result.Append(Encode(lines[i]));
                else result.Append("<span class=\"").Append(css).Append("\">").Append(Encode(lines[i])).Append("</span>");
            }
        }
        return result.ToString();
    }

    private static void Tokenize(string source, List<(string Css, string Text)> tokens)
    {
        var state = "root";
        var position = 0;
        while (position < source.Length)
        {
            var matched = false;
            foreach (var rule in state == "class" ? ClassRules : state == "namespace" ? NamespaceRules : CSharpRules)
            {
                var match = rule.Pattern.Match(source, position);
                if (!match.Success) continue;
                if (rule.Css.Length == 1) Add(rule.Css[0], match.Value);
                else for (var group = 1; group <= rule.Css.Length; group++)
                {
                    if (rule.Css[group - 1] == "@root") Tokenize(match.Groups[group].Value, tokens);
                    else Add(rule.Css[group - 1], match.Groups[group].Value);
                }
                position += match.Length;
                state = rule.Next ?? state;
                matched = true;
                break;
            }
            if (matched) continue;
            if (state == "class") { state = "root"; continue; }
            if (source[position] == '\n') { Add("w", "\n"); state = "root"; }
            else Add("err", source[position].ToString());
            position++;
        }

        void Add(string css, string text)
        {
            if (text.Length == 0) return;
            if (tokens.Count > 0 && tokens[^1].Css == css) tokens[^1] = (css, tokens[^1].Text + text);
            else tokens.Add((css, text));
        }
    }
}
