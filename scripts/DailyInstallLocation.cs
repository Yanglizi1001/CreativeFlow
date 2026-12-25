using System;
using System.IO;
using System.Text.RegularExpressions;
using Microsoft.Win32;

internal static class DailyInstallLocation
{
    internal static string Normalize(string path)
    {
        path = (path ?? "").Trim();
        if (!Regex.IsMatch(path, @"^[a-zA-Z]:[\\/]"))
            throw new IOException("请输入本机磁盘上的完整文件夹路径。");
        string full = Path.GetFullPath(path).TrimEnd(Path.DirectorySeparatorChar);
        if (full.Length <= 2)
            throw new IOException("请在磁盘下选择或新建一个文件夹。");
        string drive = Path.GetPathRoot(full);
        if (new DriveInfo(drive).DriveType == DriveType.Network)
            throw new IOException("请选择本机磁盘上的文件夹。");
        DailyUninstall.EnsureRegularPath(full);
        return full;
    }

    internal static bool SamePath(string left, string right)
    {
        return String.Equals(left, right, StringComparison.OrdinalIgnoreCase);
    }

    private static bool Contains(string parent, string child)
    {
        return SamePath(parent, child) || child.StartsWith(parent + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase);
    }

    internal static string Registered(RegistryKey user, string key)
    {
        using (var record = user.OpenSubKey(key))
        {
            string value = record == null ? null : record.GetValue("InstallLocation") as string;
            return String.IsNullOrEmpty(value) ? null : Normalize(value);
        }
    }

    internal static string Validate(string path, string registered, string profile, string portable, string version)
    {
        string target = Normalize(path);
        if (registered != null && !SamePath(target, registered))
            throw new IOException("此版本已安装。若要更改安装位置，请先从 Windows 设置卸载此版本。");
        if (Contains(profile, target) || Contains(target, profile) ||
            Contains(portable, target) || Contains(target, portable))
            throw new IOException("请选择独立的程序目录。");
        if (File.Exists(target))
            throw new IOException("该路径指向文件，请选择一个文件夹。");
        if (Directory.Exists(target) && Directory.GetFileSystemEntries(target).Length != 0)
        {
            if (!File.Exists(Path.Combine(target, "Daily.exe")) ||
                !File.Exists(Path.Combine(target, "创作流.exe")) ||
                !File.Exists(Path.Combine(target, "files.txt")))
                throw new IOException("目标文件夹非空，请选择新的空文件夹。");
            DailyUninstall.VerifyOwnership(target, version);
        }
        return target;
    }
}
