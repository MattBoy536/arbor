@echo off
rem Arrete le serveur Arbor en arriere-plan (s'il tourne).
powershell -NoProfile -ExecutionPolicy Bypass -Command "$p = Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -match 'server\.mjs' }; if ($p) { $p | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }; Write-Host ('Serveur Arbor arrete (' + @($p).Count + ' processus).') } else { Write-Host 'Aucun serveur Arbor actif.' }"
pause
