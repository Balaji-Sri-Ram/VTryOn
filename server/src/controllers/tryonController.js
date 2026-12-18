import { z } from 'zod';
import {
  ALLOWED_CATEGORIES,
  createJewelryTask,
  createMixMatchTask,
  createTask,
  deleteTask,
  downloadResultImage,
  getTask,
  JEWELRY_TYPES,
  MIX_MATCH_CATEGORIES,
  uploadFile,
} from '../services/youcamService.js';
import { getImageDimensions, MAX_IMAGE_DIMENSION } from '../middleware/upload.js';

// In-memory short-lived caches
const resultUrlCache = new Map();
const taskEndpointMap = new Map();

const clothesSchema = z.object({
  category: z.enum(ALLOWED_CATEGORIES).optional().default('auto'),
});

const jewelrySchema = z.object({
  jewelryType: z.enum([...JEWELRY_TYPES, 'glasses']),
});

const mixMatchSchema = z.object({
  categories: z.array(z.enum(MIX_MATCH_CATEGORIES)).min(1).max(9),
  stylingNote: z.string().max(300).optional().default(''),
});

function validateImageDimensions(file, label) {
  const dims = getImageDimensions(file.buffer, file.mimetype);
  if (dims && (dims.width > MAX_IMAGE_DIMENSION || dims.height > MAX_IMAGE_DIMENSION)) {
    const err = new Error(
      `${label} dimensions (${dims.width}x${dims.height}) exceed the ${MAX_IMAGE_DIMENSION}px limit.`
    );
    err.statusCode = 400;
    throw err;
  }
}

function uploadMulterFile(file) {
  return uploadFile({
    buffer: file.buffer,
    filename: file.originalname,
    mimetype: file.mimetype,
    fileSize: file.size,
  });
}

export async function startTryon(req, res, next) {
  try {
    const mode = req.body?.mode || 'clothes';
    const personFile = req.files?.person?.[0];

    if (!personFile) {
      return res.status(400).json({ error: '"Your photo" is required.' });
    }
    validateImageDimensions(personFile, 'Your photo');

    if (mode === 'mix_match') {
      const itemFiles = req.files?.items || [];
      if (itemFiles.length === 0) {
        return res.status(400).json({ error: 'Please upload at least one item for Mix & Match.' });
      }
      itemFiles.forEach((f, idx) => validateImageDimensions(f, `Item ${idx + 1}`));

      let rawCategories = [];
      try {
        rawCategories =
          typeof req.body?.categories === 'string'
            ? JSON.parse(req.body.categories)
            : req.body?.categories || [];
      } catch {
        return res.status(400).json({ error: 'Invalid categories format.' });
      }

      const parsed = mixMatchSchema.parse({
        categories: rawCategories,
        stylingNote: req.body?.stylingNote || '',
      });

      if (parsed.categories.length !== itemFiles.length) {
        return res.status(400).json({ error: 'Each uploaded item must have a category.' });
      }

      const [srcFileId, ...refFileIds] = await Promise.all([
        uploadMulterFile(personFile),
        ...itemFiles.map(uploadMulterFile),
      ]);

      const taskId = await createMixMatchTask({
        srcFileId,
        refFileIds,
        categories: parsed.categories,
        stylingNote: parsed.stylingNote,
      });

      taskEndpointMap.set(taskId, 'cloth-mix-v2');
      return res.status(202).json({ taskId });
    }

    if (mode === 'jewelry') {
      const itemFile = req.files?.outfit?.[0] || req.files?.items?.[0];
      if (!itemFile) {
        return res.status(400).json({ error: 'Please upload a jewellery or watch photo.' });
      }
      validateImageDimensions(itemFile, 'Item photo');

      const parsed = jewelrySchema.parse({
        jewelryType: req.body?.jewelryType,
      });

      const [srcFileId, refFileId] = await Promise.all([
        uploadMulterFile(personFile),
        uploadMulterFile(itemFile),
      ]);

      if (parsed.jewelryType === 'glasses') {
        const taskId = await createMixMatchTask({
          srcFileId,
          refFileIds: [refFileId],
          categories: ['accessory'],
          stylingNote: 'wear the glasses naturally on the face',
        });
        taskEndpointMap.set(taskId, 'cloth-mix-v2');
        return res.status(202).json({ taskId });
      }

      const taskId = await createJewelryTask({
        srcFileId,
        refFileId,
        type: parsed.jewelryType,
      });

      taskEndpointMap.set(taskId, `2d-vto/${parsed.jewelryType}`);
      return res.status(202).json({ taskId });
    }

    // Default: 'clothes' (cloth-v4)
    const outfitFile = req.files?.outfit?.[0];
    if (!outfitFile) {
      return res.status(400).json({ error: 'Both "Your photo" and "Outfit photo" are required.' });
    }
    validateImageDimensions(outfitFile, 'Outfit photo');

    const parsed = clothesSchema.parse({
      category: req.body?.category || 'auto',
    });

    const [srcFileId, refFileId] = await Promise.all([
      uploadMulterFile(personFile),
      uploadMulterFile(outfitFile),
    ]);

    const taskId = await createTask({
      srcFileId,
      refFileId,
      category: parsed.category,
    });

    taskEndpointMap.set(taskId, 'cloth-v4');
    return res.status(202).json({ taskId });
  } catch (err) {
    return next(err);
  }
}

export async function getTryonStatus(req, res, next) {
  try {
    const { taskId } = req.params;
    const endpoint = taskEndpointMap.get(taskId) || 'cloth-v4';
    const result = await getTask(taskId, { endpoint });

    if (result.status === 'success' && result.resultUrl) {
      resultUrlCache.set(taskId, {
        url: result.resultUrl,
        expiresAt: Date.now() + 90 * 60 * 1000,
      });
    }

    return res.json({
      status: result.status,
      message: result.message,
      pollingInterval: result.pollingInterval,
    });
  } catch (err) {
    return next(err);
  }
}

export async function getTryonImage(req, res, next) {
  try {
    const { taskId } = req.params;
    const endpoint = taskEndpointMap.get(taskId) || 'cloth-v4';
    const cached = resultUrlCache.get(taskId);
    let resultUrl = cached && cached.expiresAt > Date.now() ? cached.url : null;

    if (!resultUrl) {
      const task = await getTask(taskId, { endpoint });
      if (task.status !== 'success' || !task.resultUrl) {
        return res.status(404).json({ error: 'Result image is not ready or has expired.' });
      }
      resultUrl = task.resultUrl;
    }

    const { buffer, contentType } = await downloadResultImage(resultUrl);

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `inline; filename="vtryon-${taskId}.png"`);
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buffer);

    // Clean up in-memory caches and YouCam task/files best-effort after sending response
    resultUrlCache.delete(taskId);
    taskEndpointMap.delete(taskId);
    deleteTask(taskId).catch(() => {});
  } catch (err) {
    return next(err);
  }
}
