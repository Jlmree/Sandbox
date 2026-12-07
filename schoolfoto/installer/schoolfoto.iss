; Installatieprogramma voor Schoolfoto Sorteerder (Inno Setup 6).
; Bouwen:  iscc /DMyAppVersion=1.0.0 installer\schoolfoto.iss   (na PyInstaller, vanuit de map schoolfoto)
; Installeert per gebruiker: geen beheerdersrechten nodig.

#ifndef MyAppVersion
  #define MyAppVersion "1.0.0"
#endif
#define MyAppName "Schoolfoto Sorteerder"
#define MyAppExe "Schoolfoto.exe"

[Setup]
AppId={{6C1E4B7A-3F52-4E1B-9B0D-5C2A8F1D7E34}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppVerName={#MyAppName} {#MyAppVersion}
AppPublisher=Schoolfoto Sorteerder
DefaultDirName={autopf}\Schoolfoto Sorteerder
DefaultGroupName={#MyAppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
PrivilegesRequiredOverridesAllowed=dialog
OutputDir=..\dist\installer
OutputBaseFilename=Schoolfoto-Setup
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
UninstallDisplayIcon={app}\{#MyAppExe}
UninstallDisplayName={#MyAppName}
CloseApplications=yes

[Languages]
Name: "dutch"; MessagesFile: "compiler:Languages\Dutch.isl"

[Tasks]
Name: "bureaublad"; Description: "Snelkoppeling op het bureaublad maken"; GroupDescription: "Snelkoppelingen:"

[Files]
Source: "..\dist\Schoolfoto\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{autoprograms}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"
Name: "{autodesktop}\{#MyAppName}"; Filename: "{app}\{#MyAppExe}"; Tasks: bureaublad

[Run]
Filename: "{app}\{#MyAppExe}"; Description: "{#MyAppName} nu starten"; Flags: nowait postinstall skipifsilent
