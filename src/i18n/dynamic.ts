import { useTranslations } from "next-intl";
// Runtime lookup for strings that live in data (not JSX), e.g. setup-guide
// steps. The catalog key is a hash of the English text, so the English source
// stays the fallback when a translation is missing.
export function dynKey(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return "k" + h.toString(36);
}

type Translator = ((key: string) => string) & { has: (key: string) => boolean };

export function tDyn(t: Translator, s: string): string {
  const key = dynKey(s);
  return t.has(key) ? t(key) : s;
}

/** Hook form for data-driven labels: `const td = useDyn(); td(option.label)`. */
export function useDyn(): (s: string) => string {
  const t = useTranslations("dynamic");
  return (s) => tDyn(t, s);
}
