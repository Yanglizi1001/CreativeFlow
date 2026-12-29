param(
    [Parameter(Mandatory)][string]$Installer,
    [Parameter(Mandatory)][string]$MakeNsis,
    [Parameter(Mandatory)][string]$WorkRoot,
    [Parameter(Mandatory)][string]$Report
)
$ErrorActionPreference='Stop'
$installerPath=(Resolve-Path -LiteralPath $Installer).Path
$compiler=(Resolve-Path -LiteralPath $MakeNsis).Path
$work=(Resolve-Path -LiteralPath $WorkRoot).Path
$fixture=Join-Path $work ('WizardTest-'+[Guid]::NewGuid().ToString('N').Substring(0,8))
New-Item -Path $fixture -ItemType Directory | Out-Null
New-Item -Path $Report -ItemType Directory -Force | Out-Null
$log=Join-Path $Report 'Windows向导实测.txt'
$label='创作流CreativeFlow'

Add-Type @'
using System;
using System.Text;
using System.Runtime.InteropServices;
public static class BetaWizard {
  private delegate bool EachChild(IntPtr h, IntPtr parameter);
  [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr parent, EachChild callback, IntPtr parameter);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr FindWindowEx(IntPtr parent, IntPtr child, string className, string text);
  [DllImport("user32.dll")] public static extern bool IsWindowEnabled(IntPtr window);
  [DllImport("user32.dll")] public static extern IntPtr GetDlgItem(IntPtr parent, int id);
  [DllImport("user32.dll")] public static extern IntPtr GetLastActivePopup(IntPtr parent);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, IntPtr lParam);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, string value);
  [DllImport("user32.dll", CharSet=CharSet.Unicode)] private static extern IntPtr SendMessage(IntPtr window, uint message, IntPtr wParam, StringBuilder value);
  public static string Text(IntPtr window) {
    var text=new StringBuilder(1024);
    SendMessage(window, 0xD, (IntPtr)text.Capacity, text);
    return text.ToString();
  }
  public static IntPtr Find(IntPtr window, string text) {
    IntPtr result=IntPtr.Zero;
    EnumChildWindows(window, (child, unused) => {
      if (Text(child)!=text) return true;
      result=child;
      return false;
    }, IntPtr.Zero);
    return result;
  }
}
'@

function Wait-State([scriptblock]$probe,[string]$label,[int]$seconds=18){
    $end=[DateTime]::UtcNow.AddSeconds($seconds)
    while([DateTime]::UtcNow -lt $end){
        $value=& $probe
        if($value){return $value}
        Start-Sleep -Milliseconds 120
    }
    throw "Timed out waiting for $label"
}
function Main-Window($process){
    $process.Refresh()
    if($process.HasExited){throw "Wizard exited with $($process.ExitCode)"}
    if($process.MainWindowHandle -ne [IntPtr]::Zero){$process.MainWindowHandle}
}
function Click([IntPtr]$window,[int]$id){
    $child=[BetaWizard]::GetDlgItem($window,$id)
    if($child -eq [IntPtr]::Zero -or ![BetaWizard]::PostMessage($window,0x111,[IntPtr]$id,$child)){
        throw "Cannot invoke wizard button $id"
    }
}
function Wait-Next([IntPtr]$window,[string]$description){
    Wait-State {
        $next=[BetaWizard]::GetDlgItem($window,1)
        $next -ne [IntPtr]::Zero -and [BetaWizard]::IsWindowEnabled($next)
    } $description | Out-Null
}
function Select-InstallDirectory([IntPtr]$window,[string]$path){
    Wait-Next $window 'welcome continue button'
    Click $window 1
    $edit=Wait-State {
        $inner=[BetaWizard]::FindWindowEx($window,[IntPtr]::Zero,'#32770',$null)
        while($inner -ne [IntPtr]::Zero){
            $pathBox=[BetaWizard]::GetDlgItem($inner,1019)
            $browse=[BetaWizard]::GetDlgItem($inner,1001)
            if($pathBox -ne [IntPtr]::Zero -and $browse -ne [IntPtr]::Zero -and
                [BetaWizard]::IsWindowEnabled($pathBox) -and [BetaWizard]::IsWindowEnabled($browse)){
                $pathBox
                break
            }
            $inner=[BetaWizard]::FindWindowEx($window,$inner,'#32770',$null)
        }
    } 'editable directory and Browse button'
    [void][BetaWizard]::SendMessage($edit,0xC,[IntPtr]::Zero,$path)
    if([BetaWizard]::Text($edit) -ne $path){throw 'Directory field rejected the path'}
}
function Log([string]$message){$message | Tee-Object -FilePath $log -Append}
function Write-Fixture([string]$path,[string]$text){
    New-Item -ItemType Directory -Path ([IO.Path]::GetDirectoryName($path)) -Force | Out-Null
    [IO.File]::WriteAllText($path,$text)
}

