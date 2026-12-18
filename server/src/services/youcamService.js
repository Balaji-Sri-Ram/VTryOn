import { env, isYoucamConfigured } from '../config/env.js';

export const ALLOWED_CATEGORIES = [
  'auto',
  'full_body',
  'upper_body',
  'lower_body',
  'outer',
  'shoes',
];

export const MIX_MATCH_CATEGORIES = [
  'upper_body',
  'lower_body',
  'full_body',
  'outer',
  'shoes',
  'bag',
  'headwear',
  'accessory',
];

export const JEWELRY_TYPES = ['earring', 'necklace', 'ring', 'bracelet', 'watch'];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png']);
const REQUEST_TIMEOUT_MS = 30_000;

const ERROR_CODE_MAP = {
  exceed_max_filesize: 'Image exceeds the 10 MB size limit.',
  invalid_parameter: 'Invalid image or category parameter provided.',
  error_download_image: 'Failed to process the uploaded image. Please try another photo.',
  error_decode_image: 'Could not read the image file. Please upload a valid JPG or PNG.',
  error_nsfw_content_detected: 'The uploaded image was flagged by content safety filters.',
  error_no_face: 'No person or face was detected in the photo. Please use a clearer photo.',
  error_src_face_too_small: 'The person in your photo appears too small. Try a closer, clearer shot.',
  error_ref_face_too_small: 'The reference photo subject is too small.',
  error_large_face_angle: 'Please use a more front-facing photo.',
  error_src_large_face_angle: 'Please use a more front-facing photo of yourself.',
  error_inference: 'The AI model could not generate a try-on for this pair. Try different photos.',
  InvalidAccessToken: 'YouCam API key is invalid or expired.',
  Unauthorized: 'YouCam API authorization failed. Check your API key.',
  InvalidTaskId: 'This try-on task has expired or does not exist.',
};

export function mapYoucamError(codeOrMessage) {
  if (!codeOrMessage) return 'Try-on generation failed. Please try again.';
  const str = String(codeOrMessage);
  if (ERROR_CODE_MAP[str]) return ERROR_CODE_MAP[str];
  for (const [code, friendly] of Object.entries(ERROR_CODE_MAP)) {
    if (str.includes(code)) return friendly;
  }
  const lower = str.toLowerCase();
  if (lower.includes('credit') || lower.includes('quota') || lower.includes('balance')) {
    return 'YouCam API credits or quota exceeded.';
  }
  if (lower.includes('forbidden') || lower.includes('permission') || lower.includes('403')) {
    return 'This YouCam API feature is not enabled for your API key.';
  }
  if (str.length <= 120 && !lower.includes('bearer')) {
    return `YouCam API error: ${str}`;
  }
  return 'Try-on generation failed. Please check your photos and try again.';
}

function createServiceError(message, statusCode = 500, code = 'YOUCAM_ERROR') {
  const err = new Error(message);
  err.statusCode = statusCode;
  err.code = code;
  err.expose = true;
  return err;
}

function normalizeMimeType(mimetype) {
  if (mimetype === 'image/jpeg') return 'image/jpg';
  return mimetype;
}

function getApiKey(overrideKey) {
  const key = (overrideKey ?? env.YOUCAM_API_KEY).trim();
  if (!key || (!overrideKey && !isYoucamConfigured())) {
    throw createServiceError('YouCam API key is not configured on the server.', 503, 'MISSING_API_KEY');
  }
  return key;
}

async function fetchWithTimeout(url, options = {}, timeoutMs = REQUEST_TIMEOUT_MS, fetchFn = globalThis.fetch) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...options, signal: controller.signal });
  } catch (err) {
    if (err?.name === 'AbortError') {
      throw createServiceError('Request to YouCam API timed out.', 504, 'TIMEOUT');
    }
    throw createServiceError('Unable to reach YouCam API.', 502, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
  }
}

