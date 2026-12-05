; Compile only: validates the real deployment macro without running installation.
!define PROJECT_DIR "..\.."
!include "..\..\assets\installer.nsh"
Unicode true
Name "KidChat deployment validation (compile only)"
OutFile "..\..\release\build\kid-installer-validation.exe"
RequestExecutionLevel admin
Section "Validate deployment macro"
  SetOutPath "$TEMP"
  !insertmacro customInstall
SectionEnd
