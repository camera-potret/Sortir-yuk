!macro customInstall
  CreateDirectory "$SMPROGRAMS\Sortir yuk"
  CreateShortCut "$SMPROGRAMS\Sortir yuk\DS4Windows.lnk" "$INSTDIR\resources\controller\DS4Windows\DS4Windows.exe"

  ClearErrors
  ExecWait '"$INSTDIR\resources\controller\ViGEmBus_1.22.0_x64_x86_arm64.exe"' $0
  IfErrors vigem_launch_failed
  ${If} $0 != 0
    MessageBox MB_ICONEXCLAMATION|MB_OK "Pemasangan driver ViGEmBus tidak selesai (kode $0). Anda dapat menjalankan installer ViGEmBus dari folder resources\controller di lokasi instalasi Sortir yuk."
  ${EndIf}
  Goto vigem_install_done

vigem_launch_failed:
  MessageBox MB_ICONEXCLAMATION|MB_OK "Installer ViGEmBus tidak dapat dijalankan. Jalankan installer secara manual dari folder resources\controller di lokasi instalasi Sortir yuk."

vigem_install_done:
!macroend

!macro customUnInstall
  Delete "$SMPROGRAMS\Sortir yuk\DS4Windows.lnk"
  RMDir "$SMPROGRAMS\Sortir yuk"
!macroend
