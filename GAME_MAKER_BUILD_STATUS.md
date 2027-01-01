# 2D Game Maker — real Godot starter and build status

## What is now in the repository
- `game-project/` is a real Godot 4.3 project, not only a planning JSON file.
- The starter game is a playable 2D ninja platformer prototype called Shadow Realm.
- It has keyboard controls, on-screen mobile controls, jumping, obstacles, a finish marker, and restart.
- `.github/workflows/build-game-apk.yml` runs a cloud Android debug export and uploads the build output as a GitHub Actions artifact.

## Build limits
- The current project is a starter level, not an AI-driven arbitrary game generator yet.
- The workflow must finish successfully before an APK can be called ready. A queued or running workflow is not a completed APK.
- The APK is a debug build for testing. A release APK needs a protected signing setup and a separate release workflow.
- On-device export is not implemented yet.

## Firebase status
Firebase source scaffolding and a manual deployment workflow exist, but the service is not connected to a real Firebase project yet. To deploy, a project owner must create/select a Firebase project, enable the required services and billing where applicable, and configure the required GitHub Actions secrets:
- `FIREBASE_PROJECT_ID`
- `FIREBASE_SERVICE_ACCOUNT` (service-account JSON; keep private)
- `FIREBASE_STORAGE_BUCKET`

The browser app also needs the Firebase Web App configuration in `firebase-config.js`. The public web config values are not a substitute for the private service-account credential.

## How to download a successful APK
1. Open the repository Actions tab.
2. Open the latest **Build 2D Game Maker Android APK** run.
3. Wait for the run to show **Success**.
4. Download the artifact named `2d-game-maker-android-build`.

Do not treat the artifact as available until the workflow reports success and lists the artifact.
