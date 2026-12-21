!include LogicLib.nsh

; electron-builder's default close request sends WM_CLOSE on some Windows
; installations. Chatbox remains alive after its last window closes because it
; owns a tray icon, so ask the running instance to quit explicitly first.
Var /GLOBAL pid

!define KID_WORKSPACE_VOLUME_SERVICE "KidChatWorkspaceVolume"
; Electron-builder uses an x86 NSIS stub for the supported Windows packages.
!define KID_NATIVE_POWERSHELL "$WINDIR\Sysnative\WindowsPowerShell\v1.0\powershell.exe"
!define KID_SYSTEM_PS_MODULES '$$env:PSModulePath=[IO.Path]::Combine([Environment]::SystemDirectory,$\'WindowsPowerShell\v1.0\Modules$\'); '

!macro customInstall
  ${If} $installMode == "all"
    ; The elevated service is available for the standard Program Files install.
    ; Other installation locations continue to use the existing backend selection.
    ${If} $INSTDIR == "$PROGRAMFILES64\${APP_FILENAME}"
      DetailPrint "Configuring the KID Chat workspace volume service"
      ; Check the installation and runner tree with the system shell before
      ; registering executable code with the Service Control Manager.
      SetOutPath "$WINDIR"
      StrCpy $8 '${KID_SYSTEM_PS_MODULES}$$ErrorActionPreference=$\'Stop$\'; $$trusted=@($\'S-1-5-18$\',$\'S-1-5-32-544$\',$\'S-1-5-80-956008885-3418522649-1831038044-1853292631-2271478464$\'); '
      StrCpy $8 '$8 function Check($$item){if($$item.Attributes -band 1024){throw $\'Reparse point in service installation$\'}; $$acl=Get-Acl -LiteralPath $$item.FullName; '
      StrCpy $8 '$8 if($$acl.GetOwner([Security.Principal.SecurityIdentifier]).Value -notin $$trusted){throw $\'Untrusted service installation owner$\'}; '
      StrCpy $8 '$8 foreach($$rule in $$acl.GetAccessRules($$true,$$true,[Security.Principal.SecurityIdentifier])){if($$rule.AccessControlType -eq 0 -and ($$rule.PropagationFlags -band 2) -eq 0 '
      StrCpy $8 '$8 -and $$rule.IdentityReference.Value -notin $$trusted -and ($$rule.FileSystemRights -band 0x500D0156)){throw $\'Writable service installation$\'}}}; '
      StrCpy $8 '$8 function Tree($$dir){foreach($$entry in Get-ChildItem -Force -LiteralPath $$dir.FullName){Check $$entry; if($$entry.PSIsContainer){Tree $$entry}}}; '
      StrCpy $8 '$8 $$root=[IO.DirectoryInfo]::new([Environment]::GetFolderPath($\'ProgramFiles$\')); Check $$root; $$app=Get-Item -LiteralPath (Join-Path $$root $\'${APP_FILENAME}$\'); Check $$app; '
      StrCpy $8 '$8 $$resources=Get-Item -LiteralPath (Join-Path $$app.FullName $\'resources$\'); Check $$resources; $$runner=Get-Item -LiteralPath (Join-Path $$resources.FullName $\'mxc$\'); Check $$runner; Tree $$runner; '
      StrCpy $8 '$8 $$exe=Get-Item -LiteralPath (Join-Path $$runner.FullName $\'KidChat.MxcRunner.exe$\'); '
      StrCpy $8 '$8 $$binary=[char]34 + $$exe.FullName + [char]34 + $\' --workspace-volume-service$\'; '
      StrCpy $8 '$8 New-Service -Name ${KID_WORKSPACE_VOLUME_SERVICE} -BinaryPathName $$binary -StartupType Automatic | Out-Null; Start-Service ${KID_WORKSPACE_VOLUME_SERVICE}'
      nsExec::ExecToLog '"${KID_NATIVE_POWERSHELL}" -NoProfile -NonInteractive -Command "$8"'
      Pop $0
      ${If} $0 != 0
        SetErrorLevel 2
        Abort "The workspace volume service requires a protected installation and must start successfully."
      ${EndIf}
      SetOutPath "$INSTDIR"
    ${EndIf}
  ${EndIf}