# Inspect the actual deliverable without writing to the user's installed copy.
$real=Start-Process -FilePath $installerPath -PassThru
try{
    $window=Wait-State { Main-Window $real } 'final installer welcome'
    if([BetaWizard]::Text($window) -notlike "*$label*"){throw 'Unexpected product name in final installer'}
    Select-InstallDirectory $window (Join-Path $fixture '创作流 自定义位置')
    Click $window 2
    $cancel=Wait-State {
        $real.Refresh()
        if($real.HasExited){ return 'closed' }
        $popup=[BetaWizard]::GetLastActivePopup($window)
        if($popup -ne [IntPtr]::Zero -and $popup -ne $window -and
            [BetaWizard]::GetDlgItem($popup,6) -ne [IntPtr]::Zero){$popup}
    } 'final installer cancellation'
    if($cancel -ne 'closed'){Click $cancel 6}
    if(!$real.WaitForExit(8000)){throw 'Final wizard did not cancel'}
    Log 'PASS 正式安装包显示创作流CreativeFlow，目录页可输入中文与空格路径并提供浏览按钮，取消未安装。'
}finally{
    if(!$real.HasExited){Stop-Process -InputObject $real}
}

# Compile the same wizard with a unique registration and known folders beneath the fixture.
$qaVersion='0.8.0-beta.qa-'+[Guid]::NewGuid().ToString('N').Substring(0,8)
$key="HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\CreativeFlowDaily-$qaVersion"
if(Test-Path -LiteralPath $key){throw 'Test registration already exists'}
$production=Join-Path $PSScriptRoot '../scripts'
$qaSource=Join-Path $fixture 'FixturePackage.cs'
$fields=@{ LocalApplicationData='Local'; ApplicationData='Roaming'; DesktopDirectory='Desktop'; Programs='Programs' }
$source=Get-Content -Raw -Encoding UTF8 -LiteralPath (Join-Path $production 'DailyPackage.cs')
foreach($field in $fields.Keys){
    $token="Environment.GetFolderPath(Environment.SpecialFolder.$field)"
    if(!$source.Contains($token)){throw "Cannot isolate $field"}
    $source=$source.Replace($token,('Path.Combine(DailyBuild.TestRoot,"'+$fields[$field]+'")'))
}
$source | Set-Content -Encoding UTF8 -LiteralPath $qaSource
$qaBuild=Join-Path $fixture 'FixtureBuild.cs'
@"
internal static class DailyBuild {
    internal const string Version = "$qaVersion";
    internal const string Title = "$label";
    internal const string TestRoot = @"$fixture";
}
"@ | Set-Content -Encoding UTF8 -LiteralPath $qaBuild
$csc=Join-Path $env:windir 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$helper=Join-Path $fixture 'Daily.exe'
$compilation=@($qaSource,(Resolve-Path -LiteralPath (Join-Path $production 'DailyUninstall.cs')).Path,
    (Resolve-Path -LiteralPath (Join-Path $production 'DailyInstallLocation.cs')).Path,$qaBuild)
