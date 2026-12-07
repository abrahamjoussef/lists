using System.Buffers.Binary;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;
using SharedLists.Data;

namespace SharedLists;

/// <summary>
/// Phone notifications through the browser's own push service (Web Push, free; no Azure resource).
/// A phone that turned notifications on keeps a subscription at users/{uid}/push/subs (written by the
/// push.subscribe action). Messages are encrypted for that phone (RFC 8291, aes128gcm) and signed with this
/// server's VAPID key (RFC 8292), which is made once and kept in the database at config/vapid; apps never read it.
/// iPhones get them only when Tickwise is added to the Home Screen (iOS 16.4 or later).
/// </summary>
public sealed class WebPush(IDocumentStore store, IHttpClientFactory http, IConfiguration config, ILogger<WebPush> log)
{
    /// <summary>Set at start-up so the actions (static) can send.</summary>
    public static WebPush? Instance { get; set; }

    const string KeysPath = "config/vapid";
    (string Public, ECParameters Private)? keys;
    readonly SemaphoreSlim keyLock = new(1, 1);

    /// <summary>The public key phones subscribe with (base64url, 65 bytes uncompressed P-256).</summary>
    public async Task<string> PublicKeyAsync() => (await KeysAsync()).Public;

    async Task<(string Public, ECParameters Private)> KeysAsync()
    {
        if (keys is { } k) return k;
        await keyLock.WaitAsync();
        try
        {
            if (keys is { } k2) return k2;
            var doc = await store.GetAsync(KeysPath);
            string? pub = (string?)doc?["public"], priv = (string?)doc?["private"];
            if (pub is null || priv is null)
            {
                using var ec = ECDsa.Create(ECCurve.NamedCurves.nistP256);
                var p = ec.ExportParameters(true);
                pub = B64(Uncompressed(p.Q));
                priv = B64(p.D!);
                await store.MutateAsync(KeysPath, cur => Task.FromResult<JsonObject?>(
                    cur?["public"] is not null ? cur : new JsonObject { ["public"] = pub, ["private"] = priv, ["at"] = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() }));
                doc = await store.GetAsync(KeysPath);   // another instance may have made them first
                pub = (string)doc!["public"]!; priv = (string)doc["private"]!;
            }
            var q = UnB64(pub);
            var parms = new ECParameters { Curve = ECCurve.NamedCurves.nistP256, D = UnB64(priv), Q = new ECPoint { X = q[1..33], Y = q[33..65] } };
            keys = (pub, parms);
            return keys.Value;
        }
        finally { keyLock.Release(); }
    }

    public sealed record Message(string Title, string Body, string Tag, string Url);

    /// <summary>Sends to every phone of this person that turned notifications on. Never throws.</summary>
    public async Task SendAsync(string uid, Func<string, Message> make)
    {
        try
        {
            var path = $"users/{uid}/push/subs";
            var subs = (await store.GetAsync(path))?["s"] as JsonObject;
            if (subs is null || subs.Count == 0) return;
            var gone = new List<string>();
            foreach (var (id, s) in subs)
            {
                if (s is not JsonObject sub) continue;
                var msg = make((string?)sub["lang"] ?? "en");
                var status = await SendOneAsync((string)sub["endpoint"]!, (string)sub["p256dh"]!, (string)sub["auth"]!,
                    JsonSerializer.SerializeToUtf8Bytes(new { title = msg.Title, body = msg.Body, tag = msg.Tag, url = msg.Url }));
                if (status is HttpStatusCode.NotFound or HttpStatusCode.Gone) gone.Add(id);
            }
            // a phone that unsubscribed or was reset: forget it
            if (gone.Count > 0)
                await store.MutateAsync(path, cur =>
                {
                    if (cur?["s"] is JsonObject m) foreach (var g in gone) m.Remove(g);
                    return Task.FromResult(cur);
                });
        }
        catch (Exception e) { log.LogWarning(e, "push to {Uid} failed", uid); }
    }

