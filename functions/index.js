const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { getStorage } = require("firebase-admin/storage");
const { randomUUID } = require("crypto");
const { GoogleGenAI } = require("@google/genai");
const AdmZip = require("adm-zip");

initializeApp();
setGlobalOptions({ region: "us-central1", maxInstances: 5 });

const db = getFirestore();
const MODEL = "veo-3.1-fast-generate-001";

function requireUser(request) {
  if (!request.auth || !request.auth.uid) {
    throw new HttpsError("unauthenticated", "برای این کار ابتدا وارد حساب گوگل شو.");
  }
  return request.auth.uid;
}

function getAI() {
  const project = process.env.GCLOUD_PROJECT || process.env.GCP_PROJECT;
  if (!project) {
    throw new HttpsError("failed-precondition", "پروژه Google Cloud برای Veo تنظیم نشده است.");
  }
  // Uses the Cloud Functions runtime service account. No API key is shipped to the app.
  return new GoogleGenAI({ enterprise: true, project, location: "global" });
}

exports.createVideoJob = onCall({ timeoutSeconds: 120, memory: "1GiB" }, async (request) => {
  const uid = requireUser(request);
  const prompt = String(request.data?.prompt || "").trim();
  const aspectRatio = request.data?.aspectRatio === "9:16" ? "9:16" : "16:9";
  const durationSeconds = Number(request.data?.durationSeconds || 6);

  if (prompt.length < 12 || prompt.length > 4000) {
    throw new HttpsError("invalid-argument", "توضیح ویدیو باید بین ۱۲ تا ۴۰۰۰ نویسه باشد.");
  }
  if (![4, 6, 8].includes(durationSeconds)) {
    throw new HttpsError("invalid-argument", "مدت ویدیو باید ۴، ۶ یا ۸ ثانیه باشد.");
  }

  const ref = db.collection("generationJobs").doc();
  await ref.set({
    ownerUid: uid,
    provider: "Google Veo",
    model: MODEL,
    prompt,
    aspectRatio,
    durationSeconds,
    status: "starting",
    createdAt: FieldValue.serverTimestamp()
  });

  try {
    const ai = getAI();
    const operation = await ai.models.generateVideos({
      model: MODEL,
      source: { prompt },
      config: {
        numberOfVideos: 1,
        durationSeconds,
        aspectRatio,
        enhancePrompt: true
      }
    });

    await ref.update({
      operationName: operation.name || null,
      status: operation.done ? "processing" : "queued",
      updatedAt: FieldValue.serverTimestamp()
    });
    return { jobId: ref.id, status: operation.done ? "processing" : "queued" };
  } catch (error) {
    await ref.update({
      status: "failed",
      safeError: String(error?.message || "Veo request failed").slice(0, 500),
      updatedAt: FieldValue.serverTimestamp()
    });
    throw new HttpsError("internal", "درخواست ساخت ویدیو به Veo نرسید. تنظیمات Google Cloud و دسترسی مدل را بررسی کن.");
  }
});

exports.refreshVideoJob = onCall({ timeoutSeconds: 120, memory: "1GiB" }, async (request) => {
  const uid = requireUser(request);
  const jobId = String(request.data?.jobId || "");
  if (!/^[A-Za-z0-9_-]{10,80}$/.test(jobId)) {
    throw new HttpsError("invalid-argument", "شناسه ساخت معتبر نیست.");
  }

  const ref = db.collection("generationJobs").doc(jobId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerUid !== uid) {
    throw new HttpsError("not-found", "ساخت پیدا نشد.");
  }

  const job = snap.data();
  if (job.status === "failed" || job.status === "succeeded") {
    return { jobId, status: job.status, videoUri: job.videoUri || null, error: job.safeError || null };
  }
  if (!job.operationName) {
    return { jobId, status: job.status };
  }

  try {
    const ai = getAI();
    const operation = await ai.operations.getVideosOperation({
      operation: { name: job.operationName }
    });
    if (!operation.done) {
      await ref.update({ status: "processing", updatedAt: FieldValue.serverTimestamp() });
      return { jobId, status: "processing" };
    }
    if (operation.error) {
      await ref.update({
        status: "failed",
        safeError: String(operation.error.message || "Veo generation failed").slice(0, 500),
        updatedAt: FieldValue.serverTimestamp()
      });
      return { jobId, status: "failed", error: "ساخت ویدیو توسط Veo ناموفق بود." };
    }

    const videoUri = operation.response?.generatedVideos?.[0]?.video?.uri || null;
    if (!videoUri) {
      await ref.update({ status: "failed", safeError: "No video URI returned", updatedAt: FieldValue.serverTimestamp() });
      return { jobId, status: "failed", error: "Veo ویدیویی برنگرداند." };
    }

    await ref.update({
      status: "succeeded",
      videoUri,
      completedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp()
    });
    return { jobId, status: "succeeded", videoUri };
  } catch (error) {
    throw new HttpsError("internal", "بررسی وضعیت ساخت ویدیو ناموفق بود.");
  }
});

