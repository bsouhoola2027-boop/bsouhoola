package com.bsouhoola.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.util.Log;
import androidx.activity.result.ActivityResult;
import java.security.MessageDigest;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.signin.GoogleSignIn;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.auth.api.signin.GoogleSignInClient;
import com.google.android.gms.auth.api.signin.GoogleSignInOptions;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.tasks.Task;

/**
 * Native Google Sign-In bridge for B.souHooLA Android (Capacitor 7).
 * Uses Google Play Services Auth to obtain an ID token for Firebase Authentication
 * (`signInWithCredential`), avoiding broken WebView popups and localhost domain errors.
 *
 * Diagnostic logging intentionally omits tokens, emails, and personal data.
 */
@CapacitorPlugin(name = "NativeGoogleAuth")
public class NativeGoogleAuthPlugin extends Plugin {
    private static final String TAG = "B.souHooLA_GoogleAuth";
    private String lastClientIdSource = "none";

    private String resolveServerClientId(PluginCall call) {
        String fromJs = call != null ? call.getString("serverClientId") : null;
        if (fromJs != null) {
            fromJs = fromJs.trim();
        }
        String fromGoogleServices = "";
        String fromFallbackRes = "";

        if (getContext() != null) {
            String pkg = getContext().getPackageName();
            // 1) Prefer google-services.json auto-generated Web OAuth client ID when present
            int gsResId = getContext()
                .getResources()
                .getIdentifier("default_web_client_id", "string", pkg);
            if (gsResId != 0) {
                String val = getContext().getString(gsResId);
                if (val != null && !val.trim().isEmpty()) {
                    fromGoogleServices = val.trim();
                }
            }
            // 2) Fallback resource (distinct name so it never collides with google-services plugin)
            int fallbackResId = getContext()
                .getResources()
                .getIdentifier("bsouhoola_web_client_id", "string", pkg);
            if (fallbackResId != 0) {
                String val = getContext().getString(fallbackResId);
                if (val != null && !val.trim().isEmpty()) {
                    fromFallbackRes = val.trim();
                }
            }
        }

        if (!fromGoogleServices.isEmpty()) {
            lastClientIdSource = "default_web_client_id";
            if (fromJs != null && !fromJs.isEmpty() && !fromJs.equals(fromGoogleServices)) {
                Log.w(TAG, "Web OAuth Client ID differs between google-services.json and JS config; using google-services.json value.");
            } else {
                Log.i(TAG, "Resolved Web OAuth Client ID from google-services.json (default_web_client_id).");
            }
            return fromGoogleServices;
        }
        if (fromJs != null && !fromJs.isEmpty()) {
            lastClientIdSource = "js_config";
            Log.w(TAG, "default_web_client_id not found; using JS serverClientId (ensure google-services.json is configured).");
            return fromJs;
        }
        if (!fromFallbackRes.isEmpty()) {
            lastClientIdSource = "bsouhoola_web_client_id";
            Log.w(TAG, "Using bsouhoola_web_client_id fallback resource (ensure google-services.json is configured).");
            return fromFallbackRes;
        }
        lastClientIdSource = "none";
        return "";
    }

