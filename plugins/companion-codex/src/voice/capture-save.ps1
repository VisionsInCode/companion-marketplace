param(
    [ValidateSet('Check', 'Capture')][string]$Action = 'Check',
    [string]$RequestFile
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
function Resolve-CameraApi {
    Add-Type -AssemblyName System.Runtime.WindowsRuntime
    [Windows.Media.Capture.MediaCapture,Windows.Media.Capture,ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.Capture.MediaCaptureInitializationSettings,Windows.Media.Capture,ContentType=WindowsRuntime] | Out-Null
    [Windows.Media.MediaProperties.ImageEncodingProperties,Windows.Media,ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.StorageFolder,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
    [Windows.Storage.StorageFile,Windows.Storage,ContentType=WindowsRuntime] | Out-Null
    [Windows.Foundation.IAsyncAction,Windows.Foundation,ContentType=WindowsRuntime] | Out-Null
    $script:operationAsTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and $_.IsGenericMethodDefinition -and $_.GetGenericArguments().Count -eq 1 -and
        $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1'
    } | Select-Object -First 1
    $script:actionAsTask = [System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
        $_.Name -eq 'AsTask' -and -not $_.IsGenericMethod -and $_.GetParameters().Count -eq 1 -and
        $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction'
    } | Select-Object -First 1
    if (-not $script:operationAsTask -or -not $script:actionAsTask -or
        -not ([Windows.Media.Capture.MediaCapture].GetMethods() | Where-Object { $_.Name -eq 'CapturePhotoToStorageFileAsync' }) -or
        -not ([Windows.Storage.StorageFolder].GetMethods() | Where-Object { $_.Name -eq 'CreateFileAsync' })) { throw 'Camera APIs are unavailable.' }
    # Resolve both generic operations used later, without invoking either.
    $script:operationAsTask.MakeGenericMethod([Windows.Storage.StorageFolder]) | Out-Null
    $script:operationAsTask.MakeGenericMethod([Windows.Storage.StorageFile]) | Out-Null
}
try {
    Add-Type -Path (Join-Path $PSScriptRoot 'capture-save.cs') -ReferencedAssemblies System.Drawing,System.Windows.Forms
    if ($Action -eq 'Check') {
        # Type/method resolution only. No Screen properties, device enumeration,
        # MediaCapture construction/initialization, or capture of any kind.
        $cameraApiAvailable = $false
        try { Resolve-CameraApi; $cameraApiAvailable = $true } catch { }
        @{ ok = $true; scope = 'helper-compilation-and-camera-api-only'; deviceOpened = $false;
            screenHelperAvailable = $true; cameraApiAvailable = $cameraApiAvailable } | ConvertTo-Json -Compress
        exit 0
    }
    $request = Get-Content -LiteralPath $RequestFile -Raw | ConvertFrom-Json
    if ($request.kind -cnotin @('camera', 'screen') -or $request.id -cnotmatch '^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$') { throw 'Invalid capture action.' }
    $local = [IO.Path]::GetFullPath($request.localRoot)
    if (-not [IO.Path]::IsPathRooted($request.localRoot) -or (Split-Path $local -Leaf) -cne '.local') { throw 'Invalid local root.' }
    $folder = Join-Path $local 'captures'
    $expectedRequest = Join-Path $folder ('capture-' + $request.id + '.request.json')
    if (-not [string]::Equals([IO.Path]::GetFullPath($RequestFile), $expectedRequest, [StringComparison]::OrdinalIgnoreCase)) { throw 'Invalid request location.' }
    foreach ($target in @($RequestFile, $folder, $local)) {
        $item = Get-Item -LiteralPath $target -Force
        if ($item.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'Capture paths cannot be links.' }
    }
    $output = Join-Path $folder ('capture-' + $request.id + '.jpg')
    if ([IO.File]::Exists($output)) { throw 'Image already exists.' }
    if ($request.kind -ceq 'screen') {
        [VoiceCompanion.CaptureSave]::CapturePrimary($output)
    } else {
        Resolve-CameraApi
        function Await-Result($Operation, [Type]$ResultType) {
            $task = $script:operationAsTask.MakeGenericMethod($ResultType).Invoke($null, @($Operation))
            return $task.GetAwaiter().GetResult()
        }
        function Await-Action($Operation) {
            $task = $script:actionAsTask.Invoke($null, @($Operation))
            $task.GetAwaiter().GetResult() | Out-Null
        }
        $capture = New-Object Windows.Media.Capture.MediaCapture
        try {
            $settings = New-Object Windows.Media.Capture.MediaCaptureInitializationSettings
            $settings.StreamingCaptureMode = [Windows.Media.Capture.StreamingCaptureMode]::Video
            Await-Action ($capture.InitializeAsync($settings))
            $storageFolder = Await-Result ([Windows.Storage.StorageFolder]::GetFolderFromPathAsync($folder)) ([Windows.Storage.StorageFolder])
            $file = Await-Result ($storageFolder.CreateFileAsync([IO.Path]::GetFileName($output), [Windows.Storage.CreationCollisionOption]::FailIfExists)) ([Windows.Storage.StorageFile])
            $encoding = [Windows.Media.MediaProperties.ImageEncodingProperties]::CreateJpeg()
            $encoding.Width = 1920
            $encoding.Height = 1080
            Await-Action ($capture.CapturePhotoToStorageFileAsync($encoding, $file))
        } finally { if ($capture) { $capture.Dispose() } }
    }
    [Console]::Out.WriteLine('{"ok":true}')
} catch {
    # Paths and image content never leave this helper through error streams.
    [Console]::Error.WriteLine('Local image capture unavailable or denied; no retry.')
    exit 2
}
