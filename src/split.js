import { Writable } from 'node:stream'
import { StringDecoder } from 'node:string_decoder'

// Only top level (unindented) lines describe a stream, subtests and YAML blocks are indented
const VERSION = /^TAP version \d+/i
const PLAN = /^1\.\.\d+/
const TEST_POINT = /^(not )?ok\b/
const BAIL_OUT = /^Bail out!/i

/**
 * @typedef {Object} StreamInfo
 * @property {boolean} sawTap If the stream had any TAP in it (a version, plan, test point or bail out)
 * @property {boolean} sawPlan If the stream had a plan
 */

/**
 * Creates a writable stream that splits TAP input into separate TAP streams, so several TAP
 * outputs joined together (like `cat a.tap b.tap`) are each parsed on their own
 *
 * A new stream starts at a top level line that can't belong to the current one:
 * - A `TAP version` line, once the current stream has had tests or a plan
 * - A second plan
 * - A test point after a plan that came at the end of the tests
 * @param {(info: StreamInfo) => import('node:stream').Writable} onStream Called for every stream, with
 * info about it that is filled in as the stream is read, returns the parser to write its lines to
 * @returns {Writable}
 */
function splitStreams (onStream) {
  let parser
  let info
  let sawTests
  let trailingPlan
  let partial = ''
  // Decodes chunks without breaking characters that are split between two chunks
  const decoder = new StringDecoder('utf8')

  const start = () => {
    info = { sawTap: false, sawPlan: false }
    sawTests = false
    trailingPlan = false
    parser = onStream(info)
  }

  const isNewStream = line =>
    (VERSION.test(line) && (sawTests || info.sawPlan)) ||
    (PLAN.test(line) && info.sawPlan) ||
    (TEST_POINT.test(line) && trailingPlan)

  const handleLine = raw => {
    // A byte order mark would hide what the first line is
    const line = raw.replace(/^\uFEFF/, '')

    if (isNewStream(line)) {
      parser.end()
      start()
    }

    if (PLAN.test(line)) {
      info.sawPlan = true
      trailingPlan = sawTests
    }

    if (TEST_POINT.test(line)) {
      sawTests = true
    }

    if (VERSION.test(line) || PLAN.test(line) || TEST_POINT.test(line) || BAIL_OUT.test(line)) {
      info.sawTap = true
    }

    parser.write(raw)
  }

  start()

  return new Writable({
    write (chunk, encoding, callback) {
      const lines = (partial + decoder.write(chunk)).split(/(?<=\n)/)

      // The last piece has no newline yet, so it waits for the next chunk
      partial = lines.at(-1).endsWith('\n') ? '' : lines.pop()
      lines.forEach(handleLine)
      callback()
    },
    final (callback) {
      partial += decoder.end()

      if (partial) {
        handleLine(`${partial}\n`)
        partial = ''
      }

      parser.end()
      callback()
    }
  })
}

export { splitStreams }
