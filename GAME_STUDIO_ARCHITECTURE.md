# NEXORA PLUS — Game Studio Architecture

## Product decision
The Game Studio supports 2D, 3D, and hybrid projects. Android APK delivery has two intended routes:
- **On-device build:** open/export the same project through a compatible Android game-editor/build environment.
- **Cloud build:** upload the project to a secure build worker, compile it, run validation, and return the APK artifact.

Both routes must operate on the same versioned project source so that local and cloud results remain reproducible.

## Recommended engine
Godot 4 is the initial recommended engine because its official documentation covers Android export, APK output, and Android-editor export workflows. Unity can be considered later as an optional engine adapter, not as a hard dependency of the project format.

## User workflow
1. Describe the game and choose 2D, 3D, or hybrid.
2. Generate an editable Game Design Document (GDD), feature list, scene map, asset list, and implementation tasks.
3. Generate a real Godot project with scenes, scripts, input mappings, assets, and project configuration.
4. Run an interactive preview and allow iterative changes.
5. Select on-device, cloud, or both build routes.
6. Build a debug APK for testing; run install/launch checks and collect logs.
7. Build a signed release APK only after validation and explicit user confirmation.
8. Show build progress, logs, artifact size, version, architecture, checksum, and download action.

## Build services
### On-device
- Detect whether the compatible Android editor and required export templates are available.
- Export a debug APK locally where supported.
- For Gradle-based exports, guide the user through the matching Android build environment.
- Never claim a local build succeeded until the editor/build process returns a valid APK and validation passes.

### Cloud
- API: create build, query build status, stream/poll logs, download artifact.
- Queue: isolate jobs by project and user; enforce quotas and timeouts.
- Worker: pinned Godot version, matching export templates, Android SDK/Gradle toolchain.
- Artifact store: short-lived signed download URLs and retention policy.
- Validation: inspect APK metadata, package ID, architectures, signature, install and launch smoke test.
- Return explicit states: queued, preparing, exporting, validating, succeeded, failed, cancelled.

## Security
- AI provider keys belong only in server-side secret storage, never in HTML, APK assets, source maps, or client preferences.
- Release keystore and passwords belong in a protected secret manager. Do not commit them to Git.
- Each build worker receives only the credentials required for that job.
- Validate project archives and reject path traversal, oversized assets, executable uploads outside the project format, and malformed manifests.
- Apply per-user rate limits, build quotas, resource limits, and job cancellation.

## AI integration boundaries
- The model can propose and edit project files, but generated code must be treated as untrusted.
- Build workers should run in isolated, disposable environments without unrestricted network access.
- AI generation, image generation, and video generation are provider adapters. Availability depends on configured APIs, quotas, and licensing.

## Current implementation status
- The NEXORA PLUS web dashboard now includes a Game Studio planning screen, 2D/3D/hybrid selection, engine selection, local/cloud/both build-mode selection, a local project-spec JSON export, and a build-pipeline preview.
- The same UI is synced into the Android app's `app/src/main/assets/index.html`.
- This is currently a front-end planning prototype. It does **not** yet generate a complete playable Godot project, run a cloud build, export an on-device APK, sign release APKs, or validate installed games.
- The next engineering milestone is the backend build API and a minimal real Godot project generator, followed by a cloud worker and on-device export bridge.

## Official references
- Godot Android export: https://docs.godotengine.org/en/latest/tutorials/export/exporting_for_android.html
- Godot Android Gradle builds: https://docs.godotengine.org/en/stable/tutorials/export/android_gradle_build.html
- Android Developers — export Godot projects: https://developer.android.com/games/engines/godot/godot-export
