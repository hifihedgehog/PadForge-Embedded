// Windows' data protection API (DPAPI), at the box's edge. PadForge keeps the
// web controller code encrypted for this machine (WebControllerAccess.cs
// 131-156), the tunnel key for this user (TunnelClient.cs 105-118) and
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

        /// <summary>The scope's key, made the first time it is asked for.</summary>
        private static byte[] KeyOf(DataProtectionScope scope)
        {
            string folder = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData,
                Environment.SpecialFolderOption.Create), "PadForge", "DataProtection");
            string path = Path.Combine(folder, scope == DataProtectionScope.LocalMachine ? "machine.key" : "user.key");
            lock (s_sync)
            {
                if (!File.Exists(path))
                {
                    var options = new FileStreamOptions { Mode = FileMode.CreateNew, Access = FileAccess.Write };
                    if (OperatingSystem.IsWindows()) Directory.CreateDirectory(folder);
                    else
                    {
                        Directory.CreateDirectory(folder, UnixFileMode.UserRead | UnixFileMode.UserWrite | UnixFileMode.UserExecute);
                        options.UnixCreateMode = UnixFileMode.UserRead | UnixFileMode.UserWrite;
                    }
                    byte[] key = RandomNumberGenerator.GetBytes(KeySize);
                    try
                    {
                        using var file = new FileStream(path, options);
                        file.Write(key);
                        return key;
                    }
                    catch (IOException) when (File.Exists(path))
                    {
                        // Another process made the key first: read its key.
                    }
                }
                byte[] stored = File.ReadAllBytes(path);
                if (stored.Length != KeySize)
                    throw new CryptographicException("The box's data protection key is damaged.");
                return stored;
            }
        }
    }
}
