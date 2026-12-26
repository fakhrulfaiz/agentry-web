; In place of electron-builder's `extractUsing7za`: unpacks beside the program folder with a percentage, then moves the result in
; (at once on the same drive). What cannot be moved is copied as before, with the same retries and the same question when a file is in use.
!macro extractUsing7za FILE
  Push $OUTDIR
  CreateDirectory "$PLUGINSDIR\7z-out"
  ClearErrors
  SetOutPath "$PLUGINSDIR\7z-out"
  StrCpy $AgentryLast -1
  !insertmacro agentryBarRuns 0
  ${If} ${Silent}
    Nsis7z::Extract "${FILE}"
  ${Else}
    !insertmacro agentrySay "Unpacking files: 0%"
    GetFunctionAddress $R9 AgentryUnpacking
    Nsis7z::ExtractWithCallback "${FILE}" $R9
  ${EndIf}
  Pop $R0
  SetOutPath $R0
  !insertmacro agentrySay "Putting the files in place"
  !insertmacro agentryBarRuns 1

  ClearErrors
  FindFirst $R2 $R3 "$PLUGINSDIR\7z-out\*"
  ${DoUntil} ${Errors}
    ${If} $R3 != "."
    ${AndIf} $R3 != ".."
    ${AndIf} $R3 != ""
      Rename "$PLUGINSDIR\7z-out\$R3" "$OUTDIR\$R3"
      ClearErrors
    ${EndIf}
    FindNext $R2 $R3
  ${Loop}
  FindClose $R2
  ; An empty folder left: everything was moved.
  ClearErrors
  RMDir "$PLUGINSDIR\7z-out"
  IfErrors 0 DoneExtract7za

  StrCpy $R1 0
  LoopExtract7za:
    IntOp $R1 $R1 + 1
    ClearErrors
    CopyFiles /SILENT "$PLUGINSDIR\7z-out\*" $OUTDIR
    IfErrors 0 DoneExtract7za
    ${If} $R1 < 5
      Sleep 1000
      Goto LoopExtract7za
    ${EndIf}
    MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" /SD IDRETRY IDCANCEL AbortExtract7za
    ; The last resort, as electron-builder has it: write over everything in place.
    RMDir /r "$PLUGINSDIR\7z-out"
    Nsis7z::Extract "${FILE}"
    Goto DoneExtract7za
  AbortExtract7za:
    Quit
  DoneExtract7za:
!macroend
