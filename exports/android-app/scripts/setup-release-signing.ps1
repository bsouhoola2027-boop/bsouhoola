$ErrorActionPreference = "Stop"

# Secure Android Release Signing Setup for B.souHooLA (Windows PowerShell)
# - Never overwrites an existing android\bsouhoola-release.jks
# - Never uses hardcoded or demo passwords
# - Never prints passwords to stdout or logs
# - Generates android\key.properties via scripts\write-key-properties.mjs

function ConvertTo-PlainText([Security.SecureString]$SecureValue) {
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr)
    }
}

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectDir = Split-Path -Parent $scriptDir
$keystoreName = "bsouhoola-release.jks"
$keystorePath = Join-Path $projectDir "android\$keystoreName"

if (-not (Get-Command keytool -ErrorAction SilentlyContinue)) {
    Write-Error "keytool not found. Install Java JDK 21 and add its bin directory to PATH."
    exit 1
}

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Error "node not found. Install Node.js 24+ and add it to PATH."
    exit 1
}

$storePassword = $null
$keyPassword = $null
$keyAlias = $null

try {
    if (Test-Path $keystorePath) {
        Write-Host "Existing keystore detected at android\$keystoreName (will NOT overwrite or regenerate)." -ForegroundColor Yellow
        $keyAlias = if ($env:ANDROID_KEY_ALIAS) { $env:ANDROID_KEY_ALIAS } else { Read-Host "Enter existing key alias" }
        $storePassword = if ($env:ANDROID_STORE_PASSWORD) {
            $env:ANDROID_STORE_PASSWORD
        } else {
            ConvertTo-PlainText (Read-Host "Enter existing keystore password" -AsSecureString)
        }
        $keyPassword = if ($env:ANDROID_KEY_PASSWORD) {
            $env:ANDROID_KEY_PASSWORD
        } else {
            $kpSecure = Read-Host "Enter existing key password (press Enter if same as keystore password)" -AsSecureString
            $kpPlain = ConvertTo-PlainText $kpSecure
            if ([string]::IsNullOrEmpty($kpPlain)) { $storePassword } else { $kpPlain }
        }

        if ([string]::IsNullOrWhiteSpace($keyAlias) -or [string]::IsNullOrEmpty($storePassword) -or [string]::IsNullOrEmpty($keyPassword)) {
            Write-Error "Alias and passwords are required. No files were modified."
            exit 1
        }

        $env:STORE_PASSWORD = $storePassword
        $listOut = keytool -list -v -keystore $keystorePath -storepass:env STORE_PASSWORD -alias $keyAlias 2>&1
        if ($LASTEXITCODE -ne 0 -or -not ($listOut -match "PrivateKeyEntry")) {
            Write-Error "Failed to verify PrivateKeyEntry for alias '$keyAlias' in android\$keystoreName."
            exit 1
        }
    } else {
        Write-Host "No existing android\$keystoreName found. Creating a new release signing keystore (PKCS12 / RSA 2048)..." -ForegroundColor Cyan
        $keyAlias = if ($env:ANDROID_KEY_ALIAS) { $env:ANDROID_KEY_ALIAS } else { Read-Host "Enter new key alias (e.g. bsouhoola)" }
        if ([string]::IsNullOrWhiteSpace($keyAlias)) {
            Write-Error "Key alias cannot be empty."
            exit 1
        }

        if ($env:ANDROID_STORE_PASSWORD) {
            $storePassword = $env:ANDROID_STORE_PASSWORD
        } else {
            $sp1 = ConvertTo-PlainText (Read-Host "Create strong keystore password (min 6 chars)" -AsSecureString)
            $sp2 = ConvertTo-PlainText (Read-Host "Confirm keystore password" -AsSecureString)
            if ($sp1 -ne $sp2) {
                Write-Error "Keystore passwords do not match."
                exit 1
            }
            $storePassword = $sp1
            $sp1 = $null; $sp2 = $null
        }

        if ($storePassword.Length -lt 6) {
            Write-Error "Keystore password must be at least 6 characters."
            exit 1
        }

        if ($env:ANDROID_KEY_PASSWORD -and $env:ANDROID_KEY_PASSWORD -ne $storePassword) {
            Write-Host "Notice: PKCS12 keystores use a single password for keystore and key; using the keystore password for both." -ForegroundColor Yellow
        }
        $keyPassword = $storePassword

        $dname = if ($env:ANDROID_KEY_DNAME) { $env:ANDROID_KEY_DNAME } else { "CN=B.souHooLA, OU=Mobile, O=B.souHooLA, L=Cairo, ST=Cairo, C=EG" }

        $env:STORE_PASSWORD = $storePassword
        $env:KEY_PASSWORD = $keyPassword
        keytool -genkeypair -v `
            -keystore $keystorePath `
            -storetype PKCS12 `
            -keyalg RSA `
            -keysize 2048 `
            -validity 10000 `
            -alias $keyAlias `
            -storepass:env STORE_PASSWORD `
            -keypass:env KEY_PASSWORD `
            -dname $dname
        if ($LASTEXITCODE -ne 0) {
            Write-Error "keytool failed to generate android\$keystoreName."
            exit 1
        }
    }

    $env:STORE_PASSWORD = $storePassword
    $env:KEY_ALIAS = $keyAlias
    $env:KEY_PASSWORD = $keyPassword
    $env:STORE_FILE_NAME = $keystoreName

    Push-Location $projectDir
    try {
        node scripts/write-key-properties.mjs
        if ($LASTEXITCODE -ne 0) {
            Write-Error "Failed to write android\key.properties."
            exit 1
        }
    } finally {
        Pop-Location
    }

    Write-Host ""
    Write-Host "=== Public Certificate Fingerprints (for Firebase Console & Google Play) ===" -ForegroundColor Green
    keytool -list -v -keystore $keystorePath -storepass:env STORE_PASSWORD -alias $keyAlias 2>$null | Select-String -Pattern "Alias name:|Entry type:|Valid from:|SHA1:|SHA256:"

    Write-Host ""
    Write-Host "=== Next Steps ===" -ForegroundColor Cyan
    Write-Host "1. Back up android\$keystoreName and your passwords offline in a secure vault."
    Write-Host "2. NEVER commit android\$keystoreName or android\key.properties to Git."
    Write-Host "3. To copy Base64 for GitHub Secret ANDROID_KEYSTORE_BASE64:"
    Write-Host "   [Convert]::ToBase64String([IO.File]::ReadAllBytes(`"android\$keystoreName`")) | Set-Clipboard"
    Write-Host "4. Run .\build-android.ps1 to build and verify signed Release APK & AAB."
} finally {
    Remove-Item Env:\STORE_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:\KEY_PASSWORD -ErrorAction SilentlyContinue
    Remove-Item Env:\KEY_ALIAS -ErrorAction SilentlyContinue
    Remove-Item Env:\STORE_FILE_NAME -ErrorAction SilentlyContinue
    $storePassword = $null
    $keyPassword = $null
}
