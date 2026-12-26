const { withMainActivity } = require('expo/config-plugins');

function skipQuotedString(contents, startIndex) {
  let i = startIndex + 1;
  while (i < contents.length) {
    const ch = contents[i];
    if (ch === '\\') {
      i += 2;
      continue;
    }
    if (ch === '$' && contents[i + 1] === '{') {
      const exprEnd = findMatchingBrace(contents, i + 1);
      if (exprEnd === -1) return contents.length;
      i = exprEnd + 1;
      continue;
    }
    if (ch === '"') return i;
    i++;
  }
  return contents.length;
}

function skipRawString(contents, startIndex) {
  let i = startIndex + 3;
  while (i < contents.length) {
    if (contents[i] === '$' && contents[i + 1] === '{') {
      const exprEnd = findMatchingBrace(contents, i + 1);
      if (exprEnd === -1) return contents.length;
      i = exprEnd + 1;
      continue;
    }
    if (contents[i] === '"' && contents[i + 1] === '"' && contents[i + 2] === '"') {
      // In Kotlin, extra trailing quotes belong to the raw string content; the last 3 close it.
      i += 3;
      while (i < contents.length && contents[i] === '"') i++;
      return i - 1;
    }
    i++;
  }
  return contents.length;
}

function findMatchingBrace(contents, openBraceIndex) {
  if (openBraceIndex < 0 || contents[openBraceIndex] !== '{') return -1;

  let depth = 1;
  for (let i = openBraceIndex + 1; i < contents.length; i++) {
    const ch = contents[i];
    const next = contents[i + 1];

    // Skip single-line comments
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < contents.length && contents[i] !== '\n') i++;
      continue;
    }

    // Skip Kotlin block comments (including nested /* ... /* ... */ ... */)
    if (ch === '/' && next === '*') {
      let commentDepth = 1;
      i += 2;
      while (i < contents.length && commentDepth > 0) {
        if (contents[i] === '/' && contents[i + 1] === '*') {
          commentDepth++;
          i += 2;
          continue;
        }
        if (contents[i] === '*' && contents[i + 1] === '/') {
          commentDepth--;
          i += 2;
          continue;
        }
        i++;
      }
      i--;
      continue;
    }

    // Skip Kotlin raw triple-quoted strings (including ${...} templates and trailing quotes)
    if (ch === '"' && next === '"' && contents[i + 2] === '"') {
      i = skipRawString(contents, i);
      continue;
    }

    // Skip regular string literals (including ${...} templates with nested quotes/braces)
    if (ch === '"') {
      i = skipQuotedString(contents, i);
      continue;
    }

    // Skip char literals
    if (ch === "'") {
      i++;
      while (i < contents.length) {
        if (contents[i] === '\\') {
          i += 2;
          continue;
        }
        if (contents[i] === "'") break;
        i++;
      }
      continue;
    }

    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }

  return -1;
}

function findMethodRange(contents, headerRegex) {
  const match = headerRegex.exec(contents);
  if (!match) return null;
  const openBraceIndex = match.index + match[0].length - 1;
  const closeBraceIndex = findMatchingBrace(contents, openBraceIndex);
  if (closeBraceIndex === -1) return null;
  return { start: match.index, end: closeBraceIndex + 1 };
}

