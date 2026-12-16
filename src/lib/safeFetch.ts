export class ApiHtmlFallbackError extends Error {
  status: number;
  constructor(status: number, message = 'API returned HTML instead of JSON.') {
    super(message);
    this.name = 'ApiHtmlFallbackError';
    this.status = status;
  }
}

export class ApiRequestError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export function isHtmlPayload(raw: string, contentType: string | null): boolean {
  const ct = (contentType || '').toLowerCase();
  const trimmed = raw.trimStart().toLowerCase();
  if (
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('<!--')
  ) {
    return true;
  }
  return ct.includes('text/html') && !trimmed.startsWith('{') && !trimmed.startsWith('[');
}

export async function parseSafeJsonResponse<T>(res: Response): Promise<T> {
  const raw = await res.text();
  const contentType = res.headers.get('content-type');

  if (isHtmlPayload(raw, contentType)) {
    throw new ApiHtmlFallbackError(res.status);
  }

  const unavailableStatus =
    res.status === 404 || res.status === 502 || res.status === 503 || res.status === 504;

  let parsed: unknown = null;
  if (raw.trim().length > 0) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      if (unavailableStatus) {
        throw new ApiHtmlFallbackError(res.status);
      }
      throw new ApiRequestError(
        res.status >= 500
          ? 'The server returned an unexpected response. Please try again.'
          : `Request could not be completed (${res.status}).`,
        res.status
      );
    }
  } else if (unavailableStatus) {
    throw new ApiHtmlFallbackError(res.status);
  }

  if (!res.ok) {
    const errMsg =
      parsed &&
      typeof parsed === 'object' &&
      'error' in parsed &&
      typeof (parsed as { error?: unknown }).error === 'string'
        ? (parsed as { error: string }).error
        : `Request failed (${res.status}).`;
    throw new ApiRequestError(errMsg, res.status);
  }

  if (parsed === null || typeof parsed !== 'object') {
    throw new ApiRequestError('Server returned an empty response.', res.status);
  }

  return parsed as T;
}

export async function safeFetchJson<T>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(input, init);
  return parseSafeJsonResponse<T>(res);
}
