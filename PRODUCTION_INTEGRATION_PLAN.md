# NEXORA PLUS — Production integration plan

This document records the production requirements selected for NEXORA PLUS. It does not claim that the services are connected or deployed.

## Selected video provider
- Provider: Google Veo
- The browser must never call Veo with a long-lived credential.
- The app submits a generation request to an authenticated backend endpoint.
- The backend validates the user's session, quota, prompt, aspect ratio and duration, then calls the supported Google Veo API using server-side credentials.
- The backend returns a job ID. The UI polls or subscribes to job status and displays only provider-confirmed states: queued, running, succeeded, failed.
- On success, the generated video is copied to private object storage and attached to the signed-in user's project. The user can explicitly publish it to Explore.
- On failure, show the provider's safe error and do not pretend a video was created.

## Accounts and private projects
Use Firebase Authentication with Google sign-in. A Firebase project and its web app configuration are required before the login flow can work. The public Firebase web configuration may be embedded in the client; service-account credentials and provider keys must never be embedded in HTML, an APK, or a public repository.

Suggested data model:
- users/{uid} — public profile fields, display name, avatar, createdAt.
- users/{uid}/projects/{projectId} — owner-only project metadata, type, prompt, status, storage path, timestamps.
- publications/{publicationId} — only explicitly published project metadata, owner uid, visibility, media path, createdAt.
- generationJobs/{jobId} — server-owned provider status and safe error metadata.

Firestore security rules must ensure users can read/write only their own private projects. Public Explore reads only publication records. Publishing and unpublishing must be authenticated server-validated actions. Storage rules must keep private media private and permit public reads only for explicitly published media.

## Explore
- Add a distinct Explore page.
- Show only user-published projects; never expose private drafts by default.
- Add publish/unpublish controls to a user's own project list.
- Show creator display name, project title, media preview, type, and publication date.
- Add report and moderation controls before opening public posting broadly.
- Do not ship demo cards as if they were real community uploads.

## Game Studio
The current Game Studio output is a local planning template. It is not a Godot project and does not build an APK.

For a real first release:
1. Convert the prompt into a structured GDD.
2. Generate a Godot 4 project with actual scenes, scripts, assets and touch controls.
3. Package the project as a source archive.
4. Send cloud builds to an isolated build worker with a job ID and real progress events.
5. Run automated project checks and build the Android APK.
6. Sign release builds with a protected signing key stored only in the build environment.
7. Return the APK and test report only after the build and validation succeed.

The selected example project is Shadow Realm: 2D Android platform game, Godot 4, ninja protagonist, obstacle traversal and finish-line objective, with high-quality art direction, touch controls, sound, UI and saved progress. The supplied description should be retained as the game's initial brief.

## Required setup before live deployment
- Firebase project with Google sign-in enabled and web app configuration.
- Backend hosting/runtime and server-side secret storage.
- Authorized Google Cloud / Veo API access and billing/quota configuration as applicable.
- Object storage for generated media.
- Godot 4 Android export templates and an isolated build worker.
- Android signing credentials supplied securely to the build environment.

## Acceptance checks
- A video request creates a real backend job and shows truthful queued/running/succeeded/failed states.
- A successful Veo job produces a playable video file, saved to the user's account.
- Google sign-in works and a user's projects remain available after sign-in on another device.
- Private projects are not visible in Explore.
- Publishing makes only the selected project visible; unpublishing removes it from public Explore.
- Shadow Realm produces a real Godot project and a tested installable APK before the UI reports success.