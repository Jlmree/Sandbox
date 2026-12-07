@echo off
rem Optioneel: maakt een los programma (Schoolfoto.exe) dat zonder Python werkt.
rem Eerst minstens een keer START.bat gebruiken.
cd /d "%~dp0"
".venv\Scripts\python.exe" -m pip install pyinstaller
".venv\Scripts\python.exe" -m PyInstaller --noconfirm --windowed --name Schoolfoto schoolfoto.py
echo.
echo Klaar. Het programma staat in de map dist\Schoolfoto (start Schoolfoto.exe).
pause
