using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Text;
using System.Threading;
using Microsoft.Win32;
class DailyPackage {
 const string Title=DailyBuild.Title, Version=DailyBuild.Version;
 const string Reg=@"Software\Microsoft\Windows\CurrentVersion\Uninstall\CreativeFlowDaily-" + Version;
 static string Local=Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
 static string Desktop=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),Title+".lnk");
 static string StartMenu=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),Title+".lnk");
 static string Self=Assembly.GetExecutingAssembly().Location;
 static string Portable=Path.Combine(Local,"CreativeFlowDailyPortable",Version);
 static string Profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),"创作流日程开发版");
 static bool Ask(string msg){return MessageBox.Show(msg,Title,MessageBoxButtons.YesNo,MessageBoxIcon.Question)==DialogResult.Yes;}
 static void Run(string root){
    var child=Process.Start(new ProcessStartInfo(Path.Combine(root,"创作流.exe")){WorkingDirectory=root,UseShellExecute=false});
    if(child.WaitForExit(6000)&&child.ExitCode!=0) {
      var msg="桌面程序退出，代码 0x"+child.ExitCode.ToString("X8")+"。\n是否在默认浏览器打开离线界面？\n离线数据单独保存，不支持桌面或公司协作功能。";
      if(Ask(msg))Process.Start(new ProcessStartInfo(Path.Combine(root,"Offline","index.html")){UseShellExecute=true});
    }
 }
