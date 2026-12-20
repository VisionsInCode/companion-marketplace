#requires -Version 5.1
param([switch]$VerifyOnly, [string]$ProjectRoot = (Join-Path $PSScriptRoot '..'))

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem

$script:VoicePins = [ordered]@{
    Release = 'b5454'
    ReleaseUrl = 'https://github.com/ggml-org/whisper.cpp/releases/tag/b5454'
    ArchiveUrl = 'https://github.com/ggml-org/whisper.cpp/releases/download/b5454/whisper-bin-x64.zip'
    ArchiveSha256 = '6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb'
    SourceCommit = 'd1be6fde11ac6e0407606b4e42fe72d34add8037'
    SourceVersion = 'v1.9.5'
    LicenseUrl = 'https://github.com/ggml-org/whisper.cpp/blob/d1be6fde11ac6e0407606b4e42fe72d34add8037/LICENSE'
    ModelUrl = 'https://huggingface.co/ggerganov/whisper.cpp/resolve/fb5ed9369c26eaf08392504d8446da431e0fffb9/ggml-base.bin'
    ModelRevision = 'fb5ed9369c26eaf08392504d8446da431e0fffb9'
    ModelSha256 = '60ed5bc3dd14eea856493d334349b405782ddcaf0028d4b5df4088345fba2efe'
    ModelSize = 147951465L
    ModelLicenseUrl = 'https://huggingface.co/ggerganov/whisper.cpp/blob/fb5ed9369c26eaf08392504d8446da431e0fffb9/README.md'
}
$script:VoiceRuntimeNames = @(
    'whisper.dll', 'ggml.dll', 'ggml-base.dll',
    'ggml-cpu-alderlake.dll', 'ggml-cpu-cannonlake.dll', 'ggml-cpu-cascadelake.dll',
    'ggml-cpu-haswell.dll', 'ggml-cpu-icelake.dll', 'ggml-cpu-sandybridge.dll',
    'ggml-cpu-skylakex.dll', 'ggml-cpu-sse42.dll', 'ggml-cpu-x64.dll'
)
# These adjacent libraries belong to other executables in this exact release archive.
$script:VoiceUnrelatedDllNames = @('llama.dll', 'parakeet.dll', 'SDL2.dll')

function Assert-PlainDirectory([string]$Path) {
    if (Test-Path -LiteralPath $Path) {
        $item = Get-Item -LiteralPath $Path -Force
        if (-not $item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Expected an ordinary directory, refusing linked or non-directory path: $Path"
        }
    } else {
        [void][IO.Directory]::CreateDirectory($Path)
    }
}

function Assert-PlainFile([string]$Path) {
    $item = Get-Item -LiteralPath $Path -Force
    if ($item.PSIsContainer -or ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
        throw "Expected an ordinary file, refusing linked or directory path: $Path"
    }
}

