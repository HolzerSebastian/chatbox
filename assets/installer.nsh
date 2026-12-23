!include LogicLib.nsh

; Shared convention with src/main/managed-configuration.ts. Every administrator-
; managed file, including future configuration, belongs in ProgramData\KidChat.
!define KID_ADMIN_DIRECTORY "KidChat"
!searchparse /file "${PROJECT_DIR}\release\app\package.json" '"name": "' KID_PROFILE_DIRECTORY '"'
; electron-builder defines APP_EXECUTABLE_FILENAME in common.nsh after this include.
!ifndef PRODUCT_FILENAME
  !define APP_EXECUTABLE_FILENAME "Chatbox.exe"
!endif

; Optional export produced by Settings > Advanced > Admin Settings Export.
; Omit this file, use {}, or use an export with no operations for an unchanged profile.
!ifndef KID_ADMIN_SETTINGS_FILE
  !define KID_ADMIN_SETTINGS_FILE "${PROJECT_DIR}\assets\admin-settings.json"
!endif
!if /FileExists "${KID_ADMIN_SETTINGS_FILE}"
  !define KID_HAS_ADMIN_SETTINGS
!endif

!macro customInstall
  Push $R8
  Push $R9
  StrCpy $R9 $OUTDIR
  ; Per-machine installation: NSIS resolves common AppData through Windows APIs.
  SetShellVarContext all
  StrCpy $R8 "$APPDATA\${KID_ADMIN_DIRECTORY}"
  CreateDirectory "$R8"
  SetOutPath "$R8"
  ; Seed only missing files. Upgrades must preserve NinjaOne-managed policies.
  IfFileExists "$R8\AGENTS.md" kidAdministratorInstructionsPresent
  ClearErrors
  File /oname=AGENTS.md "${PROJECT_DIR}\src\shared\kid-defaults\System-Agents.md"
  ${If} ${Errors}
    DetailPrint "Could not install administrator instructions in $R8"
    SetErrorLevel 2
    Abort
  ${EndIf}
  kidAdministratorInstructionsPresent:
  !ifdef KID_HAS_ADMIN_SETTINGS
    ; This per-machine installer patches existing user profiles, including when
    ; NinjaOne runs it as SYSTEM. It never seeds an absent personal config.json.
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=admin-settings.json "${KID_ADMIN_SETTINGS_FILE}"
    File /oname=import-admin-settings.ps1 "${PROJECT_DIR}\scripts\import-admin-settings.ps1"
    ; ExecutionPolicy is scoped to this child process, never changed on the machine.
    ; Enforced Group Policy still applies and failures are reported to the installer.
    nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\import-admin-settings.ps1" -JsonPath "$PLUGINSDIR\admin-settings.json" -AllUsers -ProfileDirectory "${KID_PROFILE_DIRECTORY}" -ProcessName "${APP_EXECUTABLE_FILENAME}"'
    Pop $R8
    ${If} $R8 != 0
      DetailPrint "Admin settings import failed (exit $R8). Existing settings were not silently replaced."
      SetErrorLevel 2
      Abort
    ${EndIf}
  !endif
  SetOutPath "$R9"
  Pop $R9
  Pop $R8
!macroend

; electron-builder's default close request sends WM_CLOSE on some Windows
; installations. Chatbox remains alive after its last window closes because it
; owns a tray icon, so ask the running instance to quit explicitly first.
Var /GLOBAL pid

!macro customCheckAppRunning
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0

  ${If} $R0 == 0
    ${IfNot} ${Silent}
      MessageBox MB_OKCANCEL|MB_ICONEXCLAMATION "$(appRunning)" /SD IDOK IDOK installerRequestAppExit
      Quit
    ${EndIf}

    installerRequestAppExit:
      DetailPrint "$(appClosing)"
      Exec '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --quit-for-install'

      ; Give the app time to persist state and complete its normal quit hooks.
      StrCpy $R1 0

    installerWaitForAppExit:
      Sleep 250
      !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
      ${If} $R0 != 0
        Goto installerAppClosed
      ${EndIf}

      IntOp $R1 $R1 + 1
      ${If} $R1 < 20
        Goto installerWaitForAppExit
      ${EndIf}

      ; Older Chatbox versions do not understand --quit-for-install. Fall back
      ; to electron-builder's process termination after the graceful timeout.
      DetailPrint "Graceful exit timed out; force-closing Chatbox"
      StrCpy $pid 0
      !insertmacro KILL_PROCESS "${APP_EXECUTABLE_FILENAME}" 1

      ; Process termination can finish after the kill command returns. Poll for
      ; up to 3 seconds before asking the user to close the app manually.
      StrCpy $R1 0

    installerWaitForForceClose:
      Sleep 250
      !insertmacro FIND_PROCESS "${APP_EXECUTABLE_FILENAME}" $R0
      ${If} $R0 != 0
        DetailPrint "Force-close completed"
        Goto installerAppClosed
      ${EndIf}

      IntOp $R1 $R1 + 1
      ${If} $R1 < 12
        Goto installerWaitForForceClose
      ${EndIf}

      DetailPrint "Force-close timed out after 3 seconds"
      ${If} ${Silent}
        SetErrorLevel 2
        Quit
      ${EndIf}
      MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDCANCEL IDRETRY installerRequestAppExit
      Quit

    installerAppClosed:
  ${EndIf}
!macroend
