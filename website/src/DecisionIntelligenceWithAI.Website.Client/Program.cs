using System.Net.Http.Json;
using Microsoft.AspNetCore.Components;
using Microsoft.AspNetCore.Components.WebAssembly.Hosting;
using DecisionIntelligenceWithAI.Website.Shared;

namespace DecisionIntelligenceWithAI.Website.Client;

internal static class Program
{
    public static async Task Main(string[] args)
    {
        var builder = WebAssemblyHostBuilder.CreateDefault(args);
        var http = new HttpClient { BaseAddress = new Uri(builder.HostEnvironment.BaseAddress) };
        builder.Services.AddScoped(_ => http);

        // Load before attaching the root: the exported HTML remains readable throughout
        // runtime download and content loading, and also if either fails.
        // HostEnvironment.BaseAddress is the document's <base>, not the current URL.
        // NavigationManager is available from the built host without mounting UI.
        var host = builder.Build();
        var navigation = host.Services.GetRequiredService<NavigationManager>();
        var path = new Uri(navigation.Uri).AbsolutePath;
        var file = Path.GetFileName(path);
        var stem = string.IsNullOrEmpty(file) || file == "index.html" ? "index" : Path.GetFileNameWithoutExtension(file);
        var page = await http.GetFromJsonAsync($"content/{Uri.EscapeDataString(stem)}.json", BookJsonContext.Default.BookPage)
            ?? throw new InvalidDataException("The page content is unavailable.");
        builder.RootComponents.Add(typeof(Reader), "#app", ParameterView.FromDictionary(new Dictionary<string, object?> { [nameof(Reader.Page)] = page }));
        // .NET 11 WebAssemblyHost retains the builder's RootComponents collection by
        // reference, and enumerates it in RunAsync. Loading first therefore preserves
        // exported content without a duplicate service provider or temporary UI root.
        await host.RunAsync();
    }
}
