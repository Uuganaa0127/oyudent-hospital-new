# Build with the Windows tools already on the machine. No package download,
# elevation, installation, custom installer action or model bundling.
[CmdletBinding()]
param(
    [string]$Stage = 'C:\workspace\cad-desktop-win\stage',
    [string]$OutputPath = 'C:\workspace\oyudent-cad-release\Oyudent-CAD-0.4.0-Windows-x64.msi',
    [switch]$VerifyOnly
)
$ErrorActionPreference = 'Stop'
if ($PSVersionTable.PSEdition -ne 'Desktop') {
    # Windows Installer uses indexed COM properties exposed in Windows PowerShell.
    $extra = @()
    if ($VerifyOnly) { $extra += '-VerifyOnly' }
    & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy RemoteSigned -File $PSCommandPath -Stage $Stage -OutputPath $OutputPath @extra
    if ($LASTEXITCODE) { throw 'MSI packaging failed.' }
    return
}
if (![IO.Path]::IsPathRooted($Stage)) { $Stage = Join-Path $PSScriptRoot $Stage }
if (![IO.Path]::IsPathRooted($OutputPath)) { $OutputPath = Join-Path $PSScriptRoot $OutputPath }
$Stage = (Resolve-Path -LiteralPath $Stage).ProviderPath
$OutputPath = [IO.Path]::GetFullPath($OutputPath)
if ([IO.Path]::GetExtension($OutputPath) -ne '.msi') { throw 'Expected an .msi output path.' }
$dest = [IO.Path]::GetDirectoryName($OutputPath)
$null = [IO.Directory]::CreateDirectory($dest)

