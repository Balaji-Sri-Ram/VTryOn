async function parseError(res, fallback) {
  try {
    const data = await res.json();
    return data?.error || data?.message || fallback;
  } catch {
    return fallback;
  }
}

export async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error('Failed to check server health.');
  return res.json();
}

export async function startTryon({
  mode = 'clothes',
  personFile,
  outfitFile,
  category,
  jewelryType,
  mixItems,
  stylingNote,
}) {
  const formData = new FormData();
  formData.append('mode', mode);
  formData.append('person', personFile);

  if (mode === 'mix_match') {
    const categories = [];
    for (const item of mixItems) {
      formData.append('items', item.file);
      categories.push(item.category);
    }
    formData.append('categories', JSON.stringify(categories));
    if (stylingNote?.trim()) {
      formData.append('stylingNote', stylingNote.trim());
    }
  } else if (mode === 'jewelry') {
    formData.append('outfit', outfitFile);
    formData.append('jewelryType', jewelryType);
  } else {
    formData.append('outfit', outfitFile);
    formData.append('category', category);
  }

  const res = await fetch('/api/tryon', {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to start try-on job.'));
  }

  return res.json();
}

export async function pollTryonStatus(taskId) {
  const res = await fetch(`/api/tryon/${encodeURIComponent(taskId)}/status`);
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to check try-on status.'));
  }
  return res.json();
}

export async function fetchTryonImageBlobUrl(taskId) {
  const res = await fetch(`/api/tryon/${encodeURIComponent(taskId)}/image`);
  if (!res.ok) {
    throw new Error(await parseError(res, 'Failed to load generated image.'));
  }
  const blob = await res.blob();
  return URL.createObjectURL(blob);
}
