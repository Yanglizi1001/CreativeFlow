param(
    [Parameter(Mandatory)][string]$BuildRoot,
    [string]$MakeNsis = 'makensis.exe',
    [switch]$IncludePortable
)
$ErrorActionPreference='Stop'
$dir=(Resolve-Path $BuildRoot).Path
$csc="$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe"
$argsCommon=@('/nologo','/target:winexe','/platform:x64','/optimize+',"/win32icon:$PSScriptRoot\..\electron\assets\app.ico",'/r:System.IO.Compression.dll','/r:System.Windows.Forms.dll','/r:System.Drawing.dll','/r:Microsoft.CSharp.dll')
$source="$PSScriptRoot\DailyPackage.cs"
$commonSources=@($source,"$PSScriptRoot\DailyUninstall.cs","$PSScriptRoot\DailyInstallLocation.cs")
$version=(Get-Content -Raw -LiteralPath "$PSScriptRoot\..\package.json" | ConvertFrom-Json).version
if($version -match '^(\d+\.\d+\.\d+)-local\.(\d+)$'){
    $buildVersion="$($Matches[1]).$($Matches[2])"
    $title="创作流 · 日程测试版 $($Matches[2])"
}elseif($version -match '^(\d+\.\d+\.\d+)-beta(?:\.(\d+))?$'){
    $revision=if($Matches[2]){$Matches[2]}else{0}
    $buildVersion="$($Matches[1]).$revision"
    $title='创作流CreativeFlow'
}else{
    throw 'Expected a local or beta package version'
}
$metadata=Join-Path $dir 'DailyBuild.cs'
@"
using System.Reflection;
[assembly:AssemblyTitle("$title")]
[assembly:AssemblyProduct("$title")]
[assembly:AssemblyVersion("$buildVersion")]
internal static class DailyBuild {
    internal const string Version = "$version";
    internal const string Title = "$title";
}
"@ | Set-Content -LiteralPath $metadata -Encoding UTF8
& $csc @argsCommon /define:HELPER "/out:$dir\Daily.exe" @commonSources $metadata
if($LASTEXITCODE){throw 'Could not compile the install and uninstall helper'}
if($IncludePortable){
    & $csc @argsCommon "/resource:$dir\app.zip,app.zip" "/out:$dir\CreativeFlow-Portable-$version-x64.exe" @commonSources $metadata
    if($LASTEXITCODE){throw 'Could not compile the portable bundle'}
}
$icon=(Resolve-Path -LiteralPath "$PSScriptRoot\..\electron\assets\app.ico").Path
$defines=@("/DBUILD_ROOT=$dir","/DAPP_TITLE=$title","/DAPP_VERSION=$version","/DAPP_BUILD_VERSION=$buildVersion","/DAPP_ICON=$icon")
& $MakeNsis /V3 /INPUTCHARSET UTF8 @defines "$PSScriptRoot\DailyInstaller.nsi"
if($LASTEXITCODE){throw 'Could not compile the NSIS installer'}
