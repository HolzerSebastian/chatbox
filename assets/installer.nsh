!include LogicLib.nsh

; Shared convention with src/main/managed-configuration.ts. Every administrator-
; managed file, including future configuration, belongs in ProgramData\KidChat.
!define KID_ADMIN_DIRECTORY "KidChat"
!define KID_PROFILE_DIRECTORY "KidChat"
; APP_FILENAME controls the installation directory, independently of PRODUCT_NAME
; and PRODUCT_FILENAME (display name, shortcuts, and executable).
!define /redef APP_FILENAME "KidChat"
; electron-builder's common.nsh defines the executable after this include.
; Standalone compile fixtures need a fallback only when no product is supplied.
!ifndef PRODUCT_FILENAME
  !define APP_EXECUTABLE_FILENAME "KID-Chat-Desktop.exe"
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
  ; Migrate each user only when KidChat does not exist. This runs even without
  ; an admin export, and before the export so administrator selections win.
  InitPluginsDir
  SetOutPath "$PLUGINSDIR"
  File /oname=import-admin-settings.ps1 "${PROJECT_DIR}\scripts\import-admin-settings.ps1"
  File /oname=migrate-chatbox-profile.ps1 "${PROJECT_DIR}\scripts\migrate-chatbox-profile.ps1"
  File /oname=installer-default-settings.json "${PROJECT_DIR}\release\build\installer-default-settings.json"
  nsExec::ExecToLog '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy Bypass -File "$PLUGINSDIR\migrate-chatbox-profile.ps1" -DefaultsPath "$PLUGINSDIR\installer-default-settings.json" -AllUsers'
  Pop $R8
  ${If} $R8 != 0
    DetailPrint "Chatbox migration failed (exit $R8). Close Chatbox and retry; existing source profiles were retained."
    SetErrorLevel 2
    Abort
  ${EndIf}
  !ifdef KID_HAS_ADMIN_SETTINGS
    ; This per-machine installer patches existing user profiles, including when
    ; NinjaOne runs it as SYSTEM. It never seeds an absent personal config.json.
    InitPluginsDir
    SetOutPath "$PLUGINSDIR"
    File /oname=admin-settings.json "${KID_ADMIN_SETTINGS_FILE}"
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
      DetailPrint "Graceful exit timed out; force-closing ${PRODUCT_NAME}"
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

!macro customInit
  ; Check for x64 VC++ Redistributable (skip ARM64 check for now)
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${If} $0 != "1"
    ${If} ${Silent}
      DetailPrint "Visual C++ Redistributable is missing. Install it separately; silent installation does not download prerequisites."
      SetErrorLevel 2
      Quit
    ${EndIf}
    ${IfNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONQUESTION "\
        ${PRODUCT_NAME} requires Microsoft Visual C++ Redistributable 2015-2022 (x64).$\r$\n$\r$\n\
        Would you like to download and install it now?" IDYES InstallVCRedist IDNO SkipVCRedist
    ${EndIf}
    
    InstallVCRedist:
      inetc::get /CAPTION " " /BANNER "Downloading Microsoft Visual C++ Redistributable..." "https://aka.ms/vs/17/release/vc_redist.x64.exe" "$TEMP\vc_redist.x64.exe" /END
      Pop $1
      ${If} $1 != "OK"
        ${If} ${Silent}
          SetErrorLevel 2
          Quit
        ${EndIf}
        MessageBox MB_OK|MB_ICONSTOP "Failed to download Visual C++ Redistributable.$\r$\n$\r$\nPlease install it manually from:$\r$\nhttps://aka.ms/vs/17/release/vc_redist.x64.exe"
        Abort
      ${EndIf}
      
      ; Install VC++ Redistributable
      DetailPrint "Installing Microsoft Visual C++ Redistributable..."
      ExecWait '"$TEMP\vc_redist.x64.exe" /install /quiet /norestart' $2
      
      ; Clean up
      Delete "$TEMP\vc_redist.x64.exe"
      
      ; Check if installation was successful
      ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
      ${If} $0 != "1"
        ${If} ${Silent}
          SetErrorLevel 2
          Quit
        ${EndIf}
        MessageBox MB_OK|MB_ICONSTOP "Failed to install Visual C++ Redistributable.$\r$\n$\r$\nThe installation cannot continue."
        Abort
      ${EndIf}
      
      DetailPrint "Visual C++ Redistributable installed successfully!"
      Goto Done
    
    SkipVCRedist:
      MessageBox MB_OK|MB_ICONEXCLAMATION "Visual C++ Redistributable is required for ${PRODUCT_NAME} to run properly.$\r$\n$\r$\nPlease install it manually from:$\r$\nhttps://aka.ms/vs/17/release/vc_redist.x64.exe"
      Abort
  ${EndIf}
  
  Done:
!macroend
