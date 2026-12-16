// Names typed into public forms: emoji and symbols are dropped, and names that
// cannot belong to a person (no letters, "test", "abc", "asdf"…) are refused.
const junkNames = new Set(['test', 'testing', 'tester', 'abc', 'abcd', 'abcde', 'asd', 'asdf', 'asdfg', 'qwe', 'qwer', 'qwerty', 'xyz', 'aaa', 'aaaa', 'no', 'none', 'na', 'nil', 'null', 'name', 'my name', 'your name', 'full name', 'fake', 'hello', 'hi', 'hey', 'ok', 'okay', 'user', 'sir', 'xxx', 'zzz', 'nothing', 'unknown'])

function cleanPersonName(value) {
  return String(value || '')
    .normalize('NFC')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}]/gu, '').replace(/\u200D|\uFE0F|\u20E3/g, '')
    .replace(/[^\p{L}\p{M}\s.'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[\s.'-]+|[\s.'-]+$/g, '')
    .trim()
    .slice(0, 80)
}

function isJunkName(value) {
  const name = cleanPersonName(value)
  const letters = name.replace(/[^\p{L}]/gu, '')
  if (letters.length < 3) return true
  if (/^(\p{L})\1+$/u.test(letters.toLowerCase())) return true
  return junkNames.has(name.toLowerCase())
}

module.exports = { cleanPersonName, isJunkName }
