Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
!include "FileFunc.nsh"
Var UpdatePid
Var Portable
!include "WinMessages.nsh"
!define APPKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\svatic.CalmCode"
Name "CalmCode"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\CalmCode"
InstallDirRegKey HKCU "${APPKEY}" "InstallLocation"
SetCompressor /FINAL zlib
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "CalmCode"
VIAddVersionKey "FileDescription" "CalmCode for Windows"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "svatic and contributors"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipOnUpdate
!insertmacro MUI_PAGE_WELCOME
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipOnUpdate
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\CalmCode.exe"
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipOnUpdate
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Russian"

LangString CloseApp ${LANG_ENGLISH} "Close CalmCode and its CLI, then choose Retry."
LangString CloseApp ${LANG_RUSSIAN} "Закройте CalmCode и его CLI, затем нажмите «Повторить»."

Function SkipOnUpdate
  ${If} $UpdatePid != ""
    Abort
  ${EndIf}
FunctionEnd

Function .onInit
  ${GetParameters} $0
  ${GetOptions} $0 "/UPDATEPID=" $UpdatePid
  ${If} ${Errors}
    StrCpy $UpdatePid ""
    ClearErrors
  ${EndIf}
  ${If} $UpdatePid != ""
    IfFileExists "$INSTDIR\calmcode-cli.version" +2
    Abort
    ReadRegStr $1 HKCU "${APPKEY}" "InstallLocation"
    ${If} $1 != "$INSTDIR"
      StrCpy $Portable "yes"
    ${EndIf}
    SetAutoClose true
  ${EndIf}

  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "CalmCode requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "CalmCode"
  SetShellVarContext current
  ${If} $UpdatePid != ""
    ; Wait for normal shutdown. Never terminate the app or any agent processes.
    StrCpy $0 $UpdatePid
    System::Call 'kernel32::OpenProcess(i 0x100000, i 0, i r0) p.r1'
    ${If} $1 != 0
      System::Call 'kernel32::WaitForSingleObject(p r1, i 60000) i.r2'
      System::Call 'kernel32::CloseHandle(p r1)'
      ${If} $2 != 0
        Abort
      ${EndIf}
    ${EndIf}
    ; Check for locked executables before touching any installed files.
    StrCpy $3 20
    retry:
    FileOpen $4 "$INSTDIR\CalmCode.exe" a
    IfErrors locked
    FileClose $4
    FileOpen $4 "$INSTDIR\calmcode-cli.exe" a
    IfErrors locked
    FileClose $4
    FileOpen $4 "$INSTDIR\CalmConnect.exe" a
    IfErrors locked
    FileClose $4
    Goto ready
    locked:
    ClearErrors
    Sleep 500
    IntOp $3 $3 - 1
    IntCmp $3 0 ask retry retry
    ask:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(CloseApp)" /SD IDCANCEL IDRETRY retry
    Abort
    ready:
  ${EndIf}
  SetOverwrite on
  !include "${WORK}\install.nsh"
  SetOutPath "$INSTDIR"
  ${If} $Portable == "yes"
    Return
  ${EndIf}
  WriteUninstaller "$INSTDIR\Uninstall-CalmCode.exe"
  CreateDirectory "$SMPROGRAMS\CalmCode"
  CreateShortcut "$SMPROGRAMS\CalmCode\CalmCode.lnk" "$INSTDIR\CalmCode.exe"
  WriteRegStr HKCU "${APPKEY}" "DisplayName" "CalmCode"
  WriteRegStr HKCU "${APPKEY}" "Publisher" "svatic"
  WriteRegStr HKCU "${APPKEY}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${APPKEY}" "DisplayIcon" "$INSTDIR\CalmCode.exe"
  WriteRegStr HKCU "${APPKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${APPKEY}" "URLInfoAbout" "https://calmcode.svatic.com/"
  WriteRegStr HKCU "${APPKEY}" "UninstallString" '"$INSTDIR\Uninstall-CalmCode.exe"'
  WriteRegDWORD HKCU "${APPKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${APPKEY}" "NoRepair" 1
SectionEnd

Function .onInstSuccess
  ${If} $UpdatePid != ""
    IfSilent done
    Exec '"$INSTDIR\CalmCode.exe"'
    done:
  ${EndIf}
FunctionEnd

Section "Uninstall"
  SetShellVarContext current
  !include "${WORK}\uninstall.nsh"
  ReadRegStr $0 HKCU "${APPKEY}" "InstallLocation"
  ${If} $0 == "$INSTDIR"
    DeleteRegKey HKCU "${APPKEY}"
    Delete "$SMPROGRAMS\CalmCode\CalmCode.lnk"
    RMDir "$SMPROGRAMS\CalmCode"
  ${EndIf}
  Delete "$INSTDIR\Uninstall-CalmCode.exe"
  RMDir "$INSTDIR"
SectionEnd
