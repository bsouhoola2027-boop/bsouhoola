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
    if (Test-Path "key.properties") {
        Write-Host "4) بناء Release APK و Release AAB الموقّعين..."
        .\gradlew.bat assembleRelease bundleRelease --no-daemon
        Pop-Location
        Copy-Item -Force android\app\build\outputs\apk\release\app-release.apk release\bsouhoola-release.apk
        Copy-Item -Force android\app\build\outputs\bundle\release\app-release.aab release\bsouhoola-release.aab
        Get-ChildItem release\bsouhoola-release.apk, release\bsouhoola-release.aab
    } else {
        Write-Warning "key.properties غير موجود - جاري بناء Debug APK للتثبيت + Release غير موقّع..."
        .\gradlew.bat assembleDebug assembleRelease bundleRelease --no-daemon
        Pop-Location
        Copy-Item -Force android\app\build\outputs\apk\debug\app-debug.apk release\bsouhoola-debug.apk
        Copy-Item -Force android\app\build\outputs\apk\release\app-release-unsigned.apk release\bsouhoola-release-unsigned.apk
        Copy-Item -Force android\app\build\outputs\bundle\release\app-release.aab release\bsouhoola-release-unsigned.aab
        Get-ChildItem release\
    }
} finally {
    if ((Get-Location).Path -like "*\android") { Pop-Location }
}
