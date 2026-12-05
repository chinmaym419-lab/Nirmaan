// In-memory auth token store (never written to localStorage/sessionStorage)
let authToken: string | null = null;
let driveToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export function setDriveAccessToken(token: string | null) {
  driveToken = token;
}

export function getDriveAccessToken(): string | null {
  return driveToken;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  failedStep?: string;
  needsDriveAuth?: boolean;

  constructor(
    message: string,
    status: number,
    extra?: { code?: string; failedStep?: string; needsDriveAuth?: boolean },
  ) {
    super(message);
    this.status = status;
    this.code = extra?.code;
    this.failedStep = extra?.failedStep;
    this.needsDriveAuth = extra?.needsDriveAuth;
  }
}

export async function apiFetch<T = any>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    includeDriveToken?: boolean;
  } = {},
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (options.includeDriveToken && driveToken) {
    headers['X-Drive-Access-Token'] = driveToken;
  }

  const res = await fetch(path, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const text = await res.text();
  let json: any = {};
  try {
    json = text ? JSON.parse(text) : {};
  } catch {
    json = { error: 'Unexpected server response.' };
  }

  if (!res.ok) {
    throw new ApiError(
      json.error || 'Something went wrong. Please try again.',
      res.status,
      {
        code: json.code,
        failedStep: json.failedStep,
        needsDriveAuth: json.needsDriveAuth,
      },
    );
  }
  return json as T;
}
