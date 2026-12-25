// One browser's talk with a linked PC whose screen it shows.
//
// PadForge's Remote Play page (WebAssets/play.html) speaks over a WebSocket
// with the PC it watches (RemotePlayWeb.TalkAsync). Here that PC is another
// one, linked over Remote Link, and the box stands between the two: what the
// page says goes into a LinkTalk, and what the PC says goes to the page. The
// picture and the sound go from the PC to the browser and never through the
// box.
//
// What the box changes on the way:
// - The request says which place at this box asks (viewer), so that two
//   browsers are two viewers, and whether the PC gives the box's controllers
//   slots of their own (controllers).
// - The offer says where the browser is (from), so that the PC names the
//   address that browser can reach.
// - The pad is the box's own. The page is told the name the box knows it by.
// - Touch, the mouse and keys are no messages of the talk, where each waits
//   until the one before it was heard. They go in Remote Link's own way for
//   them, and only while the PC lets the page control it (PageInput.cs).
//
// The page is trusted with nothing but its own talk: each message to the PC
// is made here from the fields it may have.
using System;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Net.WebSockets;
using System.Runtime.CompilerServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Threading;
using System.Threading.Channels;
using System.Threading.Tasks;
using PadForge.Engine.RemotePlay;
using PadForge.Engine.RemotePlay.Link;

namespace BoxModel;

/// <summary>What the box adds to a browser's talk with a linked PC.</summary>
/// <param name="Open">Begins a talk with that PC, or gives null while it is
/// not linked or does not know Remote Play.</param>
/// <param name="Pad">The pad of the page that calls itself by the first name,
/// in a browser called by the second. Null for a name no pad may
/// have.</param>
/// <param name="Controllers">Whether the PC gives the box's controllers slots
/// of their own.</param>
/// <param name="Choices">The pads built on this box's web controller pages, as
/// a JSON array.</param>
sealed record PlaySide(Func<LinkTalk> Open, Func<string, string, string> Pad, Func<bool> Controllers, Func<string> Choices);

static class PlayTalk
{
    /// <summary>How long a page has to say what it wants, and how long it has
    /// to close after it heard the end (RemotePlayWeb.Patience and
    /// Farewell).</summary>
    static readonly TimeSpan Patience = TimeSpan.FromSeconds(10), Farewell = TimeSpan.FromSeconds(2);

    /// <summary>The most bytes of a page's message, as
    /// RemotePlayWeb.LongestMessage has it. A LinkTalk takes as many.</summary>
    const int LongestMessage = 32 * 1024;

    /// <summary>The most of the PC's messages that wait for a page. A phone
    /// that sleeps reads nothing, and a PC says little: a page that is this
    /// far behind is gone.</summary>
    const int MostWaiting = 64;

    /// <summary>The word that ends the picture on the PC too.</summary>
    const string Leave = """{"type":"leave"}""";

    /// <summary>The page's question about the PC's pointer.</summary>
    const string Pointer = """{"type":"pointer"}""";

