; Inno Setup 6 script for the Moth IDE Windows setup wizard.
;
; Built by packaging/windows/build.ps1. `mise run package` must have populated
; dist\MothIDE first. The portrait wizard art comes from the repo's generator.

#ifndef MyAppVersion
  #define MyAppVersion "0.1.0"
#endif

[Setup]
AppId={{cedd7068-8e54-4a3f-8e90-0c6579fbc226}
AppMutex=Local\MothIDE_{{cedd7068-8e54-4a3f-8e90-0c6579fbc226}
AppName=Moth IDE
AppVersion={#MyAppVersion}
AppVerName=Moth IDE {#MyAppVersion}
AppPublisher=Moth
AppPublisherURL=https://github.com/FearThePLOTO/Moth
AppSupportURL=https://github.com/FearThePLOTO/Moth/issues
AppUpdatesURL=https://github.com/FearThePLOTO/Moth/releases
DefaultDirName={localappdata}\Programs\Moth IDE
DefaultGroupName=Moth IDE
DisableProgramGroupPage=yes
DisableWelcomePage=no
DisableDirPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir=..\..\dist
OutputBaseFilename=Moth-v{#MyAppVersion}-windows-setup
SetupIconFile=..\..\moth.ico
UninstallDisplayIcon={app}\MothIDE.exe
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern dark
WizardImageFile=wizard-banner.bmp
WizardSmallImageFile=wizard-small.bmp
CloseApplications=yes

[Languages]
Name: "english"; MessagesFile: "compiler:Default.isl"

[Tasks]
Name: "desktopicon"; Description: "{cm:CreateDesktopIcon}"; GroupDescription: "{cm:AdditionalIcons}"

[Files]
Source: "..\..\dist\MothIDE\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs
Source: "MicrosoftEdgeWebview2Setup.exe"; DestDir: "{tmp}"; Flags: deleteafterinstall

[Icons]
Name: "{userprograms}\Moth IDE"; Filename: "{app}\MothIDE.exe"; WorkingDir: "{app}"; IconFilename: "{app}\MothIDE.exe"; Comment: "Moth MIPS IDE"
Name: "{userdesktop}\Moth IDE"; Filename: "{app}\MothIDE.exe"; WorkingDir: "{app}"; IconFilename: "{app}\MothIDE.exe"; Comment: "Moth MIPS IDE"; Tasks: desktopicon

[Run]
; The bundled Evergreen Bootstrapper needs internet only when WebView2 is absent.
Filename: "{tmp}\MicrosoftEdgeWebview2Setup.exe"; Parameters: "/silent /install"; StatusMsg: "Installing Microsoft Edge WebView2 Runtime..."; Flags: waituntilterminated runhidden; Check: WebView2Missing
Filename: "{app}\MothIDE.exe"; Description: "{cm:LaunchProgram,Moth IDE}"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
; Clean up these app payload paths after Inno removes the registered files.
Type: files; Name: "{app}\MothIDE.exe"
Type: filesandordirs; Name: "{app}\_internal"

[Code]
const
  WebView2Client = '{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}';

function HasRuntimeVersion(RootKey: Integer; const SubKey: String): Boolean;
var
  Version: String;
begin
  Result := False;
  if RegQueryStringValue(RootKey, SubKey + '\' + WebView2Client, 'pv', Version) then
    Result := (Version <> '') and (Version <> '0.0.0.0');
end;

function IsWebView2Installed(): Boolean;
begin
  { The setup is 32-bit, so use the explicit 32/64-bit views: HKLM would be
    redirected to WOW6432Node and miss a 64-bit-only install. }
  Result :=
    HasRuntimeVersion(HKCU, 'Software\Microsoft\EdgeUpdate\Clients') or
    HasRuntimeVersion(HKLM32, 'SOFTWARE\Microsoft\EdgeUpdate\Clients') or
    HasRuntimeVersion(HKLM64, 'SOFTWARE\Microsoft\EdgeUpdate\Clients');
end;

function WebView2Missing(): Boolean;
begin
  Result := not IsWebView2Installed();
end;

procedure CurStepChanged(CurStep: TSetupStep);
begin
  if (CurStep = ssPostInstall) and WebView2Missing() then
  begin
    Log('Microsoft Edge WebView2 Runtime was not detected after installation.');
    if not WizardSilent then
      MsgBox(
        'Moth IDE needs the Microsoft Edge WebView2 Runtime, but it could not be installed automatically (check your internet connection).' + #13#10 + #13#10 +
        'Install it from https://developer.microsoft.com/microsoft-edge/webview2/ and then start Moth IDE.',
        mbError, MB_OK);
  end;
end;
