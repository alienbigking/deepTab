import { readFileSync, writeFileSync } from 'node:fs'

const manifestPath = new URL('../manifest.json', import.meta.url)
const packagePath = new URL('../package.json', import.meta.url)
const lockPath = new URL('../package-lock.json', import.meta.url)

const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const pkg = JSON.parse(readFileSync(packagePath, 'utf8'))
const lock = JSON.parse(readFileSync(lockPath, 'utf8'))
const lockRoot = lock.packages?.['']

const parts = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(manifest.version)
if (!parts || [pkg.version, lock.version, lockRoot?.version].some(version => version !== manifest.version)) {
  throw new Error('Production version must be a matching major.minor.patch in the manifest, package and lockfile.')
}

const [, major, minor, patch] = parts
const nextPatch = Number(patch) + 1
if (nextPatch > 65535) throw new Error('Production patch version exceeds the Chrome manifest limit. Set a new minor version.')
const version = `${major}.${minor}.${nextPatch}`

manifest.version = pkg.version = lock.version = lockRoot.version = version
for (const [path, data] of [[manifestPath, manifest], [packagePath, pkg], [lockPath, lock]]) {
  writeFileSync(path, `${JSON.stringify(data, null, 2)}\n`)
}

console.log(`Production version: ${version}`)
