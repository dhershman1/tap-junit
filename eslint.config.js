import { defineConfig, globalIgnores } from 'eslint/config'
import neostandard, { resolveIgnoresFromGitignore } from 'neostandard'

// The CLI entry has no extension, so neostandard's "**/*.js" globs skip it.
// Add it to every config that targets plain JS files.
const BIN = 'bin/tap-junit'
const withBin = config => config.files?.includes('**/*.js')
  ? { ...config, files: [...config.files, BIN] }
  : config

export default defineConfig([
  globalIgnores(resolveIgnoresFromGitignore()),
  ...neostandard().map(withBin)
])
