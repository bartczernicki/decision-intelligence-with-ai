using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.Rendering;
using Microsoft.AspNetCore.Components.Web;

namespace DecisionIntelligenceWithAI.Website.Shared;

public sealed class SectionHeading : ComponentBase
{
    [Parameter, EditorRequired] public BookNode Node { get; set; } = new();
    [Parameter, EditorRequired] public ReaderState State { get; set; } = new();

    protected override void BuildRenderTree(RenderTreeBuilder builder)
    {
        builder.OpenElement(0, $"h{Node.Level}");
        if (!string.IsNullOrEmpty(Node.HeadingId)) builder.AddAttribute(1, "id", Node.HeadingId);
        if (Node.HiddenCellCount > 0)
        {
            builder.OpenElement(2, "button");
            builder.AddAttribute(3, "type", "button");
            builder.AddAttribute(4, "class", "section-toggle");
            builder.AddAttribute(5, "data-pagefind-ignore", "all");
            builder.AddAttribute(6, "aria-controls", Node.BodyId);
            builder.AddAttribute(7, "aria-expanded", State.IsExpanded(Node) ? "true" : "false");
            builder.AddAttribute(8, "aria-label", (State.IsExpanded(Node) ? "Collapse " : "Expand ") + Node.HeadingText);
            builder.AddAttribute(9, "onclick", EventCallback.Factory.Create(this, () => State.SetExpanded(Node, !State.IsExpanded(Node))));
            builder.AddAttribute(10, "onkeydown", EventCallback.Factory.Create<KeyboardEventArgs>(this, OnKeyDown));
            builder.OpenElement(11, "span");
            builder.AddAttribute(12, "class", "section-toggle-icon");
            builder.AddAttribute(13, "aria-hidden", "true");
            builder.AddContent(14, "▾");
            builder.CloseElement();
            builder.CloseElement();
        }
        builder.AddMarkupContent(15, Node.HeadingHtml);
        if (Node.Level is >= 2 and <= 4 && !string.IsNullOrEmpty(Node.HeadingId))
        {
            builder.OpenElement(16, "button");
            builder.AddAttribute(17, "type", "button");
            builder.AddAttribute(18, "class", "section-copy");
            builder.AddAttribute(19, "data-pagefind-ignore", "all");
            builder.AddAttribute(20, "aria-label", "Copy link to " + Node.HeadingText);
            builder.AddAttribute(21, "onclick", EventCallback.Factory.Create(this, () => State.CopyLink(Node)));
            builder.AddContent(22, State.Copied.Contains(Node.BodyId) ? "Copied" : "Copy link");
            builder.CloseElement();
        }
        builder.CloseElement();
    }

    private Task OnKeyDown(KeyboardEventArgs args) => args.Key switch
    {
        "ArrowLeft" => State.SetExpanded(Node, false),
        "ArrowRight" => State.SetExpanded(Node, true),
        _ => Task.CompletedTask
    };
}
