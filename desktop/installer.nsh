; What the installer window says while it works. electron-builder's one-click window shows one line ("Installing, please wait...")
; for the whole time, and two of its three long steps report nothing. Here each step is named, unpacking shows how far it is, and
; the bar keeps moving where there is nothing to count. Tested under Wine (docs/desktop.md, Windows installer).
!ifndef BUILD_UNINSTALLER
  Var AgentryBanner
  Var AgentryBar
  Var AgentryLast

  ; The line of text in the window.
  !macro agentrySay TEXT
    ${IfNot} ${Silent}
      GetDlgItem $R9 $AgentryBanner 1000
      SendMessage $R9 ${WM_SETTEXT} 0 "STR:${TEXT}"
    ${EndIf}
  !macroend

  ; The bar runs from side to side (1) for a step that cannot be counted, or fills up (0).
  !macro agentryBarRuns ON
    ${IfNot} ${Silent}
      System::Call 'user32::GetWindowLong(p $AgentryBar, i -16) i .R9'
      !if ${ON} == 1
        IntOp $R9 $R9 | 0x08
      !else
        IntOp $R9 $R9 & 0xFFFFFFF7
      !endif
      System::Call 'user32::SetWindowLong(p $AgentryBar, i -16, i R9)'
      SendMessage $AgentryBar 0x040A ${ON} 30
      SendMessage $AgentryBar 0x0402 0 0
      System::Call 'user32::InvalidateRect(p $AgentryBar, p 0, i 1)'
    ${EndIf}
  !macroend

  !macro customHeader
    ; Called by the unpacker with the bytes done (on top) and the bytes in all.
    Function AgentryUnpacking
      Exch $R6 ; done
      Exch
      Exch $R7 ; in all
      Push $R8
      IntOp $R8 $R7 / 100
      ${If} $R8 > 0
        IntOp $R8 $R6 / $R8
        ${If} $R8 > 100
          StrCpy $R8 100
        ${EndIf}
        ${If} $R8 != $AgentryLast
          StrCpy $AgentryLast $R8
          Push $R9
          !insertmacro agentrySay "Unpacking files: $R8%"
          SendMessage $AgentryBar 0x0402 $R8 0
          ; Drawn whole: the bar paints only what was added, over whatever it showed before.
          System::Call 'user32::InvalidateRect(p $AgentryBar, p 0, i 1)'
          Pop $R9
        ${EndIf}
      ${EndIf}
      Pop $R8
      Pop $R7
      Pop $R6
    FunctionEnd
  !macroend
!endif

; Runs once the window shows, before an older version is removed. It ends a running Agentry and everything it started: its API
; runs on the shipped node.exe, which would otherwise still hold its files.
!macro customCheckAppRunning
  !ifndef BUILD_UNINSTALLER
    ${IfNot} ${Silent}
      FindWindow $AgentryBanner "#32770" "" $hwndparent
      FindWindow $AgentryBanner "#32770" "" $hwndparent $AgentryBanner
      FindWindow $AgentryBar "msctls_progress32" "" $AgentryBanner
      SendMessage $AgentryBar 0x0401 0 0x640000
    ${EndIf}
    !insertmacro agentryBarRuns 1
    !insertmacro agentrySay "Closing Agentry"
  !endif
  StrCpy $R8 0
  ${Do}
    nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "${APP_EXECUTABLE_FILENAME}" /T /F'
    Pop $R9
    IntOp $R8 $R8 + 1
    ${If} $R9 == 0
      Sleep 800
    ${EndIf}
  ${LoopUntil} $R9 != 0
  !ifndef BUILD_UNINSTALLER
    ReadRegStr $R9 SHELL_CONTEXT "${UNINSTALL_REGISTRY_KEY}" UninstallString
    ${If} $R9 != ""
      !insertmacro agentrySay "Removing the previous version. This can take a minute."
    ${Else}
      !insertmacro agentrySay "Getting ready"
    ${EndIf}
    ; From here on, unpacking is ours: defined now because electron-builder defines its own just before.
    !macroundef extractUsing7za
    !include "${PROJECT_DIR}\installer-unpack.nsh"
  !endif
!macroend

!macro customInstall
  !insertmacro agentrySay "Finishing up. Agentry opens in a moment."
!macroend
