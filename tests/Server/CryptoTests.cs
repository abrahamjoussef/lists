using SharedLists.Auth;
using Xunit;

namespace SharedLists.Tests;

public class CryptoTests
{
    [Theory]   // RFC 7914 section 12
    [InlineData("", "", 16, 1, 1, "77d6576238657b203b19ca42c18a0497f16b4844e3074ae8dfdffa3fede21442fcd0069ded0948f8326a753a0fc81f17e8d3e0fb2e0d3628cf35e20c38d18906")]
    [InlineData("password", "NaCl", 1024, 8, 16, "fdbabe1c9d3472007856e7190d01e9fe7c6ad7cbc8237830e77376634b3731622eaf30d92e22a3886ff109279d9830dac727afb94a83ee6d8360cbdfa2cc0640")]
    public void Scrypt_matches_the_rfc(string pw, string salt, int n, int r, int p, string hex)
    {
        var key = Scrypt.DeriveKey(System.Text.Encoding.UTF8.GetBytes(pw), System.Text.Encoding.UTF8.GetBytes(salt), n, r, p, 64);
        Assert.Equal(hex, Convert.ToHexString(key).ToLowerInvariant());
    }

    // the example in https://github.com/firebase/scrypt
    static readonly FirebaseHashConfig Example = new(
        "jxspr8Ki0RYycVU8zykbdLGjFQ3McFUH0uiiTvC8pVMXAn210wjLNmdZJzxUECKbm0QsEmYUSDzZvpjeJ9WmXA==", "Bw==", 8, 14);
    const string Salt = "42xEC+ixf3L2lw==";
    const string Hash = "lSrfV15cpx95/sZS2W9c9Kp6i/LVgQNDNC/qzrCnh1SAyZvqmZqAjTdn3aoItz+VHjoZilo78198JAdRuid5lQ==";

    [Fact] public void Firebase_password_is_accepted() => Assert.True(Example.Verify("user1password", Salt, Hash));
    // accounts copied through the Identity Toolkit API come with URL-safe base64 (- and _), sometimes unpadded
    [Fact]
    public void Url_safe_base64_from_the_firebase_api_is_accepted()
    {
        static string Url(string b) => b.Replace('+', '-').Replace('/', '_');
        var cfg = Example with { SignerKey = Url(Example.SignerKey).TrimEnd('=') };
        Assert.True(cfg.Verify("user1password", Url(Salt).TrimEnd('='), Url(Hash)));
        Assert.False(cfg.Verify("wrong", Url(Salt), Url(Hash)));
    }

    [Fact] public void Wrong_firebase_password_is_refused() => Assert.False(Example.Verify("user1passwore", Salt, Hash));
}
