Unicode true
RequestExecutionLevel user
SetCompressor lzma

!include "MUI2.nsh"
!include "x64.nsh"
!include "nsDialogs.nsh"

Name "${APP_TITLE}"
OutFile "${BUILD_ROOT}\CreativeFlow-Setup-${APP_VERSION}-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\CreativeFlowDaily\${APP_VERSION}"

VIProductVersion "${APP_BUILD_VERSION}"
VIAddVersionKey /LANG=2052 "ProductName" "${APP_TITLE}"
VIAddVersionKey /LANG=2052 "FileDescription" "${APP_TITLE}安装程序"
VIAddVersionKey /LANG=2052 "FileVersion" "${APP_VERSION}"
VIAddVersionKey /LANG=2052 "CompanyName" "CreativeFlow"

!define MUI_ICON "${APP_ICON}"
!define MUI_UNICON "${APP_ICON}"
!define MUI_ABORTWARNING
!define MUI_WELCOMEPAGE_TITLE "欢迎安装创作流"
!insertmacro MUI_PAGE_WELCOME

!define MUI_PAGE_CUSTOMFUNCTION_LEAVE ValidateDirectory
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES

!define MUI_FINISHPAGE_RUN "$INSTDIR\Daily.exe"
!define MUI_FINISHPAGE_RUN_TEXT "启动创作流"
!define MUI_FINISHPAGE_RUN_NOTCHECKED
!insertmacro MUI_PAGE_FINISH

Var KeepData
Var KeepCheckbox
!define MUI_WELCOMEPAGE_TITLE "欢迎卸载创作流"
!insertmacro MUI_UNPAGE_WELCOME
UninstPage custom un.ConfirmRemoval un.ReadRemovalChoice
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_UNPAGE_FINISH
!insertmacro MUI_LANGUAGE "SimpChinese"

Function .onInit
    ${IfNot} ${RunningX64}
        MessageBox MB_OK|MB_ICONSTOP "此安装包需要 64 位 Windows。"
        Abort
    ${EndIf}
    SetRegView 64
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CreativeFlowDaily-${APP_VERSION}" "InstallLocation"
    ${If} $0 != ""
        StrCpy $INSTDIR $0
    ${EndIf}
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File "${BUILD_ROOT}\Daily.exe"
FunctionEnd

Function ValidateDirectory
    ClearErrors
    ExecWait '"$PLUGINSDIR\Daily.exe" --validate-install "$INSTDIR\."' $0
    IfErrors ValidationFailed
    ${If} $0 != 0
        Abort
    ${EndIf}
    Return
    ValidationFailed:
        MessageBox MB_OK|MB_ICONSTOP "无法检查目标文件夹。"
        Abort
FunctionEnd

Section "创作流"
    SetOutPath "$PLUGINSDIR"
    SetCompress off
    File "${BUILD_ROOT}\app.zip"
    ClearErrors
    WriteUninstaller "$PLUGINSDIR\Uninstall.exe"
    IfErrors InstallFailed
    DetailPrint "正在安装到 $INSTDIR"
    ClearErrors
    ExecWait '"$PLUGINSDIR\Daily.exe" --install-package "$INSTDIR\."' $0
    IfErrors InstallFailed
    ${If} $0 != 0
        Goto InstallFailed
    ${EndIf}
    DetailPrint "已安装程序，创建桌面快捷方式和卸载入口。"
    Goto InstallDone
    InstallFailed:
        SetErrors
        SetErrorLevel 1
        Abort
    InstallDone:
SectionEnd

Function un.onInit
    StrCpy $KeepData "keep"
    SetRegView 64
    ReadRegStr $0 HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\CreativeFlowDaily-${APP_VERSION}" "InstallLocation"
    ${If} $0 == ""
    ${OrIf} $0 != $INSTDIR
        MessageBox MB_OK|MB_ICONSTOP "卸载程序与当前安装位置不匹配。请从 Windows 设置启动卸载。"
        Abort
    ${EndIf}
FunctionEnd

Function un.ConfirmRemoval
    !insertmacro MUI_HEADER_TEXT "确认卸载" "请选择是否保留本地资料。"
    nsDialogs::Create 1018
    Pop $0
    ${If} $0 == error
        Abort
    ${EndIf}
    ${NSD_CreateLabel} 0 0 100% 29u "将卸载创作流及其快捷方式。请先退出创作流，包括托盘中的程序。"
    Pop $0
    ${NSD_CreateCheckbox} 0 35u 100% 15u "保留本地项目、日程和应用设置"
    Pop $KeepCheckbox
    ${If} $KeepData == "keep"
        ${NSD_Check} $KeepCheckbox
    ${EndIf}
    ${NSD_CreateLabel} 0 55u 100% 34u "取消勾选后将清理本机创作流资料和缓存。单独导出的备份、素材原件及公司服务器数据会保留。"
    Pop $0
    GetDlgItem $0 $HWNDPARENT 1
    SendMessage $0 ${WM_SETTEXT} 0 "STR:卸载(&U)"
    nsDialogs::Show
FunctionEnd

Function un.ReadRemovalChoice
    ${NSD_GetState} $KeepCheckbox $0
    ${If} $0 == ${BST_CHECKED}
        StrCpy $KeepData "keep"
    ${Else}
        MessageBox MB_YESNO|MB_ICONEXCLAMATION|MB_DEFBUTTON2 "确定永久删除本机的创作流资料、应用设置和缓存？此操作无法撤销。" IDYES ConfirmClean
        Abort
        ConfirmClean:
        StrCpy $KeepData "clean"
    ${EndIf}
FunctionEnd

Section "Uninstall"
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    ClearErrors
    CopyFiles /SILENT "$INSTDIR\Daily.exe" "$PLUGINSDIR\Daily.exe"
    IfErrors RemovalFailed
    ExecWait '"$PLUGINSDIR\Daily.exe" --wizard-remove $KeepData "$INSTDIR\."' $0
    IfErrors RemovalFailed
    ${If} $0 != 0
        Goto RemovalFailed
    ${EndIf}
    DetailPrint "创作流已卸载。"
    Goto RemovalDone
    RemovalFailed:
        SetErrors
        SetErrorLevel 1
        Abort
    RemovalDone:
SectionEnd
