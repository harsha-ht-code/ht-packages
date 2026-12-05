# HT Packages 

> 🏢 **Built by HoliThemes** - We build cutting-edge web technologies that bring your digital presence into the future

A collection of shared development packages for HoliThemes projects: coding standards, and tools that more than one repo needs. Each folder in `packages/` is published to npm as its own `@holithemes/*` package; a repo installs only the ones it uses.

## Packages

### [@holithemes/eslint-config](./packages/eslint-config)
ESLint configuration with security and best practices rules.

### [@holithemes/phpcs-config](./packages/phpcs-config)
PHP CodeSniffer configuration for WordPress projects.

### [@holithemes/version-diff](./packages/version-diff)
Review what changed between two releases, production files only: text listing, GitHub-compare-style HTML report, or a local server that switches branches live. Configured per repo in `package.json`.


## Installation

Install individual packages:
```bash
npm install @holithemes/eslint-config
npm install @holithemes/phpcs-config
npm install --save-dev @holithemes/version-diff
npm install @holithemes/ht-packages
```

## Usage

### ESLint Config
```javascript
import config from '@holithemes/eslint-config';
export default config;
```

### PHPCS Config
```xml
<?xml version="1.0"?>
<ruleset name="My Project">
  <rule ref="./node_modules/@holithemes/phpcs-config/phpcs.xml"/>
</ruleset>
```

### Version Diff
```json
"scripts": {
  "version:diff": "version-diff",
  "version:diff:open": "version-diff --open",
  "version:diff:serve": "version-diff --serve"
},
"versionDiff": { "title": "My Plugin", "production": ["my-plugin.php", "inc/"], "port": 4790 }
```
All options: [packages/version-diff/README.md](./packages/version-diff/README.md).

### Combined Package
```javascript
import { eslintConfig } from '@holithemes/ht-packages';
export default eslintConfig;
```

## Adding a package

A tool moves here when a second repo needs it, instead of being copied between repos. Developing, publishing and releasing updates: [dev/README.md](./dev/README.md).

### 📞 **Contact Us**
- 🌐 **Website**: [holithemes.com](https://holithemes.com)
- 📧 **Email**: [support@holithemes.com](mailto:support@holithemes.com)