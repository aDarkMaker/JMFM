import type {LibraryItem} from '@/web/stores/library';

export const LANGUAGE_TAGS = [
  '中文',
  '简体中文',
  '繁體中文',
  '日本語',
  '日文',
  'English',
  '英文',
  '한국어',
  '韓文',
  '粵語',
  '中文字幕',
] as const;

export function isLanguageTag(tag: string): boolean {
  const t = tag.trim().toLowerCase();
  return LANGUAGE_TAGS.some((lang) => lang.toLowerCase() === t);
}

export function topTags(items: Array<Pick<LibraryItem, 'tags'>>, n = 4): string[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    for (const raw of item.tags ?? []) {
      const tag = String(raw).trim();
      if (!tag || isLanguageTag(tag)) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, n)
    .map(([tag]) => tag);
}

/** Fallback chips when the library has too few tags to fill the filter suggest grid. */
export const FILTER_SUGGEST_FALLBACKS = [
  '巨乳',
  '单行本',
  '校服',
  '露出',
  'NTR',
  '百合',
  '全彩',
  '超长标签用来测试省略号显示效果',
] as const;

/** Dedupe tags and sort favorite hits first while keeping the rest stable. */
export function rankTagsByFavorites(tags: string[], favTags: string[]): string[] {
  const favSet = new Set(favTags);
  const unique = [...new Set(tags.map((t) => t.trim()).filter(Boolean))];
  return unique.sort((a, b) => (favSet.has(a) ? 0 : 1) - (favSet.has(b) ? 0 : 1));
}
