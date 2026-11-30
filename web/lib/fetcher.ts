// Shared SWR fetcher. Throws on any non-2xx response so error states
// render instead of being silently treated as empty data.
export async function fetcher(url: string) {
    const res = await fetch(url);
    if (!res.ok) {
        const error = new Error(`Request failed: ${res.status} ${res.statusText}`) as Error & {
            status: number;
        };
        error.status = res.status;
        try {
            const body = await res.json();
            if (body && typeof body.error === 'string') {
                error.message = body.error;
            }
        } catch {
            // Response body is not JSON; keep the status-based message.
        }
        throw error;
    }
    return res.json();
}

export default fetcher;
