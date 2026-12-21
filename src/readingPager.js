export const PAGE_SIZE = 20;

export function readingOptions(scope, query, currentMonth) {
  const page = Number(query.page);
  return {
    p_scope: scope,
    p_page: Number.isInteger(page) && page > 0 && page <= 2147483647 ? page : 1,
    p_type: ['book','tag','user'].includes(query.type) ? query.type : 'all',
    p_query: (query.q || '').trim(),
    p_oldest: scope === 'mine' && query.sort === 'oldest',
    p_post: /^[1-9]\d{0,17}$/.test(query.post) ? query.post : null,
    p_month: scope === 'mine'
      ? (/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(query.month) ? query.month : currentMonth) + '-01'
      : null
  };
}

export function readingPath(path, changes) {
  const [route, search] = path.split('?');
  const params = new URLSearchParams(search);
  params.delete('post');
  params.delete('focus');
  for (const [key,value] of Object.entries(changes)) {
    if (value) params.set(key, value);
    else params.delete(key);
  }
  return route + (params.size ? '?' + params : '');
}

export function renderPager(total, page) {
  const pages = Math.ceil(total / PAGE_SIZE);
  if (!pages) return '';
  const button = (n, label) => `<button type="button" class="btn btn-outline btn-sm"
    data-circle-page="${n}" ${n === page ? 'aria-current="page" disabled' : ''}>${label}</button>`;
  const start = Math.max(1, Math.min(page - 2, pages - 4));
  const numbers = Array.from({length: Math.min(5,pages)}, (_,i) => button(start+i,start+i)).join('');
  const options = Array.from({length: pages}, (_,i) =>
    `<option ${i+1 === page ? 'selected' : ''}>${i+1}</option>`).join('');
  return `<nav class="circle-pager" aria-label="动态分页">
    <div role="status">共 ${total} 条动态 · 每页 ${PAGE_SIZE} 条 · 第 ${page} / ${pages} 页</div>
    ${pages > 1 ? `<div class="circle-steps">
      ${button(1,'首页')}${button(Math.max(1,page-1),'上一页')}
      <span>${numbers}</span>
      <select aria-label="选择页码" data-circle-select>${options}</select>
      ${button(Math.min(page+1,pages),'下一页')}${button(pages,'末页')}
    </div>
    <form class="circle-jump">
      <label>跳至 <input name="page" type="number" min="1" max="${pages}" required inputmode="numeric"> 页</label>
      <button class="btn btn-outline btn-sm">确定</button>
    </form>` : ''}
  </nav>`;
}