    /// <summary>One page's talk, from its request to watch to the end of it.
    /// Without a talk to the PC the page's socket is closed with no word, as a
    /// dropped line is, and the page says that the PC does not answer and
    /// tries again (play_client.js, dropped).</summary>
    /// <param name="page">The page's socket, which stays the caller's to
    /// dispose of.</param>
    /// <param name="browser">Where that socket came from.</param>
    /// <param name="signedOut">Canceled when a new access code signs the
    /// browser out.</param>
    internal static async Task RunAsync(WebSocket page, IPAddress browser, PlaySide side, CancellationToken stop, CancellationToken signedOut)
    {
        LinkTalk talk = null;
        PageInput input = null;
        var telling = Task.CompletedTask;
        // The PC's messages wait here for the page. The link's handler only
        // puts them in: the PC takes a talk for lost whose handler is out for
        // five seconds, and a socket can hold one send for longer.
        var news = System.Threading.Channels.Channel.CreateBounded<JsonObject>(new BoundedChannelOptions(MostWaiting) { SingleReader = true });
        using var over = CancellationTokenSource.CreateLinkedTokenSource(stop, signedOut);
        try
        {
            var buffer = new byte[LongestMessage];
            over.CancelAfter(Patience);
            using (var first = await HearAsync(page, buffer, over.Token).ConfigureAwait(false))
            {
                if (first == null || Text(first.RootElement, "type") != "ask") return;
                // A new code cancels its own token at once, and the one that
                // is linked with it when the thread pool comes to that.
                signedOut.ThrowIfCancellationRequested();
                over.CancelAfter(Timeout.InfiniteTimeSpan);
                var ask = first.RootElement;
                string pad = side.Pad(Text(ask, "pad"), Text(ask, "name"));
                talk = side.Open();
                if (talk == null) return;
                input = new PageInput(talk.InputWay, () => news.Writer.TryWrite(new JsonObject { ["type"] = "released" }));
                talk.MessageArrived = json =>
                {
                    if (Read(json) is not { } message) return;
                    Learn(message, input);
                    if (!news.Writer.TryWrite(message)) page.Abort();
                };
                talk.Closed = _ => news.Writer.TryComplete();
                telling = TellAsync(page, news.Reader, pad, side.Choices, over);
                if (!talk.Say(Ask(ask, pad, side.Controllers()))) return;
            }
            while (true)
            {
                using var heard = await HearAsync(page, buffer, over.Token).ConfigureAwait(false);
                if (heard == null) return;
                var message = heard.RootElement;
                // Whatever it says, the page is there.
                input.Hold();
                string carried;
                switch (Text(message, "type"))
                {
                    case "offer": carried = Offer(message, browser); break;
                    // What is picked, or the smaller picture that a slow
                    // device needs (play_client.js, refit).
                    case "view": carried = Only(message, "view", "stream"); break;
                    case "rest":
                        // PadForge takes nothing from a page that nobody looks
                        // at either (RemotePlaySessions.Rest).
                        input.Rests = IsTrue(message, "on");
                        carried = Only(message, "on");
                        break;
                    // Whether the PC shows its pointer. The PC answers with a
                    // message of the same name.
                    case "pointer": carried = Pointer; break;
                    case "leave":
                        input.Dispose();
                        // The talk's last word, so it is repeated until the PC
                        // has heard it, whatever still waited before it.
                        talk.End(Leave);
                        continue;
                    default:
                        // PadForge's reader leaves out what is none of it.
                        PlayPageInput.Give(message, input);
                        continue;
                }
                if (!talk.Say(carried)) return;
            }
        }
        catch (Exception e) when (IsOver(e))
        {
            // The page went away, or the box stops.
        }
        finally
        {
            // What is down goes up, whichever end this is.
            input?.Dispose();
            // The PC keeps the picture's place for a page that comes back. For
            // a browser that is signed out the picture ends at once, as
            // PadForge ends those of an old code (SetPlainAccessCode).
            talk?.End(signedOut.IsCancellationRequested ? Leave : null);
            news.Writer.TryComplete();
            over.CancelAfter(Farewell);
            await telling.ConfigureAwait(false);
        }
    }