# For a major upgrade change ProductCode and ProductVersion together.
# Keep UpgradeCode and each component GUID for its installed relative path.
$product = '{AC661538-CBD5-4D25-82F3-42CED70E77FF}'
$upgrade = '{8234CB26-739E-4828-9FC8-084810333470}'
# Display version 0.4.0 uses a monotonic installer version for users upgrading from 1.2.0.
$version = '1.5.0'
# Explicit allow-list keeps private data, weights, test files and caches out.
$manifest = @(
    @('Oyudent-CAD.exe', 'OYUCAD.EXE', '{7461E1E6-3790-4195-BB8E-763632F7E3B2}'),
    @('Microsoft.Web.WebView2.Core.dll','WEB2CORE.DLL','{3BF3B6EA-F04B-444B-B179-0BEF26E9FC76}'),
    @('Microsoft.Web.WebView2.Wpf.dll','WEB2WPF.DLL','{48793FAA-0D79-4F3E-AC7D-11CD6DA93175}'),
    @('WebView2Loader.dll','WEB2LOAD.DLL','{234A8147-854F-45FD-9199-8056131835DB}')
)
$payload = for ($j=0; $j -lt $manifest.Count; ++$j) {
    $rel, $shortName, $guid = $manifest[$j]
    $file = Get-Item -LiteralPath (Join-Path $Stage $rel)
    if ($file.PSIsContainer -or !$file.Length -or $file.Length -gt [int]::MaxValue) { throw "Invalid payload $rel" }
    $dir = 'INSTALLDIR'
    $longName = if ($shortName -ceq $file.Name) {$file.Name} else {"$shortName|$($file.Name)"}
    $n = '{0:D3}' -f ($j+1)
    [pscustomobject]@{Id="F$n";Comp="C$n";Key="R$n";Seq=$j+1;Guid=$guid;Relative=$rel;Dest=$dir;Name=$longName;File=$file}
}
$installer = New-Object -ComObject WindowsInstaller.Installer
$sql = @{}
function Close-InstallerObject($Object) {
    $null=[Runtime.InteropServices.Marshal]::FinalReleaseComObject($Object)
}
function New-InstallerTable([string]$table,[string]$fields,[string]$key) {
    $view = $db.OpenView("CREATE TABLE ``$table`` ($fields PRIMARY KEY $key)")
    $view.Execute()
    $view.Close()
    Close-InstallerObject $view
    $columns = [regex]::Matches($fields,'`[A-Za-z0-9_]+`') | ForEach-Object {$_.Value}
    $marks = (@('?') * $columns.Count) -join ','
    $sql[$table] = "INSERT INTO ``$table`` ($($columns -join ',')) VALUES ($marks)"
}
function Add-InstallerRow([string]$table,[object[]]$values) {
    $row = $installer.CreateRecord($values.Length)
    for ($k=0;$k -lt $values.Length;$k++){
        $value = $values[$k]
        if ($null -eq $value) {continue}
        if ($value -is [string]) { $row.StringData($k+1) = $value }
        else { $row.IntegerData($k+1) = [int]$value }
    }
    $view=$db.OpenView($sql[$table])
    $view.Execute($row)
    $view.Close()
    Close-InstallerObject $view
    Close-InstallerObject $row
}
function New-InstallerDatabase([string]$path,[string]$cabinet){
    $db=$installer.OpenDatabase($path,3)
    $summary=$db.SummaryInformation(20)
    $summary.Property(1)=1252
    $summary.Property(2)='Installation Database'
    $summary.Property(3)='Oyudent CAD'
    $summary.Property(4)='Oyudent'
    $summary.Property(5)='Installer,MSI'
    $summary.Property(7)='x64;1033'
    $summary.Property(9)=[guid]::NewGuid().ToString('B').ToUpperInvariant()
    $summary.Property(14)=500
    # Compressed source (2) and no elevated privileges required (8).
    $summary.Property(15)=10
    $summary.Property(18)='Oyudent packaging tools'
    $summary.Property(19)=2
    $summary.Persist()
    Close-InstallerObject $summary

    New-InstallerTable Property '`Property` CHAR(72) NOT NULL, `Value` CHAR(0) NOT NULL LOCALIZABLE' '`Property`'
    $properties=[ordered]@{
        ProductName='Oyudent CAD'; ProductCode=$product; UpgradeCode=$upgrade; ProductVersion=$version
        Manufacturer='Oyudent'; ProductLanguage='1033'; INSTALLLEVEL='1'; ARPNOMODIFY='1'
        SecureCustomProperties='OLDVERSIONS;NEWERFOUND'
    }
    foreach($pair in $properties.GetEnumerator()){ Add-InstallerRow Property @($pair.Key,$pair.Value) }

    New-InstallerTable Directory '`Directory` CHAR(72) NOT NULL, `Directory_Parent` CHAR(72), `DefaultDir` CHAR(255) NOT NULL LOCALIZABLE' '`Directory`'
    Add-InstallerRow Directory @('TARGETDIR',$null,'SourceDir')
    Add-InstallerRow Directory @('LocalAppDataFolder','TARGETDIR','.')
    Add-InstallerRow Directory @('UserPrograms','LocalAppDataFolder','Programs')
    Add-InstallerRow Directory @('INSTALLDIR','UserPrograms','OYUCAD|Oyudent CAD')
    Add-InstallerRow Directory @('ProgramMenuFolder','TARGETDIR','.')

    New-InstallerTable Feature '`Feature` CHAR(38) NOT NULL, `Feature_Parent` CHAR(38), `Title` CHAR(64) LOCALIZABLE, `Description` CHAR(255) LOCALIZABLE, `Display` SHORT, `Level` SHORT NOT NULL, `Directory_` CHAR(72), `Attributes` SHORT NOT NULL' '`Feature`'
    Add-InstallerRow Feature @('Main',$null,'Oyudent CAD','Offline dental design application',1,1,'INSTALLDIR',8)
    New-InstallerTable Component '`Component` CHAR(72) NOT NULL, `ComponentId` CHAR(38), `Directory_` CHAR(72) NOT NULL, `Attributes` SHORT NOT NULL, `Condition` CHAR(255), `KeyPath` CHAR(72)' '`Component`'
    New-InstallerTable FeatureComponents '`Feature_` CHAR(38) NOT NULL, `Component_` CHAR(72) NOT NULL' '`Feature_`, `Component_`'
    New-InstallerTable Registry '`Registry` CHAR(72) NOT NULL, `Root` SHORT NOT NULL, `Key` CHAR(255) NOT NULL LOCALIZABLE, `Name` CHAR(255) LOCALIZABLE, `Value` CHAR(0) LOCALIZABLE, `Component_` CHAR(72) NOT NULL' '`Registry`'
    New-InstallerTable File '`File` CHAR(72) NOT NULL, `Component_` CHAR(72) NOT NULL, `FileName` CHAR(255) NOT NULL LOCALIZABLE, `FileSize` LONG NOT NULL, `Version` CHAR(72), `Language` CHAR(20), `Attributes` SHORT, `Sequence` SHORT NOT NULL' '`File`'
    foreach($item in $payload){
        # Every 64-bit per-user component owns a uniquely named HKCU key path.
        Add-InstallerRow Component @($item.Comp,$item.Guid,$item.Dest,260,$null,$item.Key)
        Add-InstallerRow FeatureComponents @('Main',$item.Comp)
        Add-InstallerRow Registry @($item.Key,1,'Software\Oyudent\CAD\Installer',$item.Id,'[ProductVersion]',$item.Comp)
        $fv=$null
        if ($item.File.Extension -in '.dll','.exe'){
            $info=$item.File.VersionInfo
            if ($info.FileVersion) { $fv=@($info.FileMajorPart,$info.FileMinorPart,$info.FileBuildPart,$info.FilePrivatePart) -join '.' }
        }
        Add-InstallerRow File @($item.Id,$item.Comp,$item.Name,$item.File.Length,$fv,$null,512,$item.Seq)
    }
    New-InstallerTable Shortcut '`Shortcut` CHAR(72) NOT NULL, `Directory_` CHAR(72) NOT NULL, `Name` CHAR(128) NOT NULL LOCALIZABLE, `Component_` CHAR(72) NOT NULL, `Target` CHAR(72) NOT NULL, `Arguments` CHAR(255), `Description` CHAR(255) LOCALIZABLE, `Hotkey` SHORT, `Icon_` CHAR(72), `IconIndex` SHORT, `ShowCmd` SHORT, `WkDir` CHAR(72), `DisplayResourceDLL` CHAR(255), `DisplayResourceId` SHORT, `DescriptionResourceDLL` CHAR(255), `DescriptionResourceId` SHORT' '`Shortcut`'
    Add-InstallerRow Shortcut @('Launch','ProgramMenuFolder','OYUCAD|Oyudent CAD','C001','[#F001]',$null,'Oyudent CAD',$null,$null,$null,1,'INSTALLDIR',$null,$null,$null,$null)
    # Only delete directories if empty. Case files and logs are never globbed.
    New-InstallerTable RemoveFile '`FileKey` CHAR(72) NOT NULL, `Component_` CHAR(72) NOT NULL, `FileName` CHAR(255) LOCALIZABLE, `DirProperty` CHAR(72) NOT NULL, `InstallMode` SHORT NOT NULL' '`FileKey`'
    Add-InstallerRow RemoveFile @('EmptyApp','C001',$null,'INSTALLDIR',2)

    New-InstallerTable Media '`DiskId` SHORT NOT NULL, `LastSequence` SHORT NOT NULL, `DiskPrompt` CHAR(64) LOCALIZABLE, `Cabinet` CHAR(255), `VolumeLabel` CHAR(32), `Source` CHAR(72)' '`DiskId`'
    Add-InstallerRow Media @(1,$payload.Count,$null,'#payload.cab',$null,$null)
    $row=$installer.CreateRecord(2)
    $row.StringData(1)='payload.cab'
    $row.SetStream(2,$cabinet)
    $view=$db.OpenView('INSERT INTO `_Streams` (`Name`,`Data`) VALUES (?,?)')
    $view.Execute($row)
    $view.Close()
    Close-InstallerObject $view
    Close-InstallerObject $row

    New-InstallerTable Upgrade '`UpgradeCode` CHAR(38) NOT NULL, `VersionMin` CHAR(20), `VersionMax` CHAR(20), `Language` CHAR(255), `Attributes` LONG NOT NULL, `Remove` CHAR(255), `ActionProperty` CHAR(72) NOT NULL' '`UpgradeCode`, `VersionMin`, `VersionMax`, `Language`, `Attributes`'
    Add-InstallerRow Upgrade @($upgrade,$null,$version,$null,0,$null,'OLDVERSIONS')
    Add-InstallerRow Upgrade @($upgrade,$version,$null,$null,2,$null,'NEWERFOUND')
    New-InstallerTable LaunchCondition '`Condition` CHAR(255) NOT NULL, `Description` CHAR(255) NOT NULL LOCALIZABLE' '`Condition`'
    Add-InstallerRow LaunchCondition @('Installed OR (VersionNT64 AND NOT ALLUSERS)','Run this per-user setup on 64-bit Windows.')
    Add-InstallerRow LaunchCondition @('Installed OR NOT NEWERFOUND','A newer version of Oyudent CAD is already installed.')
    $sequence='`Action` CHAR(72) NOT NULL, `Condition` CHAR(255), `Sequence` SHORT'
    New-InstallerTable InstallUISequence $sequence '`Action`'
    New-InstallerTable InstallExecuteSequence $sequence '`Action`'
    $actions=[ordered]@{
        FindRelatedProducts=25;LaunchConditions=100;CostInitialize=800;FileCost=900;CostFinalize=1000
        InstallValidate=1400;InstallInitialize=1500;RemoveExistingProducts=1501;ProcessComponents=1600
        UnpublishFeatures=1800;RemoveRegistryValues=2600;RemoveShortcuts=3200;RemoveFiles=3500
        InstallFiles=4000;CreateShortcuts=4500;WriteRegistryValues=5000;RegisterUser=6000
        RegisterProduct=6100;PublishFeatures=6300;PublishProduct=6400;InstallFinalize=6600
    }
    foreach($step in $actions.GetEnumerator()){
        $condition=if ($step.Key -eq 'RemoveExistingProducts') {'OLDVERSIONS'} else {$null}
        Add-InstallerRow InstallExecuteSequence @($step.Key,$condition,$step.Value)
        if ($step.Value -le 1000) { Add-InstallerRow InstallUISequence @($step.Key,$null,$step.Value) }
    }
    Add-InstallerRow InstallUISequence @('ExecuteAction',$null,1300)
    $db.Commit()
    Close-InstallerObject $db
}

