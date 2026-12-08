import { EOL } from 'node:os'
import { element, render } from './xml.js'

/**
 * Formats YAML diagnostics as readable, indented text
 * Multi line values (like stack traces) keep their lines, so they can be read in CI tools
 * @function
 * @private
 * @param {Object|Array} diag The diagnostics, or a nested value of them
 * @param {string} [indent=''] The indentation for this level
 * @returns {string}
 */
function formatDiag (diag, indent = '') {
  const isList = Array.isArray(diag)

  return Object.entries(diag).map(([key, value]) => {
    const label = isList ? `${indent}-` : `${indent}${key}:`

    if (value !== null && typeof value === 'object') {
      return `${label}\n${formatDiag(value, `${indent}  `)}`
    }

    const lines = String(value).trimEnd().split(/\r?\n/)

    if (lines.length === 1) {
      return `${label} ${lines[0]}`
    }

    return `${label}\n${lines.map(line => line && `${indent}  ${line}`).join('\n')}`
  }).join('\n')
}

/**
 * Gets the reason given for a SKIP or TODO directive, tap-parser gives `true` when there is none
 * @function
 * @private
 * @param {string|boolean} directive
 * @returns {string|undefined}
 */
function reason (directive) {
  return typeof directive === 'string' && directive !== '' ? directive : undefined
}

// Diagnostic keys that can be the failure message, in order of preference
// message: tape, TAP spec examples and most producers, error: node:test
const MESSAGE_KEYS = ['message', 'error']

/**
 * Builds the failure element for a failing test
 * Following JUnit, the message attribute is short (the assertion message) and the element's text
 * holds the details (the rest of the YAML diagnostics, or diagnostic comments), shown as the
 * "stacktrace" by tools like Jenkins
 * @function
 * @private
 * @param {Object} t The failing test result
 * @returns {import('./xml.js').XmlElement}
 */
function buildFailure (t) {
  const diag = t.diag ?? {}
  const messageKey = MESSAGE_KEYS.find(key => diag[key] != null && String(diag[key]).trim() !== '')
  // Without one, the test point's description is the assertion message (like t.equal's message in tape)
  const message = messageKey ? String(diag[messageKey]).trim() : t.name
  // severity is already the type, and the message is already in the attribute
  const details = Object.fromEntries(
    Object.entries(diag).filter(([key]) => key !== messageKey && key !== 'severity')
  )
  const body = t.diagnostics.length ? formatDiagnostics(t.diagnostics) : formatDiag(details)

  return element('failure', { message, type: diag.severity || 'fail' }, body)
}

/**
 * Turns diagnostic comments that followed a failing test into readable text
 * @function
 * @private
 * @param {string[]} comments
 * @returns {string}
 */
function formatDiagnostics (comments) {
  return comments
    .map(comment => comment.replace(/^# ?/, ''))
    .join('')
    .trimEnd()
}

/**
 * Builds the testcase element for a single test result
 * A failing TODO test is expected to fail, so it is reported as skipped with its reason
 * @function
 * @private
 * @param {Object} t The test result
 * @param {number} id The position of the test in the output
 * @returns {import('./xml.js').XmlElement}
 */
function buildTestCase (t, id) {
  const children = []

  if (t.skip) {
    children.push(element('skipped', { message: reason(t.skip) }))
  } else if (!t.ok && t.todo) {
    children.push(element('skipped', { message: reason(t.todo) }))
  } else if (!t.ok) {
    children.push(buildFailure(t))
  }

  if (t.comments) {
    children.push(element('system-out', {}, t.comments))
  }

  return element('testcase', { name: t.name, id }, children)
}

const ERROR_NAMES = {
  bailout: 'Bail out!',
  'tap-error': 'Invalid TAP stream'
}

/**
 * Builds a testcase element for a problem with the TAP stream itself, so it shows up in CI tools
 * @function
 * @private
 * @param {{ type: string, message: string }} err
 * @param {number} id The position of the test in the output
 * @returns {import('./xml.js').XmlElement}
 */
function buildErrorCase (err, id) {
  return element('testcase', { name: ERROR_NAMES[err.type], id }, [
    element('error', { message: err.message, type: err.type })
  ])
}

const countOf = (cases, name) => cases.filter(c => c.children.some(child => child.name === name)).length

/**
 * Builds the JUnit XML document
 * @param {Object} report The merged report, from collect's report
 * @param {Object[]} report.results The flat list of test results
 * @param {{ type: string, message: string }[]} report.errors Problems with the TAP streams themselves
 * @param {string[]} report.output Anything in the input that is not TAP, written as the testsuite's system-out
 * @param {Object} options The tap-junit options
 * @returns {string}
 */
export default function serialize ({ results, errors, output }, { suite = 'Tap-Junit', pretty = false, classname = 'Tap-Junit-Suite' }) {
  const cases = [
    ...results.map((result, i) => buildTestCase(result, i + 1)),
    ...errors.map((err, i) => buildErrorCase(err, results.length + i + 1))
  ]
  // Count from what is written, tap-parser's fail count also includes failing TODO and SKIP tests
  const failures = countOf(cases, 'failure')
  const skipped = countOf(cases, 'skipped')
  const systemOut = output.length ? [element('system-out', {}, output.join(''))] : []

  const root = element('testsuites', { tests: cases.length, name: suite, failures, errors: errors.length }, [
    element('testsuite', {
      name: classname,
      tests: cases.length,
      skipped,
      failures,
      errors: errors.length
    }, [...cases, ...systemOut])
  ])

  return render(root, { pretty, newline: EOL })
}
