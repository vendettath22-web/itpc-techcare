type ApiResponse<T> = { data: T } | { error: string };

export async function requestApi<T>(
  action: string,
  payload: Record<string, unknown> = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      credentials: 'same-origin',
      body: JSON.stringify({ action, ...payload }),
    });
  } catch (error) {
    throw new Error(
      error instanceof Error && /fetch failed|network|failed to fetch/i.test(error.message)
        ? 'ไม่สามารถเชื่อมต่อระบบฐานข้อมูลได้ กรุณาตรวจสอบอินเทอร์เน็ตและลองใหม่อีกครั้ง'
        : 'ไม่สามารถเชื่อมต่อระบบได้ กรุณาลองใหม่อีกครั้ง',
    );
  }
  if (!response.headers.get('content-type')?.includes('application/json')) {
    throw new Error(
      `API returned a non-JSON response (${response.status}); check the /api/data route and deployment path.`,
    );
  }
  const result = await response.json() as ApiResponse<T>;
  if (!response.ok || !('data' in result)) {
    throw new Error('error' in result ? result.error : 'API request failed');
  }
  return result.data;
}
