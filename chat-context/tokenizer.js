// Deterministic, zero-dependency toy BPE-style subword tokenizer.
// Produces realistic word/subword chunks and stable integer token IDs for live visualization.
// Clearly labelled in the UI as illustrative toy token IDs / approximate counts.

const CURATED_IDS = {
  'hi': 6151,
  'Hi': 13347,
  'HI': 21081,
  'hello': 15339,
  'Hello': 9906,
  'hey': 15813,
  'Hey': 19182,
  'you': 499,
  'You': 2675,
  'I': 40,
  'a': 64,
  ' a': 264,
  'the': 1820,
  ' the': 279,
  'to': 995,
  ' to': 311,
  'is': 285,
  ' is': 374,
  'in': 258,
  ' in': 304,
  'for': 2000,
  ' for': 369,
  'of': 1073,
  ' of': 315,
  'with': 2515,
  ' with': 449,
  'and': 438,
  ' and': 323,
  'that': 1843,
  ' that': 430,
  'That': 4897,
  'it': 275,
  ' it': 433,
  'are': 545,
  ' are': 527,
  'we': 1236,
  ' we': 584,
  'AI': 15836,
  ' AI': 15592,
  'context': 2317,
  ' context': 2317,
  'window': 3321,
  ' window': 3321,
  'token': 4037,
  ' token': 4037,
  'tokens': 11460,
  ' tokens': 11460,
  'chat': 6369,
  ' chat': 6369,
  'API': 5451,
  ' API': 5451,
  'Build': 15822,
  ' Fast': 18242,
  'Fast': 18242,
  'route': 3578,
  ' route': 5539,
  'login': 6894,
  ' /': 611,
  '/': 14,
  'JWT': 43691,
  ' JWT': 43691,
  'Read': 2690,
  ' auth': 3741,
  'auth': 3741,
  '.py': 1525,
  'user': 882,
  '_model': 1828,
  'Paste': 49123,
  ' failing': 24117,
  ' pytest': 27913,
  ' trace': 8476,
  'back': 1203,
  ' failed': 4504,
  'Attribute': 9240,
  'Error': 3278,
  'verify': 10221,
  '_token': 5937,
  '_v': 1138,
  '2': 17,
  'Just': 6670,
  ' fix': 2491,
  ' Why': 10445,
  ' ignoring': 41298,
  'What': 3923,
  ' building': 4882,
  ' today': 3432,
  'system': 9125,
  'assistant': 78191,
  'tool': 14196,
  'summary': 12399,
  '!': 0,
  '?': 30,
  '.': 13,
  ',': 11,
  ':': 25,
  ';': 26,
  '(': 7,
  ')': 8,
  '{': 90,
  '}': 92,
  '[': 58,
  ']': 60,
  '"': 1,
  "'": 6,
  '—': 2001,
  ' —': 2001,
  '-': 12,
  '\n': 198,
};

const SUFFIXES = [
  'ations', 'ation', 'ments', 'ment', 'iness', 'ities', 'ingly', 'tions',
  'tion', 'sion', 'able', 'ible', 'ness', 'less', 'ment', 'ing', 'ers',
  'ies', 'ize', 'ise', 'ous', 'ive', 'ful', 'ity', 'ed', 'er', 'es', 'ly',
];

const PREFIXES = ['un', 're', 'pre', 'dis', 'over', 'sub', 'inter', 'auto', 'micro', 'multi'];

/** Stable FNV-1a style hash mapped into a plausible BPE vocab range [1024..99899]. */
function hashTokenId(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return 1024 + ((h >>> 0) % 98875);
}

export function tokenIdFor(piece) {
  if (Object.prototype.hasOwnProperty.call(CURATED_IDS, piece)) {
    return CURATED_IDS[piece];
  }
  const trimmed = piece.startsWith(' ') ? piece.slice(1) : piece;
  if (piece.startsWith(' ') && Object.prototype.hasOwnProperty.call(CURATED_IDS, trimmed)) {
    // Give space-prefixed curated word a distinct deterministic ID near the base ID
    return (CURATED_IDS[trimmed] + 220) % 99991;
  }
  return hashTokenId(piece);
}

