# Changelog

One entry per weekly release, newest first, written for admins deciding whether to update (Added / Changed / Fixed / Security).
The release workflow refuses to publish a version that has no entry here and uses the entry as the GitHub release notes.
Start an entry with `node scripts/release-notes.mjs --draft vYYYY.WW`. Installs on the **Latest source** channel follow `main` and see changes before they are listed here.

## Unreleased

### Added
- Update channels: choose **Weekly** (the latest weekly release, a signed container image) or **Latest source** (the tip of `main`) in Administration → Updates, or with `./install.sh --channel weekly|source`.
- A weekly release workflow that tests, tags, publishes notes, and pushes a cosign-signed image to GHCR.
