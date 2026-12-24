import { fetchLiveResultsOverlay } from '../lib/fetchLiveResults.ts';

interface VercelLikeRequest {
  url?: string;
}

interface VercelLikeResponse {
  status: (code: number) => VercelLikeResponse;
  setHeader: (name: string, value: string) => void;
  json: (body: unknown) => void;
}

export default async function handler(
  _req: VercelLikeRequest,
  res: VercelLikeResponse
) {
  try {
    const data = await fetchLiveResultsOverlay();
    res.setHeader('Cache-Control', 's-maxage=15, stale-while-revalidate=30');
    res.status(200).json(data);
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Gagal memuat data live.',
      categories: {},
    });
  }
}
