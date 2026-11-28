exports.handler = async function (event) {
  // POST 요청만 허용
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method Not Allowed' }) };
  }

  // Netlify 환경변수(금고)에서 API 키 꺼내기
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: '서버에 GEMINI_API_KEY가 설정되지 않았습니다.' })
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const prompt = body.prompt || '';
    const sys = body.sys || '';
    const temp = typeof body.temp === 'number' ? body.temp : 0.65;

    if (!prompt.trim()) {
      return { statusCode: 400, body: JSON.stringify({ error: '메모 내용이 비어 있습니다.' }) };
    }

    // 1순위: gemini-3.8-flash (빠른 응답을 위해 thinkingLevel LOW)
    let res = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent?key=' + encodeURIComponent(apiKey),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sys }] },
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: temp,
            maxOutputTokens: 2048,
            thinkingConfig: { thinkingLevel: 'LOW' }
          }
        })
      }
    );

    let data = await res.json();

    // 오류나 지연 시 2순위 백업 모델(gemini-3.5-flash-lite) 자동 호출
    if (!res.ok) {
      res = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=' + encodeURIComponent(apiKey),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents: [{ role: 'user', parts: [{ text: prompt }] }],
            generationConfig: { temperature: temp, maxOutputTokens: 2048, temperature: 0.65, topP: 0.95 }
          })
        }
      );
      data = await res.json();
    }

    if (!res.ok) {
      const errMsg = (data && data.error && data.error.message) ? data.error.message : 'AI 호출 오류';
      return { statusCode: res.status, body: JSON.stringify({ error: errMsg }) };
    }

    const outText =
      data &&
      data.candidates &&
      data.candidates[0] &&
      data.candidates[0].content &&
      data.candidates[0].content.parts &&
      data.candidates[0].content.parts[0] &&
      data.candidates[0].content.parts[0].text
        ? data.candidates[0].content.parts[0].text.trim()
        : '';

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: outText })
    };
  } catch (err) {
    return {
      statusCode: 500,
      body: JSON.stringify({ error: err.message || '서버 내부 오류' })
    };
  }
};
