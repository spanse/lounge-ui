using System.Net;
using System.Reflection;
using System.Text;

namespace Lounge.UnitTests;

/// <summary>Stands in for one of Jellyfin's own services. It answers by the name of the method, and fails for anything else.</summary>
public class Fake : DispatchProxy
{
    private Dictionary<string, Func<object?[], object?>> _answers = [];

    public static T Of<T>(Dictionary<string, Func<object?[], object?>> answers)
        where T : class
    {
        var fake = Create<T, Fake>();
        ((Fake)(object)fake)._answers = answers;
        return fake;
    }

    protected override object? Invoke(MethodInfo? targetMethod, object?[]? args) =>
        _answers.TryGetValue(targetMethod!.Name, out var answer) ? answer(args ?? []) : throw new NotSupportedException(targetMethod.Name);
}

/// <summary>Stands in for the internet. An address nobody gave an answer for does not exist.</summary>
public sealed class FakeInternet : HttpMessageHandler, IHttpClientFactory
{
    private readonly List<(string Part, Func<HttpRequestMessage, string, HttpResponseMessage> Answer)> _answers = [];

    /// <summary>Gets what was asked for: the address, the headers and what was sent along.</summary>
    public List<(string Url, HttpRequestMessage Request, string Body)> Asked { get; } = [];

    public FakeInternet On(string part, string answer, HttpStatusCode status = HttpStatusCode.OK) => On(part, (_, _) => new HttpResponseMessage(status) { Content = new StringContent(answer, Encoding.UTF8) });

    public FakeInternet On(string part, Func<HttpRequestMessage, string, HttpResponseMessage> answer)
    {
        _answers.Insert(0, (part, answer));
        return this;
    }

    public HttpClient CreateClient(string name) => new(this, false);

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
    {
        var body = request.Content is null ? string.Empty : await request.Content.ReadAsStringAsync(cancellationToken);
        var url = request.RequestUri!.AbsoluteUri;
        lock (Asked)
        {
            Asked.Add((url, request, body));
        }

        var answer = _answers.FirstOrDefault(a => url.Contains(a.Part, StringComparison.Ordinal)).Answer;
        return answer?.Invoke(request, body) ?? new HttpResponseMessage(HttpStatusCode.NotFound);
    }
}