# Stream the cabinet as bytes. COM ReadStream converts binary to strings.
if (!('CadCabinet' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.IO;
using System.Runtime.InteropServices;
public static class CadCabinet {
    [DllImport("msi.dll", CharSet=CharSet.Unicode)] static extern uint MsiOpenDatabase(string file, IntPtr mode, out uint db);
    [DllImport("msi.dll", CharSet=CharSet.Unicode)] static extern uint MsiDatabaseOpenView(uint db, string query, out uint view);
    [DllImport("msi.dll")] static extern uint MsiViewExecute(uint view, uint record);
    [DllImport("msi.dll")] static extern uint MsiViewFetch(uint view, out uint record);
    [DllImport("msi.dll")] static extern uint MsiRecordReadStream(uint record, uint field, [Out] byte[] buf, ref uint size);
    [DllImport("msi.dll")] static extern uint MsiCloseHandle(uint handle);
    static void Check(uint code) { if(code!=0) throw new System.ComponentModel.Win32Exception((int)code); }
    public static void Extract(string file, string cabinet) {
        uint db=0,view=0,record=0;
        try {
            Check(MsiOpenDatabase(file, IntPtr.Zero, out db));
            Check(MsiDatabaseOpenView(db,"SELECT `Data` FROM `_Streams` WHERE `Name`='payload.cab'",out view));
            Check(MsiViewExecute(view,0));
            Check(MsiViewFetch(view,out record));
            byte[] buf=new byte[65536];
            using(var dst=new FileStream(cabinet,FileMode.CreateNew,FileAccess.Write)) {
                while(true){
                    uint n=(uint)buf.Length;
                    Check(MsiRecordReadStream(record,1,buf,ref n));
                    if(n==0)break;
                    dst.Write(buf,0,(int)n);
                }
            }
        } finally {
            if(record!=0) MsiCloseHandle(record);
            if(view!=0) MsiCloseHandle(view);
            if(db!=0) MsiCloseHandle(db);
        }
    }
}
'@
}
function Read-InstallerRows([string]$query){
    $v=$db.OpenView($query)
    $null=$v.Execute()
    while($r=$v.Fetch()){
        $count=$r.GetType().InvokeMember('FieldCount','GetProperty',$null,$r,$null)
        $cells=for($i=1;$i -le $count;$i++){[string]$r.StringData($i)}
        $cells -join ':'
        Close-InstallerObject $r
    }
    $null=$v.Close()
    Close-InstallerObject $v
}
function Test-InstallerDatabase([string]$path){
    $db=$installer.OpenDatabase($path,0)
    $summary=$db.SummaryInformation(0)
    $flags=$summary.GetType().InvokeMember('Property','GetProperty',$null,$summary,@(15))
    Close-InstallerObject $summary
    if ($flags -ne 10) {throw "Unexpected MSI flags $flags"}
    $props=Read-InstallerRows 'SELECT `Property`,`Value` FROM `Property`'
    if ($props -notcontains "ProductCode:$product" -or $props -notcontains "ProductVersion:$version" -or ($props -match '^ALLUSERS:')) {throw 'Wrong MSI product or install scope.'}
    $shortcuts=Read-InstallerRows 'SELECT `Directory_`,`Target`,`WkDir` FROM `Shortcut`'
    if ($shortcuts -ne 'ProgramMenuFolder:[#F001]:INSTALLDIR') {throw 'Missing Start menu shortcut.'}
    $media=Read-InstallerRows 'SELECT `LastSequence`,`Cabinet` FROM `Media`'
    if ($media -ne "$($payload.Count):#payload.cab") {throw 'Invalid embedded media.'}
    $files=@(Read-InstallerRows 'SELECT `File`,`Component_`,`FileName`,`FileSize`,`Sequence` FROM `File`')
    $components=@(Read-InstallerRows 'SELECT `Component`,`Directory_`,`KeyPath` FROM `Component`')
    $roots=@(Read-InstallerRows 'SELECT `Registry`,`Root`,`Component_` FROM `Registry`')
    if ($files.Count -ne $payload.Count -or $components.Count -ne $payload.Count -or $roots.Count -ne $payload.Count) {throw 'Incorrect component count.'}
    foreach($item in $payload){
        if ($files -cnotcontains (@($item.Id,$item.Comp,$item.Name,$item.File.Length,$item.Seq) -join ':') -or
            $components -cnotcontains (@($item.Comp,$item.Dest,$item.Key) -join ':') -or
            $roots -cnotcontains (@($item.Key,1,$item.Comp) -join ':')) {throw "Bad MSI mapping for $($item.Relative)"}
    }
    Close-InstallerObject $db
}
function Close-InstallerHandles {
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}
$work=Join-Path (Split-Path -Parent $Stage) ('.msi-' + [guid]::NewGuid().ToString('N'))
$null=[IO.Directory]::CreateDirectory($work)
Push-Location -LiteralPath $work
try {
    if ($VerifyOnly) {
        $msi=$OutputPath
    } else {
        $msi=Join-Path $work 'build.msi'
        $commands=@(
            '.OPTION EXPLICIT', '.Set CabinetNameTemplate=payload.cab', '.Set DiskDirectoryTemplate=.',
            '.Set Cabinet=on','.Set Compress=on','.Set CompressionType=MSZIP',
            '.Set MaxDiskSize=0','.Set MaxCabinetSize=0','.Set MaxDiskFileCount=0'
        )
        foreach($item in $payload){
            # Use plain file IDs in the cabinet to avoid any path or codepage ambiguity.
            Copy-Item -LiteralPath $item.File.FullName -Destination $item.Id
            $commands+=$item.Id
        }
        Set-Content -LiteralPath 'payload.ddf' -Value $commands -Encoding Ascii
        $cablog=& "$env:SystemRoot\System32\makecab.exe" /F payload.ddf
        if ($LASTEXITCODE -ne 0) {throw ($cablog -join [Environment]::NewLine)}
        New-InstallerDatabase $msi (Join-Path $work 'payload.cab')
        Close-InstallerHandles
    }
    Test-InstallerDatabase $msi
    Close-InstallerHandles
    [CadCabinet]::Extract($msi,(Join-Path $work 'check.cab'))
    $null=New-Item -ItemType Directory -Path 'unpack'
    $result=& "$env:SystemRoot\System32\expand.exe" 'check.cab' '-F:*' 'unpack'
    if ($LASTEXITCODE -ne 0) { throw ($result -join [Environment]::NewLine) }
    $extracted=@(Get-ChildItem -LiteralPath unpack -File)
    if($extracted.Count -ne $payload.Count){throw 'Unexpected extracted file count.'}
    foreach($item in $payload){
        $actual=Get-FileHash -LiteralPath (Join-Path 'unpack' $item.Id) -Algorithm SHA256
        $source=Get-FileHash -LiteralPath $item.File.FullName -Algorithm SHA256
        if ($actual.Hash -ne $source.Hash) {throw "Cabinet mismatch for $($item.Relative)"}
    }
    if (!$VerifyOnly) {
        # Preserve existing Library receipts when a release has already been published.
        if ((Test-Path -LiteralPath $OutputPath) -and
            (Get-Item -LiteralPath $OutputPath -Stream 'user.library-file-id' -ErrorAction SilentlyContinue)) {
            throw 'The selected installer is already in the Library. Choose a fresh output path.'
        }
        [IO.File]::Copy($msi,$OutputPath,$true)
    }
    $package=Get-Item -LiteralPath $OutputPath
    Write-Output "Verified $($payload.Count) files by extraction and SHA-256, per-user components and Start menu shortcut."
    Write-Output "$OutputPath ($($package.Length) bytes)"
    Write-Output "SHA-256 $((Get-FileHash -LiteralPath $OutputPath -Algorithm SHA256).Hash)"
} finally {
    Pop-Location
    Close-InstallerHandles
    # This private directory has one generated subfolder. No recursive removal.
    foreach($dir in (Join-Path $work 'unpack'),$work){
        if (Test-Path -LiteralPath $dir -PathType Container){
            try {
                Get-ChildItem -LiteralPath $dir -File | ForEach-Object { Remove-Item -LiteralPath $_.FullName -Force }
                [IO.Directory]::Delete($dir,$false)
            } catch { Write-Warning "Could not completely clean staging directory $dir" }
        }
    }
}


