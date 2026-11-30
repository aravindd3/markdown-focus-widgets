!macro customInstall
  CreateDirectory "$SMPROGRAMS\Gatodoro & Typewriter"
  CreateShortCut "$SMPROGRAMS\Gatodoro & Typewriter\Gatodoro.lnk" "$INSTDIR\gatodoro\Gatodoro.exe" "" "$INSTDIR\gatodoro\Gatodoro.exe" 0
  CreateShortCut "$DESKTOP\Gatodoro.lnk" "$INSTDIR\gatodoro\Gatodoro.exe" "" "$INSTDIR\gatodoro\Gatodoro.exe" 0
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Gatodoro & Typewriter\Gatodoro.lnk"
  Delete "$DESKTOP\Gatodoro.lnk"
  RMDir "$SMPROGRAMS\Gatodoro & Typewriter"
!macroend
