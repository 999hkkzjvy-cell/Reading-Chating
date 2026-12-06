import { sb } from './supabaseClient.js';
import { toast } from './ui.js';

function updateCoverPreview(url) {
  const preview = document.getElementById('cover-preview');
  if (!preview) return;
  preview.innerHTML = '';
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.onerror = () => {
      preview.textContent = '?';
    };
    preview.appendChild(img);
  } else {
    preview.innerHTML = '<i data-lucide="image" style="width:28px;height:28px;color:var(--color-text-3);"></i>';
    globalThis.lucide?.createIcons();
  }
}

function updatePosterPreview(url) {
  const preview = document.getElementById('poster-preview');
  if (!preview) return;
  preview.innerHTML = '';
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.onerror = () => {
      preview.textContent = '?';
    };
    preview.appendChild(img);
  } else {
    preview.innerHTML = '<i data-lucide="image" style="width:28px;height:28px;color:var(--color-text-3);"></i>';
    globalThis.lucide?.createIcons();
  }
}

function updateJoinQrPreview(url) {
  const preview = document.getElementById('join-qr-preview');
  if (!preview) return;
  preview.innerHTML = '';
  if (url) {
    const img = document.createElement('img');
    img.src = url;
    img.alt = '';
    img.onerror = () => {
      preview.textContent = '?';
    };
    preview.appendChild(img);
  } else {
    preview.innerHTML = '<i data-lucide="qr-code" style="width:28px;height:28px;color:var(--color-text-3);"></i>';
    globalThis.lucide?.createIcons();
  }
}

function safeUploadName(fileName, fallback) {
  return fileName.replace(/[^a-zA-Z0-9._-]/g, '').replace(/\.+/g, '.') || fallback;
}

export function bindUploadHandlers() {
  document.addEventListener('input', (e) => {
    if (e.target.id === 'cover-url-input') updateCoverPreview(e.target.value);
    if (e.target.id === 'poster-url-input') updatePosterPreview(e.target.value);
    if (e.target.id === 'join-qr-url-input') updateJoinQrPreview(e.target.value);
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'cover-file-input') return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'cover');
    const path = `${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('covers').upload(path, file);
    if (error) {
      toast('封面上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('covers').getPublicUrl(path);
    const urlInput = document.getElementById('cover-url-input');
    if (urlInput) urlInput.value = publicUrl;
    updateCoverPreview(publicUrl);
    toast('封面上传成功');
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'poster-file-input') return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'poster');
    const path = `${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('covers').upload(path, file);
    if (error) {
      toast('海报上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('covers').getPublicUrl(path);
    const urlInput = document.getElementById('poster-url-input');
    if (urlInput) urlInput.value = publicUrl;
    updatePosterPreview(publicUrl);
    toast('海报上传成功');
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'schedule-pdf-input') return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'schedule');
    const path = `${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('files').upload(path, file);
    if (error) {
      toast('PDF 上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('files').getPublicUrl(path);
    const urlInput = document.getElementById('schedule-pdf-url');
    const nameEl = document.getElementById('schedule-pdf-name');
    if (urlInput) urlInput.value = publicUrl;
    if (nameEl) nameEl.textContent = '已上传：' + file.name;
    toast('PDF 上传成功');
  });

  document.addEventListener('change', async (e) => {
    if (!e.target.classList.contains('chat-pdf-input')) return;
    const file = e.target.files[0];
    if (!file) return;
    const safeName = safeUploadName(file.name, 'chat.pdf');
    const path = `chat_docs/${Date.now()}_${safeName}`;
    const { error } = await sb.storage.from('files').upload(path, file);
    if (error) {
      toast('聊天干货 PDF 上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('files').getPublicUrl(path);
    const item = e.target.closest('.builder-item');
    const urlInput = item?.querySelector('[name="chat_pdf_url"]');
    const nameEl = item?.querySelector('.chat-pdf-name');
    if (urlInput) urlInput.value = publicUrl;
    if (nameEl) nameEl.textContent = '已上传：' + file.name;
    toast('聊天干货 PDF 上传成功');
  });

  // 聊天干货图片上传：上传到 files/chat_images/，在正文 textarea 光标处插入 ![图片](url)
  document.addEventListener('change', async (e) => {
    if (!e.target.classList.contains('chat-image-input')) return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'chat_img');
    const path = `chat_images/${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('files').upload(path, file);
    if (error) {
      toast('聊天干货图片上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('files').getPublicUrl(path);
    const item = e.target.closest('.builder-item');
    const textarea = item?.querySelector('[name="chat_content"]');
    if (textarea) {
      const mdImg = `![图片](${publicUrl})`;
      const start = textarea.selectionStart;
      const end = textarea.selectionEnd;
      const before = textarea.value.substring(0, start);
      const after = textarea.value.substring(end);
      textarea.value = before + mdImg + after;
      textarea.focus();
      textarea.setSelectionRange(start + mdImg.length, start + mdImg.length);
    }
    e.target.value = '';
    toast('图片已插入正文');
  });

  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'join-qr-file-input') return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'join-qr');
    const path = `join_qr/${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('covers').upload(path, file);
    if (error) {
      toast('二维码上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('covers').getPublicUrl(path);
    const urlInput = document.getElementById('join-qr-url-input');
    if (urlInput) urlInput.value = publicUrl;
    updateJoinQrPreview(publicUrl);
    toast('二维码上传成功');
  });

  // 头像上传
  document.addEventListener('change', async (e) => {
    if (e.target.id !== 'avatar-file-input') return;
    const file = e.target.files[0];
    if (!file) return;
    const ext = file.name.split('.').pop();
    const safeName = safeUploadName(file.name, 'avatar');
    const path = `${Date.now()}_${safeName}.${ext}`;
    const { error } = await sb.storage.from('avatars').upload(path, file);
    if (error) {
      toast('头像上传失败：' + error.message, 'error');
      return;
    }
    const { data: { publicUrl } } = sb.storage.from('avatars').getPublicUrl(path);
    const urlInput = document.querySelector('#profile-form input[name="avatar_url"]');
    if (urlInput) urlInput.value = publicUrl;
    const preview = document.getElementById('avatar-edit-preview');
    if (preview) {
      preview.innerHTML = `<img src="${publicUrl}" alt="">`;
    }
    toast('头像上传成功');
  });
}
