// Comments that describe the TAP stream itself, not a test
const IGNORED_COMMENTS = [
  // Subtest headers, the subtest structure is already in each result's fullname
  /^#\s*Subtest:/,
  // tape's summary at the end of a failing run
  /failed \d+ of \d+ tests/
]

const isFailure = result => !result.ok && !result.todo && !result.skip

/**
 * Decides if a test point that had subtests should be reported, or if its subtests already say it all
 * @function
 * @private
 * @param {Object} result The parent's test point
 * @param {Object[]} subtests The flattened results of its subtests
 * @returns {boolean}
 */
function keepParent (result, subtests) {
  // A passing parent is only a summary of its subtests
  if (result.ok) {
    return false
  }

  // node:test marks why a suite failed, anything other than "a subtest failed" is the
  // parent's own error (like a failing before hook) and would be lost without it
  const failureType = result.diag?.failureType

  if (failureType && failureType !== 'subtestsFailed') {
    return true
  }

  // Keep the failure visible if none of the subtests explain it
  return !subtests.some(isFailure)
}

/**
 * Turns a YAML block that could not be parsed back into readable lines, without its markers
 * @function
 * @private
 * @param {string} data The raw block, from tap-parser's extra event
 * @returns {string[]}
 */
function yamlLines (data) {
  const lines = data.split('\n').filter(line => line.trim() !== '' && !/^\s*(---|\.\.\.)\s*$/.test(line))
  const indent = Math.min(...lines.map(line => line.match(/^ */)[0].length))

  return lines.map(line => `${line.slice(indent)}\n`)
}

/**
 * Listens to a parser (and any subtest parsers) and gathers a flat list of test results
 * @function
 * @private
 * @param {import('tap-parser').Parser} parser
 * @param {Object[]} results Results are pushed here as they are parsed
 * @param {string[]} output Anything in the stream that is not TAP is pushed here
 */
function track (parser, results, output) {
  // Comments since the last test point
  let pending = []
  // The comment block for tests, it carries over to the following tests until a new block
  // appears, so tape's "# test name" header is kept for every assert of that test
  let current = ''
  // A failing test without YAML diagnostics, the comments that follow it are its
  // diagnostics (how bats and Perl's Test::More report failures)
  let diagnosticsFor = null
  // Results of the subtest that belongs to the next test point
  let subtests = null

  parser.on('comment', comment => {
    if (IGNORED_COMMENTS.some(re => re.test(comment))) {
      return
    }

    if (diagnosticsFor) {
      diagnosticsFor.diagnostics.push(comment)
    } else {
      pending.push(comment)
    }
  })

  // Anything that is not TAP, like a YAML block that could not be parsed or output from the tests
  parser.on('extra', data => {
    // A broken YAML block after a failing test is still that test's diagnostics
    if (diagnosticsFor && /^\s*---/.test(data)) {
      diagnosticsFor.diagnostics.push(...yamlLines(data))
    } else {
      output.push(data)
    }
  })

  parser.on('child', child => {
    subtests = []
    track(child, subtests, output)
  })

  // A stream that ends inside a subtest (like a "Bail out!") never gets the parent's test point,
  // so keep the subtest results that came in before it
  parser.on('complete', () => {
    if (subtests?.length) {
      results.push(...subtests)
      subtests = null
    }
  })

  parser.on('assert', res => {
    const children = subtests

    subtests = null
    diagnosticsFor = null

    if (pending.length) {
      current = pending.join('')
      pending = []
    }

    if (children?.length) {
      results.push(...children)

      if (!keepParent(res, children)) {
        return
      }
    }

    const result = { ...res, name: res.fullname || res.name, comments: current, diagnostics: [] }

    results.push(result)

    if (isFailure(res) && !res.diag) {
      diagnosticsFor = result
    }
  })
}

/**
 * Gathers a flat list of every test result from a TAP parser (including subtests), and any
 * output that is not TAP. They are filled as the parser runs, so read them once it is complete
 * @param {import('tap-parser').Parser} parser
 * @returns {{ results: Object[], output: string[] }}
 */
function collect (parser) {
  const results = []
  const output = []

  track(parser, results, output)

  return { results, output }
}

/**
 * Gets the problems with a TAP stream itself from its parser's final results,
 * like a missing plan (the test run crashed) or a "Bail out!"
 * @param {import('tap-parser').FinalResults} final
 * @returns {{ type: string, message: string }[]}
 */
function streamErrors (final) {
  const errors = final.failures
    .filter(failure => failure.tapError)
    .map(failure => ({ type: 'tap-error', message: failure.tapError }))

  if (final.bailout !== false) {
    errors.push({ type: 'bailout', message: typeof final.bailout === 'string' ? final.bailout : '' })
  }

  return errors
}

/**
 * Describes a stream with a skip all plan (like "1..0 # SKIP no database"), there are no tests to show it on
 * @function
 * @private
 * @param {import('tap-parser').FinalResults} final
 * @returns {string[]}
 */
function skipNote (final) {
  const reason = final.plan.skipReason.replace(/^SKIP\b\s*/i, '')

  return [reason ? `All tests skipped: ${reason}\n` : 'All tests skipped\n']
}

/**
 * @typedef {Object} ParsedStream
 * @property {Object[]} results The test results, from collect
 * @property {string[]} output Anything in the stream that is not TAP, from collect
 * @property {import('tap-parser').FinalResults} final The parser's final results
 * @property {import('./split.js').StreamInfo} info What the stream contained, from splitStreams
 */

/**
 * Merges every TAP stream from the input into one report
 * @param {ParsedStream[]} streams
 * @returns {{ results: Object[], errors: { type: string, message: string }[], output: string[], ok: boolean }}
 */
function report (streams) {
  const results = streams.flatMap(stream => stream.results)
  const errors = streams.flatMap(stream => streamErrors(stream.final))
  const output = streams.flatMap(stream => [
    ...(stream.info.sawPlan && stream.final.plan.skipAll ? skipNote(stream.final) : []),
    ...stream.output
  ])

  // tap-parser treats input without any TAP as "no tests found", but it usually means the
  // test runner crashed before writing anything
  if (!streams.some(stream => stream.info.sawTap)) {
    errors.push({ type: 'tap-error', message: 'no TAP input' })
  }

  return {
    results,
    errors,
    output,
    ok: errors.length === 0 && streams.every(stream => stream.final.ok)
  }
}

export { collect, report }
