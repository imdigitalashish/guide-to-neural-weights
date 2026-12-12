// Scripted DevFest Nagpur demo turns + context window configuration + custom reply generator.
// All numbers are transparent illustrative token counts for live visualization.

export const WINDOWS = [
  { id: '8k', label: '8K', tokens: 8192 },
  { id: '128k', label: '128K', tokens: 128000 },
  { id: '200k', label: '200K', tokens: 200000 },
];

// Zone thresholds (40% yellow "dumb zone", 60% red zone — Dex Horthy / HumanLayer rule of thumb).
export const ZONES = {
  dumb: 0.40,
  red: 0.60,
};

export const SEGMENTS = [
  { id: 'system', label: 'System', color: 'var(--c-system)' },
  { id: 'tools', label: 'Tools', color: 'var(--c-tools)' },
  { id: 'summary', label: 'Summary', color: 'var(--c-summary)' },
  { id: 'user', label: 'User', color: 'var(--c-user)' },
  { id: 'assistant', label: 'Assistant', color: 'var(--c-assistant)' },
  { id: 'tool', label: 'Files / Tool out', color: 'var(--c-tool)' },
  { id: 'mistake', label: 'Mistake loop', color: 'var(--c-mistake)' },
];

// Loaded into POST /v1/chat/completions BEFORE the user even says "hi".
export const FIXED_MESSAGES = [
  {
    id: 'sys-0',
    role: 'system',
    segment: 'system',
    label: 'System prompt',
    fixed: true,
    content:
      'You are an expert Python & FastAPI coding assistant. Follow project security rules, validate JWT expiration claims, never invent helper functions, and check existing auth modules before writing code.',
    totalTokens: 480,
    extraNote: 'style rules, safety guardrails, formatting & repo instructions',
  },
  {
    id: 'tools-0',
    role: 'tools',
    segment: 'tools',
    label: 'Tool definitions (4 schemas)',
    fixed: true,
    content:
      '[{"name":"read_file","parameters":{"path":"string"}}, {"name":"search_code","parameters":{"query":"string"}}, {"name":"run_pytest","parameters":{"target":"string"}}, {"name":"edit_file","parameters":{"path":"string","patch":"string"}}]',
    totalTokens: 760,
    extraNote: 'JSON schemas for 4 agent tools sent on every request',
  },
];

// 6 scripted demo turns that start with "hi" and cross 40% (yellow) and 60% (red) on 8K.
export const SCRIPTED_TURNS = [
  {
    step: 1,
    chipLabel: '1. "hi"',
    userText: 'hi',
    userTokens: 1,
    assistantText: 'Hey! What are we building today?',
    assistantTokens: null,
    callout: 'You typed 1 token ("hi") — yet the API sent 1,241 tokens because system + tools ride along every time.',
  },
  {
    step: 2,
    chipLabel: '2. FastAPI /login',
    userText: 'Build a FastAPI route for /login with JWT',
    userTokens: null,
    assistantText:
      'Sure! Here is a clean `/login` endpoint using `PyJWT`:\n```python\n@app.post("/login")\ndef login(creds: LoginRequest):\n    user = authenticate(creds.email, creds.password)\n    token = jwt.encode({"sub": user.id, "exp": exp()}, SECRET)\n    return {"access_token": token}\n```',
    assistantTokens: 255,
    callout: 'Stateless API: Request #2 literally resent "hi" and the old greeting all over again!',
  },
  {
    step: 3,
    chipLabel: '3. Read auth.py',
    userText: 'Read auth.py and user_model.py so it matches our repo',
    userTokens: null,
    toolCallLabel: 'read_file("auth.py", "user_model.py")',
    toolOutputText:
      '# auth.py (412 lines)\nfrom jose import jwt, JWTError\nALGORITHM = "HS256"\ndef verify_access_token(token: str, settings: Settings) -> TokenPayload:\n    return jwt.decode(token, settings.jwt_key, algorithms=[ALGORITHM])\n# user_model.py (290 lines) ...',
    toolOutputTokens: 1960,
    toolExtraNote: '702 lines of auth.py + user_model.py returned as tool output',
    assistantText:
      'Got it — your repo uses `python-jose` with `verify_access_token(token, settings)` and `Settings.jwt_key`. I updated `/login` to match.',
    assistantTokens: 245,
    callout: 'Crossed 40% (Dumb Zone)! One file read filled half the 8K window — and "hi" is STILL being resent.',
  },
  {
    step: 4,
    chipLabel: '4. Paste traceback',
    userText: 'Tests failed! Here is the pytest traceback & logs',
    userAttachment: 'pytest traceback + 180 lines of logs (1,620 tok)',
    userFullText:
      'Tests failed! Here is the pytest traceback & logs:\nFAILED tests/test_login.py::test_expired_token - AssertionError: 200 != 401\nFile "app/routes/login.py", line 44, in login\n  payload = decode_jwt(raw_token)\nE   jose.exceptions.ExpiredSignatureError: Signature has expired ...',
    userTokens: 1620,
    userExtraNote: 'full pytest traceback + container logs pasted into chat',
    assistantText:
      'Easy fix! Swap the middleware check to call `verify_token_v2(token, strict=True)` from `auth.py` — that handles expiry cleanly.',
    assistantTokens: 240,
    mistake: true,
    mistakeReason: 'Hallucinated verify_token_v2() — auth.py only defines verify_access_token()!',
    callout: 'Crossed 60% (Red Zone)! The model just hallucinated verify_token_v2() — and that mistake is now IN the context.',
  },
  {
    step: 5,
    chipLabel: '5. "That failed!"',
    userText: 'That crashed: AttributeError: module auth has no verify_token_v2',
    userTokens: null,
    toolCallLabel: 'run_pytest("tests/test_login.py")',
    toolOutputText:
      'ERROR tests/test_login.py\nAttributeError: module "auth" has no attribute "verify_token_v2"\n  File "app/routes/login.py", line 46, in login\n    claims = auth.verify_token_v2(token, strict=True)\n=== 3 failed in 1.42s ===',
    toolOutputTokens: 890,
    toolExtraNote: 'failed test run + stack trace appended to history',
    assistantText:
      'Ah, import `verify_token_v2` from `auth.helpers` instead and pass `leeway=0`.',
    assistantTokens: 280,
    mistake: true,
    mistakeReason: 'Self-conditioning: the broken helper stays in context, so the model doubles down on it.',
    callout: 'Self-conditioning in action: every turn resends the earlier mistake, pulling the next answer off track.',
  },
  {
    step: 6,
    chipLabel: '6. "Why ignore auth.py?"',
    userText: 'Just fix it! Why are you ignoring auth.py from earlier?',
    userTokens: null,
    assistantText:
      'Apologies! Try wrapping `verify_token_v2` in a try/except block and regenerating `SECRET_KEY` in `auth.helpers`...',
    assistantTokens: 780,
    mistake: true,
    mistakeReason: '88%+ full — auth.py from Turn 3 is buried in the middle while mistakes dominate recent turns.',
    callout: 'Window is nearly full (~88%) and poisoned by wrong turns. Hit Compact (C) or Fresh chat (R)!',
  },
];

