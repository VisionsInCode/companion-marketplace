param([ValidateSet('Check', 'Capture')][string]$Action = 'Check')
$ErrorActionPreference = 'Stop'
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'capture.cs')
    if ($Action -eq 'Check') {
        # Compilation and enumeration only. Never opens a device or starts recording.
        [Console]::Out.WriteLine([VoiceCompanion.NativeCapture]::Check())
        exit 0
    }
    [Console]::Error.WriteLine('{"type":"prepared"}')
    exit [VoiceCompanion.NativeCapture]::Run()
} catch {
    # Do not expose exception strings, paths, or captured audio.
    [Console]::Error.WriteLine('{"type":"error","code":"NATIVE_HELPER_FAILED"}')
    exit 2
}
