; Compile only: validates the real deployment macro without running installation.
!define PROJECT_DIR "..\.."
!define APP_FILENAME "KID-Chat-Desktop"
!define PRODUCT_FILENAME "KID-Chat-Desktop"
!include "..\..\assets\installer.nsh"
; Match electron-builder's common.nsh, which runs after the custom include.
!define APP_EXECUTABLE_FILENAME "${PRODUCT_FILENAME}.exe"
!if "${APP_FILENAME}" != "KidChat"
  !error "Installation directory must be KidChat"
!endif
!if "${KID_PROFILE_DIRECTORY}" != "KidChat"
  !error "Personal profile directory must be KidChat"
!endif
Unicode true
Name "KidChat deployment validation (compile only)"
OutFile "..\..\release\build\kid-installer-validation.exe"
RequestExecutionLevel admin
Section "Validate deployment macro"
  SetOutPath "$TEMP"
  !insertmacro customInstall
SectionEnd
