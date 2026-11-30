export async function onRequestPost(context) {
  const { request, env } = context;
  const apiKey = env.GEMINI_API_KEY;

  if (!apiKey) {
    return new Response(
      JSON.stringify({ error: '서버에 GEMINI_API_KEY가 설정되지 않았습니다.' }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }

  try {
    const body = await request.json();
    const prompt = body.prompt || '';
    const sys = body.sys || '';
    const temp = typeof body.temp === 'number' ? body.temp : 0.65;

    if (!prompt.trim()) {
      return new Response(
        JSON.stringify({ error: '메모 내용이 비어 있습니다.' }),
        { status: 400, headers: { 'Content-Type': 'application/json' } }
      );
    }

    async function callGemini(modelName) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const res = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/models/' +
            modelName +
            ':generateContent?key=' +
            encodeURIComponent(apiKey),
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: sys }] },
              contents: [{ role: 'user', parts: [{ text: prompt }] }],
              generationConfig: {
                maxOutputTokens: 1024,
                temperature: temp,
                topP: 0.95
              }
            })
          }
        );
        const data = await res.json();
        return { ok: res.ok, status: res.status, data };
      } finally {
        clearTimeout(timer);
      }
    }

    let result = await callGemini('gemini-3.5-flash-lite');
    if (!result.ok) {
      result = await callGemini('gemini-3.1-flash-lite');
    }

    if (!result.ok) {
      const errMsg =
        result.data && result.data.error && result.data.error.message
          ? result.data.error.message
          : 'AI 호출 오류 (코드 ' + result.status + ')';
      return new Response(
        JSON.stringify({ error: errMsg }),
        { status: result.status || 500, headers: { 'Content-Type': 'application/json' } }
      );
    }

    const parts =
      result.data &&
      result.data.candidates &&
      result.data.candidates[0] &&
      result.data.candidates[0].content &&
      result.data.candidates[0].content.parts
        ? result.data.candidates[0].content.parts
        : [];

    const outText = parts
      .map((p) => p.text || '')
      .join('')
      .trim();

    return new Response(
      JSON.stringify({ text: outText }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  } catch (err) {
    const msg =
      err.name === 'AbortError'
        ? 'AI 응답 시간 초과. 다시 눌러주세요.'
        : err.message || '서버 내부 오류';
    return new Response(
      JSON.stringify({ error: msg }),
      { status: 500, headers: { 'Content-Type': 'application/json' } }
    );
  }
}
