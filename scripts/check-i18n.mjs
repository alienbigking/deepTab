import { readFileSync, readdirSync } from 'node:fs'

const localesDir = new URL('../src/i18n/locales/', import.meta.url)
const readLocale = (filename) => JSON.parse(readFileSync(new URL(filename, localesDir), 'utf8'))

const flatten = (object, prefix = '') =>
  Object.entries(object).flatMap(([key, value]) => {
    const path = prefix + key
    return typeof value === 'object' && value !== null
      ? flatten(value, path + '.')
      : [[path, value]]
  })

const placeholders = (value) =>
  Array.from(value.matchAll(/{{\s*(-?\s*[\w.]+)/g), (match) => match[1].replace(/\s/g, ''))
    .sort()
    .join(',')

const reference = flatten(readLocale('en.json'))
const errors = []
const filenames = readdirSync(localesDir).filter((file) => file.endsWith('.json'))
for (const filename of filenames) {
  const locale = new Map(flatten(readLocale(filename)))
  for (const [key, expected] of reference) {
    const value = locale.get(key)
    if (typeof value !== 'string' || !value.trim()) {
      errors.push(`${filename}: missing ${key}`)
    } else if (placeholders(value) !== placeholders(expected)) {
      errors.push(`${filename}: invalid placeholders in ${key}`)
    }
  }
}

if (errors.length) {
  console.error(errors.join('\n'))
  process.exitCode = 1
} else {
  console.log(`Checked ${reference.length} translation keys across ${filenames.length} locales.`)
}
