package com.nexora.pro;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebSettings;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import com.google.android.libraries.identity.googleid.GoogleIdTokenParsingException;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
 private WebView web;
 private CredentialManager credentialManager;
 private final Executor mainExecutor = Executors.newSingleThreadExecutor();
 private static final String WEB_CLIENT_ID = "PASTE_YOUR_GOOGLE_WEB_CLIENT_ID.apps.googleusercontent.com";

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().setStatusBarColor(0xff090812);
  getWindow().setNavigationBarColor(0xff090812);
  credentialManager = CredentialManager.create(this);
  web = new WebView(this);
  web.setBackgroundColor(0xff090812);
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(true);
  s.setMediaPlaybackRequiresUserGesture(true);
  web.addJavascriptInterface(new GoogleBridge(),"NexoraGoogle");
  web.setWebViewClient(new WebViewClient());
  web.setWebChromeClient(new WebChromeClient());
  setContentView(web);
  web.loadUrl("file:///android_asset/index.html");
 }

 private class GoogleBridge {
  @JavascriptInterface public void signInWithGoogle(){
   runOnUiThread(() -> beginGoogleSignIn());
  }
 }
 private void beginGoogleSignIn(){
  if(WEB_CLIENT_ID.startsWith("PASTE_")){
   sendToPage("window.NEXORA_NATIVE_GOOGLE_ERROR && window.NEXORA_NATIVE_GOOGLE_ERROR('برای فعال‌کردن انتخاب حساب گوگل، شناسه OAuth Web Client باید در برنامه تنظیم شود.');");
   return;
  }
  GetGoogleIdOption option = new GetGoogleIdOption.Builder()
    .setServerClientId(WEB_CLIENT_ID)
    .setFilterByAuthorizedAccounts(false)
    .setAutoSelectEnabled(false)
    .build();
  GetCredentialRequest request = new GetCredentialRequest.Builder()
    .addCredentialOption(option)
    .build();
  credentialManager.getCredentialAsync(this, request, null, getMainExecutor(),
    new androidx.credentials.CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
     @Override public void onResult(GetCredentialResponse response){
      Credential credential=response.getCredential();
      if(credential instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())){
       try{
        GoogleIdTokenCredential google=GoogleIdTokenCredential.createFrom(((CustomCredential)credential).getData());
        String token=google.getIdToken();
        String name=google.getDisplayName()==null?"":google.getDisplayName();
        String email=google.getId()==null?"":google.getId();
        sendToPage("window.NEXORA_NATIVE_GOOGLE_SUCCESS && window.NEXORA_NATIVE_GOOGLE_SUCCESS("+org.json.JSONObject.quote(name)+","+org.json.JSONObject.quote(email)+","+org.json.JSONObject.quote(token)+");");
       }catch(GoogleIdTokenParsingException e){fail("پاسخ حساب گوگل قابل خواندن نبود.");}
      }else fail("نوع حساب انتخاب‌شده پشتیبانی نمی‌شود.");
     }
     @Override public void onError(GetCredentialException e){fail("ورود گوگل انجام نشد: "+e.getMessage());}
    });
 }
 private void fail(String message){sendToPage("window.NEXORA_NATIVE_GOOGLE_ERROR && window.NEXORA_NATIVE_GOOGLE_ERROR("+org.json.JSONObject.quote(message)+");");}
 private void sendToPage(String js){runOnUiThread(()->{if(web!=null)web.evaluateJavascript(js,null);});}
 @Override public void onBackPressed(){if(web!=null && web.canGoBack())web.goBack();else super.onBackPressed();}
}