function Get-Sha256([string]$Path) {
    Assert-PlainFile $Path
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Assert-PinnedFile([string]$Path, [string]$Sha256, [long]$Size = -1) {
    if ((Get-Sha256 $Path) -cne $Sha256) { throw "SHA256 mismatch; existing evidence is unchanged: $Path" }
    if ($Size -ge 0 -and (Get-Item -LiteralPath $Path -Force).Length -ne $Size) {
        throw "Size mismatch; existing evidence is unchanged: $Path"
    }
}

function Get-PinnedDownload([string]$Url, [string]$Path, [string]$Sha256, [long]$Size = -1, [switch]$Offline) {
    if (Test-Path -LiteralPath $Path) {
        Assert-PinnedFile $Path $Sha256 $Size
        return
    }
    if ($Offline) { throw "Missing pinned asset in verify-only mode: $Path" }
    $partial = Join-Path ([IO.Path]::GetDirectoryName($Path)) ([IO.Path]::GetFileName($Path) + '.' + [guid]::NewGuid().ToString('N') + '.download')
    # One request, no retry. Preserve failed/invalid downloads for inspection.
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    Invoke-WebRequest -Uri $Url -OutFile $partial -UseBasicParsing -TimeoutSec 900
    Assert-PinnedFile $partial $Sha256 $Size
    [IO.File]::Move($partial, $Path)
}

function Get-SafeArchiveEntries([IO.Compression.ZipArchive]$Zip, [string]$Destination) {
    $root = [IO.Path]::GetFullPath($Destination).TrimEnd([char[]]'\/') + [IO.Path]::DirectorySeparatorChar
    $seen = [Collections.Generic.HashSet[string]]::new([StringComparer]::OrdinalIgnoreCase)
    foreach ($entry in $Zip.Entries) {
        $name = $entry.FullName.Replace('\', '/')
        if (-not $name -or $name.StartsWith('/') -or $name.Contains(':')) { throw 'Unsafe absolute ZIP entry.' }
        $directory = $name.EndsWith('/')
        $parts = $name.TrimEnd('/').Split('/')
        foreach ($part in $parts) {
            if (-not $part -or $part -in @('.', '..') -or $part -match '[<>:"|?*\x00-\x1f]' -or
                $part -match '[. ]$' -or $part -match '^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(\.|$)') {
                throw 'Unsafe ZIP path component.'
            }
        }
        $path = [IO.Path]::GetFullPath([IO.Path]::Combine($Destination, ($parts -join [IO.Path]::DirectorySeparatorChar)))
        if (-not $path.StartsWith($root, [StringComparison]::OrdinalIgnoreCase) -or -not $seen.Add($path)) {
            throw 'Unsafe or duplicate ZIP path.'
        }
        $unixType = ($entry.ExternalAttributes -shr 16) -band 0xF000
        if ($unixType -eq 0xA000) { throw 'Symbolic links are not permitted in the ZIP.' }
        [pscustomobject]@{ Entry = $entry; Name = $name; Directory = $directory }
    }
}

function Get-StreamSha256([IO.Stream]$Stream) {
    $hash = [Security.Cryptography.SHA256]::Create()
    try { return [BitConverter]::ToString($hash.ComputeHash($Stream)).Replace('-', '').ToLowerInvariant() }
    finally { $hash.Dispose() }
}

function Install-WhisperArchive([string]$Archive, [string]$ArchiveSha256, [string]$Destination, [switch]$Offline) {
    # Validate the complete archive before opening it, and every entry before extracting any.
    Assert-PinnedFile $Archive $ArchiveSha256
    $zip = [IO.Compression.ZipFile]::OpenRead($Archive)
    try {
        $entries = @(Get-SafeArchiveEntries $zip $Destination)
        $executables = @($entries | Where-Object { -not $_.Directory -and ($_.Name.Split('/')[-1] -ieq 'whisper-cli.exe') })
        if ($executables.Count -ne 1) { throw 'Expected exactly one whisper-cli.exe in the pinned archive.' }
        $exeEntry = $executables[0]
        $prefix = $exeEntry.Name.Substring(0, $exeEntry.Name.Length - 'whisper-cli.exe'.Length)
        $runtime = @($entries | Where-Object {
            -not $_.Directory -and $_.Name.StartsWith($prefix, [StringComparison]::OrdinalIgnoreCase) -and
            -not $_.Name.Substring($prefix.Length).Contains('/') -and $_.Name.EndsWith('.dll', [StringComparison]::OrdinalIgnoreCase)
        })
        foreach ($name in $script:VoiceRuntimeNames) {
            if (@($runtime | Where-Object { $_.Name.Substring($prefix.Length) -ieq $name }).Count -ne 1) {
                throw "Pinned archive is missing required adjacent runtime DLL: $name"
            }
        }
        foreach ($item in $runtime) {
            if ($item.Name.Substring($prefix.Length) -notin $script:VoiceRuntimeNames -and
                $item.Name.Substring($prefix.Length) -notin $script:VoiceUnrelatedDllNames) {
                throw "Pinned archive contains an unapproved adjacent DLL; confirm its role before updating the allowlist: $($item.Name)"
            }
        }
        $assets = @($exeEntry) + @($runtime | Where-Object { $_.Name.Substring($prefix.Length) -in $script:VoiceRuntimeNames } | Sort-Object Name)
        $descriptions = @($assets | ForEach-Object {
            $stream = $_.Entry.Open()
            try { $sha = Get-StreamSha256 $stream } finally { $stream.Dispose() }
            [pscustomobject]@{ Entry = $_.Entry; Path = Join-Path $Destination $_.Name.Substring($prefix.Length); Sha256 = $sha }
        })
        if (Test-Path -LiteralPath $Destination) {
            Assert-PlainDirectory $Destination
            $installed = @(Get-ChildItem -LiteralPath $Destination -Force)
            if ($installed.Count -ne $descriptions.Count) { throw 'Existing runtime directory contains unexpected or missing files; refusing overwrite.' }
            foreach ($asset in $descriptions) { Assert-PinnedFile $asset.Path $asset.Sha256 }
        } else {
            if ($Offline) { throw "Missing runtime directory in verify-only mode: $Destination" }
            $stage = $Destination + '.' + [guid]::NewGuid().ToString('N') + '.extracting'
            Assert-PlainDirectory $stage
            foreach ($asset in $descriptions) {
                $stream = $asset.Entry.Open()
                $output = $null
                try {
                    $output = [IO.File]::Open((Join-Path $stage ([IO.Path]::GetFileName($asset.Path))), [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
                    $stream.CopyTo($output)
                } finally {
                    if ($null -ne $output) { $output.Dispose() }
                    $stream.Dispose()
                }
                Assert-PinnedFile (Join-Path $stage ([IO.Path]::GetFileName($asset.Path))) $asset.Sha256
            }
            [IO.Directory]::Move($stage, $Destination)
        }
        return $descriptions | ForEach-Object { [ordered]@{ path = [IO.Path]::GetFullPath($_.Path); sha256 = $_.Sha256 } }
    } finally { $zip.Dispose() }
}

function Save-ImmutableText([string]$Path, [string]$Text, [switch]$Offline, [switch]$Json) {
    if (Test-Path -LiteralPath $Path) {
        Assert-PlainFile $Path
        $existing = [IO.File]::ReadAllText($Path)
        if ($Json -and $existing -cne $Text) {
            # Windows PowerShell 5.1 and PowerShell 7 format the same manifest differently.
            $previousManifest = ConvertFrom-Json -InputObject $existing
            $nextManifest = ConvertFrom-Json -InputObject $Text
            # The shells also collate filename punctuation differently.
            $previousManifest.runtimeFiles = @($previousManifest.runtimeFiles | Sort-Object path)
            $nextManifest.runtimeFiles = @($nextManifest.runtimeFiles | Sort-Object path)
            $existing = $previousManifest | ConvertTo-Json -Depth 8 -Compress
            $Text = $nextManifest | ConvertTo-Json -Depth 8 -Compress
        }
        if ($existing -cne $Text) { throw "Existing metadata differs; refusing overwrite: $Path" }
        return
    }
    if ($Offline) { throw "Missing metadata in verify-only mode: $Path" }
    $partial = $Path + '.' + [guid]::NewGuid().ToString('N') + '.partial'
    $stream = [IO.File]::Open($partial, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write, [IO.FileShare]::None)
    try {
        $bytes = [Text.UTF8Encoding]::new($false).GetBytes($Text)
        $stream.Write($bytes, 0, $bytes.Length)
    } finally { $stream.Dispose() }
    [IO.File]::Move($partial, $Path)
}

function Invoke-VoiceSetup([switch]$Offline) {
    $project = [IO.Path]::GetFullPath($ProjectRoot)
    $local = Join-Path $project '.local'
    $root = Join-Path $local 'voice-deps'
    if ($env:OS -ne 'Windows_NT' -or [Runtime.InteropServices.RuntimeInformation]::OSArchitecture -ne [Runtime.InteropServices.Architecture]::X64) {
        throw 'This pinned standalone setup supports Windows x64 only.'
    }
    if ($Offline -and -not (Test-Path -LiteralPath (Join-Path $root 'manifest.json') -PathType Leaf)) { throw 'Voice dependencies are not installed.' }
    Assert-PlainDirectory $local
    Assert-PlainDirectory $root
    $installLock = $null
    if (-not $Offline) {
        # Windows releases this exclusive handle even if the installer exits mid-download.
        $lockPath = Join-Path $root '.install.lock'
        if (Test-Path -LiteralPath $lockPath) { Assert-PlainFile $lockPath }
        $installLock = [IO.File]::Open($lockPath, [IO.FileMode]::OpenOrCreate, [IO.FileAccess]::Write, [IO.FileShare]::None)
    }
    try { Initialize-VoiceFiles $root -Offline:$Offline }
    finally { if ($null -ne $installLock) { $installLock.Dispose() } }
}

function Initialize-VoiceFiles([string]$root, [switch]$Offline) {
    $archive = Join-Path $root 'whisper-bin-x64-b5454.zip'
    $model = Join-Path $root 'ggml-base.bin'
    Get-PinnedDownload $script:VoicePins.ArchiveUrl $archive $script:VoicePins.ArchiveSha256 -Offline:$Offline
    $assets = @(Install-WhisperArchive $archive $script:VoicePins.ArchiveSha256 (Join-Path $root 'whisper-b5454') -Offline:$Offline)
    Get-PinnedDownload $script:VoicePins.ModelUrl $model $script:VoicePins.ModelSha256 $script:VoicePins.ModelSize -Offline:$Offline
    $source = [ordered]@{
        releaseUrl = $script:VoicePins.ReleaseUrl
        archiveUrl = $script:VoicePins.ArchiveUrl
        archiveSha256 = $script:VoicePins.ArchiveSha256
        sourceCommit = $script:VoicePins.SourceCommit
        sourceVersion = $script:VoicePins.SourceVersion
        license = 'MIT'
        licenseUrl = $script:VoicePins.LicenseUrl
        modelUrl = $script:VoicePins.ModelUrl
        modelRevision = $script:VoicePins.ModelRevision
        modelLicense = 'MIT'
        modelLicenseUrl = $script:VoicePins.ModelLicenseUrl
    }
    $notices = @"
Standalone whisper.cpp $($script:VoicePins.Release) ($($script:VoicePins.SourceVersion)), MIT license.
Source commit: $($script:VoicePins.SourceCommit)
Upstream license and copyright notices: $($script:VoicePins.LicenseUrl)
The verified original archive is retained unchanged at: $archive
Archive SHA256: $($script:VoicePins.ArchiveSha256)

whisper.cpp upstream LICENSE, preserved from the pinned source commit:

MIT License

Copyright (c) 2023-2026 The ggml authors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN
THE SOFTWARE.

ggml-base.bin from ggerganov/whisper.cpp, MIT license.
Pinned model revision: $($script:VoicePins.ModelRevision)
Upstream model card and license: $($script:VoicePins.ModelLicenseUrl)
Model SHA256: $($script:VoicePins.ModelSha256)
"@
    $noticePath = Join-Path $root 'UPSTREAM-NOTICES.txt'
    Save-ImmutableText $noticePath ($notices.Replace("`r`n", "`n") + "`n") -Offline:$Offline
    $manifest = [ordered]@{
        schemaVersion = 1
        release = $script:VoicePins.Release
        source = $script:VoicePins.ArchiveUrl
        provenance = $source
        executable = @($assets | Where-Object { [IO.Path]::GetFileName($_.path) -ieq 'whisper-cli.exe' })[0]
        model = [ordered]@{ path = $model; sha256 = $script:VoicePins.ModelSha256 }
        runtimeFiles = @($assets | Where-Object { [IO.Path]::GetFileName($_.path) -ine 'whisper-cli.exe' })
        archive = [ordered]@{ path = $archive; sha256 = $script:VoicePins.ArchiveSha256 }
        notices = [ordered]@{ path = $noticePath; sha256 = Get-Sha256 $noticePath }
    }
    $manifestPath = Join-Path $root 'manifest.json'
    Save-ImmutableText $manifestPath (($manifest | ConvertTo-Json -Depth 8) + "`n") -Offline:$Offline -Json
    Write-Output "Verified standalone voice dependencies: $manifestPath"
}

# Dot-sourcing exposes pure verification/extraction helpers for offline fixture tests.
if ($MyInvocation.InvocationName -ne '.') { Invoke-VoiceSetup -Offline:$VerifyOnly }
