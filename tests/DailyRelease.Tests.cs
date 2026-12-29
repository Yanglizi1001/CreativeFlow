using System;
using System.IO;
using System.Reflection;
using System.Security.Cryptography;

internal static class TestDailyRelease
{
    private const string Version = "0.8.0-beta";
    private static string Root;
    private static MethodInfo Extract;
    private static MethodInfo Remove;
    private static string Launcher;
    private static string Payload;

    private static string At(params string[] parts)
    {
        return Path.Combine(Root, Path.Combine(parts));
    }

    private static void Write(string path, string text)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        File.WriteAllText(path, text);
    }

    private static void Assert(bool condition, string label)
    {
        if (!condition) throw new Exception(label);
        Console.WriteLine("PASS " + label);
    }

    private static void PrepareOldInstall(string directory)
    {
        Write(Path.Combine(directory, ".daily-package"), Version);
        Write(Path.Combine(directory, "创作流.exe"), "old program");
        Write(Path.Combine(directory, "Daily.exe"), "old launcher");
        Write(Path.Combine(directory, "Uninstall.exe"), "old wizard");
        Write(Path.Combine(directory, "resources", "app.asar"), "old beta payload");
        Write(Path.Combine(directory, "obsolete", "old-file.txt"), "old bundled file");
        File.WriteAllLines(Path.Combine(directory, "files.txt"),
            new[] {"resources/app.asar", "obsolete/old-file.txt", "创作流.exe"});
    }

    private static void Install(string target)
    {
        using (var payload = File.OpenRead(Payload))
            Extract.Invoke(null, new object[] {target, payload, Launcher});
    }

    private static string Digest(string path)
    {
        using (var sha = SHA256.Create())
        using (var file = File.OpenRead(path))
            return Convert.ToBase64String(sha.ComputeHash(file));
    }

    private static int Main(string[] args)
    {
        Root = Path.GetFullPath(args[0]);
        Launcher = args[1];
        Payload = args[2];
        var preview = Path.GetFullPath(args[3]);
        var helper = Assembly.LoadFrom(Launcher);
        var privateStatic = BindingFlags.NonPublic | BindingFlags.Static;
        Extract = helper.GetType("DailyPackage", true).GetMethod("Extract", privateStatic);
        Remove = helper.GetType("DailyUninstall", true).GetMethod("RemoveFiles", privateStatic);

        string install = At("安装 样例");
        string profile = At("Profile");
        string portable = At("CreativeFlowDailyPortable", Version);
        string userExport = Path.Combine(install, "独立导出.txt");
        string media = At("External", "original.txt");
        string cache = Path.Combine(profile, "Code Cache", "data");
        string localWork = Path.Combine(profile, "Local Storage", "work");
        string settings = Path.Combine(profile, "desktop-preferences.json");
        string sync = Path.Combine(profile, "collaboration-cache-v1.sqlite");
        PrepareOldInstall(install);
        foreach (string sample in new[] {userExport, media, cache, localWork, settings, sync}) Write(sample, "isolated sample");
        string oldFile = Path.Combine(install, "resources", "app.asar");
        string locked = Path.Combine(install, "obsolete", "old-file.txt");
        using (var handle = File.Open(locked, FileMode.Open, FileAccess.Read, FileShare.Read))
        {
            try { Install(install); throw new Exception("Accepted a locked installed file"); }
            catch (TargetInvocationException error)
            {
                Assert(error.InnerException is IOException && File.ReadAllText(oldFile) == "old beta payload"
                    && File.ReadAllText(locked) == "old bundled file" && File.Exists(userExport), "locked-file rollback preserves old installation and standalone exports");
            }
        }
        Install(install);
        int count = 0;
        foreach (string name in File.ReadLines(Path.Combine(install, "files.txt")))
        {
            if (Digest(Path.Combine(install, name)) != Digest(Path.Combine(preview, name)))
                throw new Exception("Installed file differs from desktop build: " + name);
            count++;
        }
        Assert(count == Directory.GetFiles(preview, "*", SearchOption.AllDirectories).Length, "same-version upgrade matches all " + count + " self-tested Windows files");
        Assert(!Directory.Exists(Path.GetDirectoryName(locked)) && File.Exists(userExport)
            && File.Exists(localWork), "upgrade removes obsolete managed files and preserves exported and profile data");

        PrepareOldInstall(portable);
        Write(Path.Combine(portable, "cache.txt"), "legacy unzip cache");
        File.SetAttributes(cache, FileAttributes.ReadOnly);
        Remove.Invoke(null, new object[] {install, profile, portable, Version, true, true});
        Assert(!File.Exists(oldFile) && !File.Exists(Path.Combine(install, "Uninstall.exe"))
            && File.Exists(localWork) && File.Exists(cache) && File.Exists(sync) && File.Exists(settings)
            && File.Exists(userExport) && Directory.Exists(portable), "keep removes program files and preserves app data, cache, portable data and exports");

        PrepareOldInstall(install);
        Remove.Invoke(null, new object[] {install, profile, portable, Version, false, true});
        Assert(!Directory.Exists(profile) && !Directory.Exists(portable) && !Directory.Exists(Path.GetDirectoryName(portable))
            && Directory.GetFileSystemEntries(install).Length == 1 && File.Exists(userExport) && File.Exists(media), "clean removes application data, settings, read-only caches, portable cache and program files; external originals and exports survive");
        PrepareOldInstall(install);
        File.Delete(Path.Combine(install, ".daily-package"));
        Write(localWork, "ownership check");
        try { Remove.Invoke(null, new object[] {install, profile, portable, Version, false, true}); throw new Exception("Accepted missing ownership marker"); }
        catch (TargetInvocationException error)
        {
            Assert(error.InnerException is IOException && File.Exists(localWork), "missing install marker blocks cleanup before data changes");
        }
        return 0;
    }
}
