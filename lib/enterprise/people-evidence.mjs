// Read-only personnel directory. Identity comes from the authenticated server.
export async function readPeopleDirectory(sql,actorId,selectedBrand=null) {
 const valid=x=>typeof x==='string'&&x.length>0&&x.length<=256&&x.trim()===x;
 if(!valid(actorId)||(selectedBrand!==null&&!valid(selectedBrand)))return [];
 const rows=await sql`
 WITH actor AS (
  SELECT auth_user_id,role FROM wgos.app_users WHERE auth_user_id=${actorId} AND active=true
 ), allowed AS (
  SELECT b.id,b.name FROM wgos.brands b
  WHERE (${selectedBrand}::text IS NULL OR b.id=${selectedBrand})
   AND (EXISTS(SELECT 1 FROM actor WHERE role IN ('OWNER','ADMIN'))
    OR EXISTS(SELECT 1 FROM wgos.brand_memberships m JOIN actor a ON a.auth_user_id=m.auth_user_id WHERE m.brand_id=b.id AND m.active=true))
 ), visible AS (
  SELECT m.auth_user_id,m.membership_role,b.id,b.name FROM wgos.brand_memberships m
  JOIN allowed b ON b.id=m.brand_id WHERE m.active=true
 )
 SELECT u.auth_user_id,u.email,u.display_name,u.role,u.active,
  COALESCE(jsonb_agg(jsonb_build_object('id',v.id,'name',v.name,'membershipRole',v.membership_role) ORDER BY v.name)
   FILTER(WHERE v.id IS NOT NULL),'[]'::jsonb) AS brands
 FROM wgos.app_users u LEFT JOIN visible v ON v.auth_user_id=u.auth_user_id
 WHERE u.active=true AND EXISTS(SELECT 1 FROM actor)
  AND ((${selectedBrand}::text IS NULL AND EXISTS(SELECT 1 FROM actor WHERE role IN ('OWNER','ADMIN')))
   OR EXISTS(SELECT 1 FROM visible x WHERE x.auth_user_id=u.auth_user_id))
 GROUP BY u.auth_user_id,u.email,u.display_name,u.role,u.active
 ORDER BY COALESCE(u.display_name,u.email),u.email`;
 if(!Array.isArray(rows))throw Error('INVALID_PEOPLE_RESULT');
 return rows;
}
