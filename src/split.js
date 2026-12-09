import { Writable } from 'node:stream'
import { StringDecoder } from 'node:string_decoder'

// Only top level (unindented) lines describe a stream, subtests and YAML blocks are indented
const VERSION = /^TAP version \d+/i
const PLAN = /^1\.\.(\d+)/
const TEST_POINT = /^(not )?ok\b/
const BAIL_OUT = /^Bail out!/i
// Prove ends each file in verbose mode with
// the "ok" of its "t/file.t ..... ok" summary, alone on its own line
const HARNESS_OK = /^ok\s*$/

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
 *
 * A bare "ok" once a stream's plan is complete is prove's summary for that stream, not a test, so it
 * is kept with the stream's other output instead
 * @param {(info: StreamInfo) => { parser: import('node:stream').Writable, output: string[] }} onStream
 * Called for every stream, with info about it that is filled in as the stream is read. Returns the
 * parser to write its TAP to, and the list to add lines that are not TAP to
 * @returns {Writable}
 */
function splitStreams (onStream) {
  let parser
  let output
  let info
  let tests
  let planEnd
  let trailingPlan
  let partial = ''
  // Decodes chunks without breaking characters that are split between two chunks
  const decoder = new StringDecoder('utf8')

  const start = () => {
    info = { sawTap: false, sawPlan: false }
    tests = 0
    planEnd = null
    trailingPlan = false;
    ({ parser, output } = onStream(info))
  }

  const planComplete = () => trailingPlan || (planEnd !== null && tests >= planEnd)

  const isNewStream = line =>
    (VERSION.test(line) && (tests > 0 || info.sawPlan)) ||
    (PLAN.test(line) && info.sawPlan) ||
    (TEST_POINT.test(line) && trailingPlan)

  const handleLine = raw => {
    // A byte order mark would hide what the first line is
    const line = raw.replace(/^\uFEFF/, '')

    if (HARNESS_OK.test(line) && planComplete()) {
      output.push(raw)
      return
    }

    if (isNewStream(line)) {
      parser.end()
      start()
    }

    if (PLAN.test(line)) {
      info.sawPlan = true
      planEnd = Number(line.match(PLAN)[1])
      trailingPlan = tests > 0
    }

    if (TEST_POINT.test(line)) {
      tests++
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
