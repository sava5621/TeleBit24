$ErrorActionPreference = 'Stop'
Push-Location -LiteralPath (Split-Path -Parent $PSScriptRoot)
try {
  $model = 'sherpa-onnx-zipformer-ru-int8-2025-04-20'
  $digest = 'D6A651569AACC9A177259FA54705DD76ACAE23F6A4D62EA6797BD220D4B57163'
  $archive = '.tools/ru-voice.tar.bz2'
  New-Item -ItemType Directory -Force -Path '.tools' | Out-Null
  function Save-SpeechDependency([string]$Url, [string]$Target) {
    if (Test-Path -LiteralPath $Target -PathType Leaf) {return}
    curl.exe --fail --silent --show-error --location --retry 2 -o "$Target.part" $Url
    if ($LASTEXITCODE -ne 0) {throw "Download failed for $Target"}
    Move-Item -LiteralPath "$Target.part" -Destination $Target
  }
  Save-SpeechDependency "https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/$model.tar.bz2" $archive
  if ((Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash -ne $digest) {throw 'Unexpected speech model SHA256'}
  if (-not (Test-Path -LiteralPath ".tools/$model/test_wavs/0.wav")) {
    $sevenZip = Join-Path $env:ProgramFiles '7-Zip\7z.exe'
    if (-not (Test-Path -LiteralPath $sevenZip)) {$sevenZip = (Get-Command 7z.exe -ErrorAction Stop).Source}
    & $sevenZip x -y '-o.tools' $archive
    if ($LASTEXITCODE -ne 0) {throw 'Speech model decompression failed'}
    tar.exe -xf .tools/ru-voice.tar -C .tools
    if ($LASTEXITCODE -ne 0) {throw 'Speech model extraction failed'}
  }
  Save-SpeechDependency 'https://raw.githubusercontent.com/k2-fsa/sherpa-onnx/master/LICENSE' '.tools/sherpa-license.txt'
  Save-SpeechDependency 'https://raw.githubusercontent.com/microsoft/onnxruntime/main/LICENSE' '.tools/ort-license.txt'
  Save-SpeechDependency 'https://raw.githubusercontent.com/microsoft/onnxruntime/main/ThirdPartyNotices.txt' '.tools/ort-notices.txt'
  Write-Output "Speech resources ready in .tools/$model"
} finally {Pop-Location}
