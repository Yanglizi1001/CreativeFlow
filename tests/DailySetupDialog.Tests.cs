using System;
using System.IO;
using System.Linq;
using System.Threading.Tasks;
using System.Windows.Forms;

internal static class DailySetupDialogTests
{
    private static void Check(bool condition, string message)
    {
        if (!condition) throw new Exception(message);
        Console.WriteLine("PASS " + message);
    }

    [STAThread]
    private static int Main(string[] args)
    {
        Application.EnableVisualStyles();
        string root = Path.GetFullPath(args[0]);
        string standard = Path.Combine(root, "默认位置");
        string custom = Path.Combine(root, "自选 安装位置");
        string registered = null;
        Exception failed = null;
        using (var dialog = new DailySetupDialog("创作流",
            standard,
            input => DailyInstallLocation.Validate(input, null, Path.Combine(root, "Profile"),
                Path.Combine(root, "Portable"), "0.8.0-local.13"),
            path => { Directory.CreateDirectory(path); File.WriteAllText(Path.Combine(path, "fixture.txt"), "payload"); },
            path => registered = path))
        {
            dialog.Opacity = 0;
            dialog.ShowInTaskbar = false;
            dialog.Shown += async (sender, eventArgs) =>
            {
                try
                {
                    var location = dialog.Controls.OfType<TextBox>().Single();
                    var install = dialog.Controls.OfType<Button>().Single(button => button.Text == "安装");
                    Check(location.Text == standard && !location.ReadOnly &&
                        dialog.Controls.OfType<Button>().Any(button => button.Text == "浏览…" && button.Enabled),
                        "native setup shows an editable default folder and an enabled Browse button");
                    location.Text = Path.GetPathRoot(standard);
                    install.PerformClick();
                    Check(dialog.InstalledPath == null &&
                        dialog.Controls.OfType<Label>().Any(label => label.Text.Contains("磁盘下选择")),
                        "invalid destination stays on the location screen with an explanation");
                    location.Text = custom;
                    install.PerformClick();
                    for (int wait = 0; wait < 50 && dialog.InstalledPath == null; wait++) await Task.Delay(100);
                    Check(dialog.InstalledPath == custom && registered == custom &&
                        File.Exists(Path.Combine(custom, "fixture.txt")) && install.Text == "完成",
                        "the validated custom folder is passed to extraction and registration before Finish");
                    install.PerformClick();
                }
                catch (Exception error) { failed = error; dialog.Close(); }
            };
            var result = dialog.ShowDialog();
            if (failed != null) { Console.Error.WriteLine(failed); return 1; }
            Check(result == DialogResult.OK && !dialog.LaunchRequested, "Finish exits without starting the app by default");
        }
        return 0;
    }
}
