using System.Buffers.Binary;
using System.IO.Compression;
using System.Text;
using System.Threading.RateLimiting;

namespace SharedLists;

/// <summary>
/// Looks inside an attachment (Actions.Files.cs): a file must really be what the ending of its name says, so a program
/// renamed "bill.pdf" is refused. It is not a virus check: a real Word file with something bad in it still passes.
/// </summary>
public static class FileContent
{
    public static bool Matches(string ext, byte[] b) => ext switch
    {
        "pdf" => b.AsSpan(0, Math.Min(b.Length, 1024)).IndexOf("%PDF-"u8) >= 0,   // some programs write a few bytes before it
        // phones and websites often save one kind of picture under another's ending; browsers show it all the same
        "jpg" or "jpeg" or "png" or "gif" or "webp" or "heic" => Picture(b),
        "doc" or "docx" => Office(b, "word/", "WordDocument"),
        "xls" or "xlsx" => Office(b, "xl/", "Workbook", "Book"),
        "ppt" or "pptx" => Office(b, "ppt/", "PowerPoint Document"),
        "txt" or "csv" => PlainText(b),
        _ => false,
    };

    static bool Picture(ReadOnlySpan<byte> b) =>
        b.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]) || b.StartsWith((ReadOnlySpan<byte>)[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A])
        || b.StartsWith("GIF87a"u8) || b.StartsWith("GIF89a"u8)
        || (b.Length > 12 && b.StartsWith("RIFF"u8) && b[8..].StartsWith("WEBP"u8))
        || (b.Length > 12 && b[4..].StartsWith("ftyp"u8) && Heic(b));

    // HEIC: the kinds the file says it is, in its first box; a video has the same box with other kinds
    static bool Heic(ReadOnlySpan<byte> b)
    {
        var size = (int)Math.Min(BinaryPrimitives.ReadUInt32BigEndian(b), (uint)Math.Min(b.Length, 256));
        for (int i = 8; i + 4 <= size; i += 4)
            if (i != 12 && Encoding.Latin1.GetString(b.Slice(i, 4)) is "heic" or "heix" or "heim" or "heis" or "hevc" or "hevx" or "mif1" or "msf1" or "avif") return true;
        return false;
    }

    /// <summary>Today's Office files are zips with a folder of their own; the older ones, and any with a password, are a set of named streams.</summary>
    static bool Office(byte[] b, string folder, params string[] streams)
    {
        if (b.AsSpan().StartsWith("PK\x03\x04"u8))
        {
            try
            {
                using var zip = new ZipArchive(new MemoryStream(b, writable: false), ZipArchiveMode.Read);   // only its list of names is read
                return zip.GetEntry("[Content_Types].xml") is not null && zip.Entries.Any(e => e.FullName.StartsWith(folder, StringComparison.OrdinalIgnoreCase));
            }
            catch (InvalidDataException) { return false; }
        }
        return b.AsSpan().StartsWith((ReadOnlySpan<byte>)[0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1])
            && streams.Append("EncryptedPackage").Any(s => HasStream(b, s));
    }

    // a stream's record is 128 bytes, on a 128-byte step: its name in UTF-16, and the name's length in bytes at 64
    static bool HasStream(byte[] b, string name)
    {
        var want = Encoding.Unicode.GetBytes(name + "\0");
        for (int i = 512; i + 128 <= b.Length; i += 128)
            if (b.AsSpan(i).StartsWith(want) && BinaryPrimitives.ReadUInt16LittleEndian(b.AsSpan(i + 64)) == want.Length) return true;
        return false;
    }

    // in any language's encoding; programs and other files that aren't text hold zero bytes, as only UTF-16 text does
    static bool PlainText(ReadOnlySpan<byte> b) =>
        b.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xFE]) || b.StartsWith((ReadOnlySpan<byte>)[0xFE, 0xFF]) ? Utf16Text(b)
        : b.IndexOf((byte)0) < 0 && !b.StartsWith("%PDF-"u8);

    static bool Utf16Text(ReadOnlySpan<byte> b)
    {
        for (int i = 2; i + 1 < b.Length; i += 2) if (b[i] == 0 && b[i + 1] == 0) return false;
        return b.Length % 2 == 0;
    }
}

/// <summary>
/// How many attachments one account can add: Files:PerHour (20) and Files:PerDay (50), so nobody can fill the server's disk.
/// Only files that would be kept are counted. The counts start again when the server restarts.
/// </summary>
public sealed class UploadLimit(IConfiguration config) : IDisposable
{
    readonly PartitionedRateLimiter<string> perAccount = PartitionedRateLimiter.CreateChained(
        Window(config.GetValue("Files:PerHour", 20), TimeSpan.FromHours(1)), Window(config.GetValue("Files:PerDay", 50), TimeSpan.FromDays(1)));

    static PartitionedRateLimiter<string> Window(int most, TimeSpan time) => PartitionedRateLimiter.Create<string, string>(uid =>
        RateLimitPartition.GetFixedWindowLimiter(uid, _ => new FixedWindowRateLimiterOptions { PermitLimit = most, Window = time }));

    public bool Allow(string uid) { using var l = perAccount.AttemptAcquire(uid); return l.IsAcquired; }
    public void Dispose() => perAccount.Dispose();
}