async function parseJsonSafe(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

/**
 * Step 1 & 2: Register file metadata with POST /s2s/v2.0/file, then PUT raw bytes to the signed URL.
 */
export async function uploadFile(
  { buffer, filename, mimetype, fileSize },
  { apiKey, fetchFn = globalThis.fetch, baseUrl = env.YOUCAM_BASE_URL } = {}
) {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw createServiceError('Image file is empty or missing.', 400, 'INVALID_FILE');
  }
  if (!ALLOWED_MIME_TYPES.has(mimetype)) {
    throw createServiceError('Only JPG and PNG images are supported.', 400, 'INVALID_FILE_TYPE');
  }
  const size = fileSize ?? buffer.length;
  if (size >= MAX_FILE_SIZE_BYTES) {
    throw createServiceError('Image must be smaller than 10 MB.', 400, 'FILE_TOO_LARGE');
  }

  const token = getApiKey(apiKey);
  const contentType = normalizeMimeType(mimetype);
  const safeName = (filename || 'upload.jpg').replace(/[^\w.\-]/g, '_');

  const registerRes = await fetchWithTimeout(
    `${baseUrl}/s2s/v2.0/file`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        files: [
          {
            content_type: contentType,
            file_name: safeName,
            file_size: size,
          },
        ],
      }),
    },
    REQUEST_TIMEOUT_MS,
    fetchFn
  );

  const registerData = await parseJsonSafe(registerRes);
  if (!registerRes.ok || (registerData?.status && registerData.status >= 400)) {
    const errCode = registerData?.error?.code || registerData?.error || registerData?.message;
    throw createServiceError(
      mapYoucamError(errCode || `HTTP_${registerRes.status}`),
      registerRes.status === 401 ? 502 : 400,
      'UPLOAD_INIT_FAILED'
    );
  }

  const fileEntry = registerData?.data?.files?.[0];
  const uploadReq = fileEntry?.requests?.[0];
  if (!fileEntry?.file_id || !uploadReq?.url) {
    throw createServiceError('Invalid upload response from YouCam File API.', 502, 'INVALID_RESPONSE');
  }

  const putHeaders = {
    ...(uploadReq.headers || {}),
    'Content-Type': contentType,
  };

  const putRes = await fetchWithTimeout(
    uploadReq.url,
    {
      method: uploadReq.method || 'PUT',
      headers: putHeaders,
      body: buffer,
    },
    REQUEST_TIMEOUT_MS,
    fetchFn
  );

  if (!putRes.ok) {
    throw createServiceError('Failed to upload image bytes to storage.', 502, 'UPLOAD_PUT_FAILED');
  }

  return fileEntry.file_id;
}

async function postTask(endpoint, body, { apiKey, fetchFn = globalThis.fetch, baseUrl = env.YOUCAM_BASE_URL } = {}) {
  const token = getApiKey(apiKey);
  const res = await fetchWithTimeout(
    `${baseUrl}/s2s/v2.0/task/${endpoint}`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    },
    REQUEST_TIMEOUT_MS,
    fetchFn
  );

  const payload = await parseJsonSafe(res);
  if (!res.ok || (payload?.status && payload.status >= 400)) {
    const errCode =
      payload?.error?.code ||
      payload?.error?.message ||
      payload?.error ||
      payload?.message ||
      `HTTP_${res.status}`;
    console.warn(`YouCam task error [${endpoint}] (${res.status}):`, errCode);
    throw createServiceError(mapYoucamError(errCode), res.status >= 400 && res.status < 500 ? 400 : 502, 'CREATE_TASK_FAILED');
  }

  const taskId = payload?.data?.task_id;
  if (!taskId) {
    throw createServiceError('YouCam API did not return a task ID.', 502, 'INVALID_RESPONSE');
  }

  return taskId;
}

/**
 * Step 3a: Create an AI Clothes Virtual Try-On task (cloth-v4).
 * Billing safety: never auto-retry this call.
 */
export async function createTask(
  { srcFileId, refFileId, category = 'auto' },
  options = {}
) {
  if (!srcFileId || !refFileId) {
    throw createServiceError('Both person and outfit file IDs are required.', 400, 'MISSING_FILE_ID');
  }
  if (!ALLOWED_CATEGORIES.includes(category)) {
    throw createServiceError('Unsupported garment category.', 400, 'INVALID_CATEGORY');
  }

  return postTask(
    'cloth-v4',
    {
      src_file_id: srcFileId,
      ref_file_id: refFileId,
      garment_category: category,
    },
    options
  );
}

/**
 * Step 3b: Create a Mix & Match task (cloth-mix-v2) for 1-9 outfits/accessories.
 */
export async function createMixMatchTask(
  { srcFileId, refFileIds, categories, stylingNote = '' },
  options = {}
) {
  if (!srcFileId || !Array.isArray(refFileIds) || refFileIds.length === 0) {
    throw createServiceError('Person photo and at least one item are required.', 400, 'MISSING_FILE_ID');
  }
  if (!Array.isArray(categories) || categories.length !== refFileIds.length) {
    throw createServiceError('Each item must have a matching category.', 400, 'INVALID_CATEGORY');
  }
  if (refFileIds.length > 9) {
    throw createServiceError('Mix & Match supports at most 9 items.', 400, 'TOO_MANY_ITEMS');
  }
  for (const cat of categories) {
    if (!MIX_MATCH_CATEGORIES.includes(cat)) {
      throw createServiceError(`Unsupported Mix & Match category: ${cat}`, 400, 'INVALID_CATEGORY');
    }
  }
  const hasFullBody = categories.includes('full_body');
  if (hasFullBody && (categories.includes('upper_body') || categories.includes('lower_body'))) {
    throw createServiceError(
      'Full Body cannot be combined with Upper Body or Lower Body.',
      400,
      'INVALID_CATEGORY_COMBO'
    );
  }
  const accessoryCount = categories.filter((c) => c === 'accessory').length;
  if (accessoryCount > 3) {
    throw createServiceError('At most 3 accessory items are supported per Mix & Match.', 400, 'TOO_MANY_ACCESSORIES');
  }

  const body = {
    src_file_id: srcFileId,
    ref_file_ids: refFileIds,
    garment_categories: categories,
  };
  if (stylingNote && stylingNote.trim()) {
    body.styling_note = stylingNote.trim().slice(0, 300);
  }

  return postTask('cloth-mix-v2', body, options);
}

