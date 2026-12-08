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
 * Listens to a parser (and any subtest parsers) and gathers a flat list of test results
 * @function
 * @private
 * @param {import('tap-parser').Parser} parser
 * @param {Object[]} results Results are pushed here as they are parsed
 */
function track (parser, results) {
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

  parser.on('child', child => {
    subtests = []
    track(child, subtests)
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
 * Gathers a flat list of every test result from a TAP parser, including subtests
 * The list is filled as the parser runs, so read it once the parser is complete
 * @param {import('tap-parser').Parser} parser
 * @returns {Object[]}
 */
function collect (parser) {
  const results = []

  track(parser, results)

  return results
}

/**
 * Gets the problems with the TAP stream itself from the parser's final results,
 * like a missing plan (the test run crashed) or a "Bail out!"
 * @param {import('tap-parser').FinalResults} output
 * @returns {{ type: string, message: string }[]}
 */
function streamErrors (output) {
  const errors = output.failures
    .filter(failure => failure.tapError)
    .map(failure => ({ type: 'tap-error', message: failure.tapError }))

  if (output.bailout !== false) {
    errors.push({ type: 'bailout', message: typeof output.bailout === 'string' ? output.bailout : '' })
  }

  return errors
}

module.exports = { collect, streamErrors }
