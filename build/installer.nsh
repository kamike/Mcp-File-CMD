; v0.1.0 shipped a valid installer containing a bad uninstaller. Repair only
; that exact published file before electron-builder runs uninstallOldVersion.
!macro customInit
  ReadRegStr $R0 HKCU "${INSTALL_REGISTRY_KEY}" "InstallLocation"
  ${If} $R0 != ""
    StrCpy $R2 "$R0\${UNINSTALL_FILENAME}"
    ${StdUtils.HashFile} $R3 "SHA2-256" "$R2"
    ${If} $R3 == "f906b70e7d6a23f910fafacab0f63b7aeaa2638809d451668e775d6c15f5de11"
      ClearErrors
      GetTempFileName $R1 "$R0"
      IfErrors repairFailed
      File "/oname=$R1" "${UNINSTALLER_OUT_FILE}"
      IfErrors repairCleanup
      System::Call 'kernel32::MoveFileExW(w "$R1", w "$R2", i 1) i.r0'
      StrCmp $0 0 repairCleanup repairDone
      repairCleanup:
        Delete "$R1"
      repairFailed:
        MessageBox MB_OK|MB_ICONSTOP "Could not repair the v0.1.0 uninstaller. Close Mcp-File-CMD and retry." /SD IDOK
        SetErrorLevel 2
        Quit
      repairDone:
    ${EndIf}
  ${EndIf}
!macroend
