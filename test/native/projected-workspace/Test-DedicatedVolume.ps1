#Requires -Version 7.0
# Run in the disposable Windows QA guest as an administrator. The only disk
# initialized or formatted is an owned, newly created and attached VHDX.
[CmdletBinding()]
param(
    [string]$NodeRuntime,
    [string]$PythonRuntime
)

$ErrorActionPreference = 'Stop'
if ([bool]$NodeRuntime -ne [bool]$PythonRuntime) { throw 'Supply both runtime paths or omit both.' }
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if (!$principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) {
    throw 'The dedicated volume probe requires an elevated QA guest session.'
}
$tempPath = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
$drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($tempPath))
if ($drive.DriveType -ne 'Fixed') { throw 'The QA guest temporary directory must be on a local fixed volume.' }
for ($directory = [IO.DirectoryInfo]::new($tempPath); $null -ne $directory; $directory = $directory.Parent) {
    if ($directory.Attributes -band [IO.FileAttributes]::ReparsePoint) {
        throw 'The QA guest temporary directory has a reparse-point ancestor.'
    }
}

$fixture = [IO.Directory]::CreateTempSubdirectory('KidChatSandbox-volume-')
$imagePath = Join-Path $fixture.FullName 'workspace.vhdx'
$commandsPath = Join-Path $fixture.FullName 'diskpart.txt'
$diskpart = Join-Path ([Environment]::SystemDirectory) 'diskpart.exe'
try {
    $usedLetters = @(Get-Volume | Where-Object DriveLetter | ForEach-Object { [string]$_.DriveLetter })
    $letter = @('E', 'F', 'G', 'H', 'X', 'Y', 'Z') | Where-Object { $_ -notin $usedLetters } | Select-Object -First 1
    if (!$letter) { throw 'The dedicated volume probe needs a free local drive letter.' }

    [IO.File]::WriteAllLines($commandsPath, @(
        ('create vdisk file="{0}" maximum=128 type=expandable' -f $imagePath)
        ('select vdisk file="{0}"' -f $imagePath)
        'attach vdisk'
    ), [Text.Encoding]::Default)
    & $diskpart /s $commandsPath
    if ($LASTEXITCODE -ne 0) { throw "DiskPart failed to create or attach the owned VHDX ($LASTEXITCODE)." }

    $image = Get-DiskImage -ImagePath $imagePath
    $disks = @($image | Get-Disk)
    if (!$image.Attached -or $disks.Count -ne 1 -or $disks[0].PartitionStyle -ne 'RAW' -or
        $disks[0].Size -ne 128MB -or $disks[0].BusType -ne 'File Backed Virtual') {
        throw 'The owned VHDX did not resolve to one new raw 128 MiB file-backed virtual disk.'
    }
    $ownedDisk = Initialize-Disk -InputObject $disks[0] -PartitionStyle GPT -PassThru
    $partition = New-Partition -InputObject $ownedDisk -UseMaximumSize -DriveLetter $letter
    $partition | Format-Volume -FileSystem NTFS -NewFileSystemLabel 'KidChat-QA' -Confirm:$false | Out-Null

    $project = Join-Path $PSScriptRoot 'KidChat.ProjectedWorkspace.Tests.csproj'
    $root = '{0}:\' -f $letter
    $probe = @('--separate-volume-check', $root)
    if ($NodeRuntime) { $probe += @($NodeRuntime, $PythonRuntime) }
    & dotnet run --project $project -c Release -- @probe
    if ($LASTEXITCODE -ne 0) { throw "The dedicated volume probe failed ($LASTEXITCODE)." }
} finally {
    if (Test-Path -LiteralPath $imagePath -PathType Leaf) {
        $ownedImage = Get-DiskImage -ImagePath $imagePath
        if ($ownedImage.Attached) { Dismount-DiskImage -InputObject $ownedImage | Out-Null }
        if ((Get-DiskImage -ImagePath $imagePath).Attached) { throw 'The owned VHDX is still attached. Its file was retained.' }
        Remove-Item -LiteralPath $imagePath
    }
    if (Test-Path -LiteralPath $commandsPath -PathType Leaf) { Remove-Item -LiteralPath $commandsPath }
    Remove-Item -LiteralPath $fixture.FullName
}
