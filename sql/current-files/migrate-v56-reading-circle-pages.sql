-- Additive: older clients can continue using list_reading_posts.
create or replace function public.reading_circle_page(
  p_scope text, p_page integer default 1, p_oldest boolean default false,
  p_query text default '', p_type text default 'all', p_post bigint default null,
  p_month date default null
) returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  viewer uuid := auth.uid();
  needle text := lower(trim(coalesce(p_query,'')));
  month_start date := date_trunc('month', coalesce(p_month, (now() at time zone 'Asia/Shanghai')::date)::timestamp)::date;
  activity jsonb := '[]';
  result jsonb;
begin
  perform public.require_authenticated_member();
  if p_type = 'tag' then needle := trim(ltrim(needle, '#')); end if;

  -- Count and locate notifications within exactly the same visibility/filter set.
  with ranked as materialized (
    select r.id, row_number() over (order by
      case when p_oldest then r.created_at end asc,
      case when p_oldest then r.id end asc,
      r.created_at desc, r.id desc) as pos
    from public.reading_posts r
    where not r.is_deleted and (
      (p_scope = 'mine' and r.user_id = viewer)
      or (p_scope = 'public' and r.visibility = 'public')
      or (p_scope = 'friends' and r.visibility in ('public','friends') and exists (
        select 1 from public.user_follows f where f.follower_id = viewer and f.following_id = r.user_id
      ))
    ) and (
      trim(coalesce(p_query,'')) = '' or (needle <> '' and (
        (p_type in ('all','book') and (strpos(lower(r.book_title),needle)>0 or strpos(lower(r.author),needle)>0))
        or (p_type in ('all','user') and exists (
          select 1 from public.profiles u where u.id=r.user_id and strpos(lower(u.display_name),needle)>0
        ))
        or (p_type in ('all','tag') and exists (
          select 1 from public.reading_post_tag_links l join public.reading_tags t on t.id=l.tag_id
          where l.post_id=r.id and strpos(lower(t.name),needle)>0
        ))
      ))
    )
  ), bounds as (
    select count(*) as total, greatest(1,least((count(*)+19)/20,
      coalesce((max(pos) filter (where id=p_post)-1)/20+1,p_page,1))) as page
    from ranked
  ), page_ids as (
    select a.* from ranked a cross join bounds b where a.pos between b.page*20-19 and b.page*20
  ), cards as (
    select a.pos, r.id, r.user_id, coalesce(u.display_name,'书友') as display_name, u.avatar_url,
      r.post_type,r.book_title,r.author,r.douban_url,r.cover_url,r.linked_book_id,r.excerpt,r.content,
      r.mood_color,r.visibility,r.like_count,r.comment_count,r.is_featured,r.created_at,r.updated_at,r.rating,
      exists(select 1 from public.post_likes pl where pl.post_id=r.id and pl.user_id=viewer) as has_liked,
      coalesce(ms.level,0) as member_level, coalesce(ml.title,'') as member_title,
      array(select t.name from public.reading_post_tag_links l join public.reading_tags t on t.id=l.tag_id
        where l.post_id=r.id order by l.created_at,t.name) as tags
    from page_ids a join public.reading_posts r on r.id=a.id
    left join public.profiles u on u.id=r.user_id
    left join public.member_stats ms on ms.user_id=r.user_id
    left join public.member_levels ml on ml.level=coalesce(ms.level,0)
  )
  select jsonb_build_object('total',b.total,'page',b.page,'posts',
    coalesce((select jsonb_agg(to_jsonb(c)-'pos' order by c.pos) from cards c),'[]'::jsonb))
  into result from bounds b;

  if p_scope='mine' then
    select coalesce(jsonb_agg(d),'[]'::jsonb) into activity from (
      select (r.created_at at time zone 'Asia/Shanghai')::date as day, count(*) as count,
        (array_agg(r.mood_color order by r.created_at desc,r.id desc))[1] as mood_color
      from public.reading_posts r
      where r.user_id=viewer and not r.is_deleted
        and r.created_at >= (month_start::timestamp at time zone 'Asia/Shanghai')
        and r.created_at < ((month_start + interval '1 month') at time zone 'Asia/Shanghai')
      group by 1
    ) d;
  end if;
  return result || jsonb_build_object('activity',activity);
end;
$$;
revoke all on function public.reading_circle_page(text,integer,boolean,text,text,bigint,date) from public, anon;
grant execute on function public.reading_circle_page(text,integer,boolean,text,text,bigint,date) to authenticated;
