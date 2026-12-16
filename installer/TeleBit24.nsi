Unicode true
RequestExecutionLevel user
Name "TeleBit24"
OutFile "${OUT}"
InstallDir "$LOCALAPPDATA\Programs\TeleBit24"
SetCompressor /FINAL zlib
BrandingText "TeleBit24 ${VERSION}"
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "TeleBit24"
VIAddVersionKey "FileDescription" "TeleBit24 для Windows"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "TeleBit24 contributors"
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define ARP "Software\Microsoft\Windows\CurrentVersion\Uninstall\TeleBit24"
!define MUI_ICON "..\out\telebit24.ico"
!define MUI_UNICON "..\out\telebit24.ico"
!define MUI_ABORTWARNING
Var Updating
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipOnUpdate
!define MUI_WELCOMEPAGE_TEXT "Чаты и задачи Битрикс24 на вашем компьютере.$\r$\n$\r$\nПриложение установится для текущего пользователя. Ярлыки появятся на рабочем столе и в меню «Пуск».$\r$\n$\r$\nЕсли TeleBit24 уже работает, выйдите из приложения через меню в области уведомлений."
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!define MUI_PAGE_CUSTOMFUNCTION_PRE SkipOnUpdate
!define MUI_FINISHPAGE_RUN "$INSTDIR\TeleBit24.exe"
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Для TeleBit24 требуется 64-разрядная Windows." /SD IDOK
    Abort
  ${EndIf}
  SetRegView 64
  SetShellVarContext current
  ${GetParameters} $R0
  ClearErrors
  ${GetOptions} $R0 "/UPDATE" $R1
  ${IfNot} ${Errors}
    StrCpy $Updating 1
    SetAutoClose true
  ${EndIf}
FunctionEnd

Function SkipOnUpdate
  ${If} $Updating == 1
    Abort
  ${EndIf}
FunctionEnd

!macro WaitForExit
  StrCpy $1 0
  wait:
    IfFileExists "$INSTDIR\TeleBit24.exe" 0 closed
    ClearErrors
    FileOpen $0 "$INSTDIR\TeleBit24.exe" a
    IfErrors locked
    FileClose $0
    Goto closed
  locked:
    Sleep 500
    IntOp $1 $1 + 1
    IntCmp $1 12 prompt wait prompt
  prompt:
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "Закройте TeleBit24 через меню значка в области уведомлений и нажмите «Повторить»." /SD IDCANCEL IDRETRY wait
    Abort
  closed:
!macroend

Section "TeleBit24"
  !insertmacro WaitForExit
  SetOutPath "$INSTDIR"
  File /r "${SOURCE}\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\TeleBit24.lnk" "$INSTDIR\TeleBit24.exe" "" "$INSTDIR\resources\TeleBit24-1.8.ico" 0
  CreateShortcut "$SMPROGRAMS\TeleBit24.lnk" "$INSTDIR\TeleBit24.exe" "" "$INSTDIR\resources\TeleBit24-1.8.ico" 0
  WinShell::SetLnkAUMI "$DESKTOP\TeleBit24.lnk" "TeleBit24.Bitrix24.Desktop"
  WinShell::SetLnkAUMI "$SMPROGRAMS\TeleBit24.lnk" "TeleBit24.Bitrix24.Desktop"
  WriteRegStr HKCU "${ARP}" "DisplayName" "TeleBit24"
  WriteRegStr HKCU "${ARP}" "Publisher" "TeleBit24 contributors"
  WriteRegStr HKCU "${ARP}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${ARP}" "DisplayIcon" "$INSTDIR\resources\TeleBit24-1.8.ico"
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, p 0, p 0)'
  WriteRegStr HKCU "${ARP}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${ARP}" "URLInfoAbout" "https://github.com/sava5621/TeleBit24"
  WriteRegStr HKCU "${ARP}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${ARP}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${ARP}" "NoModify" 1
  WriteRegDWORD HKCU "${ARP}" "NoRepair" 1
  WriteRegDWORD HKCU "${ARP}" "EstimatedSize" ${KBYTES}
  ${If} $Updating == 1
    Exec '"$INSTDIR\TeleBit24.exe"'
  ${EndIf}
SectionEnd

Section "Uninstall"
  SetRegView 64
  SetShellVarContext current
  !insertmacro WaitForExit
  Delete "$DESKTOP\TeleBit24.lnk"
  Delete "$SMPROGRAMS\TeleBit24.lnk"
  DeleteRegKey HKCU "${ARP}"
  !include "${UNINSTALL}"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
