'use strict';

// Only our own validation messages are safe to surface in the editor.
class ConversionError extends Error {
  constructor(message, offset) {
    super(message);
    this.offset = offset;
  }
}

function checkUnicode(text) {
  const invalid = text.search(/[\uD800-\uDFFF]/u);
  if (invalid !== -1) {
    throw new ConversionError('Incomplete Unicode character at position ' + (invalid + 1) + '.', invalid);
  }
}

function textOrBytes(bytes) {
  try {
    // A NUL-filled buffer can be valid UTF-8 but look like an empty document.
    // Keep it in the byte viewer rather than presenting invisible text.
    if (bytes.includes(0)) return bytes;
    // Keep a leading BOM so encoding the result reproduces the original bytes.
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch (error) {
    if (error instanceof TypeError) return bytes;
    throw error;
  }
}

function encodeBase64(bytes, { urlSafe = false, padding = !urlSafe }) {
  // A multiple of three prevents padding inside the result. Bound the spread
  // argument count and avoid allocating a binary string for the whole file.
  const chunkSize = 3 * 8192;
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    let encoded = btoa(String.fromCharCode(...chunk));
    if (urlSafe) encoded = encoded.replace(/\+/g, '-').replace(/\//g, '_');
    parts.push(encoded);
  }
  if (!padding && parts.length) {
    const last = parts.length - 1;
    parts[last] = parts[last].replace(/=+$/, '');
  }
  return parts.join('');
}

function decodeBase64(text) {
  const invalid = text.search(/[^A-Za-z0-9+/_=\s-]/);
  if (invalid !== -1) {
    throw new ConversionError('Invalid Base64 character at position ' + (invalid + 1) + '.', invalid);
  }
  const encoded = text.replace(/\s+/g, '').replace(/-/g, '+').replace(/_/g, '/');
  const firstPad = encoded.indexOf('=');
  if (firstPad !== -1) {
    const count = encoded.length - firstPad;
    if (encoded.length % 4 || count > 2 || (count === 2 && !encoded.endsWith('=='))) {
      throw new ConversionError('Check Base64 padding. Only one or two = signs are allowed at the end.', text.indexOf('='));
    }
  } else if (encoded.length % 4 === 1) {
    throw new ConversionError('Incomplete Base64 value. Check for a missing character.');
  }

  // atob accepts unpadded input. Decode full groups to bound temporary memory.
  const size = Math.floor((firstPad === -1 ? encoded.length : firstPad) * 3 / 4);
  const bytes = new Uint8Array(size);
  const chunkSize = 4 * 8192;
  let offset = 0;
  for (let i = 0; i < encoded.length; i += chunkSize) {
    const binary = atob(encoded.slice(i, i + chunkSize));
    for (let j = 0; j < binary.length; j++) bytes[offset++] = binary.charCodeAt(j);
  }
  return textOrBytes(bytes);
}

function encodeUrl(text, mode) {
  checkUnicode(text);
  switch (mode) {
    case 'full': return encodeURI(text);
    case 'component': return encodeURIComponent(text);
    case 'form':
      return encodeURIComponent(text)
        .replace(/[!'()~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase())
        .replace(/%20/g, '+');
    default: throw new ConversionError('Choose a URL format before encoding.');
  }
}

function decodeUrl(text, mode) {
  const invalid = text.search(/%(?![a-fA-F0-9]{2})/);
  if (invalid !== -1) {
    throw new ConversionError('Expected two hex digits after % at position ' + (invalid + 1) + '.', invalid);
  }
  try {
    switch (mode) {
      case 'full': return decodeURI(text);
      case 'component': return decodeURIComponent(text);
      case 'form': return decodeURIComponent(text.replace(/\+/g, ' '));
      default: throw new ConversionError('Choose a URL format before decoding.');
    }
  } catch (error) {
    if (error instanceof URIError) throw new ConversionError('Check the percent escapes for invalid UTF-8 bytes.');
    throw error;
  }
}

// Resolve one layer only. Two backslashes followed by n become a literal \n.
function resolveEscapes(text) {
  const escapes = { n: '\n', r: '\r', t: '\t', '"': '"', '\\': '\\' };
  return text.replace(/\\(u[0-9a-fA-F]{4}|[nrt"\\])/g, (_, escape) =>
    escape[0] === 'u' ? String.fromCharCode(parseInt(escape.slice(1), 16)) : escapes[escape]);
}

// Split before decoding so escaped separators never change the row boundaries.
function queryRows(text, mode) {
  const beforeHash = text.split('#', 1)[0];
  const start = beforeHash.indexOf('?');
  const fullUrl = /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(beforeHash);
  let query = beforeHash;
  if (start === 0 || fullUrl || (start > 0 && !/[=&]/.test(beforeHash.slice(0, start)))) {
    query = start < 0 ? '' : beforeHash.slice(start + 1);
  }
  const counts = new Map();
  const rows = [];
  for (const raw of query.split('&')) {
    if (!raw) continue;
    const at = raw.indexOf('=');
    const row = { raw };
    try {
      row.name = decodeUrl(at < 0 ? raw : raw.slice(0, at), mode);
      row.occurrence = (counts.get(row.name) || 0) + 1;
      counts.set(row.name, row.occurrence);
      row.value = at < 0 ? '' : decodeUrl(raw.slice(at + 1), mode);
      row.hasEquals = at >= 0;
    } catch (error) {
      if (!(error instanceof ConversionError)) throw error;
      row.error = error.message;
    }
    rows.push(row);
  }
  if (!rows.length) throw new ConversionError('No query fields found. Paste a URL with a query or a list of name=value pairs.');
  return rows;
}

function decodeHex(text) {
  const bad = text.search(/[^0-9a-f\s]/i);
  if (bad >= 0) throw new ConversionError('Expected a hex digit at position ' + (bad + 1) + '.', bad);
  const digits = text.replace(/\s/g, '');
  if (digits.length % 2) throw new ConversionError('The last hex byte needs a second digit.', text.trimEnd().length - 1);
  const bytes = new Uint8Array(digits.length / 2);
  for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(digits.slice(i * 2, i * 2 + 2), 16);
  return textOrBytes(bytes);
}

function parseJson(text) {
  try {
    return JSON.parse(text);
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    const position = /position (\d+)/i.exec(error.message);
    if (position) throw new ConversionError('Check JSON near position ' + (Number(position[1]) + 1) + '.', Number(position[1]));
    throw new ConversionError('Invalid JSON. Check the quotes, commas and brackets.');
  }
}

// Validation is separate from writing. Never reserialize numbers, keys or strings.
function formatJson(text, pretty) {
  parseJson(text);
  let depth = 0;
  let previous = '';
  const pieces = [];
  const newline = () => pieces.push('\n', '  '.repeat(depth));
  for (const [token] of text.matchAll(/"(?:[^"\\]|\\.)*"|[^\s{}\[\],:"]+|[{}\[\],:]/g)) {
    const closing = token === '}' || token === ']';
    const opened = previous === '{' || previous === '[';
    if (closing) depth--;
    if (pretty && ((closing && !opened) || (!closing && (opened || previous === ',')))) newline();
    pieces.push(token);
    if (pretty && token === ':') pieces.push(' ');
    if (token === '{' || token === '[') depth++;
    previous = token;
  }
  return pieces.join('');
}

const entityPattern = /&(?:#[0-9]+|#[xX][\da-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g;
async function decodeEntities(text) {
  // Ask the browser for its complete HTML entity vocabulary. Only individual
  // character references cross this boundary, never markup or the document.
  const tokens = [...new Set(text.match(entityPattern))];
  if (!tokens.length) return text;
  const characters = await new Promise(resolve => {
    self.addEventListener('message', event => resolve(event.data.characters), { once: true });
    self.postMessage({ tokens });
  });
  const table = new Map(tokens.map((token, i) => [token, characters[i]]));
  return text.replace(entityPattern, token => table.get(token));
}

function convert(value, step) {
  const encode = step.direction === 'encode';
  if (encode && ['base64', 'base64url', 'hex'].includes(step.format)) {
    if (typeof value === 'string') {
      checkUnicode(value);
      value = new TextEncoder().encode(value);
    }
    if (step.format === 'hex') {
      const parts = [];
      for (let i = 0; i < value.length; i += 8192) {
        parts.push(Array.from(value.subarray(i, i + 8192), b => b.toString(16).padStart(2, '0')).join(''));
      }
      return parts.join('');
    }
    return encodeBase64(value, { urlSafe: step.format === 'base64url', padding: step.padding });
  }
  if (typeof value !== 'string') {
    throw new ConversionError('This step needs UTF-8 text. Encode the binary data with Base64 or Hex first.');
  }
  switch (step.format) {
    case 'base64':
    case 'base64url': return decodeBase64(value);
    case 'hex': return decodeHex(value);
    case 'full':
    case 'component':
    case 'form': return encode ? encodeUrl(value, step.format) : decodeUrl(value, step.format);
    case 'escapes': return resolveEscapes(value);
    case 'json': return formatJson(value, encode);
    case 'string': {
      if (encode) return JSON.stringify(value);
      const parsed = parseJson(value);
      if (typeof parsed !== 'string') throw new ConversionError('Expected one JSON string enclosed in double quotes.');
      return parsed;
    }
    case 'html': {
      if (!encode) return decodeEntities(value);
      const escaped = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
      return value.replace(/[&<>"']/g, c => escaped[c]);
    }
    case 'query': {
      if (!step.occurrence) throw new ConversionError('Choose a query field with Inspect query.');
      const row = queryRows(value, step.mode).find(r => r.name === step.field && r.occurrence === step.occurrence);
      if (!row) throw new ConversionError('The selected query field is missing. Inspect the query to choose another.');
      if (row.error) throw new ConversionError('Check the selected query field. ' + row.error);
      return row.value;
    }
    default: throw new ConversionError('Select a supported conversion.');
  }
}
