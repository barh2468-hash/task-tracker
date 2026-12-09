using System;
using System.IO;
using System.Text;
using Maya.ProjectFolders;

public static class FolderOpenerTests
{
    private static int checks;
    private static void Check(bool condition, string label)
    {
        checks++;
        if (!condition) throw new Exception(label);
    }
    private static void Reject(Action action, string label)
    {
        bool rejected = false;
        try { action(); } catch (InvalidDataException) { rejected = true; }
        Check(rejected, label);
    }
    public static int Main(string[] args)
    {
        string number, language;
        Check(FolderOpener.TryRequest("maya-project-folder://open/2260969?lang=he", out number, out language) && number == "2260969" && language == "he", "Valid request");
        foreach (string invalid in new string[] {
            "file:///X:/folder", "https://example.com/", "maya-project-folder://open/22609690?lang=he",
            "maya-project-folder://open/226096?lang=he", "maya-project-folder://open/2260969?lang=he&path=C:/Windows",
            "maya-project-folder://open/2260969?lang=he#fragment", "maya-project-folder://open/2260969?lang=he\n",
            "maya-project-folder://open/2260969?lang=he\" --evil", "maya-project-folder://open/2260969?lang=de",
            "maya-project-folder://open/%32%32%36%30%39%36%39?lang=he", "maya-project-folder://open/../2260969?lang=he"
        }) Check(!FolderOpener.TryRequest(invalid, out number, out language), invalid);
        foreach (string invalid in new string[] {
            "C:\\Windows\\..\\folder", "X:\\root\\a:b", "X:\\root\\a\"b", "X:\\root\\a\nb", "X:\\root\\a.",
            "X:\\root\\a ", "X:\\root\\a?b", "X:\\root\\a*b", "\\\\?\\C:\\Windows", "\\\\.\\C:\\Windows",
            "X:\\root\\a.{20D04FE0-3AEA-1069-A2D8-08002B30309D}", "relative\\folder", "shell:Downloads"
        }) Reject(() => FolderOpener.ValidatePath(invalid), invalid);
        string file = Path.Combine(args[0], "test-manifest.tsv");
        string header = "MAYA-FOLDER-LINKS/1\nROOT\tX:\\עבודות בפועל\\שוטף קטנים\n";
        string row = "2260969\tX:\\עבודות בפועל\\שוטף קטנים\\2260969 - עברית & 50%, O'Name\n";
        File.WriteAllText(file, header + row, new UTF8Encoding(false));
        var folders = FolderOpener.ReadManifest(file);
        Check(folders.Count == 1 && folders["2260969"].EndsWith("2260969 - עברית & 50%, O'Name", StringComparison.Ordinal), "Names remain unchanged");
        File.WriteAllText(file, header + row + row, new UTF8Encoding(false));
        Reject(() => FolderOpener.ReadManifest(file), "Duplicates rejected");
        File.WriteAllText(file, header + "2260969\tC:\\Windows\\2260969 - outside\n", new UTF8Encoding(false));
        Reject(() => FolderOpener.ReadManifest(file), "Outside configured root rejected");
        File.WriteAllText(file, header + "2260969\tX:\\עבודות בפועל\\שוטף קטנים\\22609690 - partial\n", new UTF8Encoding(false));
        Reject(() => FolderOpener.ReadManifest(file), "Prefix mismatch rejected");
        File.WriteAllText(file, header + row, new UTF8Encoding(false));
        string uncHeader = "MAYA-FOLDER-LINKS/1\nROOT\t\\\\server\\share\\projects\n";
        string uncRow = "2260969\t\\\\server\\share\\projects\\2260969 - Hebrew & Greek\n";
        File.WriteAllText(file, uncHeader + uncRow, new UTF8Encoding(false));
        Check(FolderOpener.ReadManifest(file)["2260969"] == @"\\server\share\projects\2260969 - Hebrew & Greek", "UNC folder opening does not depend on a mapped drive letter");
        foreach (var pair in FolderOpener.ReadManifest(Path.Combine(args[1], "folders.tsv")))
            Check(pair.Key.Length == 7 && FolderOpener.ValidatePath(pair.Value) == pair.Value, "Approved drive-independent package manifest");
        Console.WriteLine("Verified " + checks + " checks: protocol parsing, command injection rejection, traversal rejection, restricted root, exact order numbers and approved directory manifest.");
        return 0;
    }
}
