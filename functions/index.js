const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { setGlobalOptions } = require("firebase-functions/v2");
const { initializeApp } = require("firebase-admin/app");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const { GoogleGenAI } = require("@google/genai");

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