function ensureBackCallbackTryFinally(contents) {
  const handleRange = findMethodRange(
    contents,
    /override\s+fun\s+handleOnBackPressed\s*\(\s*\)\s*\{/
  );
  if (!handleRange) return contents;

  const body = contents.slice(handleRange.start, handleRange.end);
  if (/\btry\s*\{[\s\S]*?\bonBackPressed\s*\(\s*\)[\s\S]*?\}\s*finally\s*\{[\s\S]*?\bisEnabled\s*=\s*true/.test(body)) {
    return contents;
  }

  const updatedBody = body.replace(
    /(?<!\.)isEnabled\s*=\s*false((?:[ \t]*\r?\n|[ \t]*\/\/[^\r\n]*\r?\n|[ \t]*\/\*[\s\S]*?\*\/[ \t]*\r?\n)*)([ \t]*)onBackPressed\(\)(?:[ \t]*\r?\n|[ \t]*\/\/[^\r\n]*\r?\n|[ \t]*\/\*[\s\S]*?\*\/[ \t]*\r?\n)*[ \t]*(?<!\.)isEnabled\s*=\s*true/,
    'isEnabled = false\n$2try {\n$2  onBackPressed()\n$2} finally {\n$2  isEnabled = true\n$2}'
  );
  if (updatedBody === body) return contents;

  return contents.slice(0, handleRange.start) + updatedBody + contents.slice(handleRange.end);
}

function ensureShareIntentNormalization(contents) {
  if (!contents.includes('import android.net.Uri')) {
    contents = contents.replace(
      'import android.os.Bundle',
      'import android.net.Uri\nimport android.os.Bundle'
    );
  }

  if (!contents.includes('fun normalizeIncomingShareIntent(')) {
    const normalizeMethod = `  private fun normalizeIncomingShareIntent(incomingIntent: Intent?) {
    if (incomingIntent == null) return
    if (
      incomingIntent.action == Intent.ACTION_SEND &&
      incomingIntent.type?.startsWith("text/", ignoreCase = true) == true
    ) {
      val sharedText = incomingIntent.getStringExtra(Intent.EXTRA_TEXT)?.trim()
      if (!sharedText.isNullOrEmpty()) {
        val match = Regex("""(?:https?|kurotv|kurosync)://[^\\s<>"']+""", RegexOption.IGNORE_CASE)
          .find(sharedText)
        val extractedUrl = match?.value?.trimEnd('.', ',', ';', ':', '!', '?', ')', ']')
        if (!extractedUrl.isNullOrEmpty()) {
          incomingIntent.action = Intent.ACTION_VIEW
          incomingIntent.data = Uri.parse(extractedUrl)
        }
      }
    }
  }

`;
    contents = contents.replace(
      '  override fun onCreate(savedInstanceState: Bundle?) {',
      normalizeMethod + '  override fun onCreate(savedInstanceState: Bundle?) {'
    );
  }

  const onCreateRange = findMethodRange(
    contents,
    /override\s+fun\s+onCreate\s*\(\s*[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*Bundle\??\s*\)\s*\{/
  );
  if (onCreateRange) {
    const onCreateBody = contents.slice(onCreateRange.start, onCreateRange.end);
    if (!onCreateBody.includes('normalizeIncomingShareIntent(intent)')) {
      const openBraceIdx = contents.indexOf('{', onCreateRange.start);
      contents =
        contents.slice(0, openBraceIdx + 1) +
        '\n    normalizeIncomingShareIntent(intent)' +
        contents.slice(openBraceIdx + 1);
    }
  }

  return contents;
}

function ensureOnNewIntentForwarding(contents) {
  if (!contents.includes('import android.content.Intent')) {
    contents = contents.replace(
      'import android.os.Bundle',
      'import android.content.Intent\nimport android.os.Bundle'
    );
  }

  contents = ensureShareIntentNormalization(contents);

  const onNewIntentCode = `  override fun onNewIntent(intent: Intent) {
    // Keep activity.intent up-to-date so Linking.getInitialURL() sees deep-link and share intents
    // even if received before React finishes mounting on singleTask launchMode.
    normalizeIncomingShareIntent(intent)
    setIntent(intent)
    super.onNewIntent(intent)
  }`;

  const existingRange = findMethodRange(
    contents,
    /override\s+fun\s+onNewIntent\s*\(\s*[a-zA-Z_][a-zA-Z0-9_]*\s*:\s*Intent\??\s*\)\s*\{/
  );
  if (existingRange) {
    const existingMethod = contents.slice(existingRange.start, existingRange.end);
    if (!existingMethod.includes('normalizeIncomingShareIntent(intent)\n    setIntent(intent)')) {
      let replaceStart = existingRange.start;
      while (replaceStart > 0 && (contents[replaceStart - 1] === ' ' || contents[replaceStart - 1] === '\t')) {
        replaceStart--;
      }
      contents = contents.slice(0, replaceStart) + onNewIntentCode + contents.slice(existingRange.end);
    }
    return contents;
  }

  const lastBraceIndex = contents.lastIndexOf('}');
  if (lastBraceIndex !== -1) {
    contents = contents.slice(0, lastBraceIndex) + '\n' + onNewIntentCode + '\n}\n';
  }

  return contents;
}

function modifyMainActivity(contents) {
  if (contents.includes('OnBackPressedCallback')) {
    return ensureOnNewIntentForwarding(ensureBackCallbackTryFinally(contents));
  }

  // 1. Add imports
  if (!contents.includes('import android.content.Intent')) {
    contents = contents.replace(
      'import android.os.Bundle',
      'import android.content.Intent\nimport android.os.Bundle'
    );
  }
  if (!contents.includes('import android.os.Build')) {
    contents = contents.replace(
      'import android.os.Bundle',
      'import android.os.Build\nimport android.os.Bundle'
    );
  }
  if (!contents.includes('androidx.activity.OnBackPressedCallback')) {
    contents = contents.replace(
      'import android.os.Bundle',
      'import android.os.Bundle\nimport androidx.activity.OnBackPressedCallback'
    );
  }

  // 2. Add backCallback property and bridge in onCreate
  const classDeclaration = 'class MainActivity : ReactActivity() {';
  const callbackCode = `class MainActivity : ReactActivity() {
  private var lastBackPressTime: Long = 0L

  private val backCallback = object : OnBackPressedCallback(true) {
    override fun handleOnBackPressed() {
      val now = System.currentTimeMillis()
      if (now - lastBackPressTime < 300L) {
        return
      }
      lastBackPressTime = now
      isEnabled = false
      try {
        onBackPressed()
      } finally {
        isEnabled = true
      }
    }
  }`;

  contents = contents.replace(classDeclaration, callbackCode);

  const onCreateSuper = 'super.onCreate(null)';
  const onCreateBridge = `super.onCreate(null)

    // Bridge AndroidX OnBackPressedDispatcher to React Native's onBackPressed handler
    onBackPressedDispatcher.addCallback(this, backCallback)`;

  contents = contents.replace(onCreateSuper, onCreateBridge);

  // 3. Add or replace invokeDefaultOnBackPressed override cleanly
  const invokeDefaultCode = `  override fun invokeDefaultOnBackPressed() {
    backCallback.isEnabled = false
    try {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
        if (!moveTaskToBack(false)) {
          super.invokeDefaultOnBackPressed()
        }
        return
      }
      if (isTaskRoot && moveTaskToBack(false)) {
        return
      }
      super.invokeDefaultOnBackPressed()
    } finally {
      backCallback.isEnabled = true
    }
  }`;

  const invokeRange = findMethodRange(
    contents,
    /override\s+fun\s+invokeDefaultOnBackPressed\s*\(\s*\)\s*\{/
  );
  if (invokeRange) {
    let replaceStart = invokeRange.start;
    while (replaceStart > 0 && (contents[replaceStart - 1] === ' ' || contents[replaceStart - 1] === '\t')) {
      replaceStart--;
    }
    contents = contents.slice(0, replaceStart) + invokeDefaultCode + contents.slice(invokeRange.end);
  } else {
    const lastBraceIndex = contents.lastIndexOf('}');
    if (lastBraceIndex !== -1) {
      contents = contents.slice(0, lastBraceIndex) + '\n' + invokeDefaultCode + '\n}\n';
    }
  }

  return ensureOnNewIntentForwarding(contents);
}

module.exports = function withAndroidBackPress(config) {
  return withMainActivity(config, (config) => {
    config.modResults.contents = modifyMainActivity(config.modResults.contents);
    return config;
  });
};
module.exports.modifyMainActivity = modifyMainActivity;
module.exports.findMatchingBrace = findMatchingBrace;
module.exports.findMethodRange = findMethodRange;

