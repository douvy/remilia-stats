// A sync saves once most profiles are fetched. Users whose fetch failed or
// was never reached keep their previous entry, so they do not vanish from
// the leaderboard until a later sync catches them.
// Not carried over: users the API reports as deleted (`gone`) and users no
// longer in the user list (`wanted`).
export function carryOverMissing<T extends { username: string }>({
  fetched,
  previous,
  wanted,
  gone,
}: {
  fetched: T[];
  previous: T[];
  wanted: string[];
  gone: Set<string>;
}): T[] {
  const key = (username: string) => username.toLowerCase();
  const have = new Set(fetched.map(user => key(user.username)));
  const wantedKeys = new Set(wanted.map(key));
  const goneKeys = new Set(Array.from(gone, key));

  const carried = previous.filter(user => {
    const k = key(user.username);
    if (have.has(k) || goneKeys.has(k) || !wantedKeys.has(k)) return false;
    have.add(k); // guards against duplicates in the previous list
    return true;
  });

  return [...fetched, ...carried];
}
