function recordValue(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : undefined;
}

function textValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value : undefined;
}

function numberValue(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

export function claudeInputMessageIds(record: unknown): [string, ...string[]] | undefined {
  const loose = recordValue(record);
  const listed = Array.isArray(loose?.user_message_uuids)
    ? loose.user_message_uuids.flatMap((value) => {
        const id = textValue(value);
        return id ? [id] : [];
      })
    : [];
  const fallback = textValue(loose?.user_message_uuid);
  const ids = [...new Set(listed.length > 0 ? listed : fallback ? [fallback] : [])].slice(0, 64);
  const first = ids[0];
  return first ? [first, ...ids.slice(1)] : undefined;
}

export function claudeResourceLinks(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 50).flatMap((entry) => {
    const link = recordValue(entry);
    const uri = textValue(link?.uri);
    const name = textValue(link?.name);
    if (!uri || !name) return [];
    const size = numberValue(link?.size);
    const annotations = recordValue(link?.annotations);
    return [
      {
        uri,
        name,
        ...(textValue(link?.title) ? { title: textValue(link?.title) } : {}),
        ...(textValue(link?.description) ? { description: textValue(link?.description) } : {}),
        ...(textValue(link?.mimeType) ? { mimeType: textValue(link?.mimeType) } : {}),
        ...(size !== undefined && size >= 0 ? { size: Math.trunc(size) } : {}),
        ...(annotations ? { annotations } : {})
      }
    ];
  });
}
