const MOD = '(?:Ctrl|CTRL|ctrl|Cmd|CMD|cmd|Control|Shift|SHIFT|shift|Alt|ALT|Meta|⌘)';
const KEY = '(?:Enter|enter|Escape|Esc|esc|Tab|tab|Space|Backspace|Delete|Del|Home|End|PageUp|PageDown|PgUp|PgDn|Up|Down|Left|Right|F[0-9]{1,2}|Ctrl|Cmd|Control|Shift|Alt|Meta|[A-Za-z0-9]|[←→↑↓])';
const COMBO = MOD + '(?: *[+] *' + KEY + '\\b)+';
const SINGLE = '(?:Ctrl|CTRL|Cmd|CMD|Shift|SHIFT|Alt|ALT|Esc|ESC|Backspace|Space(?= *[+] *drag))';
const PREFIX = '(?:[Pp]ress(?:ing)?|[Hh]it(?:ting)?|[Hh]old(?:ing)?) +(?:the +)?';
const CONTEXT = '(?:[Dd]elete|[Ee]nter|[Ee]scape|[Ee]sc|[Tt]ab|[Ss]pace|[Cc]ontrol|[Ss]hift|[Aa]lt|[Bb]ackspace)\\b';
const PATTERN = new RegExp('(' + COMBO + ')|(' + SINGLE + '\\b(?![-]))|⌘|' + PREFIX + '(' + CONTEXT + ')|((?:Enter|Escape|Tab|Space|Delete|Backspace|Control))(?= +keys?\\b)', 'g');

export type KeyPart = { text: string; key: boolean };

export function splitKeys(keys: string): string[] {
  const parts: string[] = [];
  let current = '';
  for (const char of keys) {
    if (char === '+' && current.trim()) {
      parts.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim()) parts.push(current.trim());
  return parts;
}

export function isPointerAction(key: string): boolean {
  return /^(?:click|drag|scroll|wheel)$/i.test(key);
}

export function keyParts(text: string): KeyPart[] {
  const parts: KeyPart[] = [];
  let last = 0;
  for (const m of text.matchAll(PATTERN)) {
    const value = m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[0];
    const end = (m.index ?? 0) + m[0].length;
    const start = end - value.length;
    if (/[\w-]/.test(text.charAt(start - 1)) || /[\w-]/.test(text.charAt(end))) continue;
    if ((value === 'Shift' || value === 'Alt') && (/[A-Z][a-z]* $/.test(text.slice(0, start)) || /^ [A-Z]/.test(text.slice(end)))) continue;
    if (start > last) parts.push({ text: text.slice(last, start), key: false });
    parts.push({ text: value, key: true });
    last = end;
  }
  if (last < text.length) parts.push({ text: text.slice(last), key: false });
  return parts;
}
