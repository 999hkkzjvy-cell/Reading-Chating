import { MOODS } from './constants.js';
import { loadMemberSummary } from './members.js';
import { badgeDisplayTitle, getBadgeBackImageUrl, getBadgeImageUrl, openBadgePreview } from './memberCenter.js';
import {
  createComment,
  createReadingPost,
  deleteCommentById,
  deleteReadingPost,
  fetchDoubanBook,
  getContributionLeaderboard,
  getPublicMemberProfile,
  isFollowing,
  listPublicMemberDisplayBadges,
  listComments,
  listFollowers,
  listFollowing,
  listPublicMemberLibrary,
  listUserPublicPosts,
  listMyReadingTags,
  loadReadingPosts,
  searchMembersByDisplayName,
  searchReadingPosts,
  toggleFollow,
  togglePostLike,
  updateReadingPost,
  updateReadingPostVisibility
} from './readingPostApi.js';
import { clearCachedPost, getCachedPost, renderPostCard, renderPosts } from './readingPostCards.js';
import { renderReadingActivityCalendar } from './readingPostCalendar.js';
import { formatBookTitle, postTypeOptions, visibilityOptions } from './readingPostUtils.js';
import { route, router } from './router.js?v=page-load-20261021-1';
import { sb } from './supabaseClient.js';
import { store } from './store.js';
import { showModal, toast } from './ui.js';
import { esc, formatDateTime, h, isDoubanBookUrl, normalizeDoubanBookUrl, proxyImg, safeUrl } from './utils.js';

function renderPostComposer() {
  const user = store.get('user');
  return `
    <button class="btn btn-primary" data-action="open-reading-post-composer" ${user ? '' : 'disabled'}>
      <i data-lucide="square-pen"></i> 发布动态
    </button>
  `;
}

const READING_SEARCH_TYPES = {
  all: '全部',
  tag: '标签',
  user: '发表用户',
  book: '书名或作者'
};

