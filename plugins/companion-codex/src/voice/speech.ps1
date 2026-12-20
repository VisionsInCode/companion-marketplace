param(
    [ValidateSet('List', 'Speak')][string]$Action,
    [string]$TextFile,
    [string]$WaveFile,
    [string]$Voice
)
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object System.Text.UTF8Encoding($false)
Add-Type -AssemblyName System.Speech
$synth = New-Object System.Speech.Synthesis.SpeechSynthesizer
try {
    $voices = @($synth.GetInstalledVoices() | Where-Object { $_.Enabled } | ForEach-Object { $_.VoiceInfo.Name })
    if ($Action -eq 'List') {
        @{ voices = $voices } | ConvertTo-Json -Compress
        exit 0
    }
    if ($voices.Count -eq 0) { throw 'No enabled System.Speech voice is installed.' }
    if ($Voice) {
        if (-not ($voices | Where-Object { [string]::Equals($_, $Voice, [StringComparison]::Ordinal) })) { throw 'The requested enabled System.Speech voice is not installed.' }
        $synth.SelectVoice($Voice)
    }
    $utf8 = New-Object System.Text.UTF8Encoding($false, $true)
    $text = $utf8.GetString([System.IO.File]::ReadAllBytes($TextFile))
    # Plain text only: no SSML, cleanup, trimming, replacements, or truncation.
    if ([System.IO.File]::Exists($WaveFile)) { throw 'The output WAV already exists.' }
    $synth.SetOutputToWaveFile($WaveFile)
    $synth.Speak([string]$text)
    $synth.SetOutputToNull()
} finally {
    $synth.Dispose()
}