/** Split a single alphabetic word into realistic BPE-like subword pieces. */
function splitWord(leadSpace, word) {
  const full = leadSpace + word;
  if (Object.prototype.hasOwnProperty.call(CURATED_IDS, full) ||
      Object.prototype.hasOwnProperty.call(CURATED_IDS, word)) {
    return [full];
  }

  // CamelCase split (e.g. FastAPI -> Fast + API, AttributeError -> Attribute + Error)
  const camelParts = word.match(/[A-Z]+(?=[A-Z][a-z]|$)|[A-Z]?[a-z]+/g);
  if (camelParts && camelParts.length > 1) {
    return camelParts.map((part, i) => (i === 0 ? leadSpace + part : part));
  }

  // Short/common-length words stay single tokens
  if (word.length <= 7) {
    return [full];
  }

  const lower = word.toLowerCase();

  // Split common English/code suffix for longer words
  for (const suf of SUFFIXES) {
    if (lower.endsWith(suf) && word.length - suf.length >= 3) {
      const stem = word.slice(0, word.length - suf.length);
      const tail = word.slice(word.length - suf.length);
      if (stem.length > 7) {
        const mid = Math.ceil(stem.length * 0.55);
        return [leadSpace + stem.slice(0, mid), stem.slice(mid), tail];
      }
      return [leadSpace + stem, tail];
    }
  }

  // Split common prefix
  for (const pre of PREFIXES) {
    if (lower.startsWith(pre) && word.length - pre.length >= 4) {
      return [leadSpace + word.slice(0, pre.length), word.slice(pre.length)];
    }
  }

  // Fallback chunk into 4-5 char subwords
  const pieces = [];
  for (let i = 0; i < word.length; i += 5) {
    const chunk = word.slice(i, i + 5);
    pieces.push(i === 0 ? leadSpace + chunk : chunk);
  }
  return pieces;
}

/**
 * Tokenize text into an array of { text, display, id, colorIdx }.
 * `maxTokens` bounds DOM work for huge pasted payloads while returning `totalEstimate`.
 */
export function tokenize(input, maxTokens = 160) {
  const text = String(input ?? '');
  if (!text) return [];

  // Match: optional single space + word, or snake_case segments, numbers, newlines, punctuation
  const rawChunks = text.match(/\n|[ ]?[A-Za-z]+|_[A-Za-z]+|[ ]?\d{1,3}|[ ]?[^\sA-Za-z0-9_]|[ ]+/g) || [];
  const tokens = [];

  for (const raw of rawChunks) {
    if (tokens.length >= maxTokens) break;

    if (raw === '\n') {
      tokens.push(makeToken('\n', '↵', tokens.length));
      continue;
    }

    // Pure spaces (indentation)
    if (/^[ ]+$/.test(raw)) {
      if (raw.length > 1) {
        tokens.push(makeToken(raw, '·'.repeat(Math.min(raw.length, 4)), tokens.length));
      }
      continue;
    }

    // Word with optional leading space
    const m = raw.match(/^([ ]?)([A-Za-z]+)$/);
    if (m) {
      const pieces = splitWord(m[1], m[2]);
      for (const p of pieces) {
        if (tokens.length >= maxTokens) break;
        tokens.push(makeToken(p, formatDisplay(p), tokens.length));
      }
      continue;
    }

    // Snake-case part like "_token" or "_model"
    if (raw.startsWith('_') && raw.length > 1) {
      const wordPart = raw.slice(1);
      const pieces = splitWord('_', wordPart);
      for (const p of pieces) {
        if (tokens.length >= maxTokens) break;
        tokens.push(makeToken(p, p, tokens.length));
      }
      continue;
    }

    tokens.push(makeToken(raw, formatDisplay(raw), tokens.length));
  }

  return tokens;
}

function formatDisplay(piece) {
  if (piece === '\n') return '↵';
  return piece.replace(/^ /, '·');
}

function makeToken(text, display, idx) {
  return {
    text,
    display,
    id: tokenIdFor(text),
    colorIdx: idx % 6,
  };
}

/** Fast approximate token count for arbitrary user input (exact for short text, ~4 chars/tok for huge pastes). */
export function countTokens(text) {
  const s = String(text ?? '');
  if (!s) return 0;
  if (s.length <= 1200) {
    return tokenize(s, 600).length;
  }
  const head = tokenize(s.slice(0, 800), 400).length;
  const rest = Math.max(1, Math.round((s.length - 800) / 3.8));
  return head + rest;
}