exports.publishProject = onCall(async (request) => {
  const uid = requireUser(request);
  const projectId = String(request.data?.projectId || "");
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(projectId)) {
    throw new HttpsError("invalid-argument", "شناسه پروژه معتبر نیست.");
  }
  const projectRef = db.doc(`users/${uid}/projects/${projectId}`);
  const projectSnap = await projectRef.get();
  if (!projectSnap.exists) throw new HttpsError("not-found", "پروژه پیدا نشد.");

  const project = projectSnap.data();
  const publicationRef = db.collection("publications").doc(projectId + "_" + uid);
  await publicationRef.set({
    ownerUid: uid,
    projectId,
    title: String(project.title || project.name || "پروژه بدون نام").slice(0, 100),
    type: String(project.type || "project").slice(0, 40),
    description: String(project.description || "").slice(0, 500),
    createdAt: FieldValue.serverTimestamp(),
    visibility: "public"
  });
  await projectRef.update({ published: true, updatedAt: FieldValue.serverTimestamp() });
  return { published: true };
});

exports.unpublishProject = onCall(async (request) => {
  const uid = requireUser(request);
  const projectId = String(request.data?.projectId || "");
  const publicationId = projectId + "_" + uid;
  const ref = db.collection("publications").doc(publicationId);
  const snap = await ref.get();
  if (snap.exists && snap.data().ownerUid === uid) await ref.delete();
  const projectRef = db.doc(`users/${uid}/projects/${projectId}`);
  const projectSnap = await projectRef.get();
  if (projectSnap.exists) await projectRef.update({ published: false, updatedAt: FieldValue.serverTimestamp() });
  return { published: false };
});


const TEXT_MODEL = process.env.NEXORA_TEXT_MODEL || "gemini-3.8-flash";
const IMAGE_MODEL = process.env.NEXORA_IMAGE_MODEL || "imagen-4.0-generate-001";

exports.generateText = onCall({ timeoutSeconds: 120, memory: "1GiB" }, async (request) => {
  const uid = requireUser(request);
  const prompt = String(request.data?.prompt || "").trim();
  const mode = String(request.data?.mode || "general");
  const allowedModes = ["general", "command", "idea", "app", "game", "content"];
  if (!allowedModes.includes(mode)) throw new HttpsError("invalid-argument", "نوع درخواست معتبر نیست.");
  if (prompt.length < 3 || prompt.length > 12000) {
    throw new HttpsError("invalid-argument", "متن درخواست باید بین ۳ تا ۱۲۰۰۰ نویسه باشد.");
  }
  try {
    const ai = getAI();
    const response = await ai.models.generateContent({
      model: TEXT_MODEL,
      contents: "You are NEXORA PLUS, a helpful creative and software assistant. Answer in the same language as the user. Give concrete, structured, accurate output. Never claim that code was executed, an app was built, or a deployment succeeded unless it actually happened. For app/game requests, provide real implementation steps and clearly label unimplemented parts. Mode: " + mode + "\n\n" + prompt,
      config: { maxOutputTokens: 4096 }
    });
    const output = String(response.text || "").trim();
    if (!output) throw new Error("The model returned an empty response.");
    return { text: output, model: TEXT_MODEL };
  } catch (error) {
    console.error("NEXORA text generation failed", error);
    throw new HttpsError("internal", "تولید پاسخ هوشمند ناموفق بود. دسترسی مدل و Vertex AI را بررسی کن.");
  }
});