    @SuppressWarnings("deprecation")
    private String readSigningDigest(String algorithm) {
        if (getContext() == null) {
            return "";
        }
        try {
            PackageManager pm = getContext().getPackageManager();
            String pkg = getContext().getPackageName();
            Signature[] signatures = null;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo != null) {
                    signatures = signingInfo.getApkContentsSigners();
                    if (signatures == null || signatures.length == 0) {
                        signatures = signingInfo.getSigningCertificateHistory();
                    }
                }
            } else {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                signatures = info.signatures;
            }
            if (signatures == null || signatures.length == 0) {
                return "";
            }
            Signature currentSig = signatures[signatures.length - 1];
            MessageDigest md = MessageDigest.getInstance(algorithm);
            byte[] digest = md.digest(currentSig.toByteArray());
            StringBuilder sb = new StringBuilder(digest.length * 3);
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) sb.append(':');
                sb.append(String.format(java.util.Locale.US, "%02X", digest[i]));
            }
            return sb.toString();
        } catch (Exception ignored) {
            return "";
        }
    }

    private GoogleSignInClient buildClient(String serverClientId) {
        GoogleSignInOptions.Builder builder = new GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestEmail()
            .requestProfile();
        if (serverClientId != null && !serverClientId.isEmpty()) {
            builder.requestIdToken(serverClientId);
        }
        return GoogleSignIn.getClient(getActivity(), builder.build());
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        if (getActivity() == null) {
            call.reject("Activity unavailable", "NATIVE_GOOGLE_INTERNAL");
            return;
        }
        String serverClientId = resolveServerClientId(call);
        if (serverClientId.isEmpty() || !serverClientId.endsWith(".apps.googleusercontent.com")) {
            Log.e(TAG, "Missing or invalid serverClientId for NativeGoogleAuth");
            call.reject("Missing Web OAuth Client ID", "MISSING_CONFIG");
            return;
        }

        try {
            GoogleSignInClient signInClient = buildClient(serverClientId);
            // Clear any stale silent session so users can pick their desired Gmail account cleanly
            signInClient.signOut().addOnCompleteListener(getActivity(), task -> {
                if (getActivity() == null) {
                    call.reject("Activity unavailable", "NATIVE_GOOGLE_INTERNAL");
                    return;
                }
                try {
                    Intent signInIntent = signInClient.getSignInIntent();
                    startActivityForResult(call, signInIntent, "handleSignInResult");
                } catch (Exception launchErr) {
                    Log.e(TAG, "Failed to launch Google Sign-In intent: " + launchErr.getClass().getSimpleName());
                    call.reject("Failed to launch Google Sign-In", "NATIVE_GOOGLE_12500");
                }
            });
        } catch (Exception err) {
            Log.e(TAG, "GoogleSignInClient init error: " + err.getClass().getSimpleName());
            call.reject("Google Sign-In initialization failed", "NATIVE_GOOGLE_12500");
        }
    }

    @ActivityCallback
    private void handleSignInResult(PluginCall call, ActivityResult result) {
        if (call == null) {
            return;
        }
        if (result == null) {
            Log.w(TAG, "ActivityResult was null");
            call.reject("Google Sign-In cancelled", "NATIVE_GOOGLE_16");
            return;
        }
        Intent data = result.getData();
        if (data == null) {
            Log.w(TAG, "Google Sign-In returned empty intent, resultCode=" + result.getResultCode());
            call.reject("Google Sign-In cancelled", "NATIVE_GOOGLE_12501");
            return;
        }

        Task<GoogleSignInAccount> task = GoogleSignIn.getSignedInAccountFromIntent(data);
        try {
            GoogleSignInAccount account = task.getResult(ApiException.class);
            if (account == null) {
                call.reject("Google account missing", "NATIVE_GOOGLE_12500");
                return;
            }
            String idToken = account.getIdToken();
            if (idToken == null || idToken.trim().isEmpty()) {
                Log.e(TAG, "Google Sign-In succeeded without an ID token");
                call.reject("Missing Google ID token", "MISSING_ID_TOKEN");
                return;
            }

            JSObject res = new JSObject();
            res.put("idToken", idToken);
            if (account.getEmail() != null) {
                res.put("email", account.getEmail());
            }
            if (account.getDisplayName() != null) {
                res.put("displayName", account.getDisplayName());
            }
            if (account.getPhotoUrl() != null) {
                res.put("photoUrl", account.getPhotoUrl().toString());
            }
            call.resolve(res);
        } catch (ApiException e) {
            int statusCode = e.getStatusCode();
            String errCode = "NATIVE_GOOGLE_" + statusCode;
            if (statusCode == 10) {
                String pkg = getContext() != null ? getContext().getPackageName() : "";
                String sha1 = readSigningDigest("SHA-1");
                String sha256 = readSigningDigest("SHA-256");
                Log.e(
                    TAG,
                    "Google Sign-In DEVELOPER_ERROR (10) pkg=" + pkg +
                        " src=" + lastClientIdSource +
                        " sha1=" + sha1 +
                        " sha256=" + sha256
                );
                StringBuilder details = new StringBuilder("Google Sign-In failed (" + errCode + ")");
                if (!pkg.isEmpty()) details.append(" | PKG=").append(pkg);
                details.append(" | SRC=").append(lastClientIdSource);
                if (!sha1.isEmpty()) details.append(" | SHA1=").append(sha1);
                if (!sha256.isEmpty()) details.append(" | SHA256=").append(sha256);
                call.reject(details.toString(), errCode);
                return;
            }
            Log.e(TAG, "Google Sign-In failed with ApiException statusCode=" + statusCode);
            call.reject("Google Sign-In failed (" + errCode + ")", errCode);
        } catch (Exception e) {
            Log.e(TAG, "Unexpected Google Sign-In result error: " + e.getClass().getSimpleName());
            call.reject("Google Sign-In failed", "NATIVE_GOOGLE_12500");
        }
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        try {
            String serverClientId = resolveServerClientId(null);
            GoogleSignInClient signInClient = buildClient(serverClientId);
            signInClient.signOut().addOnCompleteListener(task -> call.resolve());
        } catch (Exception err) {
            Log.w(TAG, "Google Sign-Out warning: " + err.getClass().getSimpleName());
            call.resolve();
        }
    }
}
