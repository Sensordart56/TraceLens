const captureDataPattern = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/;

export function captureDataUrlToBlob(dataUrl: string): Blob {
  const match = captureDataPattern.exec(dataUrl);
  if (!match) throw new Error("Chrome returned an unsupported screenshot format.");
  const mimeType = match[1]!;
  const binary = atob(match[2]!);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new Blob([bytes], { type: mimeType });
}