exports.generateImage = onCall({ timeoutSeconds: 180, memory: "2GiB" }, async (request) => {
  const uid = requireUser(request);
  const prompt = String(request.data?.prompt || "").trim();
  const aspectRatio = ["1:1", "3:4", "4:3", "9:16", "16:9"].includes(request.data?.aspectRatio)
    ? request.data.aspectRatio : "1:1";
  if (prompt.length < 8 || prompt.length > 2500) {
    throw new HttpsError("invalid-argument", "توضیح تصویر باید بین ۸ تا ۲۵۰۰ نویسه باشد.");
  }
  try {
    const ai = getAI();
    const result = await ai.models.generateImages({
      model: IMAGE_MODEL,
      prompt,
      config: { numberOfImages: 1, aspectRatio }
    });
    const imageBytes = result.generatedImages?.[0]?.image?.imageBytes;
    if (!imageBytes) throw new Error("No image bytes returned.");
    const bucketName = process.env.FIREBASE_STORAGE_BUCKET;
    if (!bucketName) throw new Error("FIREBASE_STORAGE_BUCKET is not configured.");
    const bucket = getStorage().bucket(bucketName);
    const path = "users/" + uid + "/generatedImages/" + randomUUID() + ".png";
    const token = randomUUID();
    await bucket.file(path).save(Buffer.from(imageBytes, "base64"), {
      resumable: false,
      metadata: {
        contentType: "image/png",
        metadata: { firebaseStorageDownloadTokens: token }
      }
    });
    const url = "https://firebasestorage.googleapis.com/v0/b/" +
      bucket.name + "/o/" + encodeURIComponent(path) + "?alt=media&token=" + token;
    return { imageUrl: url, storagePath: path, model: IMAGE_MODEL };
  } catch (error) {
    console.error("NEXORA image generation failed", error);
    throw new HttpsError("internal", "تولید تصویر ناموفق بود. مجوز Imagen، Storage و سهمیه را بررسی کن.");
  }
});


// Secure one-click Android APK builder. The GitHub token is stored only as a
// Firebase Functions secret and is never sent to the browser or packaged app.
const { defineSecret } = require("firebase-functions/params");
const githubActionsToken = defineSecret("GITHUB_ACTIONS_TOKEN");
const BUILD_WORKFLOW = "build-user-app-apk.yml";
const BUILD_REPO = "mohamdbagher170-arch/Noxraai";

async function githubApi(path, token, options = {}) {
  const response = await fetch("https://api.github.com" + path, {
    ...options,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: "Bearer " + token,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(options.headers || {})
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error("GitHub API " + response.status + ": " + detail.slice(0, 400));
  }
  if (response.status === 204) return null;
  return response.json();
}

exports.startUserAppBuild = onCall({
  timeoutSeconds: 60,
  memory: "512MiB",
  secrets: [githubActionsToken]
}, async (request) => {
  const uid = requireUser(request);
  const payload = String(request.data?.projectPayload || "");
  const appName = String(request.data?.appName || "My NEXORA App").replace(/[<>\\r\\n]/g, "").trim().slice(0, 40) || "My NEXORA App";
  if (!payload || payload.length > 60000 || !/^[A-Za-z0-9+/=]+$/.test(payload)) {
    throw new HttpsError("invalid-argument", "حجم یا قالب پروژه معتبر نیست.");
  }
  let project;
  try {
    project = JSON.parse(Buffer.from(payload, "base64").toString("utf8"));
  } catch (_) {
    throw new HttpsError("invalid-argument", "اطلاعات پروژه قابل‌خواندن نیست.");
  }
  if (!project || typeof project.html !== "string" || typeof project.css !== "string" || typeof project.js !== "string") {
    throw new HttpsError("invalid-argument", "فایل‌های HTML، CSS و JavaScript پروژه کامل نیستند.");
  }
  const token = githubActionsToken.value();
  if (!token) throw new HttpsError("failed-precondition", "کلید امن GitHub روی سرور تنظیم نشده است.");
  const buildRef = await db.collection("userAppBuilds").add({
    ownerUid: uid, status: "queued", appName,
    createdAt: FieldValue.serverTimestamp()
  });
  try {
    await githubApi("/repos/" + BUILD_REPO + "/actions/workflows/" + BUILD_WORKFLOW + "/dispatches", token, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ref: "main",
        inputs: { project_payload: payload, app_name: appName, build_id: buildRef.id }
      })
    });
    return { buildId: buildRef.id, status: "queued" };
  } catch (error) {
    await buildRef.update({ status: "failed", safeError: String(error.message).slice(0, 400) });
    console.error("APK build dispatch failed", error);
    throw new HttpsError("internal", "ارسال درخواست ساخت APK به سرویس ساخت ناموفق بود. دسترسی Actions را بررسی کن.");
  }
});

