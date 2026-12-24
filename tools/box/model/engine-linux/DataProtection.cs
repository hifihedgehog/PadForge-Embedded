// Windows' data protection API (DPAPI), at the box's edge. PadForge keeps the
// web controller code encrypted for this machine (WebControllerAccess.cs
// 132-157), the tunnel key for this user (TunnelClient.cs 105-118) and
// Remote Link's private key for this machine (IdentityProtector.cs 67 and
// 123 in the Engine) through System.Security.Cryptography.ProtectedData,
// which throws PlatformNotSupportedException off Windows. build.sh compiles
// this file into the box's Engine (PadForge.Engine.Linux.csproj) in place of
// that package, so the Engine and the PadForge.App files the box compiles
// take one type from the Engine. Here a key the box makes once,
// readable by its own user alone, does what DPAPI's key does: a blob
// protected on the box opens there with the same entropy, and a blob from
// anywhere else, or with other entropy, fails with CryptographicException,
// as Windows' does.
using System.IO;
using System.Runtime.InteropServices;

namespace System.Security.Cryptography
{
    public enum DataProtectionScope
    {
        CurrentUser = 0,
        LocalMachine = 1,
    }

    public static class ProtectedData
    {
        private const byte Version = 1;
        private const int NonceSize = 12;
        private const int TagSize = 16;
        private const int KeySize = 32;
        private static readonly object s_sync = new();

        public static byte[] Protect(byte[] userData, byte[] optionalEntropy, DataProtectionScope scope)
        {
            ArgumentNullException.ThrowIfNull(userData);
            var blob = new byte[1 + NonceSize + TagSize + userData.Length];
            blob[0] = Version;
            RandomNumberGenerator.Fill(blob.AsSpan(1, NonceSize));
            using var aes = new AesGcm(KeyOf(scope), TagSize);
            aes.Encrypt(blob.AsSpan(1, NonceSize), userData, blob.AsSpan(1 + NonceSize + TagSize),
                blob.AsSpan(1 + NonceSize, TagSize), optionalEntropy);
            return blob;
        }

        public static byte[] Unprotect(byte[] encryptedData, byte[] optionalEntropy, DataProtectionScope scope)
        {
            ArgumentNullException.ThrowIfNull(encryptedData);
            if (encryptedData.Length < 1 + NonceSize + TagSize || encryptedData[0] != Version)
                throw new CryptographicException("The data was not protected on this box.");
            var plain = new byte[encryptedData.Length - 1 - NonceSize - TagSize];
            using var aes = new AesGcm(KeyOf(scope), TagSize);
            aes.Decrypt(encryptedData.AsSpan(1, NonceSize), encryptedData.AsSpan(1 + NonceSize + TagSize),
                encryptedData.AsSpan(1 + NonceSize, TagSize), plain, optionalEntropy);
            return plain;
        }

        /// <summary>The scope's key, made the first time it is asked for. A
        /// key file of another length opens nothing, so a new key takes its
        /// place.</summary>
        private static byte[] KeyOf(DataProtectionScope scope)
        {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData,
                Environment.SpecialFolderOption.Create), "PadForge", "DataProtection");
            string path = Path.Combine(folder, scope == DataProtectionScope.LocalMachine ? "machine.key" : "user.key");
            lock (s_sync)
            {
                if (Stored(path) is { } stored) return stored;
                byte[] key = RandomNumberGenerator.GetBytes(KeySize);
                try
                {
                    Write(folder, path, key);
                    return key;
                }
                catch (IOException) when (Stored(path) is not null)
                {
                    // Another process made the key first: read its key.
                    return Stored(path);
                }
            }
        }

        /// <summary>The key in the file, null when there is no whole
        /// one.</summary>
        private static byte[] Stored(string path) =>
            File.Exists(path) && File.ReadAllBytes(path) is { Length: KeySize } key ? key : null;

        /// <summary>Puts the key in place for good. What it protects is kept
        /// in files that reach the card at once, so the key does as well: the
        /// new file is written to the card before the rename, and the folder
        /// after it. Without that a power cut in the next half minute leaves
        /// an empty file (commit=30 on the root's file system).</summary>
        private static void Write(string folder, string path, byte[] key)
        {
            var options = new FileStreamOptions { Mode = FileMode.Create, Access = FileAccess.Write };
            if (OperatingSystem.IsWindows()) Directory.CreateDirectory(folder);
            else
            {
                Directory.CreateDirectory(folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
                options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
            }
            string whole = path + ".tmp";
            using (var file = new FileStream(whole, options))
            {
                file.Write(key);
                file.Flush(flushToDisk: true);
            }
            // Only a damaged key is overwritten.
            File.Move(whole, path, overwrite: File.Exists(path) && Stored(path) is null);
            if (!OperatingSystem.IsWindows()) SyncFolder(folder);
        }

        // O_RDONLY is 0 and O_CLOEXEC 0x80000 on arm64 as elsewhere
        // (include/uapi/asm-generic/fcntl.h 19 and 62).
        private const int O_CLOEXEC = 0x80000;

        [DllImport("libc")]
        private static extern int open(string path, int flags);

        [DllImport("libc")]
        private static extern int fsync(int fd);

        [DllImport("libc")]
        private static extern int close(int fd);

        /// <summary>Writes the folder's entries to the card, so that the
        /// rename outlasts a power cut. The key is whole and in use by then,
        /// so a folder that cannot be synced is let be.</summary>
        private static void SyncFolder(string folder)
        {
            int fd = open(folder, O_CLOEXEC);
            if (fd < 0) return;
            _ = fsync(fd);
            _ = close(fd);
        }
    }
}
