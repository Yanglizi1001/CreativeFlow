using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

internal sealed class DailyUninstallDialog : Form
{
    private readonly CheckBox keep = new CheckBox();
    internal bool KeepData { get { return keep.Checked; } }

    internal DailyUninstallDialog(string title)
    {
        Text = title + "卸载";
        Font = SystemFonts.MessageBoxFont;
        AutoScaleMode = AutoScaleMode.Font;
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MinimizeBox = MaximizeBox = false;
        ClientSize = new Size(490, 228);

        var instruction = new Label {
            Location = new Point(20, 18), Size = new Size(450, 42),
            Text = "请先退出创作流及托盘中的程序。卸载会移除本版本的程序、快捷方式和卸载记录。"
        };
        keep.Text = "保留本地创作空间、项目、日程和应用设置";
        keep.Checked = true;
        keep.SetBounds(20, 70, 450, 30);
        var details = new Label { Location = new Point(20, 108), Size = new Size(450, 64) };
        var remove = new Button { Text = "卸载", DialogResult = DialogResult.OK };
        var cancel = new Button { Text = "取消", DialogResult = DialogResult.Cancel };
        remove.SetBounds(276, 182, 92, 30);
        cancel.SetBounds(378, 182, 92, 30);
        Action refresh = () => {
            details.Text = KeepData
                ? "本地资料与配置会保留，重新安装日程测试版后可继续使用。"
                : "将永久删除本机日程测试版的资料、设置、缓存和本版本的免安装解包缓存。手动导出到其他位置的文件及公司服务器数据会保留。";
            remove.Text = KeepData ? "卸载" : "清理并卸载";
        };
        keep.CheckedChanged += (sender, args) => refresh();
        refresh();
        Controls.AddRange(new Control[] { instruction, keep, details, remove, cancel });
        CancelButton = cancel;
        ActiveControl = cancel;
    }
}

internal static class DailyUninstall
{
    internal static void RequireClosed(string installation, bool cleanData)
    {
        var executable = Path.Combine(installation, "创作流.exe");
        foreach (var process in Process.GetProcessesByName("创作流"))
        {
            using (process)
            {
                try
                {
                    if (cleanData || String.Equals(process.MainModule.FileName, executable, StringComparison.OrdinalIgnoreCase))
                        throw new IOException("请先退出创作流（包括托盘及便携版），再重试卸载。");
                }
                catch (InvalidOperationException) { } // The process already exited.
                catch (System.ComponentModel.Win32Exception)
                {
                    if (!process.HasExited) throw new IOException("无法确认创作流已退出，请关闭相关程序后重试。");
                }
            }
        }
    }

    internal static void VerifyOwnership(string root, string version)
    {
        EnsureRegularPath(root);
        string marker = Path.Combine(root, ".daily-package");
        EnsureRegularPath(marker);
        if (!File.Exists(marker) || File.ReadAllText(marker).Trim() != version)
            throw new IOException("找不到此版本的安装标识：" + root);
    }

    internal static void EnsureRegularPath(string path)
    {
        for (string current = Path.GetFullPath(path); current != null; current = Path.GetDirectoryName(current))
        {
            FileAttributes attributes;
            try { attributes = File.GetAttributes(current); }
            catch (FileNotFoundException) { continue; }
            catch (DirectoryNotFoundException) { continue; }
            if ((attributes & FileAttributes.ReparsePoint) != 0)
                throw new IOException("路径含有目录链接，请确认后重试：" + current);
        }
    }

    // Remove links themselves and never enumerate their targets.
    internal static void DeleteEntry(string path)
    {
        var attributes = File.GetAttributes(path);
        if ((attributes & FileAttributes.Directory) != 0)
        {
            if ((attributes & FileAttributes.ReparsePoint) == 0)
                foreach (var child in Directory.EnumerateFileSystemEntries(path)) DeleteEntry(child);
            Directory.Delete(path);
        }
        else
        {
            if ((attributes & (FileAttributes.ReadOnly | FileAttributes.ReparsePoint)) == FileAttributes.ReadOnly)
                File.SetAttributes(path, attributes & ~FileAttributes.ReadOnly);
            File.Delete(path);
        }
    }

    internal static void RemoveFiles(string installation, string profile, string portable, string version,
        bool keepData, bool usePayloadList = false)
    {
        VerifyOwnership(installation, version);
        var installedFiles = usePayloadList ? ReadInstalledFiles(installation) : null;
        if (!keepData)
        {
            EnsureRegularPath(profile);
            EnsureRegularPath(portable);
            if (Directory.Exists(portable)) VerifyOwnership(portable, version);
            if (Directory.Exists(profile)) DeleteEntry(profile);
            if (Directory.Exists(portable)) RemovePackage(portable);
            RemoveEmptyPackageParent(portable, "CreativeFlowDailyPortable");
        }
        if (usePayloadList) RemoveInstalledPackage(installation, installedFiles);
        else RemovePackage(installation);
        if (!usePayloadList) RemoveEmptyPackageParent(installation, "CreativeFlowDaily");
    }

