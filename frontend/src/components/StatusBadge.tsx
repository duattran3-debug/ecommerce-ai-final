import type { Tone } from '@/lib/labels';

export function StatusBadge({ label }: { label: { text: string; tone: Tone } }) {
  return <span className={`badge text-bg-${label.tone}`}>{label.text}</span>;
}
