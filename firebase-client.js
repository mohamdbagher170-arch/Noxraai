import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";
import {
  getAuth, GoogleAuthProvider, signInWithCredential, signInWithPopup, signInWithRedirect,
  getRedirectResult, onAuthStateChanged, signOut
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";
import {
  getFirestore, collection, addDoc, getDocs, query, orderBy, limit,
  serverTimestamp, doc, updateDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-functions.js";

const cfg = window.NEXORA_FIREBASE_CONFIG || {};
const required = ["apiKey","authDomain","projectId","appId"];
const configured = required.every(k => cfg[k] && !String(cfg[k]).includes("PASTE_"));
const $ = (tag, attrs={}, text="") => {
  const el=document.createElement(tag);
  Object.entries(attrs).forEach(([k,v])=>{ if(k==="class")el.className=v; else if(k==="style")el.setAttribute("style",v); else el.setAttribute(k,v); });
  if(text)el.textContent=text;
  return el;
};
const setStatus = (s) => { const e=document.getElementById("nxStatus"); if(e)e.textContent=s; };
const safeText = (v) => String(v ?? "").slice(0,3000);
let auth, db, functions, currentUser=null, lastSaved=new Map();

function injectStyles(){
  const style=$("style");
  style.textContent=`
  .nx-auth{border:1px solid #5e4a83;background:#211a35;color:#fff;border-radius:12px;padding:9px 13px;font:inherit;font-size:11px;cursor:pointer}
  .nx-user{font-size:11px;color:#c9bce7;max-width:130px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .nx-feed{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:15px}
  .nx-project{background:#151322;border:1px solid #302944;border-radius:15px;padding:15px;min-width:0}
  .nx-project h3{font-size:13px;margin:0 0 8px}.nx-project p{font-size:11px;line-height:1.8;color:#b8b0ca;white-space:pre-wrap;overflow-wrap:anywhere}
  .nx-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:10px}.nx-actions button{border:1px solid #554477;background:#211a35;color:#eee;border-radius:9px;padding:8px 10px;font:inherit;font-size:10px;cursor:pointer}
  .nx-muted{font-size:11px;color:#a39bb9;line-height:1.8}.nx-video{margin-top:18px;border:1px solid #59418a;background:#151222;border-radius:18px;padding:17px}
  .nx-video textarea,.nx-video select{width:100%;background:#0d0c16;border:1px solid #302944;border-radius:10px;color:white;padding:11px;margin:8px 0 12px;font:inherit}
  .nx-video button{border:0;background:linear-gradient(110deg,#8154ed,#b65de8);color:#fff;border-radius:10px;padding:11px 15px;font:inherit;cursor:pointer}
  @media(max-width:600px){.nx-user{display:none}}
  `;
  document.head.append(style);
}
function injectAccount(){
  const top=document.querySelector(".topright");
  if(!top || document.getElementById("nxLogin"))return;
  const status=$("span",{id:"nxStatus",class:"nx-user"},"اتصال ابری تنظیم نشده");
  const user=$("span",{id:"nxUser",class:"nx-user"},"مهمان");
  const btn=$("button",{id:"nxLogin",class:"nx-auth"},"ورود با گوگل");
  btn.onclick=async()=>{
    if(window.NexoraGoogle && typeof window.NexoraGoogle.signInWithGoogle==="function"){
      window.NEXORA_NATIVE_GOOGLE_SUCCESS=async(name,email,idToken)=>{
        try{
          if(!configured||!auth)throw new Error("تنظیمات Firebase کامل نیست؛ ورود واقعی انجام نشد.");
          if(!idToken)throw new Error("Google ID token دریافت نشد.");
          const credential=GoogleAuthProvider.credential(idToken);
          await signInWithCredential(auth,credential);
          window.dispatchEvent(new CustomEvent("nexora-google-signin",{detail:{name,email}}));
        }catch(error){
          status.textContent="ورود حساب ناموفق بود";
          btn.disabled=false;
          btn.textContent="ورود با گوگل";
          alert("اتصال حساب گوگل به NEXORA ناموفق بود: "+(error?.message||"خطای نامشخص"));
        }
      };
      window.NEXORA_NATIVE_GOOGLE_ERROR=(message)=>alert(message);
      window.NexoraGoogle.signInWithGoogle();
      return;
    }
    if(!configured){alert("ورود ابری در نسخه وب تنظیم نشده است. در نسخه اندروید از انتخاب‌گر رسمی گوگل استفاده می‌شود.");return;}
    if(currentUser){if(confirm("از حساب خارج شوی؟"))await signOut(auth);return;}
    const provider=new GoogleAuthProvider();
    try{await signInWithPopup(auth,provider);}
    catch(e){if(["auth/popup-blocked","auth/popup-closed-by-user","auth/cancelled-popup-request"].includes(e.code)){await signInWithRedirect(auth,provider);}else alert("ورود گوگل ناموفق بود: "+e.message);}
  };
  top.prepend(status,user,btn);
}
function addCloudPanels(){
  const community=document.getElementById("explore");
  if(community && !document.getElementById("nxExplore")){
    const panel=$("div",{id:"nxExplore"});
    const heading=$("div",{class:"sectionhead"});
    heading.append($("h2",{},"پروژه‌های منتشرشده"),$("span",{},"LIVE EXPLORE"));
    const refresh=$("button",{class:"btn"},"به‌روزرسانی");
    refresh.onclick=loadExplore;
    panel.append(heading,refresh,$("div",{id:"nxFeed",class:"nx-feed"}));
    const mount=document.getElementById("nxExploreMount")||community;
    mount.append(panel);
    const pageRefresh=document.getElementById("nxExploreRefreshPage");
    if(pageRefresh)pageRefresh.onclick=loadExplore;
  }
  const memory=document.getElementById("memory");
  if(memory && !document.getElementById("nxCloudProjects")){
    const panel=$("div",{id:"nxCloudProjects"});
    const heading=$("div",{class:"sectionhead"});
    heading.append($("h2",{},"پروژه‌های ذخیره‌شده در حساب"),$("span",{},"CLOUD SYNC"));
    const refresh=$("button",{class:"btn"},"بارگذاری پروژه‌ها");
    refresh.onclick=loadMyProjects;
    panel.append(heading,refresh,$("div",{id:"nxMyProjects",class:"nx-feed"}));
    memory.append(panel);
  }
  const content=document.getElementById("content");
  if(content && !document.getElementById("nxVeo")){
    const panel=$("section",{id:"nxVeo",class:"nx-video"});
    panel.append($("h3",{},"🎬 ساخت ویدیو با Google Veo"));
    panel.append($("p",{class:"nx-muted"},"درخواست از بک‌اند امن NEXORA؛ نیازمند فعال‌بودن Vertex AI و مجوز مدل Veo در پروژه Google Cloud."));
    const prompt=$("textarea",{id:"nxVeoPrompt",rows:"4",placeholder:"توضیح دقیق ویدیویی که می‌خواهی ساخته شود..."});
    const ratio=$("select",{id:"nxVeoRatio"});
    ratio.append($("option",{value:"9:16"},"عمودی 9:16"),$("option",{value:"16:9"},"افقی 16:9"));
    const duration=$("select",{id:"nxVeoDuration"});
    [4,6,8].forEach(n=>duration.append($("option",{value:String(n)},n+" ثانیه")));
    const run=$("button",{id:"nxVeoRun"},"شروع ساخت با Veo");
    const output=$("div",{id:"nxVeoStatus",class:"nx-muted"},"آماده برای ثبت درخواست.");
    panel.append(prompt,ratio,duration,run,output);
    content.append(panel);
    run.onclick=createVeo;
  }
}
function card(title,desc,buttons=[]){
  const el=$("article",{class:"nx-project"});
  el.append($("h3",{},title),$("p",{},desc));
  if(buttons.length){const row=$("div",{class:"nx-actions"});buttons.forEach(b=>row.append(b));el.append(row);}
  return el;
}
async function saveCloudProject(title,type,description){
  if(!currentUser || !db)return;
  const text=safeText(description);
  const key=type+":"+title+":"+text;
  if(lastSaved.get(key))return;
  lastSaved.set(key,true);
  try{
    await addDoc(collection(db,"users",currentUser.uid,"projects"),{
      title:safeText(title).slice(0,100),type:safeText(type).slice(0,40),
      description:text.slice(0,5000),published:false,createdAt:serverTimestamp(),updatedAt:serverTimestamp()
    });
    setStatus("ذخیره شد");
  }catch(e){lastSaved.delete(key);setStatus("خطای ذخیره ابری");console.error(e);}
}
async function loadMyProjects(){
  const host=document.getElementById("nxMyProjects"); if(!host)return;
  host.replaceChildren();
  if(!currentUser){host.append($("p",{class:"nx-muted"},"برای دیدن پروژه‌های ابری وارد حساب گوگل شو."));return;}
  try{
    const snap=await getDocs(query(collection(db,"users",currentUser.uid,"projects"),orderBy("updatedAt","desc"),limit(50)));
    if(snap.empty){host.append($("p",{class:"nx-muted"},"هنوز پروژه‌ای در حساب ذخیره نشده است."));return;}
    snap.forEach(s=>{
      const p=s.data();
      const publish=$("button",{},p.published?"انتشار مجدد":"انتشار در Explore");
      publish.onclick=async()=>{
        try{await httpsCallable(functions,"publishProject")({projectId:s.id});alert("پروژه برای نمایش عمومی منتشر شد.");loadExplore();loadMyProjects();}
        catch(e){alert("انتشار انجام نشد: "+e.message);}
      };
      const unpublish=$("button",{},"لغو انتشار");
      unpublish.onclick=async()=>{
        try{await httpsCallable(functions,"unpublishProject")({projectId:s.id});loadExplore();loadMyProjects();}
        catch(e){alert("لغو انتشار ناموفق بود: "+e.message);}
      };
      host.append(card(p.title||"پروژه بدون نام",(p.type||"پروژه")+"\n"+(p.description||"").slice(0,700),[publish,unpublish]));
    });
  }catch(e){host.append($("p",{class:"nx-muted"},"بارگذاری پروژه‌ها ناموفق بود: "+e.message));}
}
async function loadExplore(){
  const host=document.getElementById("nxFeed");if(!host)return;
  host.replaceChildren();
  if(!db){host.append($("p",{class:"nx-muted"},"ابتدا Firebase را پیکربندی کن."));return;}
  try{
    const snap=await getDocs(query(collection(db,"publications"),orderBy("createdAt","desc"),limit(40)));
    if(snap.empty){host.append($("p",{class:"nx-muted"},"هنوز پروژه عمومی منتشر نشده است."));return;}
    snap.forEach(s=>{const p=s.data();host.append(card(p.title||"بدون عنوان",(p.type||"پروژه")+"\n"+(p.description||"")));});
  }catch(e){host.append($("p",{class:"nx-muted"},"دریافت Explore ناموفق بود. قوانین Firestore و اتصال را بررسی کن."));console.error(e);}
}
async function createVeo(){
  const btn=document.getElementById("nxVeoRun"),out=document.getElementById("nxVeoStatus");
  if(!currentUser){alert("برای ساخت ویدیو ابتدا وارد حساب گوگل شو.");return;}
  const prompt=document.getElementById("nxVeoPrompt").value.trim();
  if(prompt.length<12){alert("توضیح ویدیو باید حداقل ۱۲ نویسه باشد.");return;}
  btn.disabled=true;out.textContent="در حال ثبت درخواست در سرور…";
  try{
    const create=httpsCallable(functions,"createVideoJob");
    const result=await create({prompt,aspectRatio:document.getElementById("nxVeoRatio").value,durationSeconds:Number(document.getElementById("nxVeoDuration").value)});
    const jobId=result.data.jobId;out.textContent="درخواست ثبت شد. شناسه: "+jobId+"؛ در حال بررسی وضعیت…";
    const refresh=httpsCallable(functions,"refreshVideoJob");
    let done=false;
    for(let i=0;i<90;i++){
      await new Promise(r=>setTimeout(r,8000));
      const status=await refresh({jobId});
      if(status.data.status==="succeeded"){
        done=true;
        const uri=status.data.videoUri;
        out.replaceChildren($("p",{class:"nx-muted"},"ساخت کامل شد. نشانی خروجی ارائه‌شده توسط Veo:"));
        if(uri){const a=$("a",{href:uri,target:"_blank",rel:"noopener"},"بازکردن خروجی Veo");a.style.color="#c6aaff";out.append(a);}
        out.append($("p",{class:"nx-muted"},"برای پخش مستقیم و ذخیره دائمی داخل حساب، مرحله انتقال فایل به Firebase Storage هنوز باید در بک‌اند تکمیل شود."));
        break;
      }
      if(status.data.status==="failed"){throw new Error(status.data.error||"Veo generation failed");}
      out.textContent="وضعیت: "+status.data.status+" — بررسی مجدد خودکار…";
    }
    if(!done)out.textContent="ساخت هنوز ادامه دارد. بعداً دوباره وضعیت همین درخواست را بررسی کن.";
  }catch(e){out.textContent="ساخت انجام نشد: "+(e.message||"خطای نامشخص");}
  finally{btn.disabled=false;}
}
function watchOutputs(){
  const titles={planOutput:"نقشه پروژه",ideaOutput:"بریف ایده",imageOutput:"درخواست تصویر",appOutput:"سند اپلیکیشن",contentOutput:"طرح محتوا",gameOutput:"طرح بازی"};
  document.querySelectorAll(".output").forEach(el=>{
    let timer;
    new MutationObserver(()=>{
      clearTimeout(timer);
      timer=setTimeout(()=>{
        const body=el.textContent.trim(),title=titles[el.id];
        if(title && body.length>60 && !body.includes("هنوز") && !body.includes("پس از واردکردن")){
          saveCloudProject(title,"NEXORA "+title,body);
        }
      },1800);
    }).observe(el,{childList:true,subtree:true,characterData:true});
  });
}

function wireAI(){
  const aiButton=(id,mode,promptFn,outputId)=>{
    const btn=document.getElementById(id); if(!btn)return;
    const fallback=btn.onclick;
    btn.onclick=async()=>{
      if(!currentUser){if(fallback)fallback();alert("برای پاسخ واقعی هوش مصنوعی، ابتدا با گوگل وارد شو.");return;}
      const prompt=promptFn();
      if(!prompt.trim()){if(fallback)fallback();return;}
      btn.disabled=true;
      const out=document.getElementById(outputId);
      out.textContent="در حال دریافت پاسخ از Gemini…";
      try{
        const result=await httpsCallable(functions,"generateText")({mode,prompt});
        out.textContent=result.data.text;
        setStatus("پاسخ AI آماده شد");
      }catch(e){out.textContent="خطا در تولید پاسخ: "+e.message;setStatus("خطای سرویس AI");}
      finally{btn.disabled=false;}
    };
  };
  aiButton("planBtn","command",()=>val("projectPrompt"),"planOutput");
  aiButton("ideaBtn","idea",()=> "نوع خروجی: "+val("ideaType")+"\nموضوع: "+val("ideaInput"),"ideaOutput");
  aiButton("appBtn","app",()=> "نام پروژه: "+val("appName")+"\nپلتفرم: "+val("appPlatform")+"\nنیازمندی‌ها: "+val("appDesc"),"appOutput");
  aiButton("contentBtn","content",()=> "قالب: "+val("contentType")+"\nموضوع: "+val("contentInput"),"contentOutput");
  const gameBtn=document.getElementById("gamePlanBtn");
  if(gameBtn){
    const fallback=gameBtn.onclick;
    gameBtn.onclick=async()=>{
      if(fallback)fallback();
      if(!currentUser){alert("نقشه محلی ساخته شد؛ برای طراحی کامل با Gemini وارد حساب گوگل شو.");return;}
      const prompt="برای این بازی یک سند طراحی کامل (GDD)، معماری فنی، صحنه‌ها، کنترل لمسی، سیستم مراحل، ذخیره‌سازی، صدا و چک‌لیست آزمون تهیه کن. نام: "+val("gameName")+"\nنوع: "+val("gameType")+"\nموتور: "+val("gameEngine")+"\nروش ساخت: "+val("gameBuild")+"\nشرح: "+val("gameDesc");
      gameBtn.disabled=true;
      const out=document.getElementById("gameOutput");out.textContent="Gemini در حال طراحی سند بازی است…";
      try{const r=await httpsCallable(functions,"generateText")({mode:"game",prompt});out.textContent=r.data.text;setStatus("سند بازی AI آماده شد");}
      catch(e){out.textContent="خطا: "+e.message;}
      finally{gameBtn.disabled=false;}
    };
  }
  const imagePanel=document.querySelector("#image .workspace .card");
  if(imagePanel && !document.getElementById("nxImageGenerate")){
    const btn=$("button",{id:"nxImageGenerate",class:"btn primary"},"✨ تولید تصویر جدید با AI");
    const status=$("p",{id:"nxImageStatus",class:"nx-muted"},"برای تولید تصویر، توضیح را در کادر بالا بنویس.");
    const preview=$("img",{id:"nxGeneratedImage",class:"preview",alt:"تصویر تولیدشده"});
    preview.hidden=true;
    imagePanel.append(btn,status,preview);
    btn.onclick=async()=>{
      if(!currentUser){alert("برای تولید تصویر ابتدا وارد حساب گوگل شو.");return;}
      const prompt=val("imagePrompt");
      if(prompt.length<8){alert("توضیح تصویر را کامل‌تر بنویس.");return;}
      btn.disabled=true;status.textContent="در حال تولید تصویر با Imagen…";
      try{
        const result=await httpsCallable(functions,"generateImage")({prompt,aspectRatio:"1:1"});
        preview.src=result.data.imageUrl;preview.hidden=false;
        status.textContent="تصویر ساخته و در فضای ذخیره‌سازی حساب تو ذخیره شد.";
        setStatus("تصویر ذخیره شد");
      }catch(e){status.textContent="تولید تصویر ناموفق بود: "+e.message;}
      finally{btn.disabled=false;}
    };
  }
}

async function boot(){
  injectStyles();injectAccount();addCloudPanels();watchOutputs();wireAI();
  if(!configured){setStatus("نیازمند تنظیم Firebase");return;}
  try{
    const app=initializeApp(cfg);auth=getAuth(app);db=getFirestore(app);functions=getFunctions(app,"us-central1");
    try{await getRedirectResult(auth);}catch(e){console.warn("Redirect sign-in:",e);}
    onAuthStateChanged(auth,async user=>{
      currentUser=user||null;
      window.dispatchEvent(new CustomEvent("nexora-auth-state",{detail:{signedIn:!!user,email:user?.email||"",name:user?.displayName||""}}));
      const name=document.getElementById("nxUser"),btn=document.getElementById("nxLogin");
      const accountState=document.getElementById("accountState");
      if(user){name.textContent=user.displayName||user.email||"کاربر";btn.textContent="خروج";if(accountState)accountState.textContent="متصل: "+(user.displayName||user.email||"حساب گوگل");setStatus("حساب متصل");await loadMyProjects();await loadExplore();}
      else{name.textContent="مهمان";btn.textContent="ورود با گوگل";if(accountState)accountState.textContent="وارد حساب نشده‌ای؛ ورود گوگل را انجام بده.";setStatus("وارد حساب نشده‌ای");await loadMyProjects();await loadExplore();}
    });
    setStatus("Firebase آماده");
  }catch(e){setStatus("خطای پیکربندی");console.error(e);}
}
boot();


async function startOneClickApkBuild(detail) {
  const status = document.getElementById("nxApkStatus");
  const button = document.getElementById("nxPrepareApk");
  const panel = document.getElementById("nxApkBuildPanel");
  if (!status || !button || !panel) return;
  if (!currentUser) {
    status.textContent = "ابتدا با حساب گوگل وارد شو.";
    panel.hidden = false;
    return;
  }
  if (!detail || typeof detail.payload !== "string" || !detail.payload) {
    status.textContent = "اطلاعات پروژه برای ساخت APK پیدا نشد.";
    panel.hidden = false;
    return;
  }

  const workerBase = "https://autumn-paper-8500.mohamdbagher170-492.workers.dev";
  const buildId = (crypto.randomUUID().replace(/-/g, "") + "00000000000000000000").slice(0, 20).toLowerCase();
  button.disabled = true;
  panel.hidden = false;
  status.textContent = "در حال ارسال پروژه به سرویس ساخت APK…";

  try {
    const response = await fetch(workerBase + "/build", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        project_payload: detail.payload,
        app_name: String(detail.appName || "NEXORA App").slice(0, 40),
        build_id: buildId
      })
    });
    const started = await response.json();
    if (!response.ok || !started.success) {
      throw new Error(started.error || started.details || "ثبت درخواست ساخت ناموفق بود.");
    }

    status.textContent = "درخواست ثبت شد؛ در حال ساخت APK…";
    for (let i = 0; i < 90; i++) {
      await new Promise(resolve => setTimeout(resolve, 10000));
      const check = await fetch(workerBase + "/status?build_id=" + encodeURIComponent(buildId));
      const result = await check.json();
      if (!check.ok) throw new Error(result.error || "بررسی وضعیت ساخت ناموفق بود.");

      if (result.status === "completed" && result.conclusion === "success") {
        status.textContent = "ساخت APK با موفقیت تمام شد. برای دریافت فایل، صفحه اجرای GitHub Actions را باز کن و از بخش Artifacts فایل NEXORA-USER-APP-APK را دریافت کن.";
        if (result.run_url) {
          const link = document.createElement("a");
          link.href = result.run_url;
          link.target = "_blank";
          link.rel = "noopener";
          link.textContent = "بازکردن نتیجه و دریافت APK در GitHub";
          link.style.display = "inline-block";
          link.style.marginTop = "10px";
          link.style.color = "#c6aaff";
          panel.querySelector("#nxApkDownload")?.remove();
          link.id = "nxApkDownload";
          panel.append(link);
        }
        return;
      }
      if (result.status === "completed" && result.conclusion !== "success") {
        throw new Error("ساخت APK در GitHub ناموفق شد. جزئیات خطا را در صفحه اجرای workflow ببین.");
      }
      status.textContent = "در حال ساخت APK… وضعیت: " + (result.status || "queued") + " (" + (i + 1) + "/90)";
    }
    status.textContent = "ساخت هنوز تمام نشده است. بعداً از صفحه اجرای GitHub وضعیت را بررسی کن.";
  } catch (error) {
    status.textContent = "ساخت خودکار انجام نشد: " + (error.message || "خطای نامشخص");
  } finally {
    button.disabled = false;
  }
}
window.addEventListener("nexora-build-apk", event => startOneClickApkBuild(event.detail || {}));
