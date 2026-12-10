import { useQuery } from '@tanstack/react-query';
import { catalogApi } from '@/api/catalog';
import { qk } from '@/lib/queryKeys';
import type { CategoryNode } from '@/types/api';

export const useCategories = () =>
  useQuery({ queryKey: qk.categories, queryFn: catalogApi.categories, staleTime: 5 * 60_000 });

/** Flattens the 2-level tree for <select> options; children are indented. */
export const flattenCategories = (tree: CategoryNode[]): { id: string; slug: string; label: string }[] =>
  tree.flatMap((c) => [
    { id: c.id, slug: c.slug, label: c.name },
    ...c.children.map((ch) => ({ id: ch.id, slug: ch.slug, label: `— ${ch.name}` })),
  ]);
