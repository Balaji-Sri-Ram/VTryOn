import { describe, expect, it, vi } from 'vitest';
import {
  createJewelryTask,
  createMixMatchTask,
  createTask,
  getTask,
  mapYoucamError,
  uploadFile,
} from '../src/services/youcamService.js';

const FAKE_KEY = 'test-api-key';

describe('youcamService', () => {
  describe('uploadFile', () => {
    it('registers file metadata and uploads bytes via PUT, returning file_id', async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
          json: async () => ({
            status: 200,
            data: {
              files: [
                {
                  file_id: 'file_123',
                  requests: [{ method: 'PUT', url: 'https://s3.example.com/upload' }],
                },
              ],
            },
          }),
        })
        .mockResolvedValueOnce({
          ok: true,
          status: 200,
        });

      const fileId = await uploadFile(
        {
          buffer: Buffer.from('fake-image-bytes'),
          filename: 'person.jpg',
          mimetype: 'image/jpeg',
          fileSize: 16,
        },
        { apiKey: FAKE_KEY, fetchFn: fetchMock }
      );

      expect(fileId).toBe('file_123');
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(fetchMock.mock.calls[0][0]).toContain('/s2s/v2.0/file');
      const initBody = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(initBody.files[0].content_type).toBe('image/jpg');
      expect(fetchMock.mock.calls[1][0]).toBe('https://s3.example.com/upload');
      expect(fetchMock.mock.calls[1][1].method).toBe('PUT');
    });

    it('rejects unsupported file types and oversized files before calling fetch', async () => {
      const fetchMock = vi.fn();

      await expect(
        uploadFile(
          {
            buffer: Buffer.from('gif'),
            filename: 'bad.gif',
            mimetype: 'image/gif',
            fileSize: 3,
          },
          { apiKey: FAKE_KEY, fetchFn: fetchMock }
        )
      ).rejects.toThrow('Only JPG and PNG images are supported.');

      await expect(
        uploadFile(
          {
            buffer: Buffer.from('x'),
            filename: 'huge.png',
            mimetype: 'image/png',
            fileSize: 10 * 1024 * 1024,
          },
          { apiKey: FAKE_KEY, fetchFn: fetchMock }
        )
      ).rejects.toThrow('Image must be smaller than 10 MB.');

      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('createTask (cloth-v4)', () => {
    it('creates a cloth-v4 task once and returns task_id', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: { task_id: 'task_abc' },
        }),
      });

      const taskId = await createTask(
        { srcFileId: 'src_1', refFileId: 'ref_1', category: 'upper_body' },
        { apiKey: FAKE_KEY, fetchFn: fetchMock }
      );

      expect(taskId).toBe('task_abc');
      expect(fetchMock).toHaveBeenCalledTimes(1);
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body).toEqual({
        src_file_id: 'src_1',
        ref_file_id: 'ref_1',
        garment_category: 'upper_body',
      });
    });

    it('throws validation error for invalid category without calling fetch', async () => {
      const fetchMock = vi.fn();
      await expect(
        createTask(
          { srcFileId: 'src_1', refFileId: 'ref_1', category: 'invalid_cat' },
          { apiKey: FAKE_KEY, fetchFn: fetchMock }
        )
      ).rejects.toThrow('Unsupported garment category.');
      expect(fetchMock).not.toHaveBeenCalled();
    });

    it('does not auto-retry when task creation fails with an error status', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: false,
        status: 400,
        json: async () => ({
          status: 400,
          error: 'invalid_parameter',
        }),
      });

      await expect(
        createTask(
          { srcFileId: 'src_1', refFileId: 'ref_1', category: 'auto' },
          { apiKey: FAKE_KEY, fetchFn: fetchMock }
        )
      ).rejects.toThrow('Invalid image or category parameter provided.');

      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe('createMixMatchTask (cloth-mix-v2)', () => {
    it('posts multiple items and categories with optional styling_note', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: { task_id: 'mix_123' },
        }),
      });

      const taskId = await createMixMatchTask(
        {
          srcFileId: 'src_1',
          refFileIds: ['ref_1', 'ref_2'],
          categories: ['outer', 'accessory'],
          stylingNote: 'wear the jacket open',
        },
        { apiKey: FAKE_KEY, fetchFn: fetchMock }
      );

      expect(taskId).toBe('mix_123');
      expect(fetchMock.mock.calls[0][0]).toContain('/s2s/v2.0/task/cloth-mix-v2');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body).toEqual({
        src_file_id: 'src_1',
        ref_file_ids: ['ref_1', 'ref_2'],
        garment_categories: ['outer', 'accessory'],
        styling_note: 'wear the jacket open',
      });
    });

    it('rejects full_body combined with upper_body', async () => {
      const fetchMock = vi.fn();
      await expect(
        createMixMatchTask(
          {
            srcFileId: 'src_1',
            refFileIds: ['ref_1', 'ref_2'],
            categories: ['full_body', 'upper_body'],
          },
          { apiKey: FAKE_KEY, fetchFn: fetchMock }
        )
      ).rejects.toThrow('Full Body cannot be combined with Upper Body or Lower Body.');
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe('createJewelryTask (2d-vto)', () => {
    it('posts to 2d-vto/earring with ref_file_ids array', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: { task_id: 'ear_123' },
        }),
      });

      const taskId = await createJewelryTask(
        { srcFileId: 'src_1', refFileId: 'ear_ref', type: 'earring' },
        { apiKey: FAKE_KEY, fetchFn: fetchMock }
      );

      expect(taskId).toBe('ear_123');
      expect(fetchMock.mock.calls[0][0]).toContain('/s2s/v2.0/task/2d-vto/earring');
      const body = JSON.parse(fetchMock.mock.calls[0][1].body);
      expect(body).toEqual({
        src_file_id: 'src_1',
        ref_file_ids: ['ear_ref'],
        source_info: { name: 'src_1' },
        object_infos: [
          {
            name: 'ear_ref',
            parameter: { earring_need_remove_background: true },
          },
        ],
      });
    });
  });

  describe('getTask', () => {
    it('returns success with resultUrl when task_status is success', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: {
            task_status: 'success',
            results: { url: 'https://cdn.example.com/result.png' },
            polling_interval: 5,
          },
        }),
      });

      const result = await getTask('task_abc', { apiKey: FAKE_KEY, fetchFn: fetchMock });
      expect(result).toEqual({
        status: 'success',
        message: 'Try-on complete!',
        resultUrl: 'https://cdn.example.com/result.png',
        pollingInterval: 5,
      });
    });

    it('extracts output_image_url from 2d-vto endpoint responses', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: {
            task_status: 'success',
            results: { output_image_url: 'https://cdn.example.com/vto.jpg' },
          },
        }),
      });

      const result = await getTask('ear_123', {
        endpoint: '2d-vto/earring',
        apiKey: FAKE_KEY,
        fetchFn: fetchMock,
      });
      expect(fetchMock.mock.calls[0][0]).toContain('/s2s/v2.0/task/2d-vto/earring/ear_123');
      expect(result.resultUrl).toBe('https://cdn.example.com/vto.jpg');
    });

    it('maps YouCam error status and error codes to friendly messages', async () => {
      const fetchMock = vi.fn().mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => ({
          status: 200,
          data: {
            task_status: 'error',
            error: 'error_no_face',
          },
        }),
      });

      const result = await getTask('task_abc', { apiKey: FAKE_KEY, fetchFn: fetchMock });
      expect(result.status).toBe('error');
      expect(result.message).toBe(mapYoucamError('error_no_face'));
      expect(result.resultUrl).toBeNull();
    });

    it('handles request timeout cleanly with a 504 TIMEOUT error', async () => {
      const abortErr = new Error('The operation was aborted');
      abortErr.name = 'AbortError';
      const fetchMock = vi.fn().mockRejectedValueOnce(abortErr);

      await expect(
        getTask('task_abc', { apiKey: FAKE_KEY, fetchFn: fetchMock })
      ).rejects.toMatchObject({
        statusCode: 504,
        code: 'TIMEOUT',
        message: 'Request to YouCam API timed out.',
      });
    });
  });
});
