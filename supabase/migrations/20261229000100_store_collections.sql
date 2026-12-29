-- Catalogue only. Keep existing IDs, slugs, pricing, inventory and publication status.
insert into public.categories (slug,name,sort_order) values
 ('accessories','Accessories',10),('fashion','Fashion',20),('beauty','Beauty & Care',30)
on conflict (slug) do nothing;

insert into public.categories (slug,name,parent_id,sort_order)
select x.slug,x.name,c.id,x.position from (values
 ('watches','Watches','accessories',11),
 ('headphones','Headphones','accessories',12),
 ('earbuds','Earbuds','accessories',13),
 ('sunglasses','Sunglasses','accessories',14),
 ('jewellery','Jewellery','accessories',15),
 ('shoes','Shoes','fashion',21),
 ('handbags','Handbags','fashion',22),
 ('perfumes','Perfumes','beauty',31),
 ('skincare','Skincare','beauty',32),
 ('printed-notes','Printed Notes','books',5)
) as x(slug,name,parent,position) join public.categories c on c.slug=x.parent
on conflict (slug) do nothing;

update public.categories w set parent_id=a.id
from public.categories a where a.slug='accessories' and w.slug='watches' and w.parent_id is null;

insert into public.categories (slug,name,parent_id,sort_order)
select x.slug,x.name,c.id,x.position from (values
 ('smart-watches','Smart Watches','watches',1),
 ('bracelets','Bracelets','jewellery',1),
 ('jewellery-sets','Jewellery Sets','jewellery',2),
 ('organisers','Jewellery Organisers','jewellery',3)
) as x(slug,name,parent,position) join public.categories c on c.slug=x.parent
on conflict (slug) do nothing;
