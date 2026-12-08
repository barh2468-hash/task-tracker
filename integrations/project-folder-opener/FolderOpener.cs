using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Windows.Forms;

namespace Maya.ProjectFolders
{
    public static class FolderOpener
    {
        private static readonly Regex Request = new Regex(
            @"\Amaya-project-folder://open/([0-9]{7})\?lang=(he|en|el)\z",
            RegexOptions.CultureInvariant);
        private static readonly Regex OrderPrefix = new Regex(@"\A([0-9]{7})(?=\s|[-–—]|$)", RegexOptions.CultureInvariant);
        private static readonly Regex ShellNamespace = new Regex(@"\.\{[0-9a-f-]{36}\}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr ShellExecute(IntPtr window, string operation, string file, string parameters, string directory, int show);

        public static bool TryRequest(string value, out string order, out string language)
        {
            order = null;
            language = "en";
            if (value == null || value.Length > 128) return false;
            Match match = Request.Match(value);
            if (!match.Success) return false;
            order = match.Groups[1].Value;
            language = match.Groups[2].Value;
            return true;
        }

        public static string ValidatePath(string value)
        {
            if (String.IsNullOrEmpty(value) || value.Length > 32767 || value != value.Trim() ||
                value.IndexOfAny(new char[] { '/', '"', '<', '>', '|', '?', '*' }) >= 0 || ShellNamespace.IsMatch(value))
                throw new InvalidDataException("invalid_path");
            foreach (char c in value) if (Char.IsControl(c)) throw new InvalidDataException("invalid_path");
            bool drive = Regex.IsMatch(value, @"\A[a-zA-Z]:\\");
            bool unc = Regex.IsMatch(value, @"\A\\\\[a-zA-Z0-9._-]+\\[^\\]+");
            if (!drive && !unc) throw new InvalidDataException("invalid_path");
            if (value.StartsWith(@"\\?\", StringComparison.Ordinal) || value.StartsWith(@"\\.\", StringComparison.Ordinal))
                throw new InvalidDataException("device_path");
            string remaining = drive ? value.Substring(3) : value.Substring(2);
            foreach (string part in remaining.Split('\\'))
                if (part.Length == 0 || part == "." || part == ".." || part.EndsWith(".", StringComparison.Ordinal) ||
                    part.EndsWith(" ", StringComparison.Ordinal) || part.Contains(":")) throw new InvalidDataException("invalid_segment");
            return Path.GetFullPath(value);
        }

        public static Dictionary<string, string> ReadManifest(string file)
        {
            if (new FileInfo(file).Length > 2 * 1024 * 1024) throw new InvalidDataException("manifest_too_large");
            string[] lines = File.ReadAllLines(file, new UTF8Encoding(false, true));
            if (lines.Length < 3 || lines.Length > 10002 || lines[0] != "MAYA-FOLDER-LINKS/1" || !lines[1].StartsWith("ROOT\t", StringComparison.Ordinal))
                throw new InvalidDataException("invalid_manifest");
            string root = ValidatePath(lines[1].Substring(5));
            var folders = new Dictionary<string, string>(StringComparer.Ordinal);
            for (int i = 2; i < lines.Length; i++)
            {
                string[] entry = lines[i].Split('\t');
                if (entry.Length != 2 || !Regex.IsMatch(entry[0], @"\A[0-9]{7}\z") || folders.ContainsKey(entry[0]))
                    throw new InvalidDataException("ambiguous_manifest");
                string folder = ValidatePath(entry[1]);
                if (!String.Equals(Path.GetDirectoryName(folder), root, StringComparison.OrdinalIgnoreCase) ||
                    OrderPrefix.Match(Path.GetFileName(folder)).Groups[1].Value != entry[0])
                    throw new InvalidDataException("folder_outside_root");
                folders.Add(entry[0], folder);
            }
            return folders;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            string order = null;
            string language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            if (args.Length != 1 || !TryRequest(args[0], out order, out language))
            {
                Show("invalidRequest", language, order);
                return 2;
            }
            try
            {
                var folders = ReadManifest(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "folders.tsv"));
                string path;
                if (!folders.TryGetValue(order, out path)) { Show("unknownOrder", language, order); return 3; }
                if (!Directory.Exists(path)) { Show("unavailable", language, order); return 4; }
                if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0) { Show("unavailable", language, order); return 4; }
                // Pass the validated directory as a native parameter, never as a
                // terminal command, shell expression, executable or URL payload.
                if (ShellExecute(IntPtr.Zero, "open", path, null, null, 1).ToInt64() <= 32)
                {
                    Show("openError", language, order);
                    return 5;
                }
                return 0;
            }
            catch (Exception)
            {
                Show("installError", language, order);
                return 6;
            }
        }

        private static void Show(string key, string language, string order)
        {
            MessageBox.Show(NativeMessages.Get("projectFolder.native." + key, language).Replace("{{number}}", order ?? ""),
                "MAYA Folder Opener", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
    }
}
