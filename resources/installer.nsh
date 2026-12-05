;; BHCF Presenter: custom NSIS steps for electron-builder.
;;
;; By default the uninstaller (which also runs during every update) deletes the WHOLE install
;; folder. If someone installed into a folder that also holds their own files, those would be
;; lost. This removes only the program files that the installer puts there.

!macro customRemoveFiles
  RMDir /r "$INSTDIR\resources"
  RMDir /r "$INSTDIR\locales"
  Delete "$INSTDIR\*.exe"
  Delete "$INSTDIR\*.dll"
  Delete "$INSTDIR\*.pak"
  Delete "$INSTDIR\*.bin"
  Delete "$INSTDIR\*.dat"
  Delete "$INSTDIR\vk_swiftshader_icd.json"
  Delete "$INSTDIR\LICENSE.electron.txt"
  Delete "$INSTDIR\LICENSES.chromium.html"
  ;; Removes the folder only if nothing else is left in it.
  RMDir "$INSTDIR"
!macroend
