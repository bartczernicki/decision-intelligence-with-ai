using System.Text.Json.Serialization;

namespace DecisionIntelligenceWithAI.Website.Shared;

[JsonSourceGenerationOptions(PropertyNamingPolicy = JsonKnownNamingPolicy.CamelCase)]
[JsonSerializable(typeof(BookPage))]
public partial class BookJsonContext : JsonSerializerContext;
