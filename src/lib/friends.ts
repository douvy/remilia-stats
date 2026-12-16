// The friends API returns friends as bare ids and puts the user records
// in a side table:
//   { friends: [{ userId }], global: { users: { [userId]: { handle } } }, pagination }
// Returns null when the response does not have that shape.
export function extractFriendHandles(data: unknown): string[] | null {
  if (typeof data !== 'object' || data === null) return null;
  const { friends, global } = data as {
    friends?: unknown;
    global?: { users?: Record<string, { handle?: unknown } | undefined> };
  };
  if (!Array.isArray(friends)) return null;

  const users = global?.users ?? {};
  const handles: string[] = [];
  for (const friend of friends) {
    const id = (friend as { userId?: unknown } | null)?.userId;
    if (typeof id !== 'number' && typeof id !== 'string') continue;
    const handle = users[String(id)]?.handle;
    if (typeof handle === 'string' && handle.trim()) handles.push(handle);
  }
  return handles;
}
