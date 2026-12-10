import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { accountApi } from '@/api/account';
import { errorMessage } from '@/lib/errors';
import { qk } from '@/lib/queryKeys';
import { toast } from '@/store/toast';
import type { AddressInput } from '@/types/api';

export const useAddresses = () => useQuery({ queryKey: qk.addresses, queryFn: accountApi.addresses });

export function useAddressMutations(onDone?: () => void) {
  const qc = useQueryClient();
  const settle = {
    onSuccess: () => { void qc.invalidateQueries({ queryKey: qk.addresses }); onDone?.(); },
    onError: (e: unknown) => toast.error(errorMessage(e)),
  };
  return {
    create: useMutation({ mutationFn: (i: AddressInput) => accountApi.createAddress(i), ...settle }),
    update: useMutation({ mutationFn: (v: { id: string; input: Partial<AddressInput> }) => accountApi.updateAddress(v.id, v.input), ...settle }),
    remove: useMutation({ mutationFn: (id: string) => accountApi.deleteAddress(id), ...settle }),
  };
}