    async Task<HttpStatusCode?> SendOneAsync(string endpoint, string p256dh, string auth, byte[] payload)
    {
        if (!Uri.TryCreate(endpoint, UriKind.Absolute, out var uri) || uri.Scheme != "https") return HttpStatusCode.Gone;
        var (pub, priv) = await KeysAsync();
        var body = Encrypt(UnB64(p256dh), UnB64(auth), payload);
        using var req = new HttpRequestMessage(HttpMethod.Post, uri) { Content = new ByteArrayContent(body) };
        req.Content.Headers.ContentType = new("application/octet-stream");
        req.Content.Headers.ContentEncoding.Add("aes128gcm");
        req.Headers.Add("TTL", "86400");
        req.Headers.Add("Urgency", "normal");
        req.Headers.TryAddWithoutValidation("Authorization", $"vapid t={Jwt(uri, priv)}, k={pub}");
        try
        {
            using var res = await http.CreateClient("push").SendAsync(req);
            if (!res.IsSuccessStatusCode) log.LogInformation("push answered {Status}", (int)res.StatusCode);
            return res.StatusCode;
        }
        catch (Exception e) { log.LogInformation(e, "push send failed"); return null; }
    }

    string Jwt(Uri endpoint, ECParameters priv)
    {
        var contact = config["Contact:Email"] is { Length: > 0 } c ? c : "admin@example.com";
        var head = B64(Encoding.UTF8.GetBytes("{\"typ\":\"JWT\",\"alg\":\"ES256\"}"));
        var claims = B64(JsonSerializer.SerializeToUtf8Bytes(new
        {
            aud = endpoint.GetLeftPart(UriPartial.Authority),
            exp = DateTimeOffset.UtcNow.AddHours(12).ToUnixTimeSeconds(),
            sub = "mailto:" + contact,
        }));
        using var ec = ECDsa.Create(priv);
        var sig = ec.SignData(Encoding.ASCII.GetBytes(head + "." + claims), HashAlgorithmName.SHA256);   // IEEE P1363 (r||s), as JWT wants
        return head + "." + claims + "." + B64(sig);
    }

    /// <summary>RFC 8291 message encryption (one aes128gcm record).</summary>
    public static byte[] Encrypt(byte[] uaPublic, byte[] authSecret, byte[] payload, byte[]? saltIn = null, ECDiffieHellman? serverKey = null)
    {
        using var ecdh = serverKey ?? ECDiffieHellman.Create(ECCurve.NamedCurves.nistP256);
        var asPublic = Uncompressed(ecdh.ExportParameters(false).Q);
        using var ua = ECDiffieHellman.Create(new ECParameters { Curve = ECCurve.NamedCurves.nistP256, Q = new ECPoint { X = uaPublic[1..33], Y = uaPublic[33..65] } });
        var shared = ecdh.DeriveRawSecretAgreement(ua.PublicKey);
        var keyInfo = Concat(Encoding.ASCII.GetBytes("WebPush: info\0"), uaPublic, asPublic);
        var ikm = HKDF.DeriveKey(HashAlgorithmName.SHA256, shared, 32, authSecret, keyInfo);
        var salt = saltIn ?? RandomNumberGenerator.GetBytes(16);
        var cek = HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 16, salt, Encoding.ASCII.GetBytes("Content-Encoding: aes128gcm\0"));
        var nonce = HKDF.DeriveKey(HashAlgorithmName.SHA256, ikm, 12, salt, Encoding.ASCII.GetBytes("Content-Encoding: nonce\0"));
        var plain = Concat(payload, [2]);   // 2 = last record, no padding
        var cipher = new byte[plain.Length]; var tag = new byte[16];
        using (var gcm = new AesGcm(cek, 16)) gcm.Encrypt(nonce, plain, cipher, tag);
        var header = new byte[16 + 4 + 1 + asPublic.Length];
        salt.CopyTo(header, 0);
        BinaryPrimitives.WriteUInt32BigEndian(header.AsSpan(16), 4096);
        header[20] = (byte)asPublic.Length;
        asPublic.CopyTo(header, 21);
        return Concat(header, cipher, tag);
    }

    static byte[] Uncompressed(ECPoint q) => Concat([4], q.X!, q.Y!);
    static byte[] Concat(params byte[][] parts) { var o = new byte[parts.Sum(p => p.Length)]; int i = 0; foreach (var p in parts) { p.CopyTo(o, i); i += p.Length; } return o; }
    public static string B64(byte[] b) => Convert.ToBase64String(b).TrimEnd('=').Replace('+', '-').Replace('/', '_');
    public static byte[] UnB64(string s) { s = s.Replace('-', '+').Replace('_', '/'); return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '=')); }
}
