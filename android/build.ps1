[CmdletBinding()]
param([switch]$CreateSigningKey, [string]$SigningDir = (Join-Path $env:LOCALAPPDATA "SayBridge/Signing"))
$ErrorActionPreference = "Stop"
$project = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
$sdk = if ($env:ANDROID_HOME) { $env:ANDROID_HOME } else { Join-Path $env:LOCALAPPDATA "Android/Sdk" }
$jdk = if (Test-Path "C:/Program Files/Android/Android Studio/jbr/bin/javac.exe") { "C:/Program Files/Android/Android Studio/jbr" } else { $env:JAVA_HOME }
if (-not $jdk) { throw "Set JAVA_HOME to JDK 17 or newer." }
$env:JAVA_HOME = $jdk
$bin = Join-Path $jdk "bin"
$bt = Join-Path $sdk "build-tools/35.0.0"
$platform = Join-Path $sdk "platforms/android-35/android.jar"
function RunTool($exe, [string[]]$arguments) {
    & $exe @arguments
    if ($LASTEXITCODE -ne 0) { throw "Build command failed: $exe ($LASTEXITCODE)" }
}
Push-Location $project
try {
    RunTool "npm.cmd" @("run","build")
    $work = Join-Path ([IO.Path]::GetTempPath()) ("saybridge-apk-" + [guid]::NewGuid().ToString("N"))
    $classes = Join-Path $work "classes"
    $assets = Join-Path $work "assets"
    $dex = Join-Path $work "dex"
    foreach ($dir in @($classes,$assets,$dex)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    Copy-Item -LiteralPath (Join-Path $project "dist") -Destination (Join-Path $assets "web") -Recurse
    $res = Join-Path $work "resources.zip"
    $unsigned = Join-Path $work "unsigned.apk"
    $aligned = Join-Path $work "aligned.apk"
    $jar = Join-Path $work "classes.jar"
    RunTool "$bt/aapt2.exe" @("compile","--dir","android/res","-o",$res)
    RunTool "$bt/aapt2.exe" @("link","-o",$unsigned,"-I",$platform,"--manifest","android/AndroidManifest.xml",$res)
    RunTool "$bin/javac.exe" @("-encoding","UTF-8","--release","8","-classpath",$platform,"-d",$classes,"android/src/MainActivity.java")
    RunTool "$bin/jar.exe" @("cf",$jar,"-C",$classes,".")
    RunTool "$bt/d8.bat" @("--min-api","26","--lib",$platform,"--output",$dex,$jar)
    # jar uses portable ZIP paths for nested web assets on Windows.
    RunTool "$bin/jar.exe" @("uf",$unsigned,"-C",$dex,"classes.dex","-C",$work,"assets")
    $entries = & "$bin/jar.exe" tf $unsigned
    if ($LASTEXITCODE -ne 0 -or "assets/web/index.html" -notin $entries -or ($entries -match '\\')) {
        throw "Packaged asset paths must use Android ZIP separators."
    }
    RunTool "$bt/zipalign.exe" @("-f","4",$unsigned,$aligned)
    $store = Join-Path $SigningDir "release.p12"
    $passFile = Join-Path $SigningDir "password.dpapi"
    if (!(Test-Path $store)) {
        if (!$CreateSigningKey -or (Test-Path $passFile)) { throw "Provide an existing signing directory or explicitly create a new key." }
        New-Item -ItemType Directory -Force -Path $SigningDir | Out-Null
        $bytes = New-Object byte[] 36
        $rng = [Security.Cryptography.RandomNumberGenerator]::Create()
        try { $rng.GetBytes($bytes) } finally { $rng.Dispose() }
        $env:SAYBRIDGE_BUILD_PASSWORD = [Convert]::ToBase64String($bytes)
        ConvertTo-SecureString $env:SAYBRIDGE_BUILD_PASSWORD -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $passFile
        RunTool "$bin/keytool.exe" @("-genkeypair","-alias","saybridge","-keystore",$store,"-storetype","PKCS12","-storepass:env","SAYBRIDGE_BUILD_PASSWORD","-keyalg","RSA","-keysize","3072","-validity","10000","-dname","CN=SayBridge")
    } else {
        $secure = Get-Content -Raw -LiteralPath $passFile
        $env:SAYBRIDGE_BUILD_PASSWORD = [Net.NetworkCredential]::new("",(ConvertTo-SecureString $secure.Trim())).Password
    }
    $out = New-Item -ItemType Directory -Path (Join-Path $project "android/out") -Force
    $apk = Join-Path $out.FullName "SayBridge.apk"
    RunTool "$bt/apksigner.bat" @("sign","--ks",$store,"--ks-key-alias","saybridge","--ks-pass","env:SAYBRIDGE_BUILD_PASSWORD","--out",$apk,$aligned)
    RunTool "$bt/apksigner.bat" @("verify","--verbose",$apk)
    Get-FileHash -Algorithm SHA256 -LiteralPath $apk
} finally {
    Remove-Item Env:SAYBRIDGE_BUILD_PASSWORD -ErrorAction SilentlyContinue
    Pop-Location
}
