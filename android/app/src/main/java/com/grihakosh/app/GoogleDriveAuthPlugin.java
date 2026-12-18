package com.grihakosh.app;

import android.accounts.Account;
import android.app.Activity;
import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.content.pm.SigningInfo;
import android.os.Build;
import android.util.Patterns;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.auth.api.signin.GoogleSignInAccount;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

@CapacitorPlugin(name = "NativeGoogleDriveAuth")
public class GoogleDriveAuthPlugin extends Plugin {

    private static final String DRIVE_FILE_SCOPE = "https://www.googleapis.com/auth/drive.file";
    private static final String DRIVE_METADATA_SCOPE =
        "https://www.googleapis.com/auth/drive.metadata.readonly";
    private static final Set<String> ALLOWED_SCOPES = new HashSet<>(
        Arrays.asList(DRIVE_FILE_SCOPE, DRIVE_METADATA_SCOPE)
    );

    private ActivityResultLauncher<IntentSenderRequest> authIntentLauncher;
    private PluginCall pendingAuthCall = null;

    @Override
    public void load() {
        super.load();
        authIntentLauncher = bridge.registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall call = pendingAuthCall;
                pendingAuthCall = null;
                if (call == null) {
                    return;
                }

                Activity activity = getActivity();
                if (activity == null) {
                    call.reject("Activity unavailable", "NO_ACTIVITY");
                    return;
                }

                if (result.getResultCode() != Activity.RESULT_OK) {
                    call.reject("Google Drive authorization was cancelled", "USER_CANCELLED");
                    return;
                }

                Intent data = result.getData();
                if (data == null) {
                    call.reject("No authorization data returned", "EMPTY_RESULT");
                    return;
                }

                try {
                    AuthorizationResult authResult = Identity.getAuthorizationClient(activity)
                        .getAuthorizationResultFromIntent(data);
                    resolveAuthResult(call, authResult);
                } catch (ApiException e) {
                    rejectApiException(call, e);
                } catch (Exception e) {
                    call.reject(
                        e.getMessage() != null ? e.getMessage() : "Authorization failed",
                        "AUTH_FAILED"
                    );
                }
            }
        );
    }

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable", "NO_ACTIVITY");
            return;
        }

        JSObject ret = new JSObject();
        ret.put("packageName", activity.getPackageName());
        ret.put("sha1", readAppSigningSha1(activity));
        call.resolve(ret);
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        Activity activity = getActivity();
        if (activity == null) {
            call.reject("Activity unavailable", "NO_ACTIVITY");
            return;
        }

        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        String email = call.getString("email", "").trim();
        JSArray rawScopes = call.getArray("scopes");
        List<Scope> requestedScopes = buildValidatedScopes(rawScopes);

        AuthorizationRequest.Builder builder = AuthorizationRequest.builder()
            .setRequestedScopes(requestedScopes);

        if (!email.isEmpty() && Patterns.EMAIL_ADDRESS.matcher(email).matches()) {
            builder.setAccount(new Account(email, "com.google"));
        }

        AuthorizationRequest request = builder.build();

        activity.runOnUiThread(() -> {
            AuthorizationClient client = Identity.getAuthorizationClient(activity);
            client.authorize(request)
                .addOnSuccessListener(activity, authResult -> {
                    if (authResult.hasResolution()) {
                        if (!interactive) {
                            JSObject ret = new JSObject();
                            ret.put("needsResolution", true);
                            call.resolve(ret);
                            return;
                        }

                        PendingIntent pendingIntent = authResult.getPendingIntent();
                        if (pendingIntent == null || authIntentLauncher == null) {
                            call.reject("Unable to launch Google authorization dialog", "NO_PENDING_INTENT");
                            return;
                        }

                        if (pendingAuthCall != null) {
                            pendingAuthCall.reject("Replaced by a new authorization request", "USER_CANCELLED");
                        }
                        pendingAuthCall = call;

                        try {
                            IntentSenderRequest senderRequest =
                                new IntentSenderRequest.Builder(pendingIntent.getIntentSender()).build();
                            authIntentLauncher.launch(senderRequest);
                        } catch (Exception e) {
                            pendingAuthCall = null;
                            call.reject(
                                e.getMessage() != null ? e.getMessage() : "Failed to open authorization UI",
                                "LAUNCH_FAILED"
                            );
                        }
                    } else {
                        resolveAuthResult(call, authResult);
                    }
                })
                .addOnFailureListener(activity, e -> {
                    if (e instanceof ApiException) {
                        rejectApiException(call, (ApiException) e);
                    } else {
                        call.reject(
                            e.getMessage() != null ? e.getMessage() : "Native authorization failed",
                            "AUTH_FAILED"
                        );
                    }
                });
        });
    }

    private List<Scope> buildValidatedScopes(JSArray rawScopes) {
        List<Scope> scopes = new ArrayList<>();
        if (rawScopes != null) {
            for (int i = 0; i < rawScopes.length(); i++) {
                String value = rawScopes.optString(i, "").trim();
                if (ALLOWED_SCOPES.contains(value)) {
                    scopes.add(new Scope(value));
                }
            }
        }
        if (scopes.isEmpty()) {
            scopes.add(new Scope(DRIVE_FILE_SCOPE));
            scopes.add(new Scope(DRIVE_METADATA_SCOPE));
        }
        return scopes;
    }

    private void resolveAuthResult(PluginCall call, AuthorizationResult authResult) {
        String accessToken = authResult.getAccessToken();
        if (accessToken == null || accessToken.isEmpty()) {
            call.reject("Google Drive access token was not returned", "EMPTY_TOKEN");
            return;
        }

        JSObject ret = new JSObject();
        ret.put("accessToken", accessToken);
        ret.put("needsResolution", false);

        GoogleSignInAccount account = authResult.toGoogleSignInAccount();
        if (account != null && account.getEmail() != null && !account.getEmail().isEmpty()) {
            ret.put("email", account.getEmail());
        }

        JSArray grantedArray = new JSArray();
        List<String> grantedScopes = authResult.getGrantedScopes();
        if (grantedScopes != null) {
            for (String scope : grantedScopes) {
                if (scope != null && !scope.isEmpty()) {
                    grantedArray.put(scope);
                }
            }
        }
        ret.put("grantedScopes", grantedArray);
        call.resolve(ret);
    }

    private void rejectApiException(PluginCall call, ApiException e) {
        int code = e.getStatusCode();
        if (code == 10) {
            call.reject(
                "Android OAuth client is not configured for this package name and SHA-1 fingerprint",
                "DEVELOPER_ERROR"
            );
        } else if (code == 7) {
            call.reject("Network connection failed", "NETWORK_ERROR");
        } else if (code == 12501 || code == 16) {
            call.reject("Google Drive authorization was cancelled", "USER_CANCELLED");
        } else if (code == 8) {
            call.reject("Google Play Services internal error", "PLAY_SERVICES_ERROR");
        } else {
            call.reject(
                e.getMessage() != null ? e.getMessage() : "Google authorization error (" + code + ")",
                "API_ERROR_" + code
            );
        }
    }

    @SuppressWarnings("deprecation")
    private String readAppSigningSha1(Activity activity) {
        try {
            PackageManager pm = activity.getPackageManager();
            String pkg = activity.getPackageName();
            Signature[] signatures;

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNING_CERTIFICATES);
                SigningInfo signingInfo = info.signingInfo;
                if (signingInfo == null) {
                    return "";
                }
                signatures = signingInfo.hasMultipleSigners()
                    ? signingInfo.getApkContentsSigners()
                    : signingInfo.getSigningCertificateHistory();
            } else {
                PackageInfo info = pm.getPackageInfo(pkg, PackageManager.GET_SIGNATURES);
                signatures = info.signatures;
            }

            if (signatures == null || signatures.length == 0) {
                return "";
            }

            MessageDigest md = MessageDigest.getInstance("SHA-1");
            byte[] digest = md.digest(signatures[0].toByteArray());
            StringBuilder hex = new StringBuilder(digest.length * 3);
            for (int i = 0; i < digest.length; i++) {
                if (i > 0) {
                    hex.append(':');
                }
                hex.append(String.format("%02X", digest[i]));
            }
            return hex.toString();
        } catch (Exception e) {
            return "";
        }
    }
}
