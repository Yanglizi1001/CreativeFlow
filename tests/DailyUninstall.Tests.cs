using System;
using System.IO;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class DailyUninstallTests
{
    private const string Version = "0.8.0-local.11";

    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
        Console.WriteLine("PASS " + message);
    }

    private static void Write(string path, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, text);
    }

    private static void MakePackage(string directory)
    {
        Write(Path.Combine(directory, ".daily-package"), Version);
        Write(Path.Combine(directory, "Daily.exe"), "launcher");
        Write(Path.Combine(directory, "resources", "app.asar"), "payload");
        Write(Path.Combine(directory, "extra-cache"), "stale");
    }

    [STAThread]
    private static int Main(string[] args)
    {
        var root = Path.GetFullPath(args[0]);
        var app = Path.Combine(root, "CreativeFlowDaily", "Installed Daily");
        var shortcut = Path.Combine(app, "创作流.exe");
        var profile = Path.Combine(root, "Profile");
        var cache = Path.Combine(profile, "Cache", "data");
        var projects = Path.Combine(profile, "Local Storage", "project");
        var portable = Path.Combine(root, "CreativeFlowDailyPortable", "Portable");
        var export = Path.Combine(root, "Exported", "backup.json");
        Write(cache, "cache");
        Write(projects, "project");
        Write(export, "export");
        MakePackage(app);
        MakePackage(portable);

        Application.EnableVisualStyles();
        using (var dialog = new DailyUninstallDialog("创作流"))
        {
            Check(dialog.KeepData, "dialog defaults to keeping data");
            var checkbox = dialog.Controls.OfType<CheckBox>().Single();
            checkbox.Checked = false;
            Check(!dialog.KeepData && dialog.Controls.OfType<Button>().Any(b => b.Text == "清理并卸载"),
                "unchecking offers clean uninstall");
            Check(((Button)dialog.CancelButton).DialogResult == DialogResult.Cancel, "cancel is available");
        }

        DailyUninstall.RemoveFiles(app, profile, portable, Version, true);
        Check(!Directory.Exists(app) && File.ReadAllText(projects) == "project" &&
            File.Exists(cache) && Directory.Exists(portable), "keep removes the installed tree and preserves profile and portable cache");

        MakePackage(app);
        File.SetAttributes(cache, FileAttributes.ReadOnly);
        DailyUninstall.RemoveFiles(app, profile, portable, Version, false);
        Check(!Directory.Exists(app) && !Directory.Exists(profile) && !Directory.Exists(portable) &&
            File.ReadAllText(export) == "export", "clean removes installed tree, profile, read-only cache and portable extraction; retains export");
        Check(!Directory.Exists(Path.GetDirectoryName(app)) && !Directory.Exists(Path.GetDirectoryName(portable)),
            "clean removes empty package parent directories");

        MakePackage(app);
        var outside = Path.Combine(root, "Outside");
        var outsideFile = Path.Combine(outside, "untouched");
        Write(outsideFile, "external");
        try
        {
            DailyUninstall.RemoveFiles(app, Path.Combine(root, "LinkedProfile"), portable, Version, false);
            throw new Exception("expected refusal for a junction root");
        }
        catch (IOException) { }
        Check(Directory.Exists(app) && File.ReadAllText(outsideFile) == "external", "refuses linked root before changing any data");
        DailyUninstall.RemoveFiles(app, Path.Combine(root, "ProfileWithLink"), portable, Version, false);
        Check(!Directory.Exists(Path.Combine(root, "ProfileWithLink")) && File.Exists(outsideFile),
            "removes nested junction without following its target");

        MakePackage(app);
        File.Delete(Path.Combine(app, ".daily-package"));
        Write(projects, "do not touch");
        try
        {
            DailyUninstall.RemoveFiles(app, profile, portable, Version, false);
            throw new Exception("expected refusal for missing installation marker");
        }
        catch (IOException) { }
        Check(File.ReadAllText(projects) == "do not touch", "missing ownership marker blocks profile deletion");

        string registry = @"Software\CreativeFlowUninstallTest-" + Guid.NewGuid().ToString("N");
        const string runPath = @"Software\Microsoft\Windows\CurrentVersion\Run";
        const string approvedPath = @"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
        try
        {
            using (var testRegistry = Registry.CurrentUser.CreateSubKey(registry))
            using (var run = testRegistry.CreateSubKey(runPath))
            using (var approved = testRegistry.CreateSubKey(approvedPath))
            {
                run.SetValue("CreativeFlow", "\"C:\\Other\\创作流.exe\" --startup");
                DailyUninstall.RemoveStartup(testRegistry, app, portable, false);
                Check(run.GetValue("CreativeFlow") != null, "leaves startup registered to another version");
                run.SetValue("CreativeFlow", "\"" + shortcut + "\" --startup");
                approved.SetValue("CreativeFlow", new byte[] { 2, 0 });
                DailyUninstall.RemoveStartup(testRegistry, app, portable, true);
                Check(run.GetValue("CreativeFlow") == null && approved.GetValue("CreativeFlow") == null,
                    "removes matching startup entry and approval");
            }
        }
        finally { Registry.CurrentUser.DeleteSubKeyTree(registry, false); }

        string worker = Path.Combine(root, "temp-worker.exe");
        Write(worker, "disposable");
        DailyUninstall.ScheduleWorkerCleanup(worker);
        return 0;
    }
}
