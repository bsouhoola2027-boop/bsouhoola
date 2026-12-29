param(
    [switch]$DebugOnly
)

$ErrorActionPreference = "Stop"
Write-Host "=== B.souHooLA - بناء تطبيق Android APK & AAB ===" -ForegroundColor Cyan

Write-Host "1) التحقق من Java..."
java -version

Write-Host "2) تثبيت حزم Capacitor 7.6.11 ومزامنة Android..."
npm install --no-audit --no-fund
npx cap sync android
npx cap doctor

Write-Host "3) إنشاء مجلد المخرجات release\..."
New-Item -ItemType Directory -Force -Path release | Out-Null

Push-Location android
try {
    if ($DebugOnly) {
        Write-Host "4) بناء Debug APK للتجربة المحلية فقط..."
        .\gradlew.bat assembleDebug --no-daemon
        Pop-Location
        Copy-Item -Force android\app\build\outputs\apk\debug\app-debug.apk release\bsouhoola-debug.apk
        Get-ChildItem release\bsouhoola-debug.apk
        return
    }

    if (-not (Test-Path "key.properties") -or -not (Test-Path "bsouhoola-release.jks")) {
        Write-Error "ملف android\key.properties أو android\bsouhoola-release.jks غير موجود - تم إيقاف بناء Release الموقّع. شغّل أولاً .\scripts\setup-release-signing.ps1 أو استخدم -DebugOnly لبناء Debug تجريبي."
        exit 1
    }

    Write-Host "4) بناء Release APK و Release AAB الموقّعين..."
    .\gradlew.bat assembleRelease bundleRelease --no-daemon
    Pop-Location

    $apkSrc = "android\app\build\outputs\apk\release\app-release.apk"
    $aabSrc = "android\app\build\outputs\bundle\release\app-release.aab"
    if (-not (Test-Path $apkSrc) -or -not (Test-Path $aabSrc)) {
        Write-Error "لم يتم إنتاج ملفات Release الموقّعة. تأكد من صحة بيانات التوقيع في android\key.properties."
        exit 1
    }

    Copy-Item -Force $apkSrc release\bsouhoola-release.apk
    Copy-Item -Force $aabSrc release\bsouhoola-release.aab

    $jarsignerOut = jarsigner -verify release\bsouhoola-release.aab
    if (-not ($jarsignerOut -match "jar verified")) {
        Write-Error "فشل التحقق من توقيع ملف AAB!"
        exit 1
    }

    Get-ChildItem release\bsouhoola-release.apk, release\bsouhoola-release.aab
} finally {
    if ((Get-Location).Path -like "*\android") { Pop-Location }
}
