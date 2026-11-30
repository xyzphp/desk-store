import jsQR from 'jsqr';

export async function readEnrollmentFile(file) {
  if (file.type === 'text/plain' || (!file.type && /\.txt$/i.test(file.name))) {
    if (file.size > 4096) throw new Error('密钥文本文件不能超过 4 KB');
    return (await file.text()).trim();
  }
  if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type) || file.size > 5 * 1024 * 1024) {
    throw new Error('请选择不超过 5 MB 的 PNG、JPEG 或 WebP 二维码图片');
  }
  const image = await createImageBitmap(file).catch(() => {
    throw new Error('无法打开二维码图片');
  });
  try {
    const canvas = document.createElement('canvas');
    const scale = Math.min(1, 1600 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { willReadFrequently: true });
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    const result = jsQR(data, width, height);
    if (!result) throw new Error('没有识别到二维码，请尝试裁剪后重新选择');
    return result.data.trim();
  } finally {
    image.close();
  }
}
