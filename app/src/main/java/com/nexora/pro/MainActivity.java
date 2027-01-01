package com.nexora.pro;

import android.app.Activity;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebViewClientCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialException;
import com.google.android.libraries.identity.googleid.GetGoogleIdOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

public class MainActivity extends Activity {
 private WebView web;
 private CredentialManager credentialManager;
 private static final String WEB_CLIENT_ID = "895075538041-rv5rdvohbb6lkc0gvdjinj9s9mlo06nm.apps.googleusercontent.com";
 private WebViewAssetLoader assetLoader;

 @Override public void onCreate(Bundle state){
  super.onCreate(state);
  getWindow().setStatusBarColor(0xff090812);
  getWindow().setNavigationBarColor(0xff090812);
  credentialManager = CredentialManager.create(this);
  assetLoader = new WebViewAssetLoader.Builder()
    .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
    .build();
  web = new WebView(this);
  web.setBackgroundColor(0xff090812);
  WebSettings s=web.getSettings();
  s.setJavaScriptEnabled(true);
  s.setDomStorageEnabled(true);
  s.setAllowFileAccess(false);
  s.setAllowContentAccess(false);
  s.setMediaPlaybackRequiresUserGesture(true);
  web.addJavascriptInterface(new GoogleBridge(),"NexoraGoogle");
  web.setWebViewClient(new WebViewClientCompat(){
   @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request){
    return assetLoader.shouldInterceptRequest(request.getUrl());
   }
   @Override public android.webkit.WebResourceResponse shouldInterceptRequest(WebView view, String url){
    return assetLoader.shouldInterceptRequest(android.net.Uri.parse(url));
   }
  });
  web.setWebChromeClient(new WebChromeClient());
  setContentView(web);
  web.loadUrl("https://appassets.androidplatform.net/assets/index.html");
 }

 private class GoogleBridge {
  @JavascriptInterface public void signInWithGoogle(){
   runOnUiThread(() -> beginGoogleSignIn());
  }
 }
 private void beginGoogleSignIn(){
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
      try{
       Credential credential=response.getCredential();
       if(credential instanceof CustomCredential && GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())){
        GoogleIdTokenCredential google=GoogleIdTokenCredential.createFrom(((CustomCredential)credential).getData());
        String token=google.getIdToken();
        String name=google.getDisplayName()==null?"":google.getDisplayName();
        String email=google.getId()==null?"":google.getId();
        sendToPage("window.NEXORA_NATIVE_GOOGLE_SUCCESS && window.NEXORA_NATIVE_GOOGLE_SUCCESS("+org.json.JSONObject.quote(name)+","+org.json.JSONObject.quote(email)+","+org.json.JSONObject.quote(token)+");");
       }else fail("نوع حساب انتخاب‌شده پشتیبانی نمی‌شود.");
      }catch(Exception e){fail("خواندن اطلاعات حساب گوگل ناموفق بود: "+e.getMessage());}
     }
     @Override public void onError(GetCredentialException e){fail("ورود گوگل انجام نشد: "+e.getMessage());}
    });
 }
 private void fail(String message){sendToPage("window.NEXORA_NATIVE_GOOGLE_ERROR && window.NEXORA_NATIVE_GOOGLE_ERROR("+org.json.JSONObject.quote(message)+");");}
 private void sendToPage(String js){runOnUiThread(()->{if(web!=null)web.evaluateJavascript(js,null);});}
 @Override public void onBackPressed(){if(web!=null && web.canGoBack())web.goBack();else super.onBackPressed();}
}