& $csc /nologo /target:winexe /platform:x64 /define:HELPER '/r:System.IO.Compression.dll' '/r:System.Windows.Forms.dll' '/r:System.Drawing.dll' '/r:Microsoft.CSharp.dll' "/out:$helper" @compilation
if($LASTEXITCODE -ne 0){throw 'Fixture helper did not compile'}
$payload=Join-Path $fixture 'Payload'
Write-Fixture (Join-Path $payload '创作流.exe') 'isolated placeholder program'
Write-Fixture (Join-Path $payload 'resources/app.asar') 'current payload'
Add-Type -AssemblyName System.IO.Compression.FileSystem
[IO.Compression.ZipFile]::CreateFromDirectory($payload,(Join-Path $fixture 'app.zip'))
$icon=(Resolve-Path -LiteralPath (Join-Path $production '../electron/assets/app.ico')).Path
$installerSource=(Resolve-Path -LiteralPath (Join-Path $production 'DailyInstaller.nsi')).Path
& $compiler /V1 /INPUTCHARSET UTF8 "/DBUILD_ROOT=$fixture" "/DAPP_TITLE=$label" "/DAPP_VERSION=$qaVersion" /DAPP_BUILD_VERSION=0.8.0.0 "/DAPP_ICON=$icon" $installerSource
if($LASTEXITCODE -ne 0){throw 'Fixture installer did not compile'}

$qaInstaller=Join-Path $fixture "CreativeFlow-Setup-$qaVersion-x64.exe"
$target=Join-Path $fixture '创作流 自定义位置'
$uninstaller=Join-Path $target 'Uninstall.exe'
$localProfile=Join-Path $fixture 'Roaming/创作流日程开发版'
$portable=Join-Path $fixture "Local/CreativeFlowDailyPortable/$qaVersion"
$shortcuts=@('Desktop','Programs' | ForEach-Object { Join-Path $fixture "$_/$label.lnk" })
$program=Join-Path $target 'resources/app.asar'

function Run-FixtureInstall([bool]$interactive){
    if(!$interactive){
        $run=Start-Process -FilePath $qaInstaller -ArgumentList "/S /D=$target" -WindowStyle Hidden -PassThru
        try {
            if(!$run.WaitForExit(30000) -or $run.ExitCode){throw 'Fixture silent installer did not complete'}
        }finally{if(!$run.HasExited){Stop-Process -InputObject $run}}
        return
    }
    $run=Start-Process -FilePath $qaInstaller -PassThru
    try {
        $window=Wait-State { Main-Window $run } 'fixture welcome'
        Select-InstallDirectory $window $target
        Click $window 1
        Wait-State { (Test-Path -LiteralPath $key) -and (Test-Path -LiteralPath $uninstaller) } 'fixture installation' 30 | Out-Null
        Wait-Next $window 'fixture install finish'
        Click $window 1
        if(!$run.WaitForExit(8000) -or $run.ExitCode){throw 'Fixture installer did not finish'}
    }finally{if(!$run.HasExited){Stop-Process -InputObject $run}}
}
function Run-FixtureUninstall([bool]$keep){
    $registration=Get-ItemProperty -LiteralPath $key
    if($registration.InstallLocation -ne $target -or $registration.DisplayVersion -ne $qaVersion){
        throw 'Refusing to run an uninstaller outside the test registration'
    }
    $testUninstaller=Join-Path $fixture ('Uninstall-Test-'+[Guid]::NewGuid().ToString('N')+'.exe')
    Copy-Item -LiteralPath $uninstaller -Destination $testUninstaller
    $run=Start-Process -FilePath $testUninstaller -ArgumentList "_?=$target" -PassThru
    try {
        $window=Wait-State { Main-Window $run } 'fixture uninstall welcome'
        Click $window 1
        $check=Wait-State {
            $control=[BetaWizard]::Find($window,'保留本地项目、日程和应用设置')
            if($control -ne [IntPtr]::Zero){$control}
        } 'fixture uninstall checkbox'
        if([BetaWizard]::SendMessage($check,0xF0,[IntPtr]::Zero,[IntPtr]::Zero).ToInt64() -ne 1){
            throw 'Expected keep-data default'
        }
        if(!$keep){[void][BetaWizard]::SendMessage($check,0xF1,[IntPtr]::Zero,[IntPtr]::Zero)}
        Click $window 1
        if(!$keep){
            $confirm=Wait-State {
                $popup=[BetaWizard]::GetLastActivePopup($window)
                if($popup -ne $window -and $popup -ne [IntPtr]::Zero -and
                    [BetaWizard]::Find($popup,'确定永久删除本机的创作流资料、应用设置和缓存？此操作无法撤销。') -ne [IntPtr]::Zero){$popup}
            } 'fixture clean-uninstall confirmation'
            Click $confirm 6
        }
        Wait-State { !(Test-Path -LiteralPath $key) } 'fixture registration removal' 30 | Out-Null
        Wait-Next $window 'fixture uninstall finish'
        Click $window 1
        if(!$run.WaitForExit(8000) -or $run.ExitCode){throw 'Fixture uninstall did not finish'}
    }finally{if(!$run.HasExited){Stop-Process -InputObject $run}}
    if((Test-Path -LiteralPath $program) -or (Test-Path -LiteralPath $uninstaller) -or
        @($shortcuts | Where-Object {Test-Path -LiteralPath $_}).Count){
        throw 'Fixture uninstall left program or shortcut files'
    }
}