exports.refreshUserAppBuild = onCall({
  timeoutSeconds: 120,
  memory: "1GiB",
  secrets: [githubActionsToken]
}, async (request) => {
  const uid = requireUser(request);
  const buildId = String(request.data?.buildId || "");
  if (!/^[A-Za-z0-9]{20}$/.test(buildId)) throw new HttpsError("invalid-argument", "شناسه ساخت معتبر نیست.");
  const ref = db.collection("userAppBuilds").doc(buildId);
  const snap = await ref.get();
  if (!snap.exists || snap.data().ownerUid !== uid) throw new HttpsError("not-found", "درخواست ساخت پیدا نشد.");
  const build = snap.data();
  if (build.status === "succeeded" || build.status === "failed") {
    return { buildId, status: build.status, downloadUrl: build.downloadUrl || null, error: build.safeError || null };
  }
  const token = githubActionsToken.value();
  const workflow = await githubApi("/repos/" + BUILD_REPO + "/actions/workflows/" + BUILD_WORKFLOW, token);
  const runs = await githubApi("/repos/" + BUILD_REPO + "/actions/workflows/" + workflow.id + "/runs?event=workflow_dispatch&branch=main&per_page=20", token);
  const expectedRunTitle = "NEXORA-USER-APK-" + buildId;
  const run = (runs.workflow_runs || []).find(item => item.display_title === expectedRunTitle);
  if (!run) return { buildId, status: "queued" };
  await ref.update({ githubRunId: run.id, status: run.status === "completed" ? run.conclusion : "building" });
  if (run.status !== "completed") return { buildId, status: "building" };
  if (run.conclusion !== "success") {
    await ref.update({ status: "failed", safeError: "GitHub Actions build did not succeed." });
    return { buildId, status: "failed", error: "ساخت APK در سرویس ابری ناموفق شد." };
  }
  const artifacts = await githubApi("/repos/" + BUILD_REPO + "/actions/runs/" + run.id + "/artifacts", token);
  const artifact = (artifacts.artifacts || []).find(item => item.name === "NEXORA-USER-APP-APK" && !item.expired);
  if (!artifact) {
    await ref.update({ status: "failed", safeError: "APK artifact not found." });
    return { buildId, status: "failed", error: "فایل خروجی APK پیدا نشد." };
  }
  const downloadResponse = await fetch("https://api.github.com/repos/" + BUILD_REPO + "/actions/artifacts/" + artifact.id + "/zip", {
    headers: { Accept: "application/vnd.github+json", Authorization: "Bearer " + token, "X-GitHub-Api-Version": "2022-11-28" },
    redirect: "follow"
  });
  if (!downloadResponse.ok) throw new HttpsError("internal", "دریافت فایل خروجی از GitHub ناموفق بود.");
  const zipBytes = Buffer.from(await downloadResponse.arrayBuffer());
  if (zipBytes.length < 1000 || zipBytes.length > 100 * 1024 * 1024) throw new HttpsError("internal", "اندازه فایل خروجی معتبر نیست.");
  let apkBytes;
  try {
    const archive = new AdmZip(zipBytes);
    const apkEntry = archive.getEntries().find(entry => !entry.isDirectory && entry.entryName.toLowerCase().endsWith(".apk"));
    if (!apkEntry) throw new Error("APK entry missing");
    apkBytes = apkEntry.getData();
  } catch (error) {
    console.error("Could not extract APK artifact", error);
    await ref.update({ status: "failed", safeError: "APK could not be extracted from build artifact." });
    return { buildId, status: "failed", error: "فایل APK داخل خروجی ساخت پیدا نشد." };
  }
  if (!apkBytes || apkBytes.length < 10000 || apkBytes.length > 100 * 1024 * 1024) {
    await ref.update({ status: "failed", safeError: "APK size was invalid." });
    return { buildId, status: "failed", error: "اندازه فایل APK معتبر نیست." };
  }
  const bucket = getStorage().bucket();
  const path = "user-app-builds/" + uid + "/" + buildId + ".apk";
  const tokenId = randomUUID();
  await bucket.file(path).save(apkBytes, {
    resumable: false,
    metadata: { contentType: "application/vnd.android.package-archive", metadata: { firebaseStorageDownloadTokens: tokenId } }
  });
  const downloadUrl = "https://firebasestorage.googleapis.com/v0/b/" + bucket.name + "/o/" + encodeURIComponent(path) + "?alt=media&token=" + tokenId;
  await ref.update({ status: "succeeded", downloadUrl, completedAt: FieldValue.serverTimestamp() });
  return { buildId, status: "succeeded", downloadUrl };
});
