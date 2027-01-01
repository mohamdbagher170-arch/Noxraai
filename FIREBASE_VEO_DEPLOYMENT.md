# Firebase and Veo deployment

These files are backend scaffolding. They are not live until deployed to a Firebase project and configured with Google Cloud access.

## Required project setup
1. Create or select a Firebase project owned by the app operator.
2. Enable Authentication and the Google provider; add the deployed app domain to Authorized domains.
3. Create a Cloud Firestore database and a Firebase Storage bucket.
4. Upgrade/enable the billing plan required for Cloud Functions deployment. A parent or guardian should manage any paid billing account and spending limits.
5. In the linked Google Cloud project, enable the Vertex AI API and grant the Cloud Functions runtime service account permission to invoke Vertex AI. Veo generation may incur charges and is subject to model availability, quota and region restrictions.
6. Deploy with Firebase CLI from the repository root: `firebase deploy --only functions,firestore:rules,storage`.

## Frontend still needs Firebase web configuration
The existing `index.html` is still the original prototype. Google sign-in, cloud project sync, and the live Explore UI have not yet been wired into it. Add the Firebase web app configuration to a dedicated frontend config module, then initialize Firebase Auth, Firestore and Storage there. Firebase web config is app identification, not a service-account credential; never put service-account JSON or Veo credentials in the client.

## Veo backend
The callable functions in `functions/index.js` use the Cloud Functions runtime identity and the Google Gen AI SDK to submit and refresh Veo 3.1 Fast jobs. The selected model is `veo-3.1-fast-generate-001`. The server stores job ownership and status in Firestore. The current scaffold stores the returned provider URI; it does not yet copy the media into Firebase Storage or attach it to a user project.

## Accounts, projects and Explore
Firestore rules make private user projects owner-scoped. The backend includes authenticated publish/unpublish callables. The current frontend Explore page remains demo content until it is replaced with Firestore queries against `publications`; user projects also need frontend CRUD/sync wiring.

## Shadow Realm / Android game builds
The current game screen still creates only a local project specification. It does not generate a Godot project or APK. A separate isolated Godot 4 build worker, Android export templates, signing configuration and APK validation pipeline are still required.

## Do not mark as connected until verified
Verify Google sign-in, cross-device project persistence, Veo job completion and playable video retrieval, publish/unpublish visibility, and a real install-and-launch test of the Shadow Realm APK before showing a success state in the app.