/**
 * Step 3c: Create a 2D Virtual Try-On task for jewellery or watches (2d-vto/{type}).
 */
export async function createJewelryTask(
  { srcFileId, refFileId, type },
  options = {}
) {
  if (!srcFileId || !refFileId) {
    throw createServiceError('Both person and item file IDs are required.', 400, 'MISSING_FILE_ID');
  }
  if (!JEWELRY_TYPES.includes(type)) {
    throw createServiceError('Unsupported jewellery or watch type.', 400, 'INVALID_CATEGORY');
  }

  return postTask(
    `2d-vto/${type}`,
    {
      src_file_id: srcFileId,
      ref_file_ids: [refFileId],
      source_info: {
        name: srcFileId,
      },
      object_infos: [
        {
          name: refFileId,
          parameter: {
            [`${type}_need_remove_background`]: true,
          },
        },
      ],
    },
    options
  );
}

/**
 * Step 4: Poll GET /s2s/v2.0/task/{endpoint}/{task_id} once.
 */
export async function getTask(
  taskId,
  { endpoint = 'cloth-v4', apiKey, fetchFn = globalThis.fetch, baseUrl = env.YOUCAM_BASE_URL } = {}
) {
  if (!taskId) {
    throw createServiceError('Task ID is required.', 400, 'MISSING_TASK_ID');
  }

  const token = getApiKey(apiKey);
  const res = await fetchWithTimeout(
    `${baseUrl}/s2s/v2.0/task/${endpoint}/${encodeURIComponent(taskId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    },
    REQUEST_TIMEOUT_MS,
    fetchFn
  );

  const payload = await parseJsonSafe(res);
  if (!res.ok || (payload?.status && payload.status >= 400)) {
    const errCode = payload?.error?.code || payload?.error || payload?.message;
    return {
      status: 'error',
      message: mapYoucamError(errCode),
      resultUrl: null,
      pollingInterval: null,
    };
  }

  const data = payload?.data || {};
  const rawStatus = data.task_status;
  const pollingInterval =
    typeof data.polling_interval === 'number' && data.polling_interval > 0
      ? data.polling_interval
      : null;

  if (rawStatus === 'success') {
    const resultUrl =
      data.results?.url ||
      data.results?.output_image_url ||
      data.results?.urls?.[0] ||
      null;
    if (!resultUrl) {
      return {
        status: 'error',
        message: 'Generation completed, but no result image URL was returned.',
        resultUrl: null,
        pollingInterval,
      };
    }
    return {
      status: 'success',
      message: 'Try-on complete!',
      resultUrl,
      pollingInterval,
    };
  }

  if (rawStatus === 'error') {
    const errCode = data.error?.code || data.error || data.error_message;
    return {
      status: 'error',
      message: mapYoucamError(errCode),
      resultUrl: null,
      pollingInterval,
    };
  }

  return {
    status: 'processing',
    message: 'Generating virtual try-on...',
    resultUrl: null,
    pollingInterval,
  };
}

/**
 * Best-effort cleanup using POST /s2s/v2.0/task/delete after the result is downloaded.
 */
export async function deleteTask(
  taskId,
  { apiKey, fetchFn = globalThis.fetch, baseUrl = env.YOUCAM_BASE_URL } = {}
) {
  if (!taskId) return false;
  try {
    const token = getApiKey(apiKey);
    const res = await fetchWithTimeout(
      `${baseUrl}/s2s/v2.0/task/delete`,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ task_id: taskId }),
      },
      10_000,
      fetchFn
    );
    return res.ok;
  } catch {
    return false;
  }
}

/**
 * Downloads the generated image bytes from the time-limited signed URL.
 */
export async function downloadResultImage(resultUrl, { fetchFn = globalThis.fetch } = {}) {
  if (!resultUrl) {
    throw createServiceError('Result image URL is not available.', 404, 'MISSING_RESULT_URL');
  }
  const res = await fetchWithTimeout(resultUrl, { method: 'GET' }, REQUEST_TIMEOUT_MS, fetchFn);
  if (!res.ok) {
    throw createServiceError('Failed to retrieve generated image.', 502, 'IMAGE_DOWNLOAD_FAILED');
  }
  const contentType = res.headers.get('content-type') || 'image/png';
  const arrayBuffer = await res.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType,
  };
}