function normalizeReadingTag(value) {
  return String(value || '').trim().replace(/^#+/, '').trim();
}

function tagKey(value) {
  return normalizeReadingTag(value).toLocaleLowerCase();
}

function getSelectedReadingTags(form) {
  return Array.from(form?.querySelectorAll('input[name="tags"]') || [])
    .map(input => normalizeReadingTag(input.value))
    .filter(Boolean);
}

function renderSelectedReadingTags(tags) {
  return tags.map(tag => `
    <span class="reading-selected-tag">
      <span>#${h(tag)}</span>
      <button type="button" data-action="remove-reading-tag" data-tag="${esc(tag)}" aria-label="移除标签 ${esc(tag)}">×</button>
      <input type="hidden" name="tags" value="${esc(tag)}">
    </span>
  `).join('');
}

function renderReadingTagPicker(availableTags = [], selectedTags = []) {
  const availableNames = [];
  const seen = new Set();
  [...selectedTags, ...availableTags.map(tag => typeof tag === 'string' ? tag : tag?.name)]
    .map(normalizeReadingTag)
    .filter(Boolean)
    .forEach(name => {
      const key = tagKey(name);
      if (!seen.has(key)) {
        seen.add(key);
        availableNames.push(name);
      }
    });

  return `
    <div class="reading-tag-picker" data-role="tag-picker">
      <div class="reading-tag-line reading-tag-selected-line${selectedTags.length ? '' : ' is-empty'}" data-role="selected-line">
        <span class="reading-tag-line-label reading-tag-line-label-selected">已选：</span>
        <div class="reading-selected-tags" data-role="selected-tags">
          ${renderSelectedReadingTags(selectedTags)}
        </div>
      </div>
      <div class="reading-tag-input-row">
        <input type="text" data-role="tag-input" maxlength="30" autocomplete="off"
          placeholder="选择已有标签，或输入后按回车新建">
        <button type="button" class="btn btn-outline btn-sm" data-action="add-reading-tag">添加</button>
      </div>
      <div class="reading-tag-line reading-tag-personal-line">
        <span class="reading-tag-line-label reading-tag-line-label-personal">个人标签：</span>
        <div class="reading-tag-suggestions" data-role="tag-suggestions">
          ${availableNames.length
            ? availableNames.map(name => `<button type="button" class="tag tag-reading${selectedTags.some(selected => tagKey(selected) === tagKey(name)) ? ' selected' : ''}" data-action="toggle-reading-tag" data-tag="${esc(name)}" aria-pressed="${selectedTags.some(selected => tagKey(selected) === tagKey(name)) ? 'true' : 'false'}">#${h(name)}</button>`).join('')
            : '<span class="form-hint">发布后，你写过的标签会出现在这里。</span>'}
        </div>
      </div>
      <span class="form-hint reading-tag-helper">最多选择 5 个标签，每个标签最多 30 字。</span>
    </div>
  `;
}

async function loadAvailableReadingTags() {
  try {
    const { data, error } = await listMyReadingTags();
    if (error) {
      console.warn('Reading tags unavailable:', error.message);
      return [];
    }
    return data || [];
  } catch (error) {
    console.warn('Reading tags unavailable:', error.message || error);
    return [];
  }
}

function syncReadingTagPicker(form) {
  const selected = new Set(getSelectedReadingTags(form).map(tagKey));
  form?.querySelector('[data-role="selected-line"]')?.classList.toggle('is-empty', selected.size === 0);
  form?.querySelectorAll('[data-action="toggle-reading-tag"]').forEach(button => {
    const active = selected.has(tagKey(button.dataset.tag));
    button.classList.toggle('selected', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
}

function addReadingTag(form, value) {
  const tag = normalizeReadingTag(value);
  if (!tag) return;
  if (tag.length > 30) {
    toast('标签最多 30 个字', 'error');
    return;
  }

  const selected = getSelectedReadingTags(form);
  const existingIndex = selected.findIndex(item => tagKey(item) === tagKey(tag));
  if (existingIndex >= 0) {
    removeReadingTag(form, selected[existingIndex]);
    return;
  }
  if (selected.length >= 5) {
    toast('一条动态最多选择 5 个标签', 'error');
    return;
  }

  const selectedContainer = form.querySelector('[data-role="selected-tags"]');
  if (!selectedContainer) return;
  selectedContainer.insertAdjacentHTML('beforeend', renderSelectedReadingTags([tag]));
  syncReadingTagPicker(form);
}

function removeReadingTag(form, value) {
  const key = tagKey(value);
  form?.querySelectorAll('input[name="tags"]').forEach(input => {
    if (tagKey(input.value) === key) input.closest('.reading-selected-tag')?.remove();
  });
  syncReadingTagPicker(form);
}

async function refreshReadingCirclePreservingPosition(anchorPostId = null) {
  const scrollY = window.scrollY;
  const anchor = anchorPostId ? document.getElementById(`post-${anchorPostId}`) : null;
  const anchorTop = anchor ? anchor.getBoundingClientRect().top : null;

  await router.render();

  const restore = () => {
    if (anchorPostId && anchorTop != null) {
      const nextAnchor = document.getElementById(`post-${anchorPostId}`);
      if (nextAnchor) {
        window.scrollBy(0, nextAnchor.getBoundingClientRect().top - anchorTop);
        return;
      }
    }
    window.scrollTo(0, scrollY);
  };

  requestAnimationFrame(() => {
    restore();
    setTimeout(restore, 80);
    setTimeout(restore, 260);
  });
}

async function renderReadingCircle(scope = 'public') {
  const { posts, error } = await loadReadingPosts(scope);
  const user = store.get('user');

  // 来自通知的定位跳转
  const queryPostId = router.currentQuery().post;
  if (queryPostId) {
    setTimeout(() => {
      const el = document.getElementById('post-' + queryPostId);
      if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.style.boxShadow = '0 0 0 3px var(--color-accent)'; setTimeout(() => { el.style.boxShadow = ''; }, 2000); }
    }, 200);
  }

  return `
    <div class="container section reading-circle-page" data-pwa-page="reading-circle">
      <div class="member-heading">
        <div>
          <p class="member-eyebrow">书友圈</p>
          <h1>${scope === 'mine' ? '我的书友圈' : scope === 'friends' ? '好友书友圈' : '书友圈广场'}</h1>
          <p>${scope === 'mine' ? '管理你的公开与私密阅读动态。' : scope === 'friends' ? '关注的人正在读什么。' : '看见大家正在读、想读和读完的书。'}</p>
        </div>
        <div class="member-heading-actions">
          ${renderPostComposer()}
        </div>
      </div>

      <div class="reading-circle-controls">
        <div class="tabs reading-circle-tabs">
          <a href="#/reading-circle" class="tab ${scope === 'public' ? 'active' : ''}">广场</a>
          ${user ? `<a href="#/reading-circle/friends" class="tab ${scope === 'friends' ? 'active' : ''}">好友动态</a>` : ''}
          <a href="#/reading-circle/mine" class="tab ${scope === 'mine' ? 'active' : ''}">我的动态</a>
          <a href="#/reading-circle/leaderboard" class="tab">贡献榜单</a>
        </div>
        <form class="reading-search-form" data-action="search-reading-posts" novalidate>
          <select name="search_type" aria-label="搜索范围">
            ${Object.entries(READING_SEARCH_TYPES).map(([value, label]) => `<option value="${value}">${label}</option>`).join('')}
          </select>
          <input type="search" name="q" placeholder="搜索书名、标签或发表用户..." value="">
          <button type="submit" class="btn btn-sm btn-outline"><i data-lucide="search"></i></button>
        </form>
      </div>

      <div class="reading-search-results" id="reading-search-results" style="display:none;">
        <div class="reading-search-results-head">
          <span id="search-results-title"></span>
          <button type="button" class="btn btn-ghost btn-sm" data-action="clear-search">✕ 清除搜索</button>
        </div>
        <div class="search-results-inner" id="search-results-list"></div>
      </div>

      ${!user ? '<div class="card reading-login-tip"><div class="card-body"><p>登录后可以发布阅读动态，并通过公开动态获得贡献值。</p><a href="#/login" class="btn btn-outline btn-sm">登录</a></div></div>' : ''}
      ${error ? '<div class="card reading-login-tip"><div class="card-body"><p>书友圈数据库尚未部署，请先执行 v13 SQL。</p></div></div>' : ''}
      ${scope === 'mine' ? `
        <div class="reading-circle-layout">
          <aside class="reading-circle-side">
            ${renderReadingActivityCalendar(posts, scope)}
          </aside>
          <section class="reading-circle-feed">
            ${renderPosts(posts, scope)}
          </section>
        </div>
      ` : renderPosts(posts, scope)}
    </div>
  `;
}

export async function showReadingPostComposer(defaults = {}) {
  if (!store.get('user')) {
    toast('请先登录', 'error');
    router.navigate('/login?redirect=/reading-circle');
    return;
  }

  const availableTags = await loadAvailableReadingTags();

  const defaultPostType = defaults.postType || 'reading';
  const defaultTitle = defaults.bookTitle || '';
  const defaultAuthor = defaults.author || '';
  const defaultCover = defaults.coverUrl || '';
  const defaultLinkedBookId = defaults.linkedBookId || '';
  const defaultPreview = defaultTitle
    ? `
      ${defaultCover ? `<img src="${safeUrl(defaultCover)}" alt="${esc(defaultTitle)}">` : '<i data-lucide="book-open"></i>'}
      <div>
        <strong>${h(formatBookTitle(defaultTitle))}</strong>
        ${defaultAuthor ? `<span>${h(defaultAuthor)}</span>` : '<span>请补充豆瓣链接以完成发布</span>'}
      </div>
    `
    : '<i data-lucide="book-open"></i><p>输入豆瓣链接后抓取书名、作者和封面。</p>';
  const ratingDisplay = defaultPostType === 'finished' ? '' : 'display:none;';

  showModal('发布书友圈动态', `
    <form id="reading-post-form" novalidate>
      <input type="hidden" name="linked_book_id" value="${esc(defaultLinkedBookId)}">
      <div class="grid-2">
        <div class="form-group">
          <label>动态类型</label>
          <select name="post_type" required data-action="toggle-reading-rating">${postTypeOptions(defaultPostType)}</select>
        </div>
        <div class="form-group">
          <label>可见范围</label>
          <select name="visibility" required>${visibilityOptions()}</select>
        </div>
      </div>
      <div class="form-group">
        <label>豆瓣链接</label>
        <div class="reading-douban-fetch-row">
          <input type="url" name="douban_url" required placeholder="https://book.douban.com/subject/...">
          <button type="button" class="btn btn-outline btn-sm" data-action="fetch-reading-douban">抓取</button>
        </div>
      </div>
      <div class="form-group">
        <label>书名</label>
        <input type="text" name="book_title" required readonly placeholder="从豆瓣链接自动抓取" value="${esc(defaultTitle)}">
        <input type="hidden" name="author" value="${esc(defaultAuthor)}">
        <input type="hidden" name="cover_url" value="${esc(defaultCover)}">
      </div>
      <div class="reading-douban-preview" data-role="douban-preview">
        ${defaultPreview}
      </div>
      <div class="form-group reading-rating-group" style="${ratingDisplay}">
        <label>读书评分</label>
        <input type="number" name="rating" min="-10" max="10" step="0.01" placeholder="-10 ~ 10，可精确到2位小数">
        <span class="form-hint">-10 ~ 10分制，可精确到2位小数。💩负分 &nbsp;🤢0~6 &nbsp;🙂6~8 &nbsp;👏🏻8~10</span>
      </div>
      <div class="form-group">
        <label>标签</label>
        ${renderReadingTagPicker(availableTags)}
      </div>
      <div class="form-group">
        <label>摘抄</label>
        <textarea class="reading-excerpt-input" name="excerpt" placeholder="可以单独记录触动你的原文句子。"></textarea>
      </div>
      <div class="form-group">
        <label>感想或书评</label>
        <textarea name="content" placeholder="写下你的阅读感想或书评。公开动态每日最多 3 条计入贡献值；正文达到 50 字会获得额外贡献值。"></textarea>
      </div>
      <div class="form-group">
        <label>阅读心情</label>
        <div class="mood-swatches reading-mood-swatches">
          ${MOODS.map(m => {
            const selectedClass = !m.value ? ' selected' : '';
            const style = m.value ? `background:${m.value};` : '';
            return `<button type="button" class="mood-swatch ${m.cls || ''}${selectedClass}"
              data-action="select-reading-mood"
              data-color="${m.value}" style="${style}"
              title="${m.label}" aria-label="${m.label}"></button>`;
          }).join('')}
        </div>
        <input type="hidden" name="mood_color" value="" id="reading-mood-color-input">
      </div>
      <div class="reading-post-form-actions">
        <button type="submit" class="btn btn-primary">发布</button>
      </div>
    </form>
  `);
}

async function showReadingPostEditor(post) {
  if (!store.get('user')) {
    toast('请先登录', 'error');
    return;
  }

  const availableTags = await loadAvailableReadingTags();
  const selectedTags = Array.isArray(post.tags) ? post.tags : [];

  const isFinished = post.post_type === 'finished';
  const isFinishedStyle = isFinished ? '' : 'style="display:none;"';

  const previewHtml = post.cover_url
    ? `<img src="${safeUrl(proxyImg(post.cover_url))}" alt="${esc(post.book_title)}">`
    : '<i data-lucide="book-open"></i>';

  const previewText = post.author
    ? `<strong>${h(formatBookTitle(post.book_title))}</strong><span>${h(post.author)}</span>`
    : `<strong>${h(formatBookTitle(post.book_title))}</strong>`;

  showModal('编辑书友圈动态', `
    <form id="reading-post-edit-form" novalidate>
      <input type="hidden" name="post_id" value="${h(post.id)}">
      <div class="grid-2">
        <div class="form-group">
          <label>动态类型</label>
          <select name="post_type" required data-action="toggle-reading-rating">${postTypeOptions(post.post_type)}</select>
        </div>
        <div class="form-group">
          <label>可见范围</label>
          <select name="visibility" required>${visibilityOptions(post.visibility)}</select>
        </div>
      </div>
      <div class="reading-douban-preview" data-role="douban-preview">
        ${previewHtml}
        <div>${previewText}</div>
      </div>
      <div class="form-group">
        <label>书名</label>
        <input type="text" value="${esc(post.book_title)}" readonly>
      </div>
      <div class="form-group reading-rating-group" ${isFinishedStyle}>
        <label>读书评分</label>
        <input type="number" name="rating" min="-10" max="10" step="0.01"
          value="${post.rating != null ? h(post.rating) : ''}"
          placeholder="-10 ~ 10，可精确到2位小数">
        <span class="form-hint">-10 ~ 10分制，可精确到2位小数。💩负分 &nbsp;🤢0~6 &nbsp;🙂6~8 &nbsp;👏🏻8~10</span>
      </div>
      <div class="form-group">
        <label>标签</label>
        ${renderReadingTagPicker(availableTags, selectedTags)}
      </div>
      <div class="form-group">
        <label>摘抄</label>
        <textarea class="reading-excerpt-input" name="excerpt" placeholder="可以单独记录触动你的原文句子。">${h(post.excerpt || '')}</textarea>
      </div>
      <div class="form-group">
        <label>感想或书评</label>
        <textarea name="content" placeholder="写下你的阅读感想或书评。">${h(post.content || '')}</textarea>
      </div>
      <div class="form-group">
        <label>阅读心情</label>
        <div class="mood-swatches reading-mood-swatches">
          ${MOODS.map(m => {
            const selected = m.value === (post.mood_color || '');
            const selectedClass = selected ? ' selected' : '';
            const style = m.value ? `background:${m.value};` : '';
            return `<button type="button" class="mood-swatch ${m.cls || ''}${selectedClass}"
              data-action="select-reading-mood"
              data-color="${m.value}" style="${style}"
              title="${m.label}" aria-label="${m.label}"></button>`;
          }).join('')}
        </div>
        <input type="hidden" name="mood_color" value="${esc(post.mood_color || '')}" id="reading-mood-color-input">
      </div>
      <div class="reading-post-form-actions">
        <button type="submit" class="btn btn-primary">保存修改</button>
      </div>
    </form>
  `);
}

async function fetchDoubanBookMeta(form) {
  const urlInput = form.querySelector('input[name="douban_url"]');
  const titleInput = form.querySelector('input[name="book_title"]');
  const authorInput = form.querySelector('input[name="author"]');
  const coverInput = form.querySelector('input[name="cover_url"]');
  const preview = form.querySelector('[data-role="douban-preview"]');
  const url = normalizeDoubanBookUrl(urlInput?.value?.trim());

  if (!isDoubanBookUrl(url)) {
    toast('请填写有效的豆瓣图书链接', 'error');
    return false;
  }

  if (preview) {
    preview.innerHTML = '<i data-lucide="loader"></i><p>正在抓取豆瓣图书信息...</p>';
    globalThis.lucide?.createIcons();
  }

  try {
    const book = await fetchDoubanBook(url);
    titleInput.value = book.title || '';
    authorInput.value = book.author || '';
    coverInput.value = book.cover_url || '';

    if (preview) {
      preview.innerHTML = `
        ${book.cover_url ? `<img src="${safeUrl(proxyImg(book.cover_url))}" alt="${esc(book.title)}">` : '<i data-lucide="book-open"></i>'}
        <div>
          <strong>${h(formatBookTitle(book.title))}</strong>
          ${book.author ? `<span>${h(book.author)}</span>` : '<span>作者信息未抓取到</span>'}
        </div>
      `;
      globalThis.lucide?.createIcons();
    }
    return true;
  } catch (err) {
    if (preview) {
      preview.innerHTML = '<i data-lucide="alert-triangle"></i><p>抓取失败，请检查 Edge Function 或豆瓣链接。</p>';
      globalThis.lucide?.createIcons();
    }
    toast('豆瓣信息抓取失败：' + (err.message || err), 'error');
    return false;
  }
}

async function submitReadingPost(form) {
  const fd = new FormData(form);
  const doubanUrl = normalizeDoubanBookUrl(fd.get('douban_url')?.trim());
  if (!isDoubanBookUrl(doubanUrl)) {
    toast('请填写有效的豆瓣图书链接', 'error');
    return;
  }

  if (!fd.get('book_title')) {
    const fetched = await fetchDoubanBookMeta(form);
    if (!fetched) return;
  }

  const refreshedFd = new FormData(form);
  const payload = {
    p_post_type: refreshedFd.get('post_type'),
    p_book_title: refreshedFd.get('book_title'),
    p_author: refreshedFd.get('author') || null,
    p_douban_url: doubanUrl || null,
    p_cover_url: refreshedFd.get('cover_url') || null,
    p_content: refreshedFd.get('content') || null,
    p_visibility: refreshedFd.get('visibility'),
    p_linked_book_id: refreshedFd.get('linked_book_id') ? Number(refreshedFd.get('linked_book_id')) : null,
    p_excerpt: refreshedFd.get('excerpt') || null,
    p_mood_color: refreshedFd.get('mood_color') || null,
    p_rating: refreshedFd.get('rating') ? Number(refreshedFd.get('rating')) : null,
    p_tags: refreshedFd.getAll('tags').map(normalizeReadingTag).filter(Boolean)
  };

  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  const { error } = await createReadingPost(payload);
  if (error) {
    toast('发布失败：' + error.message, 'error');
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  document.querySelector('#modal-container .modal-overlay')?.remove();
  await loadMemberSummary(store.get('user')?.id);
  toast('动态已发布');
  router.render();
}

async function updatePostVisibility(button) {
  const { id, next } = button.dataset;
  const { error } = await updateReadingPostVisibility(id, next);
  if (error) {
    toast('修改失败：' + error.message, 'error');
    return;
  }
  await loadMemberSummary(store.get('user')?.id);
  toast(next === 'public' ? '已设为公开' : next === 'friends' ? '已设为好友可见' : '已设为私密');
  await refreshReadingCirclePreservingPosition(id);
}

async function deletePost(button) {
  if (!confirm('确定删除这条动态吗？删除后会回收对应贡献值。')) return;
  const { error } = await deleteReadingPost(button.dataset.id);
  if (error) {
    toast('删除失败：' + error.message, 'error');
    return;
  }
  await loadMemberSummary(store.get('user')?.id);
  toast('动态已删除');
  await refreshReadingCirclePreservingPosition();
}

async function editReadingPost(form) {
  const fd = new FormData(form);
  const postId = Number(fd.get('post_id'));
  if (!postId) {
    toast('缺少动态ID', 'error');
    return;
  }

  const payload = {
    p_post_id: postId,
    p_post_type: fd.get('post_type'),
    p_visibility: fd.get('visibility'),
    p_excerpt: fd.get('excerpt') || '',
    p_content: fd.get('content') || '',
    p_mood_color: fd.get('mood_color') || '',
    p_rating: fd.get('rating') ? Number(fd.get('rating')) : null,
    p_tags: fd.getAll('tags').map(normalizeReadingTag).filter(Boolean)
  };

  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  const { error } = await updateReadingPost(payload);
  if (error) {
    toast('保存失败：' + error.message, 'error');
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  document.querySelector('#modal-container .modal-overlay')?.remove();
  clearCachedPost(postId);
  await loadMemberSummary(store.get('user')?.id);
  toast('动态已更新');
  await refreshReadingCirclePreservingPosition(postId);
}

// ---- 点赞 ----

async function toggleLike(button) {
  const user = store.get('user');
  if (!user) {
    toast('请先登录', 'error');
    router.navigate('/login?redirect=/reading-circle');
    return;
  }

  const postId = Number(button.dataset.id);
  button.disabled = true;

  const { data, error } = await togglePostLike(postId);
  if (error) {
    toast(error.message, 'error');
    button.disabled = false;
    return;
  }

  const wasLiked = button.classList.contains('liked');
  const countSpan = button.querySelector('span');
  const currentCount = parseInt(countSpan?.textContent) || 0;

  if (data === 'liked') {
    button.classList.add('liked');
    if (countSpan) countSpan.textContent = currentCount + 1;
    button.title = '取消点赞';
  } else {
    button.classList.remove('liked');
    if (countSpan) countSpan.textContent = Math.max(currentCount - 1, 0);
    button.title = '点赞';
  }

  button.disabled = false;
}

// ---- 评论 ----

async function toggleComments(button) {
  const postId = button.dataset.id;
  const commentsSection = document.querySelector(`[data-post-comments="${postId}"]`);
  if (!commentsSection) return;

  const isHidden = commentsSection.style.display === 'none';
  if (isHidden) {
    commentsSection.style.display = '';
    await loadComments(postId);
    // 聚焦输入框
    const form = commentsSection.querySelector('form');
    form?.querySelector('textarea')?.focus();
  } else {
    commentsSection.style.display = 'none';
  }
}

async function loadComments(postId) {
  const listEl = document.querySelector(`[data-comments-list="${postId}"]`);
  if (!listEl) return;

  listEl.innerHTML = '<div class="comments-loading"><i data-lucide="loader"></i></div>';
  if (typeof lucide !== 'undefined') lucide.createIcons();

  const { data, error } = await listComments(postId);
  if (error) {
    listEl.innerHTML = `<div class="comments-error">加载失败：${error.message}</div>`;
    return;
  }

  renderComments(listEl, data || [], postId);
}

function showReplyForm(button) {
  const postId = button.dataset.post;
  const commentId = button.dataset.commentId;
  const authorName = button.dataset.author;

  // 移除已有的行内回复表单
  document.querySelectorAll('.reply-form-inline').forEach(f => f.remove());

  const form = document.createElement('form');
  form.className = 'comment-form reply-form-inline';
  form.dataset.commentForm = postId;
  form.dataset.parentId = commentId;
  form.novalidate = true;
  form.innerHTML = `
    <textarea name="content" placeholder="回复 ${h(authorName)}..." required rows="2"></textarea>
    <button type="submit" class="btn btn-sm btn-primary">回复</button>
    <button type="button" class="btn btn-sm btn-ghost" data-action="cancel-reply">取消</button>
  `;

  const commentItem = button.closest('.comment-item');
  commentItem.after(form);
  form.querySelector('textarea').focus();
}

function renderComments(listEl, comments, postId) {
  if (!comments.length) {
    listEl.innerHTML = '<div class="comments-empty">暂无评论，来写第一条吧</div>';
    return;
  }

  const currentUserId = store.get('user')?.id;

  function renderComment(c, isReply) {
    const replyTo = c.parent_author_name ? ` 回复 ${h(c.parent_author_name)}` : '';
    return `
    <div class="comment-item ${isReply ? 'comment-reply' : ''}">
      <div class="comment-avatar">${c.avatar_url ? `<img src="${safeUrl(c.avatar_url)}" alt="">` : h((c.display_name || '书')[0].toUpperCase())}</div>
      <div class="comment-body">
        <div class="comment-head">
          <strong>${h(c.display_name || '书友')}</strong>
          ${replyTo ? `<span class="comment-reply-to">${replyTo}</span>` : ''}
          <span>${h(formatDateTime(c.created_at))}</span>
        </div>
        <p class="comment-text">${h(c.content)}</p>
        <div class="comment-actions">
          <button type="button" class="btn-comment-reply" data-action="reply-comment" data-comment-id="${h(c.id)}" data-post="${h(postId)}" data-author="${h(c.display_name)}">回复</button>
          ${c.user_id === currentUserId ? `
            <button type="button" class="btn-comment-delete" data-action="delete-comment" data-id="${h(c.id)}" data-post="${h(postId)}" title="删除评论">
              <i data-lucide="trash-2"></i>
            </button>
          ` : ''}
        </div>
      </div>
    </div>`;
  }

  // 递归渲染：支持任意层级嵌套回复
  const childrenMap = new Map();
  comments.forEach(c => {
    const pid = c.parent_id || 0;
    if (!childrenMap.has(pid)) childrenMap.set(pid, []);
    childrenMap.get(pid).push(c);
  });

  function renderTree(parentId, depth) {
    const children = childrenMap.get(parentId) || [];
    return children.map(c => {
      const hasChildren = childrenMap.has(c.id);
      return renderComment(c, depth > 0) + (hasChildren ? renderTree(c.id, depth + 1) : '');
    }).join('');
  }

  listEl.innerHTML = renderTree(0, 0);

  if (typeof lucide !== 'undefined') lucide.createIcons();
}

async function submitComment(form) {
  const user = store.get('user');
  if (!user) {
    toast('请先登录', 'error');
    router.navigate('/login?redirect=/reading-circle');
    return;
  }

  const postId = Number(form.dataset.commentForm);
  const textarea = form.querySelector('textarea');
  const content = textarea?.value?.trim();
  if (!content) return;
  if (content.length > 800) {
    toast('评论最多 800 字', 'error');
    return;
  }

  const submitBtn = form.querySelector('button[type="submit"]');
  if (submitBtn) submitBtn.disabled = true;

  const parentId = form.dataset.parentId || null;
  const { data: commentId, error } = await createComment(postId, content, parentId);

  if (error) {
    const message = error.message === 'Duplicate comment too soon'
      ? '请不要短时间内重复发送相同评论'
      : (error.message === 'Comment content exceeds 800 characters' ? '评论最多 800 字' : error.message);
    toast(message, 'error');
    if (submitBtn) submitBtn.disabled = false;
    return;
  }

  textarea.value = '';
  if (submitBtn) submitBtn.disabled = false;

  // 更新评论计数
  const toggleBtn = document.querySelector(`[data-action="toggle-post-comments"][data-id="${postId}"]`);
  const countSpan = toggleBtn?.querySelector('span');
  if (countSpan) {
    countSpan.textContent = (parseInt(countSpan.textContent) || 0) + 1;
  }

  await loadComments(postId);
}

async function deleteComment(button) {
  if (!confirm('确定删除这条评论吗？')) return;

  const commentId = Number(button.dataset.id);
  const postId = button.dataset.post;

  const { error } = await deleteCommentById(commentId);
  if (error) {
    toast('删除失败：' + error.message, 'error');
    return;
  }

  // 更新评论计数
  const toggleBtn = document.querySelector(`[data-action="toggle-post-comments"][data-id="${postId}"]`);
  const countSpan = toggleBtn?.querySelector('span');
  if (countSpan) {
    countSpan.textContent = Math.max((parseInt(countSpan.textContent) || 1) - 1, 0);
  }

  await loadComments(postId);
}

function renderProfileLibraryCover(url, title) {
  return `
    <div class="user-library-cover">
      ${url ? `<img src="${safeUrl(proxyImg(url))}" alt="${esc(title || '书籍封面')}">` : '<i data-lucide="book-open"></i>'}
    </div>
  `;
}

function compactLibraryNote(text, max = 68) {
  const value = String(text || '').replace(/\s+/g, ' ').trim();
  if (!value) return '';
  return value.length > max ? `${value.slice(0, max)}...` : value;
}

function renderProfileLibraryGroup(title, rows, options = {}) {
  if (!rows.length) return '';
  const visibleRows = rows.slice(0, options.limit || rows.length);
  const hiddenCount = rows.length - visibleRows.length;
  const coverOnly = !!options.coverOnly;
  const fiveAcross = !!options.fiveAcross;
  const threeAcross = !!options.threeAcross;

  return `
    <section class="user-library-group">
      <div class="user-library-group-head">
        <h4>${h(title)}</h4>
        <span>${h(rows.length)} 本</span>
      </div>
      <div class="user-library-grid ${coverOnly ? 'user-library-cover-grid' : ''} ${fiveAcross ? 'user-library-five-grid' : ''} ${threeAcross ? 'user-library-three-grid' : ''}">
        ${visibleRows.map(row => {
          const href = row.post_id ? `#/reading-circle?post=${h(row.post_id)}` : safeUrl(row.douban_url || '#');
          const externalAttrs = row.post_id ? '' : ' target="_blank" rel="noopener"';
          return `
            <a href="${href}"${externalAttrs} class="user-library-book ${coverOnly ? 'user-library-book-cover-only' : ''}" title="${esc(row.book_title || '已读书目')}">
              ${renderProfileLibraryCover(row.cover_url, row.book_title)}
              ${coverOnly ? '' : `
                <div>
                  <strong>${h(row.book_title || '未命名书目')}</strong>
                  ${row.author ? `<span>${h(row.author)}</span>` : ''}
                  ${row.note ? `<p>${h(compactLibraryNote(row.note))}</p>` : ''}
                </div>
              `}
            </a>
          `;
        }).join('')}
      </div>
      ${hiddenCount > 0 ? `<p class="user-library-more">另有 ${h(hiddenCount)} 本已读书目，可在下方书友圈继续查看。</p>` : ''}
    </section>
  `;
}

function renderProfileLibrary(rows) {
  const life = rows.filter(row => row.list_type === 'life');
  const want = rows.filter(row => row.list_type === 'want');
  const finished = rows.filter(row => row.list_type === 'finished');

  if (!life.length && !want.length && !finished.length) return '';

  return `
    <div class="card user-library-card">
      <div class="card-body">
        <div class="user-library-title">
          <h3>书库</h3>
          <span>${h(life.length + want.length + finished.length)} 本</span>
        </div>
        ${renderProfileLibraryGroup('人生之书', life, { threeAcross: true })}
        ${renderProfileLibraryGroup('想读书目', want, { fiveAcross: true })}
        ${renderProfileLibraryGroup('已读书目', finished, { limit: 12, coverOnly: true })}
      </div>
    </div>
  `;
}

function normalizePublicBadgeRows(rows) {
  return (rows || []).map(row => ({
    id: row.id,
    user_id: row.user_id,
    badge_key: row.badge_key,
    badge_type: row.badge_type,
    awarded_reason: row.awarded_reason,
    awarded_at: row.awarded_at,
    revoked_at: null,
    badge_catalog: {
      badge_key: row.badge_key,
      badge_type: row.catalog_badge_type || row.badge_type,
      title: row.title,
      level: row.level,
      image_bucket: row.image_bucket,
      image_path: row.image_path,
      back_image_bucket: row.back_image_bucket,
      back_image_path: row.back_image_path,
      updated_at: row.catalog_updated_at
    }
  }));
}

async function renderUserProfile(userId) {
  const [profileRes, postsRes, badgesRes, libraryRes] = await Promise.all([
    getPublicMemberProfile(userId),
    listUserPublicPosts(userId),
    listPublicMemberDisplayBadges(userId),
    listPublicMemberLibrary(userId)
  ]);

  const profile = profileRes.data?.[0];
  const posts = postsRes.data || [];
  let badges = badgesRes.error ? [] : normalizePublicBadgeRows(badgesRes.data);
  const libraryRows = libraryRes.error ? [] : (libraryRes.data || []);

  if (badgesRes.error) {
    console.warn('Public display badges unavailable:', badgesRes.error.message);
    const fallbackRes = await sb.from('user_badges')
      .select('*, badge_catalog(*)')
      .eq('user_id', userId)
      .is('revoked_at', null)
      .order('awarded_at', { ascending: false })
      .limit(6);
    badges = fallbackRes.data || [];
  }

  if (!profile) {
    return '<div class="container section"><div class="empty-state"><i data-lucide="user-x"></i><p>用户不存在</p></div></div>';
  }

  const avatarHtml = profile.avatar_url
    ? `<img src="${safeUrl(profile.avatar_url)}" alt="">`
    : h((profile.display_name || '书')[0].toUpperCase());

  const badgeItems = badges.length
    ? badges.map(b => {
        const badge = b.badge_catalog || {};
        const imageUrl = getBadgeImageUrl(badge);
        const backImageUrl = getBadgeBackImageUrl(badge);
        const title = badgeDisplayTitle(b);
        const awardedAt = b.awarded_at ? formatDateTime(b.awarded_at) : '';
        const imgHtml = imageUrl
          ? `<img src="${safeUrl(imageUrl)}" alt="${esc(title)}">`
          : '<i data-lucide="shield"></i>';
        return `
          <button type="button" class="user-badge-item"
            data-action="member-badge-preview"
            data-badge-title="${esc(title)}"
            data-badge-date="${esc(awardedAt)}"
            data-badge-key="${esc(b.badge_key)}"
            data-badge-image="${esc(imageUrl)}"
            data-badge-back-image="${esc(backImageUrl)}"
            data-badge-can-answer="false"
            title="${esc(title)}">
            ${imgHtml}
          </button>`;
      }).join('')
    : '<div class="user-no-badges">暂无徽章</div>';

  const currentUserId = store.get('user')?.id;
  const isOwn = currentUserId === userId;

  // 关注状态
  let followState = '';
  let followLabel = '+ 关注';
  if (!isOwn && currentUserId) {
    const { data: iFollow } = await isFollowing(userId);
    if (iFollow) {
      // 检查对方是否也关注了我
      const { data: theyFollowRow } = await sb.from('user_follows')
        .select('id')
        .eq('follower_id', userId)
        .eq('following_id', currentUserId)
        .maybeSingle();
      followState = theyFollowRow ? 'mutual' : 'following';
      followLabel = theyFollowRow ? '互相关注' : '已关注';
    }
  }

  const extraInfo = [profile.bio, profile.city, profile.wechat_id].filter(Boolean);

  const statsHtml = `
    <div class="user-stats">
      <div class="user-stat"><span>总贡献</span><strong>${h(profile.contribution_total)}</strong></div>
      <div class="user-stat"><span>本月</span><strong>${h(profile.contribution_month)}</strong></div>
      <div class="user-stat"><span>本周</span><strong>${h(profile.contribution_week)}</strong></div>
    </div>`;

  const extraHtml = extraInfo.length ? `
    <div class="user-profile-extra">
      ${profile.bio ? `<p class="user-bio">${h(profile.bio)}</p>` : ''}
      <div class="user-meta">
        ${profile.city ? `<span><i data-lucide="map-pin"></i> ${h(profile.city)}</span>` : ''}
        ${profile.wechat_id ? `<span><i data-lucide="message-circle"></i> 微信：${h(profile.wechat_id)}</span>` : ''}
      </div>
    </div>
  ` : '';

  return `
    <div class="container section user-profile-page" data-pwa-page="user-profile">
      <div class="card user-profile-card">
        <div class="card-body">
          <div class="user-profile-head">
            <div class="user-profile-avatar">${avatarHtml}</div>
            <div class="user-profile-info">
              <h2>${h(profile.display_name || '书友')}</h2>
              ${profile.level > 0 ? `<div class="user-profile-level"><span class="member-level-badge">Lv.${h(profile.level)} ${h(profile.title)}</span><span class="user-tier">${h(profile.tier)}</span></div>` : `<div class="user-profile-level"><span class="user-tier">${h(profile.tier)}</span></div>`}
              ${statsHtml}
            </div>
            ${isOwn ? `<div class="user-profile-actions"><a href="#/profile/edit" class="btn btn-outline btn-sm"><i data-lucide="edit-3"></i> 编辑资料</a></div>` : `<div class="user-profile-actions"><button type="button" class="btn btn-outline btn-sm btn-follow ${followState ? 'following' : ''} ${followState === 'mutual' ? 'mutual' : ''}" data-action="toggle-follow" data-user-id="${h(userId)}">${h(followLabel)}</button></div>`}
          </div>
          ${extraHtml}
        </div>
      </div>

      <div class="card user-badges-card">
        <div class="card-body">
          <h3>徽章</h3>
          <div class="user-badges-grid">${badgeItems}</div>
        </div>
      </div>

      ${renderProfileLibrary(libraryRows)}

      <section>
        <h3 style="margin-bottom:var(--space-3);">${h(profile.display_name || '书友')} 的书友圈</h3>
        ${posts.length ? renderPosts(posts, 'public') : '<div class="empty-state"><i data-lucide="messages-square"></i><p>还没有公开发布的书友圈动态。</p></div>'}
      </section>
    </div>
  `;
}

async function renderLeaderboard() {
  const [totalRes, monthRes, weekRes] = await Promise.all([
    getContributionLeaderboard('total'),
    getContributionLeaderboard('month'),
    getContributionLeaderboard('week')
  ]);

  const tabs = [
    { key: 'total', label: '总贡献榜', data: totalRes.data || [] },
    { key: 'month', label: '月贡献榜', data: monthRes.data || [] },
    { key: 'week',  label: '周贡献榜', data: weekRes.data  || [] }
  ];

  function renderRow(item) {
    const avatarHtml = item.avatar_url
      ? `<img src="${safeUrl(item.avatar_url)}" alt="">`
      : h((item.display_name || '?')[0]);
    const rankMedal = item.rank <= 3
      ? ['', '🥇', '🥈', '🥉'][Number(item.rank)]
      : `<span class="leaderboard-rank-num">${h(item.rank)}</span>`;

    return `
      <a href="#/user/${h(item.user_id)}" class="leaderboard-row">
        <div class="leaderboard-rank">${rankMedal}</div>
        <div class="leaderboard-avatar">${avatarHtml}</div>
        <div class="leaderboard-info">
          <strong>${h(item.display_name)}</strong>
          ${item.level > 0 ? `<span class="member-level-badge">Lv.${h(item.level)} ${h(item.title)}</span>` : ''}
        </div>
        <div class="leaderboard-score">${h(item.contribution)}<span>贡献</span></div>
      </a>`;
  }

  return `
    <div class="container section leaderboard-page" data-pwa-page="reading-circle">
      <div class="member-heading">
        <div>
          <p class="member-eyebrow">书友圈</p>
          <h1>贡献榜单</h1>
          <p>总贡献、月贡献、周贡献前10名。同分按注册时间先后排序。</p>
        </div>
      </div>

      <div class="tabs reading-circle-tabs">
        <a href="#/reading-circle" class="tab">广场</a>
        ${store.get('user') ? '<a href="#/reading-circle/friends" class="tab">好友动态</a>' : ''}
        <a href="#/reading-circle/mine" class="tab">我的动态</a>
        <a href="#/reading-circle/leaderboard" class="tab active">贡献榜单</a>
      </div>

      <div class="leaderboard-grid">
        ${tabs.map(t => `
          <div class="leaderboard-column">
            <h3 class="leaderboard-col-title">${t.label}</h3>
            ${t.data.length
              ? t.data.map(renderRow).join('')
              : '<div class="empty-state"><i data-lucide="users"></i><p>暂无数据</p></div>'}
          </div>
        `).join('')}
      </div>
    </div>
  `;
}

// ---- 搜索 ----

async function performSearch(form) {
  const query = form.querySelector('input[name="q"]')?.value?.trim();
  const searchType = form.querySelector('select[name="search_type"]')?.value || 'all';
  if (!query) return;

  const resultsContainer = document.getElementById('reading-search-results');
  const resultsList = document.getElementById('search-results-list');
  const resultsTitle = document.getElementById('search-results-title');
  if (!resultsContainer || !resultsList) return;

  // 隐藏正常动态列表，显示搜索结果
  const normalFeed = document.querySelector('.reading-post-list');
  const normalLayout = document.querySelector('.reading-circle-layout');
  if (normalFeed) normalFeed.style.display = 'none';
  if (normalLayout) normalLayout.style.display = 'none';

  resultsList.innerHTML = '<div class="comments-loading"><i data-lucide="loader"></i></div>';
  if (typeof lucide !== 'undefined') lucide.createIcons();
  resultsContainer.style.display = '';
  resultsTitle.textContent = `${READING_SEARCH_TYPES[searchType] || READING_SEARCH_TYPES.all}搜索"${query}"的结果`;

  try {
    const { data, error } = await searchReadingPosts(query, searchType);
    if (error) {
      resultsList.innerHTML = `<div class="comments-error">搜索失败：${error.message}</div>`;
      return;
    }
    if (!data || !data.length) {
      resultsList.innerHTML = '<div class="empty-state"><i data-lucide="search"></i><p>没有找到相关书友圈</p></div>';
      return;
    }
    resultsList.innerHTML = data.map(post => renderPostCard(post, 'public')).join('');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  } catch (err) {
    resultsList.innerHTML = `<div class="comments-error">搜索失败：${err.message || '未知错误'}<br><small>请确认已执行 v52 SQL 迁移</small></div>`;
  }
}

function clearSearchResults() {
  const container = document.getElementById('reading-search-results');
  if (container) container.style.display = 'none';
  const form = document.querySelector('.reading-search-form');
  if (form) {
    form.querySelector('input[name="q"]').value = '';
    const searchType = form.querySelector('select[name="search_type"]');
    if (searchType) searchType.value = 'all';
  }
  // 恢复正常动态列表
  const normalFeed = document.querySelector('.reading-post-list');
  const normalLayout = document.querySelector('.reading-circle-layout');
  if (normalFeed) normalFeed.style.display = '';
  if (normalLayout) normalLayout.style.display = '';
}

// ---- 关注 ----

async function handleFollow(button) {
  const user = store.get('user');
  if (!user) {
    toast('请先登录', 'error');
    router.navigate('/login');
    return;
  }

  const userId = button.dataset.userId;
  button.disabled = true;

  const { data, error } = await toggleFollow(userId);
  if (error) {
    toast(error.message, 'error');
    button.disabled = false;
    return;
  }

  if (data === 'followed') {
    // 关注后检查是否互相关注
    const { data: theyFollowRow } = await sb.from('user_follows')
      .select('id')
      .eq('follower_id', userId)
      .eq('following_id', user.id)
      .maybeSingle();
    if (theyFollowRow) {
      button.textContent = '互相关注';
      button.classList.add('following', 'mutual');
    } else {
      button.textContent = '已关注';
      button.classList.add('following');
      button.classList.remove('mutual');
    }
  } else {
    button.textContent = '+ 关注';
    button.classList.remove('following', 'mutual');
  }
  button.disabled = false;
}

// ---- 好友列表 ----

function renderFriendRow(f) {
  const avatarHtml = f.avatar_url
    ? `<img src="${safeUrl(f.avatar_url)}" alt="">`
    : h((f.display_name || '?')[0]);
  return `
    <a href="#/user/${h(f.user_id)}" class="friend-row">
      <div class="friend-avatar">${avatarHtml}</div>
      <div class="friend-info">
        <strong>${h(f.display_name)}</strong>
        <div>
          ${f.level > 0 ? `<span class="member-level-badge">Lv.${h(f.level)} ${h(f.title)}</span>` : ''}
          ${f.city ? `<span class="friend-city"><i data-lucide="map-pin"></i> ${h(f.city)}</span>` : ''}
        </div>
      </div>
    </a>`;
}

async function renderFriendList() {
  const user = store.get('user');
  if (!user) return '<div class="container section"><div class="empty-state"><p>请先登录</p></div></div>';

  const [followingRes, followersRes] = await Promise.all([
    listFollowing(user.id),
    listFollowers(user.id)
  ]);

  const following = followingRes.data || [];
  const followers = followersRes.data || [];

  const renderSection = (title, list, emptyText) => `
    <div class="friend-section">
      <h3>${title}<span>${h(list.length)} 人</span></h3>
      ${list.length ? list.map(renderFriendRow).join('') : `<div class="empty-state"><p>${emptyText}</p></div>`}
    </div>
  `;

  return `
    <div class="container section friend-list-page" data-pwa-page="member-friends">
      <div class="member-heading">
        <div>
          <p class="member-eyebrow">个人中心</p>
          <h1>我的好友</h1>
        </div>
        <a href="#/member" class="btn btn-outline"><i data-lucide="arrow-left"></i> 返回个人中心</a>
      </div>
      <section class="card friend-search-card">
        <div class="card-body">
          <form class="friend-search-form" data-action="search-members" novalidate>
            <label for="friend-search-input">搜索书友</label>
            <div class="friend-search-row">
              <input id="friend-search-input" type="search" name="q" placeholder="输入显示名字..." autocomplete="off">
              <button type="submit" class="btn btn-outline btn-sm"><i data-lucide="search"></i> 搜索</button>
            </div>
          </form>
          <div id="friend-search-results" class="friend-search-results" hidden></div>
        </div>
      </section>
      <div class="friend-sections">
        ${renderSection('我关注的', following, '还没有关注任何人')}
        ${renderSection('关注我的', followers, '还没有粉丝')}
      </div>
    </div>
  `;
}

async function performMemberSearch(form) {
  const input = form.querySelector('input[name="q"]');
  const results = document.getElementById('friend-search-results');
  const query = input?.value.trim() || '';
  if (!results) return;

  if (!query) {
    results.hidden = false;
    results.innerHTML = '<div class="empty-state compact"><p>请输入书友的显示名字。</p></div>';
    input?.focus();
    return;
  }

  results.hidden = false;
  results.innerHTML = '<div class="empty-state compact"><p>正在搜索...</p></div>';

  const { data, error } = await searchMembersByDisplayName(query);
  if (error) {
    results.innerHTML = `<div class="comments-error">搜索失败：${h(error.message || '未知错误')}<br><small>请确认已执行 v35 SQL 迁移</small></div>`;
    return;
  }

  const members = data || [];
  results.innerHTML = `
    <div class="friend-search-head">找到 ${h(members.length)} 位书友</div>
    ${members.length ? members.map(renderFriendRow).join('') : '<div class="empty-state compact"><p>没有找到匹配的书友。</p></div>'}
  `;
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

export function registerReadingPostRoutes() {
  route('/reading-circle', () => renderReadingCircle('public'));
  route('/reading-circle/friends', () => renderReadingCircle('friends'));
  route('/reading-circle/mine', () => renderReadingCircle('mine'));
  route('/reading-circle/leaderboard', () => renderLeaderboard());
  route('/member/friends', () => renderFriendList());
  route('/user/:userId', (params) => renderUserProfile(params.userId));
}

export function bindReadingPostEvents() {
  document.addEventListener('click', async e => {
    const composer = e.target.closest('[data-action="open-reading-post-composer"]');
    if (composer) {
      await showReadingPostComposer({
        linkedBookId: composer.dataset.linkedBookId || '',
        bookTitle: composer.dataset.bookTitle || '',
        author: composer.dataset.author || '',
        coverUrl: composer.dataset.coverUrl || '',
        postType: composer.dataset.postType || 'reading'
      });
      return;
    }

    const editBtn = e.target.closest('[data-action="edit-reading-post"]');
    if (editBtn) {
      const post = getCachedPost(editBtn.dataset.id);
      if (post) {
        await showReadingPostEditor(post);
      } else {
        toast('动态数据加载失败，请刷新页面', 'error');
      }
      return;
    }

    const addTagBtn = e.target.closest('[data-action="add-reading-tag"]');
    if (addTagBtn) {
      const form = addTagBtn.closest('form');
      const input = form?.querySelector('[data-role="tag-input"]');
      if (form && input) {
        addReadingTag(form, input.value);
        input.value = '';
        input.focus();
      }
      return;
    }

    const toggleTagBtn = e.target.closest('[data-action="toggle-reading-tag"]');
    if (toggleTagBtn) {
      const form = toggleTagBtn.closest('form');
      if (form) addReadingTag(form, toggleTagBtn.dataset.tag || '');
      return;
    }

    const removeTagBtn = e.target.closest('[data-action="remove-reading-tag"]');
    if (removeTagBtn) {
      const form = removeTagBtn.closest('form');
      if (form) removeReadingTag(form, removeTagBtn.dataset.tag || '');
      return;
    }

    const visibilityBtn = e.target.closest('[data-action="toggle-post-visibility"]');
    if (visibilityBtn) {
      await updatePostVisibility(visibilityBtn);
      return;
    }

    const deleteBtn = e.target.closest('[data-action="delete-reading-post"]');
    if (deleteBtn) {
      await deletePost(deleteBtn);
      return;
    }

    const fetchDoubanBtn = e.target.closest('[data-action="fetch-reading-douban"]');
    if (fetchDoubanBtn) {
      await fetchDoubanBookMeta(fetchDoubanBtn.closest('#reading-post-form'));
      return;
    }

    const moodBtn = e.target.closest('[data-action="select-reading-mood"]');
    if (moodBtn) {
      const form = moodBtn.closest('form');
      if (!form) return;
      form.querySelectorAll('.reading-mood-swatches .mood-swatch').forEach(btn => btn.classList.remove('selected'));
      moodBtn.classList.add('selected');
      const colorInput = form.querySelector('input[name="mood_color"]');
      if (colorInput) colorInput.value = moodBtn.dataset.color || '';
    }

    const likeBtn = e.target.closest('[data-action="toggle-post-like"]');
    if (likeBtn) {
      await toggleLike(likeBtn);
      return;
    }

    const textToggleBtn = e.target.closest('[data-action="toggle-post-text"]');
    if (textToggleBtn) {
      const block = textToggleBtn.closest('.reading-post-content-block');
      if (!block) return;
      const expanded = block.classList.toggle('is-expanded');
      block.classList.toggle('is-collapsed', !expanded);
      textToggleBtn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      textToggleBtn.textContent = expanded ? '收起' : '显示更多';
      return;
    }

    const commentToggleBtn = e.target.closest('[data-action="toggle-post-comments"]');
    if (commentToggleBtn) {
      await toggleComments(commentToggleBtn);
      return;
    }

    const replyBtn = e.target.closest('[data-action="reply-comment"]');
    if (replyBtn) {
      showReplyForm(replyBtn);
      return;
    }

    const deleteCommentBtn = e.target.closest('[data-action="delete-comment"]');
    if (deleteCommentBtn) {
      await deleteComment(deleteCommentBtn);
      return;
    }

    const cancelReplyBtn = e.target.closest('[data-action="cancel-reply"]');
    if (cancelReplyBtn) {
      document.querySelectorAll('.reply-form-inline').forEach(f => f.remove());
      return;
    }

    const clearSearchBtn = e.target.closest('[data-action="clear-search"]');
    if (clearSearchBtn) {
      clearSearchResults();
      return;
    }

    const followBtn = e.target.closest('[data-action="toggle-follow"]');
    if (followBtn) {
      await handleFollow(followBtn);
      return;
    }

  });

  document.addEventListener('change', async e => {
    const doubanInput = e.target.closest('form input[name="douban_url"]');
    if (doubanInput && doubanInput.value) {
      await fetchDoubanBookMeta(doubanInput.closest('form'));
    }

    const ratingToggle = e.target.closest('[data-action="toggle-reading-rating"]');
    if (ratingToggle) {
      const form = ratingToggle.closest('form');
      if (!form) return;
      const ratingGroup = form.querySelector('.reading-rating-group');
      const ratingInput = ratingGroup?.querySelector('input[name="rating"]');
      if (ratingToggle.value === 'finished') {
        if (ratingGroup) ratingGroup.style.display = '';
      } else {
        if (ratingGroup) ratingGroup.style.display = 'none';
        if (ratingInput) ratingInput.value = '';
      }
    }
  });

  document.addEventListener('keydown', e => {
    const tagInput = e.target.closest('[data-role="tag-input"]');
    if (!tagInput || e.key !== 'Enter') return;
    e.preventDefault();
    const form = tagInput.closest('form');
    if (!form) return;
    addReadingTag(form, tagInput.value);
    tagInput.value = '';
  });

  document.addEventListener('submit', async e => {
    if (e.target.id === 'reading-post-form') {
      e.preventDefault();
      await submitReadingPost(e.target);
    }
    if (e.target.id === 'reading-post-edit-form') {
      e.preventDefault();
      await editReadingPost(e.target);
    }
    if (e.target.classList.contains('comment-form') || e.target.classList.contains('reply-form-inline')) {
      e.preventDefault();
      await submitComment(e.target);
    }
    if (e.target.classList.contains('reading-search-form')) {
      e.preventDefault();
      await performSearch(e.target);
    }
    if (e.target.classList.contains('friend-search-form')) {
      e.preventDefault();
      await performMemberSearch(e.target);
    }
  });
}
