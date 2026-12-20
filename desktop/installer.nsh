; Installing over a running Agentry: end it and everything it started first. Its API runs on the shipped node.exe, which would
; otherwise still hold its files when they are replaced.
!macro customInit
  nsExec::Exec '"$SYSDIR\taskkill.exe" /IM "Agentry.exe" /T /F'
  Pop $0
  Sleep 800
!macroend
