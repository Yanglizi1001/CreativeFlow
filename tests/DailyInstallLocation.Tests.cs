using System;
using System.IO;
using Microsoft.Win32;

internal static class DailyInstallLocationTests
{
    private const string Version = "0.8.0-local.15";

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
        Console.WriteLine("PASS " + message);
    }

    private static void Reject(Action action, string message)
    {
        try { action(); }
        catch (IOException) { Console.WriteLine("PASS " + message); return; }
        throw new Exception(message);
    }

    private static void Write(string path, string contents)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, contents);
    }

    private static void MakePackage(string root)
    {
        Write(Path.Combine(root, ".daily-package"), Version);
        Write(Path.Combine(root, "创作流.exe"), "desktop app");
        Write(Path.Combine(root, "Daily.exe"), "launcher");
        Write(Path.Combine(root, "Uninstall.exe"), "wizard");
        Write(Path.Combine(root, "resources", "app.asar"), "payload");
        Write(Path.Combine(root, "files.txt"), "创作流.exe\nresources/app.asar\n");
    }

    private static void Main(string[] args)
    {
        string root = Path.GetFullPath(args[0]);
        string custom = Path.Combine(root, "创作软件", "测试 安装");
        string profile = Path.Combine(root, "Profile");
        string portable = Path.Combine(root, "Portable");
        string cache = Path.Combine(profile, "Cache", "entry");
        string existing = Path.Combine(root, "Existing");
        Write(Path.Combine(existing, "personal.txt"), "external");
        Directory.CreateDirectory(custom);
        Func<string, string, string> validate = (input, registered) =>
            DailyInstallLocation.Validate(input, registered, profile, portable, Version);

        Check(validate(custom + "\\", null) == custom, "accepts existing empty Unicode custom folder");
        Reject(() => validate(Path.GetPathRoot(custom), null), "rejects a drive root");
        Reject(() => validate(existing, null), "rejects a non-empty unrelated folder");
        Reject(() => validate(Path.Combine(profile, "App"), null), "keeps the install folder separate from profile data");
        Reject(() => validate(Path.Combine(root, "Linked", "App"), null), "rejects linked install parents");

        string registry = @"Software\CreativeFlowInstallLocationTest-" + Guid.NewGuid().ToString("N");
        try
        {
            using (var key = Registry.CurrentUser.CreateSubKey(registry)) key.SetValue("InstallLocation", custom);
            string registered = DailyInstallLocation.Registered(Registry.CurrentUser, registry);
            Check(registered == custom, "reads the exact custom location from install registration");
            Reject(() => validate(Path.Combine(root, "Another"), registered), "directs relocation through uninstall first");
            MakePackage(custom);
            Check(validate(custom, registered) == custom, "allows repair at the same registered location");
        }
        finally { Registry.CurrentUser.DeleteSubKeyTree(registry, false); }

        Write(cache, "keep");
        var export = Path.Combine(custom, "resources", "导出的备份.json");
        Write(export, "export content");
        DailyUninstall.RemoveFiles(custom, profile, portable, Version, true, true);
        Check(File.ReadAllText(cache) == "keep" && File.ReadAllText(export) == "export content" &&
            !File.Exists(Path.Combine(custom, "创作流.exe")) && !File.Exists(Path.Combine(custom, "Uninstall.exe")) &&
            !File.Exists(Path.Combine(custom, ".daily-package")),
            "keep uninstall removes only installed files at the custom location and keeps data and exports");

        var clean = Path.Combine(root, "另一处", "创作流");
        MakePackage(clean);
        MakePackage(portable);
        var manifest = Path.Combine(clean, "files.txt");
        File.AppendAllText(manifest, "..\\..\\Existing\\personal.txt\n");
        Reject(() => DailyUninstall.RemoveFiles(clean, profile, portable, Version, false, true),
            "invalid manifest blocks clean uninstall before modifying local data");
        Check(File.Exists(cache), "profile retained after the rejected uninstall");
        MakePackage(clean);
        DailyUninstall.RemoveFiles(clean, profile, portable, Version, false, true);
        Check(!Directory.Exists(clean) && !Directory.Exists(profile) && !Directory.Exists(portable) &&
            File.ReadAllText(export) == "export content", "clean uninstall deletes mapped program and app data while preserving independent files");
    }
}
