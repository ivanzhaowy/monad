import type { SystemUpgradeStatus } from '@monad/protocol';

import { systemUpgradeStatusSchema } from '@monad/protocol';

import { apiSlice } from '../../api-slice.ts';
import { clientOf, toError } from '../../endpoint-helpers.ts';
import { getSystemUpgradeApi } from './get-system-upgrade.ts';

export const startSystemUpgradeApi = apiSlice.injectEndpoints({
  overrideExisting: true,
  endpoints: (builder) => ({
    startSystemUpgrade: builder.mutation<SystemUpgradeStatus, void>({
      queryFn: async (_arg, api: { extra: unknown }) => {
        try {
          const response = await clientOf(api).fetch('/v1/system/upgrade', { method: 'POST' });
          if (!response.ok)
            return { error: toError({ status: response.status, value: await response.json().catch(() => ({})) }) };
          return { data: systemUpgradeStatusSchema.parse(await response.json()) };
        } catch (err) {
          return { error: toError(err) };
        }
      },
      async onQueryStarted(_arg, { dispatch, queryFulfilled }) {
        const result = await queryFulfilled.catch(() => null);
        if (result)
          dispatch(getSystemUpgradeApi.util.updateQueryData('getSystemUpgrade', undefined, () => result.data));
      },
      invalidatesTags: ['Health']
    })
  })
});

export const { useStartSystemUpgradeMutation } = startSystemUpgradeApi;
