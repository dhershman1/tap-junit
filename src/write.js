const { mkdir, writeFile } = require('node:fs/promises')
const path = require('node:path')

/**
 * Writes content to a file, creating the directory (and any parents) if needed
 * @param {string} dir The directory to write into
 * @param {string} fileName The name of the file to write
 * @param {string} content The file content
 * @returns {Promise<void>}
 */
function write (dir, fileName, content) {
  const p = path.resolve(dir)

  return mkdir(p, { recursive: true })
    .then(() => writeFile(path.join(p, fileName), content))
}

module.exports = write