!macroend

!macro customUnInstall
  ${If} $installMode == "all"
    ${If} $INSTDIR == "$PROGRAMFILES64\${APP_FILENAME}"
      SetOutPath "$WINDIR"
      StrCpy $8 '${KID_SYSTEM_PS_MODULES}$$ErrorActionPreference=$\'Stop$\'; $$service=Get-Service ${KID_WORKSPACE_VOLUME_SERVICE} -ErrorAction SilentlyContinue; if(!$$service){exit 0}; '
      StrCpy $8 '$8 $$runner=Join-Path ([Environment]::GetFolderPath($\'ProgramFiles$\')) $\'${APP_FILENAME}\resources\mxc$\'; '
      StrCpy $8 '$8 $$expected=[char]34 + (Join-Path $$runner $\'KidChat.MxcRunner.exe$\') + [char]34 + $\' --workspace-volume-service$\'; '
      StrCpy $8 '$8 $$serviceKey=$\'HKLM:\SYSTEM\CurrentControlSet\Services\${KID_WORKSPACE_VOLUME_SERVICE}$\'; if((Get-ItemProperty -LiteralPath $$serviceKey).ImagePath -ne $$expected){exit 0}; '
      StrCpy $8 '$8 $$storage=Join-Path $$runner $\'workspace-volumes$\'; if((Test-Path -LiteralPath $$storage) -and @(Get-ChildItem -LiteralPath $$storage -Filter $\'workspace*.vhdx$\' -Force).Count){exit 2}; '
      StrCpy $8 '$8 Stop-Service $$service; $$service.WaitForStatus($\'Stopped$\', [TimeSpan]::FromSeconds(65)); '
      StrCpy $8 '$8 if((Test-Path -LiteralPath $$storage) -and @(Get-ChildItem -LiteralPath $$storage -Filter $\'workspace*.vhdx$\' -Force).Count){Start-Service $$service; exit 2}; & (Join-Path ([Environment]::SystemDirectory) $\'sc.exe$\') delete ${KID_WORKSPACE_VOLUME_SERVICE}; exit $$LASTEXITCODE'
      nsExec::ExecToLog '"${KID_NATIVE_POWERSHELL}" -NoProfile -NonInteractive -Command "$8"'
      Pop $0
      ${If} $0 != 0
        SetErrorLevel 2
        Abort "The workspace volume service could not be removed. Inspect any outstanding workspace volume before retrying."
      ${EndIf}
      SetOutPath "$INSTDIR"
    ${EndIf}
  ${EndIf}
!macroend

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

!macro customInit
  ; Check for x64 VC++ Redistributable (skip ARM64 check for now)
  ReadRegDWORD $0 HKLM "SOFTWARE\Microsoft\VisualStudio\14.0\VC\Runtimes\x64" "Installed"
  ${If} $0 != "1"
    ${IfNot} ${Silent}
      MessageBox MB_YESNO|MB_ICONQUESTION "\
        ${PRODUCT_NAME} requires Microsoft Visual C++ Redistributable 2015-2022 (x64).$\r$\n$\r$\n\
        Would you like to download and install it now?" IDYES InstallVCRedist IDNO SkipVCRedist
    ${EndIf}
    
    InstallVCRedist:
      ${If} ${Silent}
        ; INetC otherwise opens its own progress window even when NSIS uses /S.
        inetc::get /SILENT "https://aka.ms/vs/17/release/vc_redist.x64.exe" "$TEMP\vc_redist.x64.exe" /END
      ${Else}
        inetc::get /CAPTION " " /BANNER "Downloading Microsoft Visual C++ Redistributable..." "https://aka.ms/vs/17/release/vc_redist.x64.exe" "$TEMP\vc_redist.x64.exe" /END
      ${EndIf}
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
