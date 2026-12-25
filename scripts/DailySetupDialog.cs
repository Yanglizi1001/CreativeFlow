using System;
using System.Drawing;
using System.IO;
using System.Threading.Tasks;
using System.Windows.Forms;

internal sealed class DailySetupDialog : Form
{
    private readonly TextBox location = new TextBox();
    private readonly Button browse = new Button();
    private readonly Button next = new Button();
    private readonly Button cancel = new Button();
    private readonly Label heading = new Label();
    private readonly Label instruction = new Label();
    private readonly Label status = new Label();
    private readonly ProgressBar progress = new ProgressBar();
    private readonly CheckBox launch = new CheckBox();
    private bool busy;
    private string installedPath;

    internal string InstalledPath { get { return installedPath; } }
    internal bool LaunchRequested { get { return launch.Checked; } }

    internal DailySetupDialog(string title, string initialPath, Func<string, string> validate,
        Action<string> extract, Action<string> register)
    {
        Text = title + "安装向导";
        Font = SystemFonts.MessageBoxFont;
        AutoScaleMode = AutoScaleMode.Font;
        StartPosition = FormStartPosition.CenterScreen;
        FormBorderStyle = FormBorderStyle.FixedDialog;
        MinimizeBox = MaximizeBox = false;
        ClientSize = new Size(560, 248);

        heading.Text = "选择安装位置";
        heading.Font = new Font(Font.FontFamily, 14, FontStyle.Bold);
        heading.SetBounds(22, 16, 516, 28);
        instruction.Text = "安装为当前 Windows 用户使用。您可以使用默认路径，或选择一个新的空文件夹。";
        instruction.SetBounds(22, 52, 516, 34);
        var label = new Label { Text = "目标文件夹" };
        label.SetBounds(22, 94, 516, 20);
        location.AccessibleName = "目标文件夹";
        location.Text = initialPath;
        location.SetBounds(22, 116, 412, 26);
        browse.Text = "浏览…";
        browse.SetBounds(446, 113, 92, 28);
        status.SetBounds(22, 154, 516, 44);
        progress.Style = ProgressBarStyle.Marquee;
        progress.SetBounds(22, 118, 516, 18);
        progress.Visible = false;
        launch.Text = "完成后启动创作流";
        launch.SetBounds(22, 154, 516, 28);
        launch.Visible = false;
        next.Text = "安装";
        next.SetBounds(342, 202, 92, 29);
        cancel.Text = "取消";
        cancel.SetBounds(446, 202, 92, 29);
        cancel.DialogResult = DialogResult.Cancel;
        Controls.AddRange(new Control[] { heading, instruction, label, location, browse, status, progress, launch, next, cancel });
        AcceptButton = next;
        CancelButton = cancel;

        browse.Click += (sender, args) => BrowseFolder();
        next.Click += async (sender, args) =>
        {
            if (installedPath != null) { DialogResult = DialogResult.OK; return; }
            try
            {
                string target = validate(location.Text);
                busy = true;
                next.Enabled = cancel.Enabled = location.Enabled = browse.Enabled = false;
                label.Visible = location.Visible = browse.Visible = false;
                heading.Text = "正在安装";
                instruction.Text = target;
                progress.Visible = true;
                status.Text = "正在复制程序文件，请稍候。";
                await Task.Run(() => extract(target));
                register(target);
                installedPath = target;
                heading.Text = "安装完成";
                instruction.Text = target;
                status.Text = "";
                launch.Visible = true;
                next.Text = "完成";
                cancel.Visible = false;
            }
            catch (Exception error)
            {
                heading.Text = "选择安装位置";
                instruction.Text = "请选择目标文件夹，然后重试。";
                status.Text = error.Message;
                label.Visible = location.Visible = browse.Visible = true;
                cancel.Enabled = location.Enabled = browse.Enabled = true;
            }
            finally
            {
                progress.Visible = false;
                next.Enabled = true;
                busy = false;
            }
        };
        FormClosing += (sender, args) => { if (busy) args.Cancel = true; };
    }

    private void BrowseFolder()
    {
        using (var picker = new FolderBrowserDialog {
            Description = "请选择创作流的安装文件夹。也可以新建文件夹。",
            ShowNewFolderButton = true
        })
        {
            if (Directory.Exists(location.Text)) picker.SelectedPath = location.Text;
            if (picker.ShowDialog(this) == DialogResult.OK) location.Text = picker.SelectedPath;
        }
    }
}
