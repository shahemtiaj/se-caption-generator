; ==============================================================================
; SE Caption Generator - Windows installer (Inno Setup 6)
; Per-user install, no admin rights needed.
;
; Expects (relative to the repo root):
;   extension\            the CEP panel
;   engine\win\           whisper-cli.exe + its DLLs + ffmpeg.exe
;   ggml-small.bin        Whisper model
; Build: iscc /DAppVersion=1.2.0 installer\windows\se-caption-generator.iss
; ==============================================================================

#ifndef AppVersion
  #define AppVersion "1.2.0"
#endif
#define AppName "SE Caption Generator"
#define BundleId "com.se.captiongenerator"
#define Root "..\.."

[Setup]
AppId={{6C1F3E52-8A4B-4C1D-9E37-5B2A7D90C4E1}
AppName={#AppName}
AppVersion={#AppVersion}
AppVerName={#AppName} {#AppVersion}
AppPublisher=Shah Emtiaj
AppPublisherURL=https://shahemtiaj.gumroad.com/l/secaptiongenerator
AppSupportURL=https://shahemtiaj.com
DefaultDirName={userappdata}\{#AppName}
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Root}\dist
OutputBaseFilename=SE-Caption-Generator-windows-setup
SetupIconFile={#Root}\brand\se-caption.ico
UninstallDisplayIcon={app}\se-caption.ico
UninstallDisplayName={#AppName}
WizardStyle=modern
WizardImageFile=wizard-large.bmp,wizard-large-200.bmp
WizardSmallImageFile=wizard-small.bmp,wizard-small-200.bmp
; The model barely compresses; fast LZMA keeps build and install quick
Compression=lzma2/fast
SolidCompression=no
CloseApplications=no

[Messages]
WelcomeLabel2=This installs the After Effects panel, the local speech engine and the Whisper Small model (about 500 MB).%n%nPlease quit After Effects before you continue.
FinishedLabel=SE Caption Generator is installed.%n%nOpen After Effects and choose Window > Extensions > SE Caption Generator, then paste your licence key in the License tab.

[Files]
Source: "{#Root}\extension\*"; DestDir: "{userappdata}\Adobe\CEP\extensions\{#BundleId}"; Excludes: "install-config.json,.DS_Store"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#Root}\engine\win\*"; DestDir: "{app}\engine\win"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#Root}\ggml-small.bin"; DestDir: "{app}"; Flags: ignoreversion nocompression
Source: "{#Root}\README.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Root}\CHANGELOG.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Root}\THIRD-PARTY-NOTICES.txt"; DestDir: "{app}"; Flags: ignoreversion
Source: "{#Root}\brand\se-caption.ico"; DestDir: "{app}"; Flags: ignoreversion

[Dirs]
Name: "{app}\temp"
Name: "{app}\output"

[Registry]
; Allow unsigned CEP panels (PlayerDebugMode) for After Effects CC 2019 - 2026+
Root: HKCU; Subkey: "Software\Adobe\CSXS.9";  ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.10"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.11"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.12"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.13"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.14"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.15"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.16"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.17"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"
Root: HKCU; Subkey: "Software\Adobe\CSXS.18"; ValueType: string; ValueName: "PlayerDebugMode"; ValueData: "1"

[UninstallDelete]
Type: filesandordirs; Name: "{app}\temp"
Type: filesandordirs; Name: "{app}\output"
Type: files; Name: "{userappdata}\Adobe\CEP\extensions\{#BundleId}\install-config.json"
Type: dirifempty; Name: "{userappdata}\Adobe\CEP\extensions\{#BundleId}"

[Code]
const
  FILE_ATTRIBUTE_REPARSE_POINT = $400;

function CepTarget(): String;
begin
  Result := ExpandConstant('{userappdata}\Adobe\CEP\extensions\{#BundleId}');
end;

function JsonEscape(S: String): String;
begin
  StringChangeEx(S, '\', '\\', True);
  StringChangeEx(S, '"', '\"', True);
  Result := S;
end;

{ An older install.bat created a junction to the zip folder. Remove only the
  link itself (never what it points to), or an old copied folder. }
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  T: String;
  Rec: TFindRec;
  IsLink: Boolean;
begin
  Result := '';
  T := CepTarget();
  if DirExists(T) then
  begin
    IsLink := False;
    if FindFirst(T, Rec) then
    begin
      IsLink := (Rec.Attributes and FILE_ATTRIBUTE_REPARSE_POINT) <> 0;
      FindClose(Rec);
    end;
    if IsLink then
    begin
      if not RemoveDir(T) then
        Result := 'Could not remove the old extension link at ' + T + '. Delete it and run the installer again.';
    end
    else
      DelTree(T, True, True, True);
  end;
end;

procedure CurStepChanged(CurStep: TSetupStep);
var
  App, Json: String;
  Lines: TArrayOfString;
begin
  if CurStep = ssPostInstall then
  begin
    App := ExpandConstant('{app}');
    Json := '{"rootDir":"' + JsonEscape(App) + '",' +
            '"engineDir":"' + JsonEscape(App + '\engine\win') + '",' +
            '"modelPath":"' + JsonEscape(App + '\ggml-small.bin') + '",' +
            '"installedAt":"' + GetDateTimeString('yyyy-mm-dd"T"hh:nn:ss', '-', ':') + '",' +
            '"installer":"inno"}';
    { UTF-8 so user names with non-English letters survive (the panel strips the BOM) }
    SetArrayLength(Lines, 1);
    Lines[0] := Json;
    SaveStringsToUTF8File(CepTarget() + '\install-config.json', Lines, False);
  end;
end;
