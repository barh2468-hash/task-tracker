using System;
using System.Collections.Generic;
using System.IO;
using System.Reflection;
using Microsoft.Win32;
using Maya.ProjectFolders;

public sealed class MemorySetupProtocol : ISetupProtocol
{
    public ProtocolRegistration Value = new ProtocolRegistration();
    public bool FailNextWrite;
    public ProtocolRegistration Read() { return Value; }
    public void Write(ProtocolRegistration value)
    {
        Value = value;
        if (FailNextWrite) { FailNextWrite = false; throw new IOException("test_registration_failure"); }
    }
}

public static class SetupTests
{
    private static int checks;
    private static void Check(bool value, string message) { checks++; if (!value) throw new Exception(message); }
    private static void ExpectFailure(Action action, string message)
    {
        bool failed = false;
        try { action(); } catch (Exception) { failed = true; }
        Check(failed, message);
    }
    public static int Main(string[] args)
    {
        string testRoot = Path.GetFullPath(args[0]);
        if (!Directory.Exists(testRoot)) throw new Exception("Explicit existing test directory required");
        var payload = SetupPayload.Read(Assembly.GetExecutingAssembly());
        Check(payload.Count == 4, "Installer must be self-contained");
        string root = Path.Combine(testRoot, "fresh");
        var protocol = new MemorySetupProtocol();
        SetupCore.Install(payload, root, protocol);
        Check(protocol.Read().Owner == SetupCore.Owner && protocol.Read().IsUrl, "Registration created");
        Check(protocol.Read().Command == SetupCore.Command(root), "Executable and argument are quoted");
        Check(FolderOpener.ReadRoots(Path.Combine(root, "folders.tsv")).Count == 2, "Only the two approved network roots included");
        foreach (string name in SetupPayload.Files) Check(File.Exists(Path.Combine(root, name)), "Installed " + name);
        SetupCore.Install(payload, root, protocol);
        Check(protocol.Read().Command == SetupCore.Command(root), "Reinstall is idempotent");
        File.WriteAllText(Path.Combine(root, "folders.tsv"), "MAYA-FOLDER-LINKS/1\nROOT\tX:\\legacy\n2260969\tX:\\legacy\\2260969 - old\n");
        SetupCore.Install(payload, root, protocol);
        Check(FolderOpener.ReadRoots(Path.Combine(root, "folders.tsv")).Count == 2, "Version 1.2 manifest upgraded to automatic network discovery");

        File.WriteAllText(Path.Combine(root, "keep.txt"), "unrelated file");
        protocol.FailNextWrite = true;
        byte[] before = File.ReadAllBytes(Path.Combine(root, "Maya.ProjectFolderOpener.exe"));
        ExpectFailure(() => SetupCore.Install(payload, root, protocol), "Registration errors are reported");
        Check(Convert.ToBase64String(before) == Convert.ToBase64String(File.ReadAllBytes(Path.Combine(root, "Maya.ProjectFolderOpener.exe"))), "Previous executable restored");
        Check(File.ReadAllText(Path.Combine(root, "keep.txt")) == "unrelated file", "Unrelated files preserved");

        string failedRoot = Path.Combine(testRoot, "failed");
        var failedProtocol = new MemorySetupProtocol { FailNextWrite = true };
        ExpectFailure(() => SetupCore.Install(payload, failedRoot, failedProtocol), "Fresh install failure");
        Check(!Directory.Exists(failedRoot) && !failedProtocol.Read().Exists, "Failed fresh install rolled back");

        string conflictRoot = Path.Combine(testRoot, "conflict");
        var foreign = new MemorySetupProtocol { Value = new ProtocolRegistration { Exists = true, Owner = "another.application", Command = "foreign" } };
        ExpectFailure(() => SetupCore.Install(payload, conflictRoot, foreign), "Foreign handler rejected");
        Check(!Directory.Exists(conflictRoot) && foreign.Read().Command == "foreign", "Foreign handler unchanged");

        var corrupt = new Dictionary<string, byte[]>(payload);
        corrupt["folders.tsv"] = new byte[] { 1, 2, 3 };
        ExpectFailure(() => SetupCore.Install(corrupt, Path.Combine(testRoot, "corrupt"), new MemorySetupProtocol()), "Modified payload rejected");
        Check(!Directory.Exists(Path.Combine(testRoot, "corrupt")), "Corrupt payload writes nothing");

        // Optional actual registry check uses a unique, non-protocol test key.
        // It never changes Software\Classes or the installed application's key.
        if (args.Length > 1 && args[1] == "registry")
        {
            string key = "Software\\MAYA\\FolderOpenerInstallerTests\\" + Guid.NewGuid().ToString("N");
            var windows = new WindowsSetupProtocol(key);
            try
            {
                string windowsRoot = Path.Combine(testRoot, "registry");
                SetupCore.Install(payload, windowsRoot, windows);
                Check(windows.Read().Owner == SetupCore.Owner && windows.Read().Command == SetupCore.Command(windowsRoot), "Actual Windows registry registration");
                SetupCore.Install(payload, windowsRoot, windows);
                Check(windows.Read().IsUrl, "Actual Windows registry reinstall");
            }
            finally { Registry.CurrentUser.DeleteSubKeyTree(key, false); }
        }
        Console.WriteLine("Passed " + checks + " installer checks: embedded payload, fresh installation, reinstall, protocol registration, rollback, conflicts, private manifest and file integrity.");
        return 0;
    }
}
