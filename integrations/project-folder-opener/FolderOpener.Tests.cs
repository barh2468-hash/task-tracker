using System;
using System.IO;
using System.Text;
using Maya.ProjectFolders;

public static class FolderOpenerTests
{
    private static int checks;
    private static void Check(bool condition, string label) { checks++; if (!condition) throw new Exception(label); }
    private static void Reject(Action action, string label)
    {
        bool rejected = false;
        try { action(); } catch (InvalidDataException) { rejected = true; }
        Check(rejected, label);
    }
    private static void LookupError(Action action, string key)
    {
        string actual = null;
        try { action(); } catch (FolderLookupException error) { actual = error.Message; }
        Check(actual == key, "Lookup result: " + key);
    }
    public static int Main(string[] args)
    {
        string number, language, action;
        foreach (string operation in new[] { "open", "copy" })
            foreach (string lang in new[] { "he", "en", "el" })
                Check(FolderOpener.TryRequest("maya-project-folder://" + operation + "/2260969?lang=" + lang, out number, out language, out action) && number == "2260969" && language == lang && action == operation, "Exact action and language");
        foreach (string invalid in new[] {
            "file:///X:/folder", "https://example.com/", "maya-project-folder://open/22609690?lang=he",
            "maya-project-folder://open/226096?lang=he", "maya-project-folder://open/2260969?lang=he&path=C:/Windows",
            "maya-project-folder://open/2260969?lang=he#fragment", "maya-project-folder://open/2260969?lang=he\n",
            "maya-project-folder://open/2260969?lang=he\" --evil", "maya-project-folder://open/2260969?lang=de",
            "maya-project-folder://open/%32%32%36%30%39%36%39?lang=he", "maya-project-folder://open/../2260969?lang=he",
            "maya-project-folder://delete/2260969?lang=he", "maya-project-folder://copy/2260969?lang=he&execute=cmd"
        }) Check(!FolderOpener.TryRequest(invalid, out number, out language, out action), "Rejected request");
        foreach (string invalid in new[] {
            "C:\\Windows\\..\\folder", "X:\\root\\a:b", "X:\\root\\a\"b", "X:\\root\\a\nb", "X:\\root\\a.",
            "X:\\root\\a ", "X:\\root\\a?b", "X:\\root\\a*b", "\\\\?\\C:\\Windows", "\\\\.\\C:\\Windows",
            "X:\\root\\a.{20D04FE0-3AEA-1069-A2D8-08002B30309D}", "relative\\folder", "shell:Downloads"
        }) Reject(() => FolderOpener.ValidatePath(invalid), "Rejected path");
        string file = Path.Combine(args[0], "test-roots.tsv");
        foreach (string invalid in new[] {
            "MAYA-FOLDER-LINKS/1\nROOT\tX:\\old\n", "MAYA-FOLDER-ROOTS/2\nROOT\tX:\\projects\n",
            "MAYA-FOLDER-ROOTS/2\nROOT\t\\\\server\\share\n", "MAYA-FOLDER-ROOTS/2\nROOT\t\\\\server\\share\\..\\root\n",
            "MAYA-FOLDER-ROOTS/2\nROOT\t\\\\server\\share\\projects\nROOT\t\\\\SERVER\\share\\PROJECTS\n",
            "MAYA-FOLDER-ROOTS/2\nROOT\t\\\\server\\share\\projects\nROOT\t\\\\server\\share\\projects\\nested\n"
        }) { File.WriteAllText(file, invalid, new UTF8Encoding(false)); Reject(() => FolderOpener.ReadRoots(file), "Rejected configuration"); }
        File.WriteAllText(file, "MAYA-FOLDER-ROOTS/2\nROOT\t\\\\server\\share\\small\nROOT\t\\\\server\\share\\ongoing\n", new UTF8Encoding(false));
        Check(FolderOpener.ReadRoots(file).Count == 2, "Two independent UNC roots");
        Check(FolderOpener.ReadRoots(Path.Combine(args[1], "folders.tsv")).Count == 2, "Packaged root configuration");

        string fixture = Path.Combine(args[0], "discovery-" + Guid.NewGuid().ToString("N"));
        string small = Path.Combine(fixture, "small");
        string ongoing = Path.Combine(fixture, "ongoing");
        Directory.CreateDirectory(small); Directory.CreateDirectory(ongoing);
        string[] roots = { small, ongoing };
        LookupError(() => FolderOpener.ResolveFolder(roots, "2260969"), "unknownOrder");
        string future = Path.Combine(small, "2260969 - עברית & 50%, O'Name");
        Directory.CreateDirectory(future);
        Check(FolderOpener.ResolveFolder(roots, "2260969") == future, "New folder found without rebuilding or a per-order manifest");
        string renamed = Path.Combine(small, "2260969 - Renamed");
        Directory.Move(future, renamed);
        Check(FolderOpener.ResolveFolder(roots, "2260969") == renamed, "Renamed folder found on next click");
        Directory.CreateDirectory(Path.Combine(small, "22609690 - partial"));
        Check(FolderOpener.ResolveFolder(roots, "2260969") == renamed, "No partial number match");
        string nested = Path.Combine(ongoing, "customer", "year", "2260772 - Ongoing");
        Directory.CreateDirectory(nested);
        Check(FolderOpener.ResolveFolder(roots, "2260772") == nested, "Customer-grouped ongoing project found");
        Directory.CreateDirectory(Path.Combine(renamed, "2260772 - Not another project"));
        Check(FolderOpener.ResolveFolder(roots, "2260772") == nested, "Project contents are not scanned");
        Directory.CreateDirectory(Path.Combine(ongoing, "other customer", "2260969 - duplicate"));
        LookupError(() => FolderOpener.ResolveFolder(roots, "2260969"), "ambiguous");
        Reject(() => FolderOpener.ResolveFolder(roots, "../2260969"), "No unsafe search expression");
        bool unavailable = false;
        try { FolderOpener.ResolveFolder(new[] { small, Path.Combine(fixture, "missing") }, "2260969"); }
        catch (IOException) { unavailable = true; }
        Check(unavailable, "Unavailable roots do not silently produce an uncertain match");
        Console.WriteLine("Verified " + checks + " native checks: exact protocol, private UNC roots, automatic discovery, new and renamed projects, nested ongoing projects, duplicate detection and path safety.");
        return 0;
    }
}