    internal static List<string> ReadInstalledFiles(string root)
    {
        string manifest = Path.Combine(root, "files.txt");
        EnsureRegularPath(manifest);
        var paths = new List<string>();
        foreach (string entry in File.ReadLines(manifest))
        {
            if (Path.IsPathRooted(entry)) throw new IOException("安装文件清单无效。");
            string file = Path.GetFullPath(Path.Combine(root, entry));
            if (!file.StartsWith(root + Path.DirectorySeparatorChar, StringComparison.OrdinalIgnoreCase) ||
                Directory.Exists(file))
                throw new IOException("安装文件清单无效：" + entry);
            EnsureRegularPath(Path.GetDirectoryName(file));
            paths.Add(file);
        }
        return paths;
    }

    private static void RemoveInstalledPackage(string root, List<string> files)
    {
        foreach (string file in files)
            if (File.Exists(file)) DeleteEntry(file);
        RemoveEmptyPayloadDirectories(root, files);
        string wizard = Path.Combine(root, "Uninstall.exe");
        if (File.Exists(wizard)) DeleteEntry(wizard);
        foreach (string name in new[] { "Daily.exe", "files.txt", ".daily-package" })
            DeleteEntry(Path.Combine(root, name));
        if (Directory.GetFileSystemEntries(root).Length == 0) Directory.Delete(root);
    }

    internal static void RemoveEmptyPayloadDirectories(string root, IEnumerable<string> files)
    {
        var directories = new HashSet<string>(StringComparer.OrdinalIgnoreCase);
        foreach (string name in files)
        {
            string file = Path.Combine(root, name);
            for (string dir = Path.GetDirectoryName(file); !String.Equals(dir, root, StringComparison.OrdinalIgnoreCase);
                dir = Path.GetDirectoryName(dir))
                directories.Add(dir);
        }
        var sorted = new List<string>(directories);
        sorted.Sort((left, right) => right.Length.CompareTo(left.Length));
        foreach (string directory in sorted)
            if (Directory.Exists(directory) && Directory.GetFileSystemEntries(directory).Length == 0) Directory.Delete(directory);
    }

    private static void RemoveEmptyPackageParent(string root, string name)
    {
        string parent = Path.GetDirectoryName(root);
        if (String.Equals(Path.GetFileName(parent), name, StringComparison.OrdinalIgnoreCase) &&
            Directory.Exists(parent) && Directory.GetFileSystemEntries(parent).Length == 0)
            Directory.Delete(parent);
    }

    private static void RemovePackage(string root)
    {
        string marker = Path.Combine(root, ".daily-package");
        string launcher = Path.Combine(root, "Daily.exe");
        foreach (var entry in Directory.EnumerateFileSystemEntries(root))
            if (!String.Equals(entry, marker, StringComparison.OrdinalIgnoreCase) &&
                !String.Equals(entry, launcher, StringComparison.OrdinalIgnoreCase)) DeleteEntry(entry);
        if (File.Exists(launcher)) DeleteEntry(launcher);
        DeleteEntry(marker);
        Directory.Delete(root);
    }

    internal static void RemoveStartup(RegistryKey user, string installation, string portable, bool keepData)
    {
        const string valueName = "CreativeFlow";
        using (var run = user.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", true))
        {
            if (run == null) return;
            var command = run.GetValue(valueName) as string;
            if (String.IsNullOrWhiteSpace(command)) return;
            var parts = command.Trim().Split(command.TrimStart().StartsWith("\"") ? '\"' : ' ');
            string executable = command.TrimStart().StartsWith("\"") && parts.Length > 1 ? parts[1] : parts[0];
            if (!String.Equals(executable, Path.Combine(installation, "创作流.exe"), StringComparison.OrdinalIgnoreCase) &&
                (keepData || !String.Equals(executable, Path.Combine(portable, "创作流.exe"), StringComparison.OrdinalIgnoreCase))) return;
            run.DeleteValue(valueName);
            using (var approved = user.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run", true))
                if (approved != null) approved.DeleteValue(valueName, false);
        }
    }

    internal static void ScheduleWorkerCleanup(string worker)
    {
        // The running WinForms executable can only be removed after it exits.
        string script = "$p=Get-Process -Id $env:CF_REMOVE_PID -ErrorAction SilentlyContinue;" +
            "if($p){$p.WaitForExit()};for($i=0;$i -lt 20;$i++){" +
            "try{[IO.File]::Delete($env:CF_REMOVE_WORKER);exit 0}catch{Start-Sleep -Milliseconds 250}};exit 1";
        string powershell = Path.Combine(Environment.SystemDirectory, @"WindowsPowerShell\v1.0\powershell.exe");
        string encoded = Convert.ToBase64String(System.Text.Encoding.Unicode.GetBytes(script));
        var start = new ProcessStartInfo(powershell, "-NoProfile -NonInteractive -EncodedCommand " + encoded) {
            CreateNoWindow = true, UseShellExecute = false
        };
        start.EnvironmentVariables["CF_REMOVE_PID"] = Process.GetCurrentProcess().Id.ToString();
        start.EnvironmentVariables["CF_REMOVE_WORKER"] = worker;
        Process.Start(start).Dispose();
    }

    internal static void WaitForLauncher(int processId)
    {
        for (int attempt = 0; attempt < 50; ++attempt)
        {
            try
            {
                using (var process = Process.GetProcessById(processId))
                    if (process.WaitForExit(100)) return;
            }
            catch (ArgumentException) { return; }
            Thread.Sleep(25);
        }
        throw new IOException("卸载启动器尚未退出，请重试。");
    }
}
