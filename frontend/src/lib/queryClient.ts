import { QueryClient } from '@tanstack/react-query';
import { toAppError } from './errors';

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // Retrying 4xx never helps (auth, validation, not found); only retry transient failures.
      retry: (count, err) => {
        const { status } = toAppError(err);
        return (status === 0 || status >= 500) && count < 2;
      },
    },
  },
});
