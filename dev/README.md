# HT Packages Development Guide

> **Built by HoliThemes** - Professional WordPress development tools for enterprise-grade projects

Complete guide for developing, testing, and publishing the HoliThemes packages.

## 📁 Project Structure

```
ht-packages/
├── packages/
│   ├── eslint-config/          # @holithemes/eslint-config
│   ├── phpcs-config/           # @holithemes/phpcs-config
│   ├── ht-packages/            # @holithemes/ht-packages (main)
├── package.json                # Monorepo workspace config
└── README.md                   # Main documentation
│   └── version-diff/           # @holithemes/version-diff (CLI: version-diff)
├── dev/                        # This guide (not published)
├── package.json                # Workspace root, published as @holithemes/ht-packages
└── readme.md                   # Main documentation
```

## 🚀 Release an update (one package)

The usual case: one package changed. Run everything from the repo root.

```bash
# 1. Bump only that package (no git tag; the commit carries it)
npm version patch -w packages/<name> --no-git-tag-version

# 2. Note the change in packages/<name>/CHANGELOG.md, then commit and push
git commit -am "chore(<name>): <version>"
git push

# 3. Publish
npm publish -w packages/<name> --access public
```

4. **Approve it on npmjs.com.** Sign in, open the package page (links below) and approve the
   waiting release with 2FA. Until then the registry keeps the old version (see
   [Staged Publishing](#staged-publishing-approve-on-npmjscom)).
5. **Check it is live.** Allow about a minute after approving:
   ```bash
   npm view @holithemes/<name> version --prefer-online
   ```
   `--prefer-online` skips npm's local cache. Without it, `npm view` can show the old version
   for a few minutes.
6. **Update each repo that uses it:** run `npm update @holithemes/<name>` there (more in
   "Updating the Repos That Use a Package" below), then commit its `package-lock.json`.

### Where to check

| What | Where |
|---|---|
| Package page, versions, waiting approvals | `https://www.npmjs.com/package/@holithemes/<name>`, e.g. [version-diff](https://www.npmjs.com/package/@holithemes/version-diff) |
| All our packages | [npmjs.com/org/holithemes](https://www.npmjs.com/org/holithemes) |
| What the registry really serves | `npm view @holithemes/<name> versions dist-tags --prefer-online` |
| Files inside the published tarball | `https://www.npmjs.com/package/@holithemes/<name>?activeTab=code` |
| Source and history | [github.com/holithemes/ht-packages](https://github.com/holithemes/ht-packages) |

## 📦 Publishing Packages

## 📝 Publishing Notes

### First Time Publishing
- **`--access public`** is required for scoped packages (`@holithemes/*`)
- Without it, npm tries to publish as private (requires paid plan)
- Once set, subsequent publishes remember the access level

### What Happens Without `--access public`?
```bash
# This will FAIL for first publish:
npm publish
# Error: You must sign up for private packages

# This will WORK:
npm publish --access public
```

### Prerequisites
1. **NPM Account**: Create account at [npmjs.com](https://npmjs.com)
2. **Organization Access**: Join `@holithemes` organization
3. **Authentication**: Login to npm
```bash
npm login
```

### Publishing Individual Packages

#### 1. ESLint Config Package
```bash
cd packages/eslint-config

# Update version  # or minor/major
npm version patch

# First publish (sets public access)
npm publish --access public

# Subsequent publishes
npm publish

# Verify publication
npm view @holithemes/eslint-config
```

#### 2. PHPCS Config Package
```bash
cd packages/phpcs-config

# Update version
npm version patch

# First publish (one time only)
npm publish --access public

# Subsequent publishes
npm publish

# Verify publication
npm view @holithemes/phpcs-config
```

#### 3. Version Diff Package
```bash
# From the root: -w picks the package (no cd needed)
npm version patch -w packages/version-diff

npm publish -w packages/version-diff --access public

# Verify publication
npm view @holithemes/version-diff version
```

#### 4. Root Package (@holithemes/ht-packages)
```bash
# From the root directory
npm version patch
npm publish --access public

# Verify publication
npm view @holithemes/ht-packages
```

### Publishing All Packages (Monorepo)
```bash
cd ht-packages
# From root directory

# Update versions for all packages
npm run version:patch
# or
npm run version:minor
# or
npm run version:major

# Publish all packages
npm run publish:all

# Verify all publications
npm view @holithemes/eslint-config
npm view @holithemes/phpcs-config
npm view @holithemes/version-diff
npm view @holithemes/ht-packages
```

> `version:*` and `publish:all` touch **every** package. Usually only one changed: bump and
> publish that one with `-w packages/<name>` instead.

### Staged Publishing (approve on npmjs.com)

npm can hold a publish for review instead of releasing it at once. The publish command still
succeeds ("Your package is being processed…"), but `npm view` shows only a `0.0.0-stage`
placeholder and `npm install` of the new version fails with `notarget`. Seen with the first
publish of `@holithemes/version-diff` (2026-12-05).

- Sign in on npmjs.com, open the package page and approve the waiting release (needs 2FA).
- Then check: `npm view @holithemes/<name> version` shows the new version.

## 🧩 Adding a New Package

A tool moves here when a second repo needs it, instead of being copied between repos.

1. Create `packages/<name>/` with its own `package.json`:
   - `"name": "@holithemes/<name>"`, `"version": "0.1.0"`
   - `"files"`: only what ships (keeps dev files out of the tarball)
   - `"repository": { "url": "git+https://github.com/holithemes/ht-packages.git", "directory": "packages/<name>" }`
2. Add a `README.md` for it, and a line in the root `readme.md`.
3. Run `npm install` at the root so `package-lock.json` registers the new workspace.
4. Check the tarball before the first publish: `cd packages/<name> && npm pack --dry-run`.
5. Commit, push, then publish (`npm publish -w packages/<name> --access public`).
6. Repo-specific settings belong in the consuming repo (e.g. a key in its `package.json`), never
   in the package.

## 🛠 Working on a Package Locally

Try changes in a real repo before publishing, without installing anything:

```bash
# From the repo that uses it (its package.json holds the settings)
node /path/to/ht-packages/packages/version-diff/bin/version-diff.mjs --serve
```

For version-diff, use a spare port (`--port 4799`) so the working copy doesn't collide with the server `ht-smart:diff` runs on 4790. Ctrl+C stops it.

Or link it so the repo's own npm scripts use your working copy:

```bash
cd packages/version-diff && npm link
cd /path/to/plugin && npm link @holithemes/version-diff
# Back to the published version
cd /path/to/plugin && npm unlink @holithemes/version-diff && npm install
```

## ⬆️ Updating the Repos That Use a Package

After publishing a new version:

**version-diff** is used from ht-smart only (the plugin repos keep just their `versionDiff` settings). Update it there, once for everyone:

```bash
cd /path/to/ht-smart
npm install @holithemes/version-diff@^X.Y.0   # a 0.x minor needs the explicit range
# commit package.json + package-lock.json; others git pull, and their next ht-smart:diff installs it and restarts the server
```

**Other packages**, in each repo that uses them:

```bash
cd /path/to/plugin
npm update @holithemes/<name>        # within the saved range (e.g. ^0.1.0)
npm install -D @holithemes/<name>@latest   # to move to a new minor/major
```


## 🔧 Usage Instructions

### ESLint Configuration

#### Installation
```bash
npm install --save-dev @holithemes/eslint-config
```

#### Usage in Project
Create `eslint.config.js`:
```javascript
import config from '@holithemes/eslint-config';

export default config;
```

#### Run ESLint
```bash
# Lint files
npx eslint .

# Fix auto-fixable issues
npx eslint . --fix

# Lint specific files
npx eslint src/**/*.js
```

### PHPCS Configuration

#### Installation
```bash
npm install --save-dev @holithemes/phpcs-config
```

#### Usage in Project
Create `phpcs.xml`:
```xml
<?xml version="1.0"?>
<ruleset name="My Project">
  <rule ref="./node_modules/@holithemes/phpcs-config/phpcs.xml"/>
  <file>./src</file>
</ruleset>
```

#### Run PHPCS
```bash
# Install PHP dependencies
composer require --dev squizlabs/php_codesniffer
composer require --dev wp-coding-standards/wpcs

# Lint PHP files
./vendor/bin/phpcs

# Fix auto-fixable issues
./vendor/bin/phpcbf

# Lint specific files
./vendor/bin/phpcs src/
```

## 🧪 Testing Packages

### Test ESLint Config
```bash
cd packages/eslint-config

# Create test file
echo "const test = 'hello world'" > test.js

# Test linting
npx eslint test.js

# Clean up
rm test.js
```

### Test PHPCS Config
```bash
cd packages/phpcs-config

# Create test PHP file
echo "<?php echo 'hello world';" > test.php

# Test linting (requires composer install)
composer install
./vendor/bin/phpcs test.php

# Clean up
rm test.php
```

## 🔄 Version Management

### Semantic Versioning
- **Patch** (1.0.1): Bug fixes, minor updates
- **Minor** (1.1.0): New features, backward compatible
- **Major** (2.0.0): Breaking changes

### Version Commands
```bash
# Patch version (1.0.0 → 1.0.1)
npm version patch

# Minor version (1.0.0 → 1.1.0)
npm version minor

# Major version (1.0.0 → 2.0.0)
npm version major

# Custom version
npm version 1.2.3
```

## 🚨 Troubleshooting

### Common Issues

#### 1. Permission Denied
```bash
# Fix: Login to npm
npm login

# Verify login
npm whoami
```

#### 2. Package Already Exists
```bash
# Fix: Update version first
npm version patch
npm publish --access public
```

#### 3. Scoped Package Access
```bash
# Fix: Ensure public access
npm publish --access public
```

#### 4. Workspace Dependencies
```bash
# Fix: Install from root
cd ../../  # Go to root
npm install
```

## 📋 Checklist Before Publishing

### Pre-publish Checklist
- [ ] Code is tested and working
- [ ] Version is updated (`npm version`)
- [ ] README is updated
- [ ] Dependencies are correct
- [ ] No sensitive data in package
- [ ] Logged into npm (`npm whoami`)

### Post-publish Verification
- [ ] Package appears on npmjs.com
- [ ] Installation works (`npm install @holithemes/package-name`)
- [ ] Usage examples work
- [ ] Documentation is accessible

## 🔗 Useful Links

- [NPM Documentation](https://docs.npmjs.com/)
- [ESLint Configuration](https://eslint.org/docs/user-guide/configuring/)
- [PHPCS Documentation](https://github.com/squizlabs/PHP_CodeSniffer)
- [WordPress Coding Standards](https://github.com/WordPress/WordPress-Coding-Standards)

## 📞 Support & Community

### HoliThemes Resources
- 🌐 **Website**: [holithemes.com](https://holithemes.com)
- 📧 **Contact**: [support@holithemes.com](mailto:support@holithemes.com)
- 💼 **Services**: WordPress development, plugin creation, enterprise solutions

