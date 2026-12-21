import test from 'node:test';
import assert from 'node:assert/strict';
import { readingOptions, readingPath, renderPager } from '../src/readingPager.js';

test('105 posts have six pages, with a selectable last page', () => {
  const html = renderPager(105,6);
  assert.match(html,/第 6 \/ 6 页/);
  assert.equal(html.match(/<option/g).length,6);
  assert.match(html,/data-circle-page="5" >上一页/);
  assert.match(html,/data-circle-page="6" aria-current="page" disabled>末页/);
  assert.equal(renderPager(0,1),'');
  assert.doesNotMatch(renderPager(20,1),/下一页/);
  assert.match(renderPager(40,2),/第 2 \/ 2 页/);
});

test('page links retain filters and month without re-opening a notification', () => {
  const path = readingPath('/reading-circle/mine?sort=oldest&post=8&month=2026-10',
    {page: 3, type:'tag', q:'#书 & %'});
  const query = Object.fromEntries(new URLSearchParams(path.split('?')[1]));
  assert.deepEqual(readingOptions('mine',query,'2026-12'), {
    p_page:3,p_scope:'mine',p_type:'tag',p_query:'#书 & %',p_oldest:true,p_post:null,p_month:'2026-10-01'
  });
  assert.equal(readingOptions('friends',query,'2026-12').p_oldest,false);
});

test('invalid route options do not break the RPC', () => {
  const opts = readingOptions('mine',{page:'-3',post:'bad',type:'x',month:'2026-13'},'2026-12');
  assert.equal(opts.p_page,1);
  assert.equal(opts.p_post,null);
  assert.equal(opts.p_type,'all');
  assert.equal(opts.p_month,'2026-12-01');
});