Run-FixtureInstall $true
$registered=Get-ItemProperty -LiteralPath $key
if($registered.InstallLocation -ne $target -or $registered.DisplayName -ne $label -or $registered.UninstallString -ne ('"'+$uninstaller+'"')){
    throw 'Incorrect fixture installation location, display name or uninstall entry'
}
$shell=New-Object -ComObject WScript.Shell
foreach($shortcut in $shortcuts){
    if(!(Test-Path -LiteralPath $shortcut)){throw 'Missing fixture shortcut'}
    if($shell.CreateShortcut($shortcut).TargetPath -ne (Join-Path $target 'Daily.exe')){throw 'Wrong fixture shortcut target'}
}
Log 'PASS 隔离向导实际安装到自定义位置，卸载登记与两处快捷方式均正确。'

$projects=Join-Path $localProfile 'Local Storage/leveldb/fixture.txt'
$cache=Join-Path $localProfile 'Cache/data'
$exported=Join-Path $fixture 'External/导出备份.json'
$insideExport=Join-Path $target '独立导出.txt'
foreach($sample in @($projects,$cache,$exported,$insideExport)){Write-Fixture $sample 'isolated sample'}
Write-Fixture (Join-Path $portable '.daily-package') $qaVersion
Write-Fixture (Join-Path $portable 'cache.txt') 'portable cache'
Write-Fixture $program 'old payload'
Run-FixtureInstall $false
if([IO.File]::ReadAllText($program) -ne 'current payload' -or !(Test-Path -LiteralPath $insideExport)){
    throw 'Same-version upgrade did not replace the payload or overwrote the export'
}
Log 'PASS 使用同一安装目录升级，旧载荷被替换，独立导出文件保留。'
Run-FixtureUninstall $true
foreach($sample in @($projects,$cache,$exported,$insideExport)){
    if(!(Test-Path -LiteralPath $sample)){throw 'Keep uninstall deleted fixture data'}
}
Log 'PASS 标准卸载默认勾选保留，移除程序、快捷方式和登记，保留项目及缓存。'

$cleanTarget=Join-Path $fixture '创作流 清理验证位置'
$target=$cleanTarget
$program=Join-Path $target 'resources/app.asar'
$uninstaller=Join-Path $target 'Uninstall.exe'
Run-FixtureInstall $false
Run-FixtureUninstall $false
if((Test-Path -LiteralPath $target) -or (Test-Path -LiteralPath $localProfile) -or
   (Test-Path -LiteralPath $portable) -or !(Test-Path -LiteralPath $exported)){
    throw 'Clean uninstall did not clean application directories, or touched the exported backup'
}
Log 'PASS 标准卸载取消勾选并确认后清理程序、应用资料与缓存，独立备份保留。'
