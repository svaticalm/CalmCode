Unicode true
RequestExecutionLevel user
!include "MUI2.nsh"
!include "x64.nsh"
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
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!define MUI_FINISHPAGE_RUN "$INSTDIR\CalmCode.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"
!insertmacro MUI_LANGUAGE "Russian"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "CalmCode requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
FunctionEnd

Section "CalmCode"
  SetShellVarContext current
  SetOverwrite on
  !include "${WORK}\install.nsh"
  SetOutPath "$INSTDIR"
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
