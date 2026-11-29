using System.Buffers.Binary;
using System.Numerics;
using System.Security.Cryptography;

namespace SharedLists.Auth;

/// <summary>scrypt (RFC 7914). Only used to check passwords of imported accounts (ImportedPasswordHash).</summary>
public static class Scrypt
{
    public static byte[] DeriveKey(byte[] password, byte[] salt, int n, int r, int p, int dkLen)
    {
        if (n < 2 || (n & (n - 1)) != 0) throw new ArgumentException("N must be a power of 2 greater than 1", nameof(n));
        int blockSize = 128 * r;
        var b = Rfc2898DeriveBytes.Pbkdf2(password, salt, 1, HashAlgorithmName.SHA256, p * blockSize);
        var x = new uint[32 * r];
        var v = new uint[32 * r * n];
        var tmp = new uint[16];
        for (int i = 0; i < p; i++)
        {
            var chunk = b.AsSpan(i * blockSize, blockSize);
            for (int k = 0; k < x.Length; k++) x[k] = BinaryPrimitives.ReadUInt32LittleEndian(chunk[(k * 4)..]);
            RoMix(x, v, tmp, n, r);
            for (int k = 0; k < x.Length; k++) BinaryPrimitives.WriteUInt32LittleEndian(chunk[(k * 4)..], x[k]);
        }
        return Rfc2898DeriveBytes.Pbkdf2(password, b, 1, HashAlgorithmName.SHA256, dkLen);
    }

    static void RoMix(uint[] x, uint[] v, uint[] tmp, int n, int r)
    {
        int len = 32 * r;
        var y = new uint[len];
        for (int i = 0; i < n; i++)
        {
            Array.Copy(x, 0, v, i * len, len);
            BlockMix(x, y, tmp, r);
        }
        for (int i = 0; i < n; i++)
        {
            int j = (int)(x[len - 16] & (uint)(n - 1));
            for (int k = 0; k < len; k++) x[k] ^= v[j * len + k];
            BlockMix(x, y, tmp, r);
        }
    }

    // B = B_0 .. B_{2r-1}; Y_i = Salsa(X ^ B_i); output Y_0, Y_2, ..., Y_1, Y_3, ...
    static void BlockMix(uint[] b, uint[] y, uint[] x, int r)
    {
        Array.Copy(b, (2 * r - 1) * 16, x, 0, 16);
        for (int i = 0; i < 2 * r; i++)
        {
            for (int k = 0; k < 16; k++) x[k] ^= b[i * 16 + k];
            Salsa20_8(x);
            int dest = (i % 2 == 0 ? i / 2 : r + i / 2) * 16;
            Array.Copy(x, 0, y, dest, 16);
        }
        Array.Copy(y, b, 32 * r);
    }

    static void Salsa20_8(uint[] b)
    {
        Span<uint> x = stackalloc uint[16];
        b.AsSpan(0, 16).CopyTo(x);
        for (int i = 0; i < 8; i += 2)
        {
            x[4] ^= R(x[0] + x[12], 7); x[8] ^= R(x[4] + x[0], 9); x[12] ^= R(x[8] + x[4], 13); x[0] ^= R(x[12] + x[8], 18);
            x[9] ^= R(x[5] + x[1], 7); x[13] ^= R(x[9] + x[5], 9); x[1] ^= R(x[13] + x[9], 13); x[5] ^= R(x[1] + x[13], 18);
            x[14] ^= R(x[10] + x[6], 7); x[2] ^= R(x[14] + x[10], 9); x[6] ^= R(x[2] + x[14], 13); x[10] ^= R(x[6] + x[2], 18);
            x[3] ^= R(x[15] + x[11], 7); x[7] ^= R(x[3] + x[15], 9); x[11] ^= R(x[7] + x[3], 13); x[15] ^= R(x[11] + x[7], 18);
            x[1] ^= R(x[0] + x[3], 7); x[2] ^= R(x[1] + x[0], 9); x[3] ^= R(x[2] + x[1], 13); x[0] ^= R(x[3] + x[2], 18);
            x[6] ^= R(x[5] + x[4], 7); x[7] ^= R(x[6] + x[5], 9); x[4] ^= R(x[7] + x[6], 13); x[5] ^= R(x[4] + x[7], 18);
            x[11] ^= R(x[10] + x[9], 7); x[8] ^= R(x[11] + x[10], 9); x[9] ^= R(x[8] + x[11], 13); x[10] ^= R(x[9] + x[8], 18);
            x[12] ^= R(x[15] + x[14], 7); x[13] ^= R(x[12] + x[15], 9); x[14] ^= R(x[13] + x[12], 13); x[15] ^= R(x[14] + x[13], 18);
        }
        for (int i = 0; i < 16; i++) b[i] += x[i];
    }

    static uint R(uint a, int n) => BitOperations.RotateLeft(a, n);
}

/// <summary>
/// Checks passwords of accounts imported from the app's previous host (Firebase Auth), so those people keep
/// their password; each is moved to the standard hash on its first sign-in (AuthService.CheckPasswordAsync).
/// The format is Firebase's "modified scrypt": key = scrypt(password, salt + saltSeparator, 2^memCost, rounds, 1, 64);
/// the stored hash is signerKey encrypted with AES-256-CTR under the first 32 bytes of that key, IV zero.
/// The four parameters belong to the old project ("Password hash parameters" in its console) and are set in the
/// ImportedPasswordHash__* app settings.
/// </summary>
public sealed record ImportedPasswordHash(string SignerKey, string SaltSeparator, int Rounds, int MemCost)
{
    /// <summary>How these hashes are marked in Users.PasswordHash. Stored data: don't change it.</summary>
    public const string Prefix = "fbscrypt:";

    public bool Verify(string password, string saltB64, string hashB64)
    {
        var salt = B64(saltB64).Concat(B64(SaltSeparator)).ToArray();
        var key = Scrypt.DeriveKey(System.Text.Encoding.UTF8.GetBytes(password), salt, 1 << MemCost, Rounds, 1, 64);
        var computed = AesCtr(key.AsSpan(0, 32).ToArray(), B64(SignerKey));
        var expected = B64(hashB64);
        return CryptographicOperations.FixedTimeEquals(computed, expected);
    }

    /// <summary>
    /// Base64 in either alphabet: the old host's export tool uses the standard one, but the Identity Toolkit
    /// API (which the accounts were copied with) returns hashes and salts in the URL-safe one (- and _).
    /// </summary>
    static byte[] B64(string s)
    {
        s = s.Trim().Replace('-', '+').Replace('_', '/');
        return Convert.FromBase64String(s.PadRight(s.Length + (4 - s.Length % 4) % 4, '='));
    }

    static byte[] AesCtr(byte[] key, byte[] data)
    {
        using var aes = Aes.Create();
        aes.Key = key;
        var counter = new byte[16];
        var block = new byte[16];
        var output = new byte[data.Length];
        for (int off = 0; off < data.Length; off += 16)
        {
            aes.EncryptEcb(counter, block, PaddingMode.None);
            for (int i = 0; i < 16 && off + i < data.Length; i++) output[off + i] = (byte)(data[off + i] ^ block[i]);
            for (int i = 15; i >= 0 && ++counter[i] == 0; i--) { }
        }
        return output;
    }
}
