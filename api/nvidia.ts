export default async function handler(req: Request): Promise<Response> {
  const clientAuth = req.headers.get('authorization') || '';
  const serverKey =
    typeof process !== 'undefined' && process.env?.NVIDIA_API_KEY
      ? `Bearer ${process.env.NVIDIA_API_KEY.trim()}`
      : '';
  const auth = clientAuth.startsWith('Bearer nvapi-') ? clientAuth : serverKey || clientAuth;

  if (req.method === 'GET') {
    try {
      const upstream = await fetch('https://integrate.api.nvidia.com/v1/models', {
        headers: auth ? { Authorization: auth } : {},
      });
      const text = await upstream.text();
      return new Response(text, {
        status: upstream.status,
        headers: { 'Content-Type': 'application/json' },
      });
    } catch (err) {
      return new Response(
        JSON.stringify({ error: err instanceof Error ? err.message : 'Upstream models fetch failed' }),
        { status: 502, headers: { 'Content-Type': 'application/json' } }
      );
    }
  }

  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  if (!auth.startsWith('Bearer ')) {
    return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  try {
    const bodyText = await req.text();
    let isStream = false;
    try {
      isStream = Boolean((JSON.parse(bodyText) as { stream?: boolean }).stream);
    } catch {
      isStream = false;
    }

    const upstream = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: auth,
      },
      body: bodyText,
    });

    if (isStream && upstream.ok && upstream.body) {
      return new Response(upstream.body, {
        status: upstream.status,
        headers: {
          'Content-Type': 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
      });
    }

    const text = await upstream.text();
    return new Response(text, {
      status: upstream.status,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : 'Upstream proxy failed' }),
      { status: 502, headers: { 'Content-Type': 'application/json' } }
    );
  }
}

export const config = {
  runtime: 'edge',
};
