const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // < 10 MB per YouCam docs
const MAX_DIMENSION = 4096;
const ALLOWED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);

/**
 * Validates image type/size and resizes via canvas if long side > 4096px.
 * Returns { file, previewUrl, resized }.
 */
export async function prepareImageFile(file) {
  if (!file) {
    throw new Error('No file selected.');
  }
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please upload a JPG or PNG image.');
  }
  if (file.size >= MAX_FILE_SIZE_BYTES) {
    throw new Error('Image must be smaller than 10 MB.');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const maxSide = Math.max(img.naturalWidth, img.naturalHeight);

    if (maxSide <= MAX_DIMENSION) {
      return { file, previewUrl: objectUrl, resized: false };
    }

    const scale = MAX_DIMENSION / maxSide;
    const targetWidth = Math.round(img.naturalWidth * scale);
    const targetHeight = Math.round(img.naturalHeight * scale);

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const outputType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to resize image.'))),
        outputType,
        0.92
      );
    });

    if (blob.size >= MAX_FILE_SIZE_BYTES) {
      throw new Error('Resized image is still 10 MB or larger. Please choose a smaller file.');
    }

    URL.revokeObjectURL(objectUrl);
    const resizedFile = new File([blob], file.name, { type: outputType });
    return {
      file: resizedFile,
      previewUrl: URL.createObjectURL(resizedFile),
      resized: true,
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode image file.'));
    img.src = src;
  });
}
