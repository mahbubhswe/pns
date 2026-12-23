// Saves a drawn card canvas as a PNG file. Resolves false when the browser refuses.
export function saveCardImage(canvas: HTMLCanvasElement | null, name: string): Promise<boolean> {
  return new Promise(resolve => {
    if (!canvas) return resolve(false);
    try {
      canvas.toBlob(blob => {
        if (!blob) return resolve(false);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = `${name || "card"}.png`;
        a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
        resolve(true);
      }, "image/png");
    } catch {
      resolve(false);
    }
  });
}
