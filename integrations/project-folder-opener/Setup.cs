using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;
using System.Windows.Forms;
using Microsoft.Win32;

namespace Maya.ProjectFolders
{
    public sealed class SetupException : Exception
    {
        public readonly string TranslationKey;
        public SetupException(string key) : base(key) { TranslationKey = key; }
    }

    public sealed class ProtocolRegistration
    {
        public bool Exists;
        public string Description;
        public string Owner;
        public string Command;
        public bool IsUrl;
    }

    public interface ISetupProtocol
    {
        ProtocolRegistration Read();
        void Write(ProtocolRegistration registration);
    }

    public sealed class WindowsSetupProtocol : ISetupProtocol
    {
        private readonly string keyPath;
        public WindowsSetupProtocol(string path) { keyPath = path; }
        public ProtocolRegistration Read()
        {
            using (RegistryKey key = Registry.CurrentUser.OpenSubKey(keyPath))
            {
                if (key == null) return new ProtocolRegistration();
                using (RegistryKey command = key.OpenSubKey("shell\\open\\command"))
                    return new ProtocolRegistration {
                        Exists = true, Description = key.GetValue("") as string,
                        Owner = key.GetValue("MayaOwner") as string,
                        IsUrl = key.GetValue("URL Protocol") != null,
                        Command = command == null ? null : command.GetValue("") as string
                    };
            }
        }
        public void Write(ProtocolRegistration value)
        {
            if (!value.Exists) { Registry.CurrentUser.DeleteSubKeyTree(keyPath, false); return; }
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(keyPath))
            {
                Set(key, "", value.Description);
                Set(key, "MayaOwner", value.Owner);
                Set(key, "URL Protocol", value.IsUrl ? "" : null);
                using (RegistryKey command = key.CreateSubKey("shell\\open\\command")) Set(command, "", value.Command);
            }
        }
        private static void Set(RegistryKey key, string name, string value)
        {
            if (value == null) key.DeleteValue(name, false);
            else key.SetValue(name, value, RegistryValueKind.String);
        }
    }

    public static class SetupPayload
    {
        public static readonly string[] Files = { "Maya.ProjectFolderOpener.exe", "folders.tsv", "Uninstall.ps1", "checksums.json" };
        public static Dictionary<string, byte[]> Read(Assembly assembly)
        {
            var result = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            foreach (string name in Files)
            {
                using (Stream stream = assembly.GetManifestResourceStream("MayaPayload." + name))
                using (var memory = new MemoryStream())
                {
                    if (stream == null || stream.Length > 2 * 1024 * 1024) throw new SetupException("payloadError");
                    stream.CopyTo(memory);
                    result.Add(name, memory.ToArray());
                }
            }
            Validate(result);
            return result;
        }
        public static void Validate(Dictionary<string, byte[]> files)
        {
            if (files.Count != Files.Length) throw new SetupException("payloadError");
            using (SHA256 hash = SHA256.Create())
            {
                foreach (string name in Files)
                {
                    byte[] bytes;
                    if (!files.TryGetValue(name, out bytes) || bytes == null ||
                        BitConverter.ToString(hash.ComputeHash(bytes)).Replace("-", "") != SetupPayloadHashes.Get(name))
                        throw new SetupException("payloadError");
                }
            }
        }
    }

    public static class SetupCore
    {
        public const string Owner = "MAYA.ProjectFolderOpener.v1";
        public const string ProtocolKey = "Software\\Classes\\maya-project-folder";
        public static string Command(string root) { return "\"" + Path.Combine(root, "Maya.ProjectFolderOpener.exe") + "\" \"%1\""; }

        public static void Install(Dictionary<string, byte[]> payload, string root, ISetupProtocol protocol)
        {
            SetupPayload.Validate(payload);
            root = Path.GetFullPath(root);
            ProtocolRegistration previous = protocol.Read();
            if (previous.Exists && (previous.Owner != Owner || previous.Command != Command(root)))
                throw new SetupException("conflict");
            string parent = Path.GetDirectoryName(root);
            CheckDirectory(parent);
            CheckDirectory(root);
            var backup = new Dictionary<string, byte[]>(StringComparer.Ordinal);
            foreach (string name in SetupPayload.Files)
            {
                string file = Path.Combine(root, name);
                if (File.Exists(file) && (File.GetAttributes(file) & FileAttributes.ReparsePoint) != 0)
                    throw new SetupException("unsafeLocation");
                backup[name] = File.Exists(file) ? File.ReadAllBytes(file) : null;
            }
            if (!previous.Exists && backup["Maya.ProjectFolderOpener.exe"] != null)
                throw new SetupException("conflict");

            bool directoryExisted = Directory.Exists(root);
            bool protocolTouched = false;
            var written = new List<string>();
            try
            {
                Directory.CreateDirectory(root);
                foreach (string name in SetupPayload.Files)
                {
                    written.Add(name);
                    File.WriteAllBytes(Path.Combine(root, name), payload[name]);
                }
                // Reuse the same path and order validation as the actual opener.
                FolderOpener.ReadManifest(Path.Combine(root, "folders.tsv"));
                protocolTouched = true;
                protocol.Write(new ProtocolRegistration { Exists = true, Description = "URL:MAYA Project Folder", Owner = Owner, IsUrl = true, Command = Command(root) });
                ProtocolRegistration installed = protocol.Read();
                if (!installed.Exists || !installed.IsUrl || installed.Owner != Owner || installed.Command != Command(root))
                    throw new IOException("registration_verification_failed");
            }
            catch
            {
                // Roll back only this install's known files and owned registry values.
                if (protocolTouched) { try { protocol.Write(previous); } catch { } }
                foreach (string name in written)
                {
                    try {
                        string file = Path.Combine(root, name);
                        if (backup[name] == null) File.Delete(file);
                        else File.WriteAllBytes(file, backup[name]);
                    } catch { }
                }
                if (!directoryExisted) { try { Directory.Delete(root, false); } catch { } }
                throw;
            }
        }
        private static void CheckDirectory(string path)
        {
            if (Directory.Exists(path) && (File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                throw new SetupException("unsafeLocation");
        }
    }

    public static class SetupProgram
    {
        [STAThread]
        public static int Main(string[] args)
        {
            if (args.Length != 0) return 2;
            Application.EnableVisualStyles();
            string language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            string result = "success";
            int exitCode = 0;
            try
            {
                string root = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "MAYA", "ProjectFolderOpener");
                SetupCore.Install(SetupPayload.Read(Assembly.GetExecutingAssembly()), root, new WindowsSetupProtocol(SetupCore.ProtocolKey));
            }
            catch (SetupException error) { result = error.TranslationKey; exitCode = 1; }
            catch (UnauthorizedAccessException) { result = "accessError"; exitCode = 1; }
            catch (IOException) { result = "writeError"; exitCode = 1; }
            catch (Exception) { result = "error"; exitCode = 1; }
            MessageBoxOptions options = language == "he" ? MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign : (MessageBoxOptions)0;
            MessageBox.Show(NativeMessages.Get("projectFolder.setup." + result, language), "MAYA Folder Opener",
                MessageBoxButtons.OK, exitCode == 0 ? MessageBoxIcon.Information : MessageBoxIcon.Error, MessageBoxDefaultButton.Button1, options);
            return exitCode;
        }
    }
}
