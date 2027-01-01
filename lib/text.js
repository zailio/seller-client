/** First plain words of a rich text (for labels and meta descriptions). */
export const plainText = (text = '', max = 160) => String(text).replace(/\*\*|\*|\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim().slice(0, max);
