$ErrorActionPreference = "Stop"
Write-Host "=== بسهولة (B.souHoolA) - بناء تطبيق Android APK & AAB ===" -ForegroundColor Cyan

Write-Host "1) التحقق من Java..."
java -version

Write-Host "2) تثبيت حزم Capacitor 7..."
npm install --no-audit --no-fund

Write-Host "3) مزامنة ملفات الويب (www/) مع مشروع Android..."
npx cap sync android

Write-Host "4) بناء Debug APK و Release AAB..."
Push-Location android
try {
    .\gradlew.bat assembleDebug bundleRelease --no-daemon
} finally {
    Pop-Location
}

Write-Host "5) نسخ الملفات الناتجة إلى مجلد build\..."
New-Item -ItemType Directory -Force -Path build | Out-Null
Copy-Item -Force android\app\build\outputs\apk\debug\app-debug.apk build\bsouhoola-debug.apk
Copy-Item -Force android\app\build\outputs\bundle\release\app-release.aab build\bsouhoola-release.aab

if (-not (Test-Path "android\key.properties")) {
    Write-Warning "تم بناء AAB غير موقّع. أضف android\key.properties ومفتاح .jks قبل الرفع على Google Play."
}

Write-Host ""
Write-Host "=== اكتمل البناء بنجاح ===" -ForegroundColor Green
Get-ChildItem build\bsouhoola-debug.apk, build\bsouhoola-release.aab
