using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace Maya.ProjectFolders
{
    public static class FolderOpener
    {
        private static readonly Regex Request = new Regex(
            @"\Amaya-project-folder://(open|copy)/([0-9]{7})\?lang=(he|en|el)\z",
            RegexOptions.CultureInvariant);
        private static readonly Regex OrderPrefix = new Regex(@"\A([0-9]{7})(?=\s|[-–—]|$)", RegexOptions.CultureInvariant);
        private static readonly Regex ShellNamespace = new Regex(@"\.\{[0-9a-f-]{36}\}", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant);

        [DllImport("shell32.dll", CharSet = CharSet.Unicode, SetLastError = true)]
        private static extern IntPtr ShellExecute(IntPtr window, string operation, string file, string parameters, string directory, int show);

        public static bool TryRequest(string value, out string order, out string language)
        {
            string action;
            return TryRequest(value, out order, out language, out action);
        }

        public static bool TryRequest(string value, out string order, out string language, out string action)
        {
            order = null;
            language = "en";
            action = null;
            if (value == null || value.Length > 128) return false;
            Match match = Request.Match(value);
            if (!match.Success) return false;
            action = match.Groups[1].Value;
            order = match.Groups[2].Value;
            language = match.Groups[3].Value;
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

        public static List<string> ReadRoots(string file)
        {
            if (new FileInfo(file).Length > 16384) throw new InvalidDataException("manifest_too_large");
            string[] lines = File.ReadAllLines(file, new UTF8Encoding(false, true));
            if (lines.Length < 2 || lines.Length > 5 || lines[0] != "MAYA-FOLDER-ROOTS/2")
                throw new InvalidDataException("invalid_manifest");
            var roots = new List<string>();
            for (int i = 1; i < lines.Length; i++)
            {
                if (!lines[i].StartsWith("ROOT\t", StringComparison.Ordinal)) throw new InvalidDataException("invalid_manifest");
                string root = ValidatePath(lines[i].Substring(5));
                if (!root.StartsWith(@"\\", StringComparison.Ordinal) || root.TrimStart('\\').Split('\\').Length < 3)
                    throw new InvalidDataException("unc_project_root_required");
                foreach (string previous in roots)
                    if (Within(root, previous) || Within(previous, root)) throw new InvalidDataException("overlapping_roots");
                roots.Add(root);
            }
            return roots;
        }

        private static bool Within(string path, string root)
        {
            return String.Equals(path, root, StringComparison.OrdinalIgnoreCase) || path.StartsWith(root + "\\", StringComparison.OrdinalIgnoreCase);
        }

        private static void CheckDirectory(string path)
        {
            // Reject redirection at every ancestor, not just at the final folder.
            for (string current = path; current != null; current = Path.GetDirectoryName(current))
            {
                if ((File.GetAttributes(current) & FileAttributes.ReparsePoint) != 0) throw new IOException("reparse_point");
                if (String.Equals(current, Path.GetPathRoot(current), StringComparison.OrdinalIgnoreCase)) break;
            }
        }

        public static string ResolveFolder(IEnumerable<string> roots, string order)
        {
            if (!Regex.IsMatch(order ?? "", @"\A[0-9]{7}\z")) throw new InvalidDataException("invalid_order");
            string found = null;
            int visited = 0;
            foreach (string value in roots)
            {
                string root = ValidatePath(value);
                CheckDirectory(root);
                var pending = new Queue<KeyValuePair<string, int>>();
                pending.Enqueue(new KeyValuePair<string, int>(root, 0));
                while (pending.Count > 0)
                {
                    var item = pending.Dequeue();
                    foreach (string candidate in Directory.EnumerateDirectories(item.Key))
                    {
                        if (++visited > 20000) throw new IOException("scan_limit");
                        string path = ValidatePath(candidate);
                        if (!Within(path, root)) throw new InvalidDataException("outside_root");
                        Match prefix = OrderPrefix.Match(Path.GetFileName(path));
                        if ((File.GetAttributes(path) & FileAttributes.ReparsePoint) != 0)
                        {
                            if (prefix.Success && prefix.Groups[1].Value == order) throw new IOException("reparse_point");
                            continue;
                        }
                        if (prefix.Success)
                        {
                            if (prefix.Groups[1].Value != order) continue;
                            if (found != null && !String.Equals(found, path, StringComparison.OrdinalIgnoreCase))
                                throw new FolderLookupException("ambiguous");
                            found = path;
                            // Order folders are leaves: never scan project contents.
                        }
                        // Project hierarchy: root / customer / optional group / order.
                        // Do not descend into document trees or unrelated deep folders.
                        else if (item.Value < 2)
                            pending.Enqueue(new KeyValuePair<string, int>(path, item.Value + 1));
                    }
                }
            }
            if (found == null) throw new FolderLookupException("unknownOrder");
            CheckDirectory(found);
            return found;
        }

        [STAThread]
        public static int Main(string[] args)
        {
            string order = null;
            string action = null;
            string language = CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
            if (args.Length != 1 || !TryRequest(args[0], out order, out language, out action))
            {
                Show("invalidRequest", language, order);
                return 2;
            }
            try
            {
                var roots = ReadRoots(Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "folders.tsv"));
                string path;
                try
                {
                    var lookup = Task.Factory.StartNew(() => ResolveFolder(roots, order));
                    if (!lookup.Wait(30000)) { Show("unavailable", language, order); return 4; }
                    path = lookup.Result;
                }
                catch (AggregateException error)
                {
                    var lookupError = error.GetBaseException() as FolderLookupException;
                    Show(lookupError == null ? "unavailable" : lookupError.Message, language, order);
                    return 4;
                }
                if (action == "copy")
                {
                    try { Clipboard.SetDataObject(path, true, 3, 100); Show("copied", language, order); return 0; }
                    catch (ExternalException) { Show("copyError", language, order); return 7; }
                }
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

    public sealed class FolderLookupException : Exception
    {
        public FolderLookupException(string key) : base(key) { }
    }
}
