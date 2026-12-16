// Remilia's CDN sometimes answers 403 or 5xx on the first request and 200
// on the next identical one. One retry hides that from visitors.
export async function fetchUpstream(
  url: string,
  {
    accept = 'application/json',
    timeoutMs = 15000,
    retries = 1,
    retryDelayMs = 400,
    fetchImpl = fetch,
  }: {
    accept?: string;
    timeoutMs?: number;
    retries?: number;
    retryDelayMs?: number;
    fetchImpl?: typeof fetch;
  } = {}
): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const lastAttempt = attempt >= retries;
    try {
      const response = await fetchImpl(url, {
        headers: { 'Accept': accept, 'User-Agent': 'RemiliaStats/2.0' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      const retryable = response.status === 403 || response.status >= 500;
      if (!retryable || lastAttempt) return response;
    } catch (error) {
      if (lastAttempt) throw error;
    }
    await new Promise(resolve => setTimeout(resolve, retryDelayMs));
  }
}
