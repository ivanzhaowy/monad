import type {
  ListOpenWithTargetsResponse,
  OpenFilePreviewWithRequest,
  OpenFilePreviewWithResponse
} from '@monad/protocol';

import { listOpenWithTargetsResponseSchema, openFilePreviewWithResponseSchema } from '@monad/protocol';

import { apiSlice } from '../../api-slice.ts';
import { clientOf, toError } from '../../endpoint-helpers.ts';

async function requestJson<T>(
  path: string,
  parse: (body: unknown) => T,
  api: { extra: unknown },
  init?: RequestInit
): Promise<{ data: T } | { error: ReturnType<typeof toError> }> {
  try {
    const response = await clientOf(api).fetch(path, init);
    const body = await response.json().catch(() => ({}));
    return response.ok ? { data: parse(body) } : { error: toError({ status: response.status, value: body }) };
  } catch (error) {
    return { error: toError(error) };
  }
}

const openWithApi = apiSlice.injectEndpoints({
  overrideExisting: true,
  endpoints: (builder) => ({
    listOpenWithTargets: builder.query<ListOpenWithTargetsResponse, void>({
      queryFn: (_arg, api: { extra: unknown }) =>
        requestJson('/v1/open-with/targets', listOpenWithTargetsResponseSchema.parse, api)
    }),
    openFilePreviewWith: builder.mutation<OpenFilePreviewWithResponse, OpenFilePreviewWithRequest>({
      queryFn: (body, api: { extra: unknown }) =>
        requestJson('/v1/file-preview/open-with', openFilePreviewWithResponseSchema.parse, api, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body)
        })
    })
  })
});

export const { useListOpenWithTargetsQuery, useOpenFilePreviewWithMutation } = openWithApi;
