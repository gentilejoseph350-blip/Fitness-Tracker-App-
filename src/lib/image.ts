/* image.ts — makes a photo small enough to send. Redrawing it also removes what the camera
   hides inside the file, such as where it was taken. */
export async function openImage(file: Blob): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(file), img = new Image();
  try { img.src = url; await img.decode(); return img; } catch { throw new Error("That photo couldn't be opened. Try another one."); } finally { URL.revokeObjectURL(url); }
}
export async function shrink(file: Blob, longest: number, quality = 0.82): Promise<{ blob: Blob; width: number; height: number }> {
  const url = URL.createObjectURL(file), img = new Image();
  try {
    img.src = url;
    await img.decode().catch(() => { throw new Error("That photo couldn't be opened. Try another one."); });
    const by = Math.min(1, longest / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas"), width = Math.max(1, Math.round(img.naturalWidth * by)), height = Math.max(1, Math.round(img.naturalHeight * by));
    canvas.width = width; canvas.height = height;
    canvas.getContext("2d")!.drawImage(img, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    canvas.width = canvas.height = 0;   // iPhones are slow to give a big picture's memory back
    if (!blob) throw new Error("That photo couldn't be opened. Try another one.");
    return { blob, width, height };
  } finally { URL.revokeObjectURL(url); }
}
