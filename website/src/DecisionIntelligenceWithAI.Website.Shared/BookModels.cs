namespace DecisionIntelligenceWithAI.Website.Shared;

public sealed class BookCatalog
{
    public string Title { get; set; } = "Decision Intelligence with AI";
    public string Version { get; set; } = "";
    public string SiteUrl { get; set; } = "";
    public string Description { get; set; } = "A practical Decision Intelligence with AI workshop covering decision framing, intelligence gathering, execution, communication, assurance, and generative AI decision workflows.";
    public List<BookGroup> Groups { get; set; } = [];
    public List<ChapterInfo> Chapters { get; set; } = [];
}

public sealed class BookGroup
{
    public string Name { get; set; } = "";
    public string Logo { get; set; } = "";
}

public sealed class ChapterInfo
{
    public string Code { get; set; } = "";
    public string Group { get; set; } = "";
    public string Notebook { get; set; } = "";
    public string File { get; set; } = "";
    public string Title { get; set; } = "";
    public string Description { get; set; } = "";
}

public sealed class BookPage
{
    public BookCatalog Catalog { get; set; } = new();
    public ChapterInfo? Chapter { get; set; }
    public List<BookNode> Nodes { get; set; } = [];
    public List<TocEntry> Toc { get; set; } = [];
    public bool IsHome => Chapter is null;
}

public sealed class TocEntry
{
    public int Level { get; set; }
    public string Id { get; set; } = "";
    public string Text { get; set; } = "";
}

// A leaf retains a complete notebook cell fragment. A section retains its
// authored heading and owns subsequent fragments/sections of greater depth.
public sealed class BookNode
{
    public string Html { get; set; } = "";
    public int Level { get; set; }
    public string HeadingId { get; set; } = "";
    public string HeadingHtml { get; set; } = "";
    public string HeadingText { get; set; } = "";
    public string DividerHtml { get; set; } = "";
    public string BodyId { get; set; } = "";
    public string? CellId { get; set; }
    public int SourceCell { get; set; } = -1;
    public int HiddenCellCount { get; set; }
    public List<BookNode> Children { get; set; } = [];
    public bool IsSection => Level > 0;
}
