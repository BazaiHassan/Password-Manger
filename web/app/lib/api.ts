/**
 * Thin API client.
 *
 * Same-origin only: nginx serves the SPA and proxies /api, so there is no
 * cross-origin request to make and no CORS to configure. Session tokens live
 * in HttpOnly cookies the browser attaches automatically; the only thing this
 * module has to add is the CSRF header.
 */

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

const CSRF_COOKIE = 'pm_csrf'
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

function readCookie(name: string): string {
  const match = document.cookie
    .split(';')
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${name}=`))
  return match ? decodeURIComponent(match.slice(name.length + 1)) : ''
}

async function toApiError(response: Response): Promise<ApiError> {
  let code = 'error'
  let message = 'Request failed'
  try {
    const body = (await response.json()) as { error?: { code?: string; message?: string } }
    code = body.error?.code ?? code
    message = body.error?.message ?? message
  } catch {
    // A non-JSON error body carries nothing worth reporting.
  }
  return new ApiError(response.status, code, message)
}

interface RequestOptions {
  method?: string
  body?: unknown
  /** Internal: prevents an infinite refresh loop. */
  retryOnUnauthorized?: boolean
}

let refreshInFlight: Promise<boolean> | null = null

async function refreshSession(): Promise<boolean> {
  // Collapse parallel 401s into a single refresh.
  refreshInFlight ??= (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': readCookie(CSRF_COOKIE) }
      })
      return response.ok
    } catch {
      return false
    } finally {
      // Allow the next 401 to try again.
      queueMicrotask(() => {
        refreshInFlight = null
      })
    }
  })()
  return refreshInFlight
}

export async function apiRequest<T>(
  path: string,
  { method = 'GET', body, retryOnUnauthorized = true }: RequestOptions = {}
): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  if (!SAFE_METHODS.has(method)) headers['X-CSRF-Token'] = readCookie(CSRF_COOKIE)

  let response: Response
  try {
    response = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers,
      body: body === undefined ? undefined : JSON.stringify(body)
    })
  } catch {
    throw new ApiError(0, 'network', 'The server did not respond.')
  }

  if (response.status === 401 && retryOnUnauthorized && !path.startsWith('/api/auth/')) {
    if (await refreshSession()) {
      return apiRequest<T>(path, { method, body, retryOnUnauthorized: false })
    }
  }

  if (!response.ok) throw await toApiError(response)
  if (response.status === 204) return undefined as T
  return (await response.json()) as T
}

/** Maps an API error code onto a translation key. */
export function errorMessageKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'errors.generic'
  switch (error.code) {
    case 'network':
      return 'errors.network'
    case 'invalid_credentials':
      return 'errors.invalidCredentials'
    case 'rate_limited':
      return 'errors.rateLimited'
    case 'unauthorized':
      return 'errors.sessionExpired'
    case 'not_found':
      return 'errors.notFound'
    case 'conflict':
    case 'registration_failed':
      return 'errors.conflict'
    case 'payload_too_large':
      return 'errors.tooLarge'
    case 'registration_closed':
      return 'auth.registrationClosed'
    default:
      return 'errors.generic'
  }
}