    /// <summary>Tells the page what the PC says, until the PC's last word or
    /// the end of the talk. Then it closes the socket and gives the page a
    /// moment to do the same. A socket that closes without "ended" is a
    /// dropped line to the page, which asks again.</summary>
    static async Task TellAsync(WebSocket page, ChannelReader<JsonObject> news, string pad, Func<string> choices, CancellationTokenSource over)
    {
        try
        {
            bool offered = false;
            await foreach (var message in news.ReadAllAsync(over.Token).ConfigureAwait(false))
            {
                string type = Text(message, "type");
                if (type is "waiting" or "allowed")
                {
                    // The box's own pad, once the PC's user has let this
                    // browser have one.
                    if (pad != null && (type == "allowed" || message["pad"] != null)) message["pad"] = pad;
                    else message.Remove("pad");
                }
                // The pads to pick from are this box's. Whatever else the PC
                // says goes on as it came: the page skips what it does not
                // know, and the PC's PadForge may be the newer one.
                else if (type is null or "choices") continue;
                await SayAsync(page, message, over.Token).ConfigureAwait(false);
                if (!offered && type != "ended" && message["pad"] != null)
                {
                    offered = true;
                    if (Pads(choices()) is { } pads)
                        await SayAsync(page, new JsonObject { ["type"] = "choices", ["pads"] = pads }, over.Token).ConfigureAwait(false);
                }
                if (type == "ended") break;
            }
            if (page.State is WebSocketState.Open or WebSocketState.CloseReceived)
                await page.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, null, over.Token).ConfigureAwait(false);
            over.CancelAfter(Farewell);
        }
        catch (Exception e) when (IsOver(e))
        {
            // The page went away. The talk ends by its own read.
        }
    }

    /// <summary>What ends a talk by itself: the page is gone, the box stops, or
    /// a message holds text that is no text (half of a surrogate pair, which
    /// JSON can spell and .NET refuses to read).</summary>
    static bool IsOver(Exception e) => e is OperationCanceledException or WebSocketException or InvalidOperationException;

    // Touch, mouse and keys

    /// <summary>What the PC says of the right to control it
    /// (RemotePlayTalk.Words). One that says nothing of it does not give
    /// it.</summary>
    static void Learn(JsonObject news, PageInput input)
    {
        switch (Text(news, "type"))
        {
            case "allowed": input.Allowed = IsTrue(news, "input"); break;
            case "input": input.Allowed = IsTrue(news, "on"); break;
            case "waiting" or "ended": input.Allowed = false; break;
        }
    }

    static bool IsTrue(JsonObject message, string name) => message[name] is JsonValue v && v.TryGetValue(out bool on) && on;

    static bool IsTrue(JsonElement message, string name) => message.TryGetProperty(name, out var v) && v.ValueKind == JsonValueKind.True;

    // What the PC hears

    static string Ask(JsonElement page, string pad, bool controllers)
    {
        var ask = new JsonObject { ["type"] = "ask", ["name"] = Text(page, "name"), ["controllers"] = controllers };
        if (pad != null) ask["viewer"] = pad;
        if (Text(page, "resume") is { } resume) ask["resume"] = resume;
        Copy(page, ask, "view");
        return ask.ToJsonString();
    }

    /// <summary>What the browser offers. In stream it says how large a picture
    /// it wants, how many a second, and which codecs it decodes.</summary>
    static string Offer(JsonElement page, IPAddress browser)
    {
        var offer = new JsonObject { ["type"] = "offer" };
        foreach (string name in new[] { "turn", "sdp", "stream" }) Copy(page, offer, name);
        if (Written(browser) is { } from) offer["from"] = from;
        return offer.ToJsonString();
    }

    static string Only(JsonElement page, params ReadOnlySpan<string> fields)
    {
        var message = new JsonObject { ["type"] = Text(page, "type") };
        foreach (string field in fields) Copy(page, message, field);
        return message.ToJsonString();
    }

    static void Copy(JsonElement from, JsonObject to, string name)
    {
        if (from.TryGetProperty(name, out var value)) to[name] = JsonNode.Parse(value.GetRawText());
    }

    /// <summary>The browser's address as another PC can use it, or null for
    /// one that means something on the box alone: the box itself, and an IPv6
    /// address of one network card.</summary>
    static string Written(IPAddress browser)
    {
        if (browser == null) return null;
        if (browser.IsIPv4MappedToIPv6) browser = browser.MapToIPv4();
        if (IPAddress.IsLoopback(browser) || browser.IsIPv6LinkLocal) return null;
        return browser.AddressFamily is AddressFamily.InterNetwork or AddressFamily.InterNetworkV6 ? browser.ToString() : null;
    }

    // The page's socket

    static async Task SayAsync(WebSocket page, JsonObject message, CancellationToken stop)
        => await page.SendAsync(JsonSerializer.SerializeToUtf8Bytes(message), WebSocketMessageType.Text, true, stop).ConfigureAwait(false);

    /// <summary>The page's next message, or null once it closed or sent more
    /// than a message may hold. What is not a JSON object is
    /// skipped (RemotePlayWeb.HearAsync). The message lies in the buffer, so
    /// the caller is done with it before it asks for the next one. A mouse
    /// sends a thousand of them a second, and none of them leaves a copy or a
    /// task behind.</summary>
    [AsyncMethodBuilder(typeof(PoolingAsyncValueTaskMethodBuilder<>))]
    static async ValueTask<JsonDocument> HearAsync(WebSocket page, byte[] buffer, CancellationToken stop)
    {
        while (true)
        {
            int length = 0;
            ValueWebSocketReceiveResult part;
            do
            {
                if (length == buffer.Length) return null;
                part = await page.ReceiveAsync(buffer.AsMemory(length), stop).ConfigureAwait(false);
                if (part.MessageType == WebSocketMessageType.Close) return null;
                length += part.Count;
            }
            while (!part.EndOfMessage);
            if (part.MessageType != WebSocketMessageType.Text) continue;
            JsonDocument message;
            try { message = JsonDocument.Parse(buffer.AsMemory(0, length)); }
            catch (JsonException) { continue; }
            if (message.RootElement.ValueKind == JsonValueKind.Object) return message;
            message.Dispose();
        }
    }

    /// <summary>The object that a text holds, or null. An object is opened
    /// here, because one with a name twice, or with half a character in a name,
    /// throws when it is first read.</summary>
    internal static JsonObject Read(string json)
    {
        try
        {
            var message = JsonNode.Parse(json) as JsonObject;
            return message?.Count > 0 ? message : null;
        }
        catch (Exception e) when (e is JsonException or ArgumentException or InvalidOperationException) { return null; }
    }

    static JsonArray Pads(string json)
    {
        try { return string.IsNullOrEmpty(json) ? null : JsonNode.Parse(json) as JsonArray; }
        catch (JsonException) { return null; }
    }

    static string Text(JsonElement message, string name) => PlayPageInput.Text(message, name);

    internal static string Text(JsonObject message, string name)
        => message[name] is JsonValue v && v.TryGetValue(out string s) ? s : null;
}