#if HELPER
 static string RegisteredInstallation(){
    string target=DailyInstallLocation.Registered(Registry.CurrentUser,Reg);
    if(target==null)throw new IOException("找不到此版本的安装记录。");
    DailyUninstall.VerifyOwnership(target,Version);
    return target;
 }
 static string LauncherInstallation(){
    string target=RegisteredInstallation();
    if(!DailyInstallLocation.SamePath(Self,Path.Combine(target,"Daily.exe")))
      throw new IOException("请从 Windows 的已安装应用列表或桌面快捷方式打开此版本。");
    return target;
 }
 static void RemoveInstall(bool keepData,string expectedTarget){
    WithInstallerLock(()=>{
      string target=RegisteredInstallation();
      if(!DailyInstallLocation.SamePath(target,DailyInstallLocation.Normalize(expectedTarget)))
        throw new IOException("此版本的安装位置已经更改。");
      if(Self.StartsWith(target+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
        throw new IOException("请从 Windows 的已安装应用列表打开卸载程序。");
      DailyUninstall.RequireClosed(target,!keepData);
      DailyUninstall.RemoveFiles(target,Profile,Portable,Version,keepData,true);
      DailyUninstall.RemoveStartup(Registry.CurrentUser,target,Portable,keepData);
      File.Delete(Desktop);
      File.Delete(StartMenu);
      Registry.CurrentUser.DeleteSubKeyTree(Reg,false);
    });
 }
#endif
 static void Extract(string target,Stream payload,string launcher){
    DailyUninstall.EnsureRegularPath(target);
    if(Directory.Exists(target)&&Directory.GetFileSystemEntries(target).Length!=0){
      DailyUninstall.VerifyOwnership(target,Version);
      if(File.Exists(Path.Combine(target,"创作流.exe"))){
        if(launcher!=null)CopyInstallTools(target,launcher,true);
        return;
      }
      throw new IOException("安装文件不完整，请选择一个新的空文件夹。");
    }
    string stage=Path.Combine(Path.GetDirectoryName(target),".cf-"+Guid.NewGuid().ToString("N"));
    Directory.CreateDirectory(stage);
    try {
    using(var zip=new ZipArchive(payload,ZipArchiveMode.Read,true,Encoding.UTF8))
    using(var list=new StreamWriter(Path.Combine(stage,"files.txt"),false,Encoding.UTF8)){
      foreach(var file in zip.Entries){
        string path=Path.GetFullPath(Path.Combine(stage,file.FullName));
        if(!path.StartsWith(stage+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))throw new InvalidDataException();
        Directory.CreateDirectory(Path.GetDirectoryName(path));
        if(file.Name.Length==0)continue;
        using(var src=file.Open())using(var dest=File.Create(path)){src.CopyTo(dest);}
        if(new FileInfo(path).Length!=file.Length)throw new InvalidDataException(file.Name);
        list.WriteLine(file.FullName);
      }
    }
    if(launcher!=null)CopyInstallTools(stage,launcher,false);
    File.WriteAllText(Path.Combine(stage,".daily-package"),Version);
    DailyUninstall.EnsureRegularPath(target);
    if(Directory.Exists(target))Directory.Delete(target);
    Directory.Move(stage,target);
    } finally {
      if(Directory.Exists(stage)){
        DailyUninstall.EnsureRegularPath(stage);
        DailyUninstall.DeleteEntry(stage);
      }
    }
 }
 static void CopyInstallTools(string target,string launcher,bool repair){
    CopyInstallTool(target,launcher,"Daily.exe",repair);
    CopyInstallTool(target,Path.Combine(Path.GetDirectoryName(launcher),"Uninstall.exe"),"Uninstall.exe",repair);
 }
 static void CopyInstallTool(string target,string source,string name,bool repair){
    string installed=Path.Combine(target,name);
    DailyUninstall.EnsureRegularPath(installed);
    if(!repair||!File.Exists(installed)){File.Copy(source,installed);return;}
    string staged=Path.Combine(target,".launcher-"+Guid.NewGuid().ToString("N")+".tmp");
    File.Copy(source,staged);
    try{File.Replace(staged,installed,null);}
    finally{File.Delete(staged);}
 }
#if HELPER
 static void WithInstallerLock(Action action){
    using(var gate=new Mutex(false,@"Local\CreativeFlowDaily-"+Version)){
      bool held;
      try {held=gate.WaitOne(0);} catch(AbandonedMutexException){held=true;}
      if(!held)throw new IOException("此版本的安装或卸载正在进行。");
      try{action();}finally{gate.ReleaseMutex();}
    }
 }
 static string ValidateTarget(string input){
    return DailyInstallLocation.Validate(input,DailyInstallLocation.Registered(Registry.CurrentUser,Reg),Profile,Portable,Version);
 }
 static void RegisterInstallation(string target){
    string launcher=Path.Combine(target,"Daily.exe");
    using(var reg=Registry.CurrentUser.CreateSubKey(Reg)){
      reg.SetValue("DisplayName",Title);reg.SetValue("DisplayVersion",Version);
      reg.SetValue("InstallLocation",target);reg.SetValue("DisplayIcon",launcher);
      reg.SetValue("UninstallString","\""+Path.Combine(target,"Uninstall.exe")+"\"");
    }
    dynamic shell=Activator.CreateInstance(Type.GetTypeFromProgID("WScript.Shell"));
    foreach(string shortcut in new[]{Desktop,StartMenu}){
      Directory.CreateDirectory(Path.GetDirectoryName(shortcut));
      dynamic link=shell.CreateShortcut(shortcut);
      link.TargetPath=launcher;
      link.WorkingDirectory=target;
      link.IconLocation=launcher+",0";
      link.Save();
    }
 }
 static void InstallPackage(string path){
    WithInstallerLock(()=>{
      string target=ValidateTarget(path);
      using(var payload=File.OpenRead(Path.Combine(Path.GetDirectoryName(Self),"app.zip")))
        Extract(target,payload,Self);
      RegisterInstallation(target);
    });
 }
#endif
 [STAThread] static int Main(string[] args){
   bool check=args.Length==1&&args[0]=="--verify-package";
   try{
#if HELPER
    if(args.Length==2&&args[0]=="--validate-install"){ValidateTarget(args[1]);return 0;}
    if(args.Length==2&&args[0]=="--install-package"){InstallPackage(args[1]);return 0;}
    if(args.Length==3&&args[0]=="--wizard-remove"&&(args[1]=="keep"||args[1]=="clean")){
      RemoveInstall(args[1]=="keep",args[2]);return 0;
    }
    Run(LauncherInstallation());
#else
    string folder=check?
      Path.Combine(Path.GetDirectoryName(Self),"check-"+Path.GetFileNameWithoutExtension(Self)):Portable;
    using(var payload=Assembly.GetExecutingAssembly().GetManifestResourceStream("app.zip")){
       Extract(folder,payload,null);
    }
    if(!check)Run(Portable);
#endif
    return 0;
   }catch(Exception ex){
     if(check)File.WriteAllText(Self+".error.txt",ex.ToString());
     else MessageBox.Show(ex.Message,Title,MessageBoxButtons.OK,MessageBoxIcon.Error);
     return 1;
   }
 }
}