// Extra one-tap payload injector for testing 128K / 200K windows on the fly!
export const REPO_DUMP_PRESET = {
  userText: 'Here is our full service directory + production log dump',
  userFullText:
    'Here is our full service directory + production log dump:\n# app/auth.py, app/db.py, app/billing.py, app/middleware.py + 2,400 lines of JSON request logs ...',
  userTokens: 28000,
  userExtraNote: 'multi-file codebase dump + production logs (+28K tokens)',
  assistantText:
    'Scanning the 28K-token dump... there is a lot of noise across 4 services and 2,400 log lines. Which endpoint should I focus on?',
  assistantTokens: 320,
};

/** Generate an honest, zone-aware simulated assistant response for any freeform user prompt. */
export function buildCustomReply(userText, pctAfterUser, hasMistake) {
  const clean = userText.trim();
  const lower = clean.toLowerCase();

  if (/^(hi|hello|hey|yo|namaste|sup)[\s!?.]*$/i.test(clean)) {
    return {
      text: 'Hey! Notice how even a 1-token greeting still resends the entire messages[] array on the right.',
      mistake: false,
    };
  }

  if (lower.includes('compact') || lower.includes('summary')) {
    return {
      text: 'Compacting replaces old turns with a short summary — shrinking tokens fast, while dropping exact line numbers and edge cases.',
      mistake: false,
    };
  }

  if (lower.includes('stateless') || lower.includes('memory') || lower.includes('remember')) {
    return {
      text: 'I have zero hidden memory between requests — I only "remember" whatever your app resends in POST /v1/chat/completions.',
      mistake: false,
    };
  }

  if (pctAfterUser >= 0.60) {
    return {
      text: hasMistake
        ? `Still trying to patch "${clean.slice(0, 42)}${clean.length > 42 ? '…' : ''}" using verify_token_v2() — wait, context is ${Math.round(pctAfterUser * 100)}% full and earlier facts are getting drowned out.`
        : `Context is ${Math.round(pctAfterUser * 100)}% full (Red Zone). I may miss earlier constraints while answering "${clean.slice(0, 44)}${clean.length > 44 ? '…' : ''}" — try Compact (C) or Fresh chat (R).`,
      mistake: true,
      mistakeReason: `Red Zone (${Math.round(pctAfterUser * 100)}% full): long noisy history hurts recall.`,
    };
  }

  if (pctAfterUser >= 0.40) {
    return {
      text: `Got "${clean.slice(0, 48)}${clean.length > 48 ? '…' : ''}". We're past 40% (Dumb Zone) — notice every prior turn just got resent again on the right!`,
      mistake: false,
    };
  }

  return {
    text: `Received "${clean.slice(0, 56)}${clean.length > 56 ? '…' : ''}" in the Smart Zone! Watch the right panel: your prompt was tokenized into IDs and appended to messages[].`,
    mistake: false,
  };
}
