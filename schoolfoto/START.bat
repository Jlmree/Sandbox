@echo off
chcp 65001 >nul
title Schoolfoto Sorteerder
cd /d "%~dp0"

set "PY="
where py >nul 2>nul && set "PY=py -3"
if not defined PY where python >nul 2>nul && set "PY=python"
if not defined PY goto geenpython

if not exist ".venv\Scripts\python.exe" goto installeren
fc /b requirements.txt ".venv\geinstalleerd.txt" >nul 2>nul || goto installeren
goto starten

:installeren
echo.
echo  Eerste keer opstarten: benodigde onderdelen worden geinstalleerd.
echo  Dit duurt 1 tot 3 minuten en heeft internet nodig. Daarna gaat het snel.
echo.
if not exist ".venv\Scripts\python.exe" %PY% -m venv .venv
if not exist ".venv\Scripts\python.exe" goto fout
".venv\Scripts\python.exe" -m pip install --upgrade pip
".venv\Scripts\python.exe" -m pip install -r requirements.txt
if errorlevel 1 goto fout
copy /y requirements.txt ".venv\geinstalleerd.txt" >nul

:starten
start "" ".venv\Scripts\pythonw.exe" schoolfoto.py
exit /b 0

:geenpython
echo.
echo  Python is nog niet geinstalleerd op deze computer.
echo  De downloadpagina wordt nu geopend. Installeer Python en zet bij de
echo  installatie een vinkje bij "Add python.exe to PATH".
echo  Start daarna dit bestand opnieuw.
echo.
start https://www.python.org/downloads/windows/
pause
exit /b 1

:fout
echo.
echo  Er ging iets mis bij de installatie.
echo  Maak een screenshot van dit venster en stuur het door.
echo.
pause
exit /b 1
