# NEXORA PLUS — Firebase and Veo setup

## What is now in the repository
- `firebase-client.js`: Google sign-in UI, authenticated cloud project saving, project list, Explore feed, publish/unpublish calls, and a Veo job request/polling UI.
- `firebase-config.js`: public Firebase Web App configuration template. Replace the placeholders with the values from Firebase Console.
- `functions/index.js`: authenticated callable functions for Veo job creation/status, Gemini text generation, Imagen image generation, and project publication.
- `firestore.rules` and `storage.rules`: owner-scoped project rules and public-read-only publication rules.
- The app loads the Firebase client module from `index.html`.

These are implemented code paths, not a claim that a live Firebase project has been configured or deployed. The integration has not yet been verified against a real Firebase project.

## Required one-time setup
1. Create/select a Firebase project controlled by the app operator.
2. Add a Web App in Firebase Project settings and copy its web config into `firebase-config.js`. Do not paste service-account JSON or private credentials into the repository.
3. In Firebase Authentication, enable Google as a sign-in provider and add the deployed HTTPS domain to Authorized domains.
4. Create a Cloud Firestore database and a Firebase Storage bucket. Deploy the repository's rules.
5. Deploy Cloud Functions. Cloud Functions deployment and Storage can require the Blaze billing plan. A parent/guardian must manage any billing account, spending limits, and paid services.
6. For Gemini, Imagen and Veo, enable the Vertex AI API, configure the Functions runtime service account with the required Vertex AI permissions, and confirm model access, quota, region and billing. Set `FIREBASE_STORAGE_BUCKET` in `functions/.env.YOUR_FIREBASE_PROJECT_ID` to the exact bucket name shown in Firebase Storage (copy the example file as a starting point).

## Deploy
From the repository root, using Firebase CLI and an authenticated project operator:
```sh
firebase use YOUR_FIREBASE_PROJECT_ID
firebase deploy --only firestore:rules,storage,functions
```

Host the web app on HTTPS and test Google sign-in there. The current APK uses a local WebView asset; Firebase browser authentication inside a `file://` WebView has not been validated. For a production APK, use a verified HTTPS-hosted web origin or implement native Firebase Authentication and secure WebView bridging.

## Important current limitations
- Firebase config still contains placeholders. Until it is filled in, login, cloud sync and Explore remain unavailable.
- Veo UI can submit and poll a job after backend deployment, but the returned provider URI is not yet copied to Firebase Storage. Direct playback and permanent account media storage are not guaranteed yet.
- Imagen generation stores generated PNGs in the configured Firebase Storage bucket under the signed-in user's folder.
- Text generation and prompt-to-image generation now have callable backend routes and frontend wiring, but require Firebase configuration and deployment before they can run. Editing an uploaded reference image is not yet implemented.
- Game Studio still does not generate a complete Godot project or Android APK.
- Game Studio still exports a project specification JSON; it does not yet create a complete Godot project or Android APK.
- No production deployment, real Veo generation, Google sign-in, cross-device sync, Explore publication or APK install test has been completed.

## Security
Keep service-account files, signing keys, API secrets and private tokens out of Git. Use Cloud Functions runtime identity and secret management for server-side credentials. Configure budget alerts and quotas before enabling paid generation.

## Automated GitHub Actions deployment

A manual deployment workflow is available at **Actions → Deploy NEXORA Firebase backend → Run workflow**. Before running it, a project operator must add these repository Actions secrets:

- `FIREBASE_PROJECT_ID`: the Firebase / Google Cloud project ID.
- `FIREBASE_SERVICE_ACCOUNT`: the complete JSON key for a service account authorized to deploy Firebase rules and Cloud Functions. Keep this only in GitHub Actions Secrets.
- `FIREBASE_STORAGE_BUCKET`: the exact Storage bucket name from Firebase Console.

The service account also needs the appropriate Firebase deployment and Vertex AI runtime permissions. Cloud Functions deployment may require a billing-enabled project. Do not run deployment until a parent/guardian has reviewed billing, quotas and spending limits. The workflow does not create a Firebase project, enable billing, enable Google APIs, grant model access, or configure Google sign-in providers. After deployment, the web app still needs its real public web config in `firebase-config.js` and an authorized HTTPS domain.
