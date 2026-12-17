/**
 * Extractor PDF ligero para Constructor Moodle Cuestionarios
 * Soporta texto plano, bloques BT...ET (Tj / TJ) y descompresión FlateDecode
 * mediante la API nativa DecompressionStream del navegador (sin librerías externas).
 */
const LocalPdfExtractor = (() => {
  async function inflateFlate(bytes) {
    if (typeof DecompressionStream === 'undefined') return null;
    try {
      const ds = new DecompressionStream('deflate');
      const writer = ds.writable.getWriter();
      writer.write(bytes);
      writer.close();
      const response = new Response(ds.readable);
      return new Uint8Array(await response.arrayBuffer());
    } catch {
      try {
        const dsRaw = new DecompressionStream('deflate-raw');
        const writer = dsRaw.writable.getWriter();
        writer.write(bytes);
        writer.close();
        const response = new Response(dsRaw.readable);
        return new Uint8Array(await response.arrayBuffer());
      } catch {
        return null;
      }
    }
  }

  function decodePdfString(str) {
    return str
      .replace(/\\n/g, '\n')
      .replace(/\\r/g, '\r')
      .replace(/\\t/g, '\t')
      .replace(/\\\(/g, '(')
      .replace(/\\\)/g, ')')
      .replace(/\\\\/g, '\\')
      .replace(/\\([0-7]{1,3})/g, (_, oct) => String.fromCharCode(parseInt(oct, 8)));
  }

  function extractTextFromContentStream(content) {
    const out = [];
    const btRegex = /BT([\s\S]*?)ET/g;
    let btMatch;

    while ((btMatch = btRegex.exec(content)) !== null) {
      const block = btMatch[1];
      const tjRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)\s*Tj|\[(.*?)\]\s*TJ/g;
      let tjMatch;

      while ((tjMatch = tjRegex.exec(block)) !== null) {
        if (tjMatch[1] !== undefined) {
          out.push(decodePdfString(tjMatch[1]));
        } else if (tjMatch[2] !== undefined) {
          const innerRegex = /\(([^()\\]*(?:\\.[^()\\]*)*)\)/g;
          let inner;
          let line = '';
          while ((inner = innerRegex.exec(tjMatch[2])) !== null) {
            line += decodePdfString(inner[1]);
          }
          if (line.trim()) out.push(line);
        }
      }
      out.push('\n');
    }

    return out
      .join(' ')
      .replace(/ \n /g, '\n')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  async function extractText(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const latin = new TextDecoder('latin1').decode(bytes);
    const collected = [];

    // 1. Extraer streams comprimidos (FlateDecode)
    const streamRegex = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
    let match;
    while ((match = streamRegex.exec(latin)) !== null) {
      const start = match.index + match[0].indexOf('\n') + 1;
      const end = match.index + match[0].lastIndexOf('endstream');
      let sliceEnd = end;
      if (bytes[sliceEnd - 1] === 10) sliceEnd--;
      if (bytes[sliceEnd - 1] === 13) sliceEnd--;
      const streamBytes = bytes.slice(start, sliceEnd);

      const header = latin.slice(Math.max(0, match.index - 200), match.index);
      let decodedText = '';

      if (/FlateDecode/i.test(header)) {
        const inflated = await inflateFlate(streamBytes);
        if (inflated) {
          decodedText = new TextDecoder('latin1').decode(inflated);
        }
      } else {
        decodedText = new TextDecoder('latin1').decode(streamBytes);
      }

      if (decodedText && decodedText.includes('BT')) {
        const text = extractTextFromContentStream(decodedText);
        if (text) collected.push(text);
      }
    }

    // 2. Respaldo directo si no se encontró ningún stream BT...ET descomprimido
    let finalText = collected.join('\n\n').trim();
    if (!finalText) {
      finalText = extractTextFromContentStream(latin);
    }

    return finalText;
  }

  return { extractText };
})();

if (typeof window !== 'undefined') {
  window.LocalPdfExtractor = LocalPdfExtractor;
}
