const { EOL } = require('node:os')
const { stripVTControlCharacters } = require('node:util')

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  '\t': '&#9;',
  '\n': '&#10;',
  '\r': '&#13;'
}

// Characters that are not allowed anywhere in an XML 1.0 document
// eslint-disable-next-line no-control-regex
const INVALID_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g

/**
 * Makes a string safe to put in an XML document
 * Terminal escape sequences (like ANSI colours) are removed completely, other invalid
 * characters are dropped, and lone surrogates are replaced with U+FFFD
 * @param {*} value
 * @returns {string}
 */
const clean = value => stripVTControlCharacters(String(value))
  .toWellFormed()
  .replace(INVALID_CHARS, '')

// Parsers normalize line endings in text, so \r is encoded to survive
const escapeText = value => clean(value).replace(/[&<>\r]/g, c => ESCAPES[c])
// Parsers turn raw whitespace in attributes into spaces, so it is encoded to survive
const escapeAttr = value => clean(value).replace(/[&<>"\t\n\r]/g, c => ESCAPES[c])

/**
 * @typedef {Object} XmlElement
 * @property {string} name The tag name
 * @property {Object<string, *>} attrs Attributes, written in insertion order
 * @property {XmlElement[]|string} children Child elements, or text content
 */

/**
 * Creates an element for {@link render}
 * @param {string} name The tag name
 * @param {Object<string, *>} [attrs] Attributes, null and undefined values are left out
 * @param {XmlElement[]|string} [children] Child elements, or text content
 * @returns {XmlElement}
 */
function element (name, attrs = {}, children = []) {
  return { name, attrs, children }
}

function renderAttrs (attrs) {
  return Object.entries(attrs)
    .filter(([, value]) => value != null)
    .map(([key, value]) => ` ${key}="${escapeAttr(value)}"`)
    .join('')
}

function renderElement (el, newline, indent, depth) {
  const pad = indent.repeat(depth)
  const open = `${pad}<${el.name}${renderAttrs(el.attrs)}`

  // Empty elements are always self closing
  if (el.children.length === 0) {
    return `${open}/>`
  }

  // Text stays inline, even when pretty printing, so it is not altered
  if (typeof el.children === 'string') {
    return `${open}>${escapeText(el.children)}</${el.name}>`
  }

  const children = el.children
    .map(child => renderElement(child, newline, indent, depth + 1))
    .join(newline)

  return `${open}>${newline}${children}${newline}${pad}</${el.name}>`
}

/**
 * Renders an element tree into an XML document string
 * @param {XmlElement} root The root element
 * @param {Object} [options]
 * @param {boolean} [options.pretty=false] Put each element on its own indented line
 * @param {string} [options.newline=os.EOL] The newline used when pretty printing
 * @returns {string}
 */
function render (root, { pretty = false, newline = EOL } = {}) {
  const nl = pretty ? newline : ''
  const indent = pretty ? '  ' : ''

  return `<?xml version="1.0"?>${nl}${renderElement(root, nl, indent, 0)}`
}

module.exports = { element, render }
