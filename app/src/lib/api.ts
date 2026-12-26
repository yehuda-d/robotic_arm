import type { ActivityEntry, Bin, SortEventView, Task, TaskStep, WasteType } from '@shared/protocol';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const GENERIC_ERROR = 'שגיאת רשת';

/** Hebrew message for any thrown value (server message for ApiError). */
export const messageOf = (e: unknown): string => (e instanceof ApiError ? e.message : 'שגיאה לא צפויה');
let base = '';

/** Normalise "192.168.1.20:3000" or a full URL to `http://host:port` (no trailing slash). */
export function normalizeServerUrl(input: string): string | null {
  const t = input.trim();
  if (!t) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(t) ? t : `http://${t}`;
  return withScheme.replace(/\/+$/, '');
}

export function setApiBase(url: string): void {
  base = url;
}

/** Make a server-relative path (e.g. `/uploads/x.jpg`) absolute against the server URL. */
export function absoluteUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path)) return path;
  return `${base}${path.startsWith('/') ? '' : '/'}${path}`;
}

async function request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init ?? {};
  const headers: Record<string, string> = { ...(rest.headers as Record<string, string> | undefined) };
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    rest.body = JSON.stringify(json);
  }
  let res: Response;
  try {
    res = await fetch(`${base}/api${path}`, { ...rest, headers });
  } catch {
    throw new ApiError(0, GENERIC_ERROR);
  }
  if (!res.ok) {
    let message = GENERIC_ERROR;
    try {
      const body = (await res.json()) as { error?: unknown };
      if (typeof body.error === 'string') message = body.error;
    } catch {
      // keep the generic message
    }
    throw new ApiError(res.status, message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export type BinInput = { name: string; color: string; capacity?: number };
export type BinPatch = Partial<BinInput> & { slot?: number | null };
export type WasteTypeInput = { name: string; binId: number };

export type TaskInput = { name: string; steps: TaskStep[] };

export const api = {
  tasks: () => request<Task[]>('/tasks'),
  createTask: (t: TaskInput) => request<Task>('/tasks', { method: 'POST', json: t }),
  updateTask: (id: number, t: TaskInput) => request<Task>(`/tasks/${id}`, { method: 'PUT', json: t }),
  deleteTask: (id: number) => request<void>(`/tasks/${id}`, { method: 'DELETE' }),
  activity: (f: { problems?: boolean; runId?: number } = {}) =>
    request<ActivityEntry[]>(`/activity?limit=200${f.problems ? '&problems=1' : ''}${f.runId ? `&runId=${f.runId}` : ''}`),
  bins: () => request<Bin[]>('/bins'),
  createBin: (b: BinInput) => request<Bin>('/bins', { method: 'POST', json: b }),
  updateBin: (id: number, b: BinPatch) => request<Bin>(`/bins/${id}`, { method: 'PATCH', json: b }),
  deleteBin: (id: number) => request<void>(`/bins/${id}`, { method: 'DELETE' }),
  emptyBin: (id: number) => request<Bin>(`/bins/${id}/empty`, { method: 'POST' }),
  wasteTypes: (q?: string) =>
    request<WasteType[]>(q ? `/waste-types?q=${encodeURIComponent(q)}` : '/waste-types'),
  createWasteType: (w: WasteTypeInput) => request<WasteType>('/waste-types', { method: 'POST', json: w }),
  updateWasteType: (id: number, w: Partial<WasteTypeInput>) =>
    request<WasteType>(`/waste-types/${id}`, { method: 'PATCH', json: w }),
  deleteWasteType: (id: number) => request<void>(`/waste-types/${id}`, { method: 'DELETE' }),
  uploadPhoto: (id: number, uri: string) => {
    const form = new FormData();
    // React Native FormData accepts a {uri, name, type} file descriptor.
    form.append('photo', { uri, name: 'photo.jpg', type: 'image/jpeg' } as unknown as Blob);
    return request<WasteType>(`/waste-types/${id}/photo`, { method: 'POST', body: form });
  },
  sortEvents: (limit?: number) =>
    request<SortEventView[]>(limit ? `/sort-events?limit=${limit}` : '/sort-events'),
  simulateSort: async (): Promise<void> => {
    await request<SortEventView>('/sort-events/simulate', { method: 'POST' });
  },
};
