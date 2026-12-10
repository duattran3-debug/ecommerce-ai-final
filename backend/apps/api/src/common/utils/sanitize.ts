/** Plain-text fields (names, descriptions, brands): drop any HTML tags. React escapes on output; this is the second layer (design 10.2). */
export const stripHtml = (s: string): string => s.replace(/<[^>]*>/g, '');

/** class-transformer helper: @Transform(sanitizeText) */
export const sanitizeText = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? stripHtml(value).trim() : value;
