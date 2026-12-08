const { EOL } = require('node:os')

const ESCAPES = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;'
}

const escapeText = str => String(str).replace(/[&<>]/g, c => ESCAPES[c])
const escapeAttr = str => String(str).replace(/[&<>"]/g, c => ESCAPES[c])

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